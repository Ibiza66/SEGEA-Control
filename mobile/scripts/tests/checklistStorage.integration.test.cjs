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

const { recordPhysicalEvidence: record } = require(service);
const { evaluateOperationalConditions: evaluate, R_PREV_05_DIAGNOSTIC_VERSION } =
  require("../../src/services/operationalEvaluation.service.ts");
const { rPrev05Mapping } = require("../../src/config/operationalMappings.ts");
const bad = "Malo o No Funciona";

function enterpriseDraft(ids, condicion = bad) {
  const questions = catalog.resolve(company).secciones[0].preguntas;
  return ids.reduce((draft, id) => catalog.replaceAnswer(company, draft, "general", id, {
    itemId: id, item: questions.find(q => q.id === id).nombre, condicion,
    observacion: "Texto original", fotos: ["foto-local"],
  }), catalog.start(company));
}
function diagnostic(saved) {
  return { id: "ins-1", origen: "check-in", vehicleId: saved.vehiculo.vehicleId,
    identidadVehicular: saved.vehiculo, versionMotor: R_PREV_05_DIAGNOSTIC_VERSION,
    versionChecklist: "7", versionCorrespondencias: rPrev05Mapping.versionCorrespondencias,
    envio: saved.copia.envio, borrador: saved };
}
const observation = (id, valor = true) => ({ id, valor });
const answers = saved => saved.copia.envio.secciones[0].respuestas;

for (const [id, field, cause] of [
  ...["01", "02", "03", "04", "05", "06"].map(n => ["general." + n, "luzQuemada", "luces"]),
  ["general.26", "parabrisasQuebrado", "parabrisas"],
  ["general.27", "aireAcondicionadoMalo", "aireAcondicionado"],
]) test("F07: la respuesta genérica no acredita " + id + " sin detalle", async () => {
  const first = await create("01", vehicle, company, enterpriseDraft([id]));
  assert.deepEqual(evaluate(diagnostic(first)).criticas, []);
  const saved = await record(first, id, [observation(field)]);
  const [restored] = await load();
  assert.deepEqual(restored, saved);
  assert.deepEqual(evaluate(diagnostic(restored)).criticas, [cause]);
  assert.equal(answers(first)[0].complementos, undefined);
  assert.throws(() => { answers(restored)[0].complementos.at(-1).valor = false; });
  const { complementos, ...original } = answers(restored)[0];
  assert.equal(complementos.at(-1).valor, true);
  assert.deepEqual(original, answers(first)[0]);
  assert.equal(catalog.progress(company, restored.copia.envio).finalizable, false);
  await assert.rejects(seal(restored));
});

for (const [id, secondary, primary] of [
  ["general.06", "alarmaSonoraMala", "luzQuemada"],
  ["general.27", "calefaccionMala", "aireAcondicionadoMalo"],
]) test("F07: aislar " + secondary + " y conservar falso", async () => {
  const first = await create("02", vehicle, company, enterpriseDraft([id]));
  const input = [observation(secondary), observation(primary, false)];
  const pending = record(first, id, input);
  input[1].valor = true;
  const saved = await pending;
  assert.equal(answers(saved)[0].complementos.at(-1).valor, false);
  assert.equal(evaluate(diagnostic(saved)).resultado, "informacion_insuficiente");
  const cleared = await record(saved, id, []);
  assert.deepEqual(answers(cleared), answers(first));
});

test("F07: causas simultáneas y luces independientes sin resolver interpretaciones pendientes", async () => {
  let saved = await create("03", vehicle, company, enterpriseDraft(["general.26", "general.27", "general.01", "general.06"]));
  for (const [id, field] of [["26", "parabrisasQuebrado"], ["27", "aireAcondicionadoMalo"],
    ["01", "luzQuemada"], ["06", "alarmaSonoraMala"]]) {
    saved = await record(saved, "general." + id, [observation(field)]);
  }
  const row = diagnostic(saved);
  const result = evaluate(row);
  assert.deepEqual(result.criticas, ["parabrisas", "aireAcondicionado", "luces"]);
  assert.equal(result.reglas.neumaticos, "pendiente");
  assert.equal(result.reglas.frenos, "pendiente");
  assert.deepEqual(evaluate({ ...row, identidadVehicular: undefined }).criticas, []);
  assert.throws(() => evaluate({ ...row, vehicleId: "otro" }));
  assert.throws(() => evaluate({ ...row, versionChecklist: "6" }));
});

