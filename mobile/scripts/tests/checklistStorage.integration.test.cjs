"use strict";
const { test, beforeEach, after } = require("node:test");
const assert = require("node:assert/strict");
const env = require("./setupTestEnvironment.cjs");
const { mockAsyncStorage: db, resetStorage, failOnOperation, getStorageSnapshot } = require("./mockAsyncStorage.cjs");
const f = require("./inspectionWorkflowFixtures.cjs");
env.installTestEnvironment();
after(() => env.restoreTestEnvironment());
const auth = require("../../src/services/auth.service.ts");
const { checklistCatalog: catalog, PROVISIONAL_REFERENCE } = require("../../src/config/checklistCatalog.ts");
const service = "../../src/services/checklistStorage.service.ts";
const { createChecklistDraft: create, updateChecklistDraft: update, sealChecklist: seal,
  loadOwnChecklists: load } = require(service);
const key = "checklists_v1:2";
const refs = [PROVISIONAL_REFERENCE];
const company = [{ codigo: "R-PREV-05", version: "7" }];
const vehicle = f.VEHICLE_ID;
const empty = () => catalog.start(refs);
const full = () => ({ referencia: refs[0], secciones: [{
  seccionId: "general", aplicabilidad: "aplica", respuestas: f.createWorkflowChecklist(),
}] });
const save = (draft = empty(), id = "001") => create(id, vehicle, refs, draft);

async function session(userId = "2") {
  await db.setItem("segea_user_session", JSON.stringify({ userId }));
  return auth.loadSession();
}
beforeEach(async () => {
  resetStorage();
  await f.seedWorkflowStorage();
  await session();
});

async function intercept(method, action, fn, occurrence = 1) {
  const original = db[method];
  db[method] = async (k, ...args) => {
    const value = await original(k, ...args);
    if (k === key && --occurrence === 0) await action();
    return value;
  };
  try { await fn(); } finally { db[method] = original; }
}

test("El borrador incompleto sobrevive a recarga del módulo y recupera su inmutabilidad", async () => {
  const draft = await save();
  assert.equal(draft.estado, "borrador");
  assert.equal(draft.trabajadorId, auth.getCurrentUser().id);
  assert.equal(draft.vehiculo.vehicleId, vehicle);
  const path = require.resolve(service);
  const original = require.cache[path];
  delete require.cache[path];
  const restarted = require(service);
  require.cache[path] = original;
  const [restored] = await restarted.loadOwnChecklists();
  await assert.rejects(restarted.updateChecklistDraft(draft, full()));
  assert.deepEqual(restored, draft);
  assert.notEqual(restored.copia.plantilla, draft.copia.plantilla);
  assert.throws(() => { restored.vehiculo.vehicleId = "otra"; });
  assert.throws(() => restored.copia.envio.secciones[0].respuestas.push({}));
  await assert.rejects(seal(draft));
});

test("La copia final conserva adjuntos y observaciones sin escribir inspecciones ni marcadores", async () => {
  const before = getStorageSnapshot();
  const draft = full();
  const answer = draft.secciones[0].respuestas[0];
  answer.fotos = ["file:///foto.jpg"];
  answer.observacion = "Original";
  const pending = save(draft);
  answer.fotos.pop();
  answer.observacion = "Cambio";
  const saved = await pending;
  const final = await seal(saved);
  assert.equal(final.estado, "sellado");
  assert.equal(final.revision, 2);
  assert.deepEqual(await load(), [final]);
  const item = final.copia.envio.secciones[0].respuestas[0];
  assert.equal(item.observacion, "Original");
  assert.deepEqual(item.fotos, ["file:///foto.jpg"]);
  assert.throws(() => item.fotos.pop());
  await assert.rejects(update(final, full()));
  await assert.rejects(seal(saved));
  await assert.rejects(save());
  const after = getStorageSnapshot();
  delete after[key];
  assert.deepEqual(after, before);
});

test("R-PREV-05 conserva las 60 respuestas, requisitos pendientes y aplicabilidad sin sellar", async () => {
  const template = catalog.resolve(company);
  const draft = { referencia: company[0], secciones: template.secciones.map(s => ({
    seccionId: s.id, aplicabilidad: "aplica", respuestas: s.preguntas.map((q, i) => ({
      itemId: q.id, item: q.nombre, condicion: template.opciones[i % 4].condicion, observacion: "",
    })),
  })) };
  const original = await create("v7", vehicle, company, draft);
  assert.deepEqual(original.copia.plantilla, template);
  assert.throws(() => { original.copia.plantilla.secciones[0].preguntas[0].requisitos[0].estado = "permitida"; });
  await assert.rejects(seal(original));
  const changed = catalog.changeApplicability(company, draft, "especial", "pendiente");
  await update(original, changed);
  const [current] = await load();
  assert.deepEqual(current.copia.envio, changed);
  assert.equal(original.copia.envio.secciones[1].respuestas.length, 11);
  await assert.rejects(seal(current));
});