test("F07: rechazar tipos, duplicados, referencias pendientes y preguntas ajenas", async () => {
  const first = await create("04", vehicle, company, enterpriseDraft(["general.07", "general.26"]));
  const broken = observation("parabrisasQuebrado");
  for (const invalid of [[broken, broken], [observation("luzQuemada")], [observation([broken.id])],
    [observation(broken.id, "true")], [observation(broken.id, null)]]) {
    await assert.rejects(record(first, "general.26", invalid));
  }
  await assert.rejects(record(first, "general.07", [observation("luzQuemada")]));
  await assert.rejects(record(first, "general.01", [observation("luzQuemada")]));
  assert.deepEqual(await load(), [first]);
});

test("F07: no trasladar evidencia a otra pregunta, vehículo, versión o respuesta", async () => {
  const first = await create("05", vehicle, company, enterpriseDraft(["general.01", "general.02"]));
  const saved = await record(first, "general.01", [observation("luzQuemada")]);
  for (const change of [
    a => { a[1].complementos = a[0].complementos; },
    a => { a[0].complementos[0].valor = "otro"; },
    a => { a[0].complementos[2].valor = "desconocida"; },
    a => { a[0].condicion = "Bueno"; },
  ]) {
    const copy = structuredClone(saved.copia.envio);
    change(copy.secciones[0].respuestas);
    await assert.rejects(update(saved, copy));
    assert.throws(() => evaluate({ ...diagnostic(saved), envio: copy }));
  }
  assert.deepEqual(await load(), [saved]);
});

test("F07: corrección sin arrastre, ediciones desactualizadas y reingreso", async () => {
  const first = await create("06", vehicle, company, enterpriseDraft(["general.26"]));
  const capture = draft => record(draft, "general.26", [observation("parabrisasQuebrado")]);
  const saved = await capture(first);
  await assert.rejects(capture(first));
  const changed = await update(saved, enterpriseDraft(["general.26"], "Bueno"));
  assert.deepEqual(evaluate(diagnostic(changed)).criticas, []);
  await assert.rejects(capture(changed));
  const absent = await update(changed, enterpriseDraft(["general.26"], "No Aplica"));
  await assert.rejects(capture(absent));
  await session();
  await assert.rejects(record(absent, "general.26", []));
  assert.deepEqual(await load(), [absent]);
});

test("F07: un dato parcial no oculta una falla independiente del mismo envío", async () => {
  const first = await create("07", vehicle, company, enterpriseDraft(["general.06"]));
  const saved = await record(first, "general.06", [observation("alarmaSonoraMala")]);
  const row = diagnostic(saved);
  const { santiagoDay } = require("../../src/services/vehicleDocuments.ts");
  const extra = { inspectionId: row.id, vehicleId: vehicle,
    diaEvaluacion: santiagoDay(row.identidadVehicular.capturedAt), lucesQuemadas: true };
  assert.deepEqual(evaluate(row).criticas, []);
  assert.deepEqual(evaluate(row, extra).criticas, ["luces"]);
  assert.deepEqual(evaluate(row, { ...extra, inspectionId: "otra" }).criticas, []);
});

test("F07: dos capturas simultáneas conservan una sola revisión y rechazan la obsoleta", async () => {
  const first = await create("08", vehicle, company, enterpriseDraft(["general.27"]));
  const results = await Promise.allSettled([true, false].map(value =>
    record(first, "general.27", [observation("aireAcondicionadoMalo", value)])));
  assert.equal(results.filter(r => r.status === "fulfilled").length, 1);
  const [saved] = await load();
  assert.equal(saved.revision, 2);
  assert.deepEqual(saved, results.find(r => r.status === "fulfilled").value);
});

async function brokenGlass() {
  const first = await create("A", vehicle, company, enterpriseDraft(["general.26"]));
  return record(first, "general.26", [observation("parabrisasQuebrado")]);
}

test("D01: crear otro borrador del mismo vehículo no importa evidencia", async () => {
  const a = await brokenGlass();
  await assert.rejects(create("B", vehicle, company, a.copia.envio));
  assert.deepEqual(await load(), [a]);
});

test("D01: impedir traslado mediante actualización y diagnóstico", async () => {
  const a = await brokenGlass();
  const b = await create("B", vehicle, company, enterpriseDraft(["general.26"]));
  await assert.rejects(update(b, a.copia.envio));
  assert.throws(() => evaluate({ ...diagnostic(b), envio: a.copia.envio }));
  assert.deepEqual(await load(), [a, b]);
});

test("D01: volver a la condición original no permite recuperar evidencia descartada", async () => {
  const a = await brokenGlass();
  const fixed = await update(a, enterpriseDraft(["general.26"], "Bueno"));
  const fresh = await update(fixed, enterpriseDraft(["general.26"]));
  const stale = structuredClone(fresh.copia.envio);
  Object.assign(stale.secciones[0].respuestas[0], {
    observacion: "Nueva", fotos: ["otra"], complementos: answers(a)[0].complementos,
  });
  await assert.rejects(update(fresh, stale));
  assert.deepEqual(await load(), [fresh]);
});

test("D01: edición independiente conserva evidencia y no admite sustitución ni reinserción", async () => {
  const a = await brokenGlass();
  const current = await update(a, enterpriseDraft(["general.26", "general.01"]));
  assert.deepEqual(answers(current)[0], answers(a)[0]);
  const forged = structuredClone(current.copia.envio);
  forged.secciones[0].respuestas[0].complementos.at(-1).valor = false;
  await assert.rejects(update(current, forged));
  const cleared = await record(current, "general.26", []);
  await assert.rejects(update(cleared, current.copia.envio));
  assert.deepEqual(await load(), [cleared]);
});

test("D01: fallo antes y después de escribir recupera una única captura", async () => {
  const first = await create("A", vehicle, company, enterpriseDraft(["general.26"]));
  const capture = () => record(first, "general.26", [observation("parabrisasQuebrado")]);
  failOnOperation("setItem", key);
  await assert.rejects(capture());
  assert.deepEqual(await load(), [first]);
  failOnOperation("getItem", key, 3);
  await assert.rejects(capture());
  await assert.rejects(capture());
  const [saved] = await load();
  assert.equal(saved.revision, 2);
  assert.deepEqual(evaluate(diagnostic(saved)).criticas, ["parabrisas"]);
});

for (const at of ["", "not-a-date", "2026-02-30T12:00:00Z", "2026-02-28T12:00:00"])
  test("D02: identidad inválida no acredita falla física " + JSON.stringify(at), async () => {
    const saved = await brokenGlass();
    const row = diagnostic(saved);
    row.identidadVehicular = { ...saved.vehiculo, capturedAt: at };
    Object.assign(row, { kilometrajeActual: 100501, kilometrajeProximaMantencion: 100000,
      estadoProgramacionPreventiva: "registrada" });
    const result = evaluate(row);
    assert.equal(result.reglas.parabrisas, "pendiente");
    assert.deepEqual(result.criticas, ["mantencionPreventiva"]);
  });

test("D02: misma hora con otro desplazamiento y diferencia real de un milisegundo", async () => {
  const saved = await brokenGlass();
  const row = diagnostic(saved);
  const ms = Date.parse(saved.vehiculo.capturedAt);
  const shifted = new Date(ms + 9 * 3600000).toISOString().replace("Z", "+09:00");
  row.identidadVehicular = { ...saved.vehiculo, capturedAt: shifted };
  assert.deepEqual(evaluate(row).criticas, ["parabrisas"]);
  row.identidadVehicular.capturedAt = new Date(ms + 1).toISOString();
  assert.equal(evaluate(row).reglas.parabrisas, "pendiente");
});

test("D01: restauración rechaza vínculos incompatibles incluso con control local recalculado", async () => {
  const saved = await brokenGlass();
  for (const [id, value] of [["borradorId", "B"], ["trabajadorId", "otro"],
    ["revisionCaptura", 3], ["instanteIdentidad", "fecha inválida"]]) {
    const copy = structuredClone(saved);
    answers(copy)[0].complementos.find(field => field.id === id).valor = value;
    const raw = encode([copy]);
    await db.setItem(key, raw);
    await assert.rejects(load());
    await assert.rejects(update(saved, saved.copia.envio));
    assert.equal(await db.getItem(key), raw);
  }
});

test("D01: interrumpir la sesión durante captura descarta la confirmación", async () => {
  const first = await create("A", vehicle, company, enterpriseDraft(["general.26"]));
  const capture = () => record(first, "general.26", [observation("parabrisasQuebrado")]);
  await intercept("setItem", () => session("3"), () => assert.rejects(capture()));
  await session();
  await assert.rejects(capture());
  const [saved] = await load();
  assert.equal(saved.revision, 2);
  assert.deepEqual(evaluate(diagnostic(saved)).criticas, ["parabrisas"]);
});