test("No cambia de versión ni acepta plantillas o bases reconstruidas por el consumidor", async () => {
  const draft = await save();
  await assert.rejects(update(draft, catalog.start(company)));
  await assert.rejects(update(structuredClone(draft), full()));
  await assert.rejects(create("a", vehicle, [...refs, ...refs], full()));
  await assert.rejects(create("a", vehicle, [{ ...refs[0], version: "8" }], full()));
  assert.deepEqual(await load(), [draft]);
});

test("Altas simultáneas con igual id conservan una sola copia y distinguen ceros iniciales", async () => {
  const results = await Promise.allSettled([save(), save(), save(full(), "1")]);
  assert.deepEqual(results.map(r => r.status), ["fulfilled", "rejected", "fulfilled"]);
  assert.deepEqual((await load()).map(r => r.id), ["001", "1"]);
  for (const invalid of [1, " 001", "", null]) await assert.rejects(save(empty(), invalid));
});

test("Escrituras concurrentes y edición anterior al sellado no sobrescriben la revisión ganadora", async () => {
  const base = await save(full());
  const [other] = await load();
  const results = await Promise.allSettled([update(base, empty()), seal(other), update(other, full())]);
  assert.deepEqual(results.map(r => r.status), ["fulfilled", "rejected", "rejected"]);
  assert.deepEqual((await load())[0].copia.envio, empty());
});

test("Vehículos duplicados, ausentes o ambiguos no permiten guardar", async () => {
  const v = f.createWorkflowVehicle();
  for (const rows of [[], [v, v], [v, { ...v, id: " " + vehicle }]]) {
    await db.setItem("vehicles", JSON.stringify(rows));
    await assert.rejects(save());
  }
  assert.deepEqual(await load(), []);
});

test("Cambiar o retirar la ficha no altera la identidad histórica ni autoriza una edición obsoleta", async () => {
  const first = await save(full());
  const second = await seal(await save(full(), "2"));
  await db.setItem("vehicles", JSON.stringify([f.createWorkflowVehicle({ patente: "OTRA" })]));
  await assert.rejects(seal(first));
  await db.removeItem("vehicles");
  assert.deepEqual(await load(), [first, second]);
});

for (const role of ["1", "3", "4", "ausente"]) {
  test("Deniega lectura y escritura fuera de la sesión de trabajador · " + role, async () => {
    const draft = await save(full());
    await session(role);
    for (const operation of [load, () => save(full(), "x"), () => update(draft, full()), () => seal(draft)]) {
      await assert.rejects(operation());
    }
    await session();
    assert.deepEqual(await load(), [draft]);
  });
}

test("El reingreso de la misma cuenta requiere recargar la revisión", async () => {
  const first = await save(full());
  await session();
  await assert.rejects(seal(first));
  assert.equal((await seal((await load())[0])).estado, "sellado");
});

test("Cerrar sesión durante la lectura descarta el resultado y las operaciones en cola", async () => {
  await save();
  await intercept("getItem", auth.logout, async () => {
    const results = await Promise.allSettled([load(), save(full(), "2")]);
    assert.ok(results.every(r => r.status === "rejected"));
  });
  await session();
  assert.equal((await load()).length, 1);
});

test("Una sesión sustituida antes de escribir no confirma ni guarda", async () => {
  await intercept("getItem", () => session(), () => assert.rejects(save()), 2);
  assert.deepEqual(await load(), []);
});

test("Una escritura ya iniciada sobrevive al cambio de sesión sin confirmar ni duplicar el sellado", async () => {
  const first = await save(full());
  await intercept("setItem", () => session("3"), () => assert.rejects(seal(first)));
  await session();
  const rows = await load();
  assert.equal(rows.length, 1);
  assert.equal(rows[0].estado, "sellado");
  await assert.rejects(seal(rows[0]));
});

test("Fallo de escritura conserva el borrador y admite reintento", async () => {
  const first = await save(full());
  failOnOperation("setItem", key);
  await assert.rejects(seal(first));
  assert.deepEqual(await load(), [first]);
  assert.equal((await seal(first)).revision, 2);
});

test("Detecta sustitución de la colección entre lectura y escritura sin sobrescribirla", async () => {
  const draft = await save(full());
  const changed = encode([{ ...draft, revision: 3 }]);
  await intercept("getItem", () => db.setItem(key, changed), () => assert.rejects(seal(draft)));
  assert.equal(await db.getItem(key), changed);
  await assert.rejects(update(draft, empty()));
});