test("D01: diagnóstico exige copia concordante y conserva la autoría del borrador", async () => {
  const saved = await brokenGlass();
  const row = diagnostic(saved);
  for (const borrador of [undefined, { ...saved, id: "B" }, { ...saved, trabajadorId: "otro" },
    { ...saved, revision: 1 }, { ...saved, estado: "sellado" }]) {
    assert.throws(() => evaluate({ ...row, borrador }));
  }
  const incompatible = structuredClone(saved);
  incompatible.copia.plantilla.referencia.version = "6";
  assert.throws(() => evaluate({ ...row, borrador: incompatible }));
});

test("D02: la identidad del borrador se acredita sin inventar una fecha F05", async () => {
  const saved = await brokenGlass();
  const row = diagnostic(saved);
  const result = evaluate(row);
  assert.equal(result.identidad, "verificada");
  assert.equal(result.reglas.revisionTecnica, "pendiente");
  assert.equal(result.reglas.parabrisas, "critico");
});

for (const variant of ["parcial", "total", "revisión previa", "sin respuestas", "secciones vacías",
  "sin envío", "complementos vacíos", "evidencia adicional"]) {
  test("D03: rechaza envío discordante por " + variant, async () => {
    const first = await create("D03", vehicle, company, enterpriseDraft(["general.26", "general.27"]));
    const one = await record(first, "general.26", [observation("parabrisasQuebrado")]);
    const both = await record(one, "general.27", [observation("aireAcondicionadoMalo")]);
    const row = diagnostic(both);
    row.envio = structuredClone(row.envio);
    const group = row.envio.secciones[0];
    if (variant === "parcial") delete group.respuestas[0].complementos;
    if (variant === "total") for (const answer of group.respuestas) delete answer.complementos;
    if (variant === "revisión previa") row.envio = first.copia.envio;
    if (variant === "sin respuestas") group.respuestas = [];
    if (variant === "secciones vacías") row.envio.secciones = [];
    if (variant === "sin envío") delete row.envio;
    if (variant === "complementos vacíos") group.respuestas[0].complementos = [];
    if (variant === "evidencia adicional") row.borrador = one;
    assert.throws(() => evaluate(row));
    assert.deepEqual(evaluate(diagnostic(both)).criticas, ["parabrisas", "aireAcondicionado"]);
    assert.deepEqual(await load(), [both]);
  });
}

test("D03: un borrador sin evidencia también exige referencias y respuesta originales", async () => {
  const first = await create("D03", vehicle, company, enterpriseDraft(["general.26"]));
  const row = diagnostic(first);
  const changed = structuredClone(row.envio);
  changed.secciones[0].respuestas[0].observacion = "Sustituida";
  assert.throws(() => evaluate({ ...row, envio: changed }));
  for (const borrador of [null, undefined, {}, { ...first, estado: "sellado" }, { ...first, id: "" },
    { ...first, trabajadorNombre: "" }, { ...first, vehiculo: { ...first.vehiculo, capturedAt: "" } },
    { ...first, trabajadorId: undefined }, { ...first, revision: 0 }, { ...first, copia: {} },
    { ...first, vehiculo: { ...first.vehiculo, vehicleId: "otro" } }]) {
    assert.throws(() => evaluate({ ...row, borrador }));
  }
  assert.throws(() => evaluate({ borrador: first }));
});

test("D03: borrador vacío legítimo y diagnóstico anterior conservan causas independientes", async () => {
  const first = await create("D03", vehicle, company, catalog.start(company));
  const row = diagnostic(first);
  Object.assign(row, { kilometrajeActual: 100501, kilometrajeProximaMantencion: 100000,
    estadoProgramacionPreventiva: "registrada" });
  assert.deepEqual(evaluate(row).criticas, ["mantencionPreventiva"]);
  delete row.borrador;
  assert.deepEqual(evaluate(row).criticas, ["mantencionPreventiva"]);
});

test("D03: la retirada explícita permite evaluar la copia nueva y rechaza la anterior", async () => {
  const saved = await brokenGlass();
  const cleared = await record(saved, "general.26", []);
  assert.deepEqual(evaluate(diagnostic(cleared)).criticas, []);
  assert.throws(() => evaluate({ ...diagnostic(saved), envio: cleared.copia.envio }));
  assert.throws(() => evaluate({ ...diagnostic(cleared), envio: saved.copia.envio }));
});