test("Un segundo trabajador no puede leer ni editar registros ajenos aunque coincida el id local", async () => {
  const first = await save(full());
  const current = auth.getCurrentUser;
  const user = current();
  auth.getCurrentUser = () => ({ ...user, id: "otro" });
  try {
    assert.deepEqual(await load(), []);
    await assert.rejects(seal(first));
    const second = await save();
    assert.equal(second.trabajadorId, "otro");
    assert.deepEqual(await load(), [second]);
  } finally {
    auth.getCurrentUser = current;
  }
  assert.deepEqual(await load(), [first]);
});

test("Una versión posterior no reemplaza requisitos, justificación, cero ni falso al restaurar", async () => {
  const config = require("../../src/config/checklistCatalog.ts");
  const { createChecklistCatalog } = require("../../src/utils/checklistTemplate.ts");
  const referencia = { codigo: "sintetica", version: "1" };
  const plantilla = {
    referencia,
    opciones: [{ condicion: "Prueba", requiereObservacion: true, requiereMotivo: false }],
    secciones: [{ id: "s", nombre: "Sección", aplicabilidad: "fija", preguntas: [{
      id: "p", numero: 1, nombre: "Pregunta", requisitos: [{
        estado: "permitida", condicion: "Prueba", observacion: true, fotografia: true,
        justificacion: true, campos: [{ id: "n", tipo: "numero" }, { id: "b", tipo: "booleano" }],
      }],
    }] }],
  };
  const envio = { referencia, secciones: [{ seccionId: "s", aplicabilidad: "aplica", respuestas: [{
    itemId: "p", item: "Pregunta", condicion: "Prueba", observacion: "Detalle",
    justificacion: "Motivo", fotos: ["file:///foto.jpg"],
    complementos: [{ id: "n", valor: 0 }, { id: "b", valor: false }],
  }] }] };
  try {
    config.checklistCatalog = createChecklistCatalog([plantilla]);
    const final = await seal(await create("x", vehicle, [referencia], envio));
    const next = structuredClone(plantilla);
    next.referencia.version = "2";
    next.secciones[0].preguntas[0].requisitos[0].fotografia = false;
    config.checklistCatalog = createChecklistCatalog([next, plantilla]);
    const [saved] = await load();
    assert.deepEqual(saved, final);
    assert.deepEqual(saved.copia, { plantilla, envio });
    assert.throws(() => { saved.copia.envio.secciones[0].respuestas[0].complementos[0].valor = 2; });
    const stored = await db.getItem(key);
    config.checklistCatalog = createChecklistCatalog([next]);
    await assert.rejects(load());
    next.referencia.version = "1";
    config.checklistCatalog = createChecklistCatalog([next]);
    await assert.rejects(load());
    assert.equal(await db.getItem(key), stored);
  } finally {
    config.checklistCatalog = catalog;
  }
});

test("Fallo de confirmación exige releer sin duplicar la revisión ya guardada", async () => {
  const first = await save();
  failOnOperation("getItem", key, 3);
  await assert.rejects(update(first, full()));
  await assert.rejects(update(first, full()));
  assert.equal((await load())[0].revision, 2);
});

test("Lectura fallida o datos truncados no se convierten en colección vacía", async () => {
  await save();
  failOnOperation("getItem", key);
  await assert.rejects(load());
  for (const raw of ["", "{", "null", "[]", (await db.getItem(key)).replace("001", "002")]) {
    await db.setItem(key, raw);
    await assert.rejects(load());
    await assert.rejects(save());
    assert.equal(await db.getItem(key), raw);
  }
});

// Simular estructuras inválidas incluso con control de corrupción recalculado.
function encode(rows) {
  let control = 2166136261;
  for (const char of JSON.stringify(rows).split("")) control = Math.imul(control ^ char.charCodeAt(0), 16777619);
  return JSON.stringify({ version: 1, registros: rows, control: control >>> 0 });
}

test("La restauración verifica plantilla íntegra, respuestas, identidades y unicidad", async () => {
  const original = await seal(await save(full()));
  for (const corrupt of [
    rows => rows.push(rows[0]),
    ([r]) => { r.trabajadorId = "ajeno"; },
    ([r]) => { r.vehiculo.capturedAt = "ayer"; },
    ([r]) => { r.revision = 0; },
    ([r]) => { r.copia.plantilla.secciones[0].preguntas[0].nombre = "Otra"; },
    ([r]) => { r.copia.plantilla.referencia.version = "8"; },
    ([r]) => { r.copia.envio.secciones[0].respuestas.pop(); },
    ([r]) => { r.copia.envio.secciones[0].respuestas.push(r.copia.envio.secciones[0].respuestas[0]); },
    ([r]) => { r.copia.envio.secciones[0].respuestas[0].cumple = "false"; },
    ([r]) => { r.copia.envio.extra = true; },
    ([r]) => { r.estado = "inspeccion"; },
  ]) {
    const rows = [structuredClone(original)];
    corrupt(rows);
    const raw = encode(rows);
    await db.setItem(key, raw);
    await assert.rejects(load());
    assert.equal(await db.getItem(key), raw);
  }
});
