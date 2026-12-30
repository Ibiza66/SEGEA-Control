"use strict";
const { test, beforeEach, after } = require("node:test");
const assert = require("node:assert/strict");
const { Buffer } = require("node:buffer");
const Module = require("node:module");
const env = require("./setupTestEnvironment.cjs");
const { mockAsyncStorage: db, resetStorage, getStorageSnapshot } = require("./mockAsyncStorage.cjs");
env.installTestEnvironment();
global.__DEV__ = true;
const files = new Map();
const source = "file:///cache/ImagePicker/abc-123.jpg";
const image = Buffer.from([255,216,255, ...Array(30).fill(1),255,217]);
class Directory {
  constructor(root, ...parts) { this.uri = [root.uri ?? root, ...parts].join("/"); }
  create() {}
}
class File extends Directory {
  get exists() { return files.has(this.uri); }
  get size() { return files.get(this.uri)?.length; }
  copy(dest) { files.set(dest.uri, Buffer.from(files.get(this.uri))); }
  open() {
    const bytes = files.get(this.uri);
    return { offset: 0, readBytes(n) { return bytes.slice(this.offset, this.offset + n); }, close() {} };
  }
}
const load = Module._load;
Module._load = function (name, ...args) {
  if (name === "expo-file-system") return { File, Directory, Paths: {
    document: new Directory("file:///documents"), cache: new Directory("file:///cache/"),
  } };
  return load.call(this, name, ...args);
};
const { openTrial, options } = require("../../src/dev/trialDraft.ts");
const { checkPhotos } = require("../../src/dev/trialPhotos.ts");
const auth = require("../../src/services/auth.service.ts");
const storage = require("../../src/services/checklistStorage.service.ts");
const { vehicles } = require("../../src/data/vehicles.ts");
const key = "trial:checklists_v1:2";
const id = "general.26";
const open = (vehicle = "1") => openTrial(vehicle, () => {});
const answer = (trial, option = options[1]) => trial.send({ type: "answer", id, option });
const original = trial => trial.state.answers.get(id);
function resetReviewed(trial) {
  trial.send({ type: "reset", expected: trial.state });
}

test("Reinicio · conserva identidad, plantilla, archivos originales y demás registros", async () => {
  const other = await open("2");
  answer(other);
  await settle(other);
  const trial = await open();
  answer(trial);
  note(trial, "observación");
  const uri = trial.storePhoto(original(trial), source);
  trial.send({ type: "photos", original: original(trial), id, values: [uri] });
  trial.send({ type: "physical", original: original(trial), id, key: "parabrisasQuebrado", value: true });
  trial.send({ type: "special", value: "aplica" });
  trial.send({ type: "answer", id: "especial.01", option: options[0] });
  await settle(trial);
  const before = await storage.openTrialDraft("1");
  const second = await storage.openTrialDraft("2");
  const snapshot = getStorageSnapshot();
  trial.send({ type: "review" });
  resetReviewed(trial);
  resetReviewed(trial);
  assert.equal(trial.state.review, true);
  await settle(trial);
  const restored = await open();
  assert.deepEqual(trial.state, restored.state);
  assert.equal(restored.state.answers.size, 0);
  assert.equal(restored.state.details.size, 0);
  assert.equal(restored.state.special, "pendiente");
  assert.deepEqual(restored.state.counts, { completas: 0, incompletas: 0, sinRespuesta: 49 });
  const after = await storage.openTrialDraft("1");
  assert.equal(after.revision, before.revision + 1);
  assert.deepEqual(after.vehiculo, before.vehiculo);
  assert.equal(after.trabajadorId, before.trabajadorId);
  assert.deepEqual(after.copia.plantilla, before.copia.plantilla);
  assert.deepEqual(await storage.openTrialDraft("2"), second);
  assert.ok(files.has(uri) && files.has(source));
  assert.deepEqual(getStorageSnapshot(), { ...snapshot, [key]: await db.getItem(key) });
});

test("Reinicio · rechaza escritura pendiente y reingreso con la misma cuenta", async () => {
  const trial = await open();
  answer(trial);
  trial.send({ type: "review" });
  resetReviewed(trial);
  await settle(trial);
  assert.ok(original(trial));
  await login();
  assert.throws(() => resetReviewed(trial));
  assert.ok(original(await open()));
});

test("Reinicio · no sobrescribe una edición posterior de otro editor", async () => {
  const trial = await open();
  answer(trial);
  await settle(trial);
  trial.send({ type: "review" });
  const other = await open();
  note(other, "posterior");
  await settle(other);
  resetReviewed(trial);
  await settle(trial, "error");
  assert.equal(trial.state.review, true);
  assert.equal(original(await open()).observacion, "posterior");
});

for (const lost of [false, true]) test("Reinicio · fallo " + (lost ? "tras persistir" : "antes de persistir"), async () => {
  const trial = await open();
  answer(trial);
  await settle(trial);
  trial.send({ type: "review" });
  const set = db.setItem;
  db.setItem = async (...args) => { if (lost) await set(...args); throw Error(); };
  try {
    resetReviewed(trial);
    await settle(trial, "error");
    assert.ok(original(trial));
  } finally { db.setItem = set; }
  await trial.retry();
  await settle(trial, lost ? "error" : "saved");
  assert.equal(original(await open()), undefined);
  assert.equal((await storage.openTrialDraft("1")).revision, 3);
});
const note = (trial, value) => trial.send({ type: "edit", field: "observacion", id, value });
async function settle(trial, expected = "saved") {
  for (let i = 0; i < 100 && trial.status === "saving"; i++) await new Promise(r => setImmediate(r));
  assert.equal(trial.status, expected);
}
async function login(userId = "2") {
  await db.setItem("segea_user_session", JSON.stringify({ userId }));
  await auth.loadSession();
}
beforeEach(async () => {
  resetStorage();
  files.clear();
  files.set(source, image);
  await db.setItem("vehicles", JSON.stringify(vehicles));
  await login();
});
after(() => { delete global.__DEV__; env.restoreTestEnvironment(); });

test("Ensayo · el borrador v7 no se mezcla con sellos, inspecciones ni datos de negocio", async () => {
  const before = getStorageSnapshot();
  const trial = await open();
  answer(trial);
  note(trial, "a");
  note(trial, "ab");
  trial.send({ type: "special", value: "aplica" });
  await settle(trial);
  trial.close();
  const restored = await open();
  assert.equal(original(restored).observacion, "ab");
  assert.equal(restored.state.active.length, 60);
  assert.equal(restored.state.progress.finalizable, false);
  assert.equal(restored.state.progress.reglasPendientes, true);
  assert.equal(original(await open("2")), undefined);
  assert.deepEqual(await storage.loadOwnChecklists(), []);
  await assert.rejects(storage.sealChecklist(await storage.openTrialDraft("1")));
  const after = getStorageSnapshot();
  delete after[key];
  assert.deepEqual(after, before);
});
for (const role of ["1","3","4"]) test("Ensayo · bloquea cuenta " + role, async () => {
  await login(role);
  await assert.rejects(open());
  assert.equal(await db.getItem(key), null);
});
test("Ensayo · bloquea vehículos fuera del conjunto, duplicados o sustituidos", async () => {
  await assert.rejects(open("3"));
  await db.setItem("vehicles", JSON.stringify([...vehicles, vehicles[0]]));
  await assert.rejects(open());
  await db.setItem("vehicles", JSON.stringify([{ ...vehicles[0], patente: "XX-XX-99" }]));
  await assert.rejects(open());
});
test("Ensayo · reingresar con la misma cuenta descarta la sesión anterior", async () => {
  const trial = await open();
  answer(trial);
  await settle(trial);
  await login();
  assert.throws(() => note(trial, "no"));
  assert.throws(() => trial.storePhoto(original(trial), source));
  assert.equal(original(await open()).observacion, "");
});
test("Ensayo · una edición concurrente desactualizada no sobrescribe", async () => {
  const a = await open(), b = await open();
  answer(a);
  answer(b, options[0]);
  await settle(a);
  await settle(b, "error");
  assert.equal(original(await open()).condicion, options[1]);
});
for (const lost of [false, true]) test("Ensayo · interrupción " + (lost ? "después" : "antes") + " de escribir", async () => {
  const trial = await open();
  const set = db.setItem;
  db.setItem = async (...args) => { if (lost) await set(...args); throw Error(); };
  try { answer(trial); await settle(trial, "error"); } finally { db.setItem = set; }
  await trial.retry();
  await settle(trial, lost ? "error" : "saved");
  assert.equal(original(await open()).condicion, options[1]);
  assert.equal(JSON.parse(await db.getItem(key)).registros[0].revision, 2);
});
test("Ensayo · recuperación de fotografías, observaciones y verificaciones independientes", async () => {
  const trial = await open();
  answer(trial);
  const uri = trial.storePhoto(original(trial), source);
  trial.send({ type: "photos", original: original(trial), id, values: [uri] });
  trial.send({ type: "physical", original: original(trial), id, key: "parabrisasQuebrado", value: false });
  note(trial, "control");
  await settle(trial);
  assert.deepEqual(files.get(source), image);
  files.delete(source);
  const resumed = await open();
  assert.equal(original(resumed).observacion, "control");
  assert.deepEqual(original(resumed).fotos, [uri]);
  assert.equal(resumed.state.details.get(id)[0].valor, false);
  assert.equal((await storage.openTrialDraft("1")).copia.envio.secciones[0].respuestas[0].complementos
    .find(f => f.id === "borradorId").valor, "v7-1");
  answer(resumed, options[0]);
  await settle(resumed);
  const corrected = await open();
  assert.equal(original(corrected).fotos, undefined);
  assert.equal(corrected.state.details.size, 0);
  assert.equal(files.has(uri), true);
});
test("Ensayo · rechaza adjuntos externos, obsoletos, cruzados, corruptos y ausentes", async () => {
  const trial = await open();
  answer(trial);
  const a = original(trial);
  for (const uri of ["file:///cache/../a.jpg","file:///cache/%2E%2E/a.jpg","content://a","file:///other/a.jpg"]) {
    files.set(uri, image);
    assert.throws(() => trial.storePhoto(a, uri));
  }
  assert.throws(() => trial.send({ type: "photos", original: a, id, values: [source] }));
  files.set(source, Buffer.alloc(100));
  assert.throws(() => trial.storePhoto(a, source));
  files.set(source, image);
  const uri = trial.storePhoto(a, source);
  trial.send({ type: "photos", original: a, id, values: [uri] });
  assert.throws(() => trial.storePhoto(a, source));
  await settle(trial);
  const row = await storage.openTrialDraft("1");
  assert.throws(() => checkPhotos({ ...row, id: "v7-2", vehiculo: { vehicleId: "2" } }));
  const before = await db.getItem(key);
  files.delete(uri);
  await assert.rejects(open());
  assert.equal(await db.getItem(key), before);
});
test("Ensayo · sin sustitución ante almacenamiento corrupto", async () => {
  await db.setItem(key, "{");
  await assert.rejects(open());
  assert.equal(await db.getItem(key), "{");
});

for (const [item, next] of [["general.02", "general.03"], ["general.05", "general.06"]]) {
  test("Ensayo · solo Bueno avanza automáticamente en " + item, async () => {
    const trial = await open();
    for (const option of options) {
      trial.send({ type: "answer", id: item, option });
      const automatic = option === "Bueno";
      assert.deepEqual(trial.state.target, automatic ? { id: next, automatic: true } : null, option);
      await settle(trial);
      assert.equal((await open()).state.answers.get(item).condicion, option);
      assert.equal(trial.state.progress.finalizable, false);
      if (!automatic) {
        assert.equal(trial.state.target, null);
        trial.send({ type: "next", id: item });
        assert.deepEqual(trial.state.target, { id: next, automatic: false });
      }
    }
  });
}

test("Ensayo · avance entre respuestas sin convertir las reglas pendientes en cumplimiento", async () => {
  const trial = await open();
  trial.send({ type: "answer", id: "general.01", option: options[0] });
  assert.deepEqual(trial.state.target, { id: "general.02", automatic: true });
  assert.equal(trial.state.progress.respondidas, 1);
  assert.equal(trial.state.progress.completas, 0);
  assert.equal(trial.state.progress.finalizable, false);
  await settle(trial);
});

test("Ensayo · G06 y G27 conservan sus verificaciones cuando se corrige G26", async () => {
  const trial = await open();
  for (const [item, key] of [["general.06", "alarmaSonoraMala"], ["general.27", "calefaccionMala"], [id,"parabrisasQuebrado"]]) {
    trial.send({ type: "answer", id: item, option: options[1] });
    trial.send({ type: "physical", original: trial.state.answers.get(item), id: item, key, value: true });
  }
  answer(trial, options[0]);
  await settle(trial);
  const restored = await open();
  assert.equal(restored.state.details.size, 2);
  assert.equal(restored.state.details.get("general.06")[0].id, "general.06.alarmaSonoraMala");
  assert.equal(restored.state.details.get("general.27")[0].valor, true);
});

test("Ensayo · cambio de sesión durante escritura evita confirmación y escrituras siguientes", async () => {
  const trial = await open();
  const set = db.setItem;
  db.setItem = async (...args) => {
    await set(...args);
    if (args[0] === key) await login("1");
  };
  try {
    answer(trial);
    note(trial, "no guardar");
    await settle(trial, "error");
    await assert.rejects(open());
  } finally { db.setItem = set; }
  await login();
  assert.equal(original(await open()).observacion, "");
});

test("Ensayo · fallo al copiar conserva el archivo original y permite reintentar", async () => {
  const trial = await open();
  answer(trial);
  const copy = File.prototype.copy;
  File.prototype.copy = () => { throw Error("Sin espacio"); };
  try {
    assert.throws(() => trial.storePhoto(original(trial), source));
    assert.deepEqual(files.get(source), image);
    assert.equal(original(trial).fotos, undefined);
  } finally { File.prototype.copy = copy; }
  assert.match(trial.storePhoto(original(trial), source), /^file:\/\/\/documents\//);
  await settle(trial);
});

test("Ensayo · producción no exporta una apertura de prueba ejecutable", () => {
  const path = require.resolve("../../src/services/checklistStorage.service.ts");
  const previous = require.cache[path];
  try {
    global.__DEV__ = false;
    delete require.cache[path];
    assert.equal(require(path).openTrialDraft, undefined);
    assert.equal(require(path).writeTrialForm, undefined);
  } finally {
    global.__DEV__ = true;
    require.cache[path] = previous;
  }
});

test("Ensayo · PNG persistente y retirada explícita sin eliminar los archivos", async () => {
  const png = "file:///cache/ImagePicker/prueba.png";
  files.set(png, Buffer.from([137,80,78,71,13,10,26,10,0,0,0,0,73,69,78,68,174,66,96,130]));
  const trial = await open();
  answer(trial);
  const uri = trial.storePhoto(original(trial), png);
  trial.send({ type: "photos", original: original(trial), id, values: [uri] });
  await settle(trial);
  const restored = await open();
  assert.deepEqual(original(restored).fotos, [uri]);
  restored.send({ type: "photos", original: original(restored), id, values: [] });
  await settle(restored);
  assert.deepEqual(original(await open()).fotos, []);
  assert.ok(files.has(png) && files.has(uri));
});

const { warning, formatEntry, fuelLevels } = require("../../src/dev/trialFields.ts");

for (const key of ["fecha", "gases", "vence1", "vence2", "municipal", "interna", "hora"]) {
  test("Entrada numérica · escritura, pegado, corrección y borrado de " + key, () => {
    const time = key === "hora";
    const digits = time ? "0905" : "29022028";
    const expected = time ? "09:05" : "29-02-2028";
    let value = "";
    for (const digit of digits) value = formatEntry(key, value, value + digit);
    assert.equal(value, expected);
    assert.equal(formatEntry(key, "", digits), expected);
    assert.equal(formatEntry(key, "", expected), expected);
    assert.equal(warning(key, value), undefined);
    const partial = formatEntry(key, value, value.slice(0, 1) + value.slice(2));
    assert.equal(partial, time ? "0:05" : "2-02-2028");
    assert.ok(warning(key, partial));
    assert.equal(formatEntry(key, partial, expected), expected);
    for (let n = 0; n < digits.length; n++) value = formatEntry(key, value, value.slice(0, -1));
    assert.equal(value, "");
    for (const invalid of time ? ["2400", "0160", "12345"] : ["29022027", "31042028", "010120280"]) {
      assert.ok(warning(key, formatEntry(key, "", invalid)));
    }
    assert.equal(formatEntry("licencia", "", "001234"), "001234");
  });
}

test("Combustible · escala experimental, lectura anterior independiente y opción sin indicar", async () => {
  const trial = await open();
  assert.deepEqual(fuelLevels, ["E", "1/4", "1/2", "3/4", "F"]);
  trial.setField("combustible", "1/2");
  await settle(trial);
  assert.equal((await open()).fields.nivelCombustible, undefined);
  for (const level of [...fuelLevels, ""]) {
    trial.setField("nivelCombustible", level);
    await settle(trial);
    const restored = await open();
    assert.equal(restored.fields.combustible, "1/2");
    assert.equal(restored.fields.nivelCombustible, level || undefined);
  }
  assert.throws(() => trial.setField("nivelCombustible", "50%"));
  assert.equal((await open("2")).fields.nivelCombustible, undefined);
});

test("Combustible · conserva texto libre anterior y limpia el nivel al reiniciar", async () => {
  const trial = await open();
  trial.setField("combustible", "  cerca de F  ");
  trial.setField("nivelCombustible", "E");
  await settle(trial);
  const restored = await open();
  assert.equal(restored.fields.combustible, "  cerca de F  ");
  assert.equal(restored.fields.nivelCombustible, "E");
  restored.send({ type: "review" });
  resetReviewed(restored);
  await settle(restored);
  assert.equal((await open()).fields.nivelCombustible, undefined);
});

test("Ficha de ensayo · no restaura campos trasladados entre vehículos aunque el control local coincida", async () => {
  const first = await open();
  first.setField("observaciones", "de la primera ficha");
  await settle(first);
  await open("2");
  const data = JSON.parse(await db.getItem(key));
  data.registros[1].formulario = data.registros[0].formulario;
  const payload = JSON.stringify(data.registros);
  let hash = 2166136261;
  for (let i = 0; i < payload.length; i++) hash = Math.imul(hash ^ payload.charCodeAt(i), 16777619);
  data.control = hash >>> 0;
  const raw = JSON.stringify(data);
  await db.setItem(key, raw);
  await assert.rejects(open("2"), /historial/);
  assert.equal(await db.getItem(key), raw);
});

test("Ficha de ensayo · proyecta solo datos de referencia y no reconstruye el pasado al reabrir", async () => {
  const v = { ...vehicles[0], kilometraje: 1000, kilometrajeProximaMantencion: 1600,
    fechaUltimaMantencion: "2025-10-01", revisionTecnica: "2028-02", precisionRevisionTecnica: "mensual",
    documentos: { completos: true, permisoVigenteHasta: "2027-03-31", soapVigenteHasta: "2027-04-01",
      extintores: [{ id: "A", ubicacion: "Cabina", vigenteHasta: "2027-10-31" }, { id: "B", ubicacion: "Pick-up" }] } };
  await db.setItem("vehicles", JSON.stringify([v]));
  const trial = await open();
  assert.equal(trial.reference.lectura, 1000);
  assert.equal(trial.reference.objetivo, 1600);
  assert.equal(trial.reference.ultima, v.fechaUltimaMantencion);
  assert.equal(trial.reference.revision.fechaDocumental, "2028-02-29");
  assert.deepEqual(JSON.parse(JSON.stringify(trial.reference.documentos)), v.documentos);
  assert.equal(trial.identity.vehicle.patente, v.patente);
  assert.equal(trial.fields.kilometraje, undefined);
  assert.equal(trial.fields.fecha, undefined);
  assert.equal(trial.fields.hora, undefined);
  assert.equal(trial.fields.conductor, "pendiente");
  const created = trial.identity.vehicle.capturedAt;
  trial.setField("kilometraje", "001105");
  await settle(trial);
  const raw = await db.getItem(key);
  await db.setItem("vehicles", JSON.stringify([{ ...v, kilometraje: 1150, documentos: undefined }]));
  const resumed = await open();
  assert.equal(resumed.identity.vehicle.capturedAt, created);
  assert.equal(resumed.reference.lectura, 1150);
  assert.equal(resumed.reference.documentos.soapVigenteHasta, undefined);
  assert.equal(resumed.fields.kilometraje, "001105");
  assert.equal(await db.getItem(key), raw);
});

test("Ficha de ensayo · los campos conservan fotos, observaciones y procedencia entre escrituras", async () => {
  const trial = await open();
  answer(trial);
  note(trial, "nota G26");
  const uri = trial.storePhoto(original(trial), source);
  trial.send({ type: "photos", original: original(trial), id, values: [uri] });
  trial.send({ type: "physical", original: original(trial), id, key: "parabrisasQuebrado", value: false });
  await settle(trial);
  const before = await storage.openTrialDraft("1");
  const data = { fecha: "29-02-2028", hora: "00:00", conductor: "otro", nombre: "Prueba", licencia: "001-A",
    municipal: "01-01-2030", interna: "02-02-2030", gases: "03-03-2030", faena1: "A", vence1: "04-04-2030",
    faena2: "B", vence2: "05-05-2030", abolladura: "derecha", rotura: "izquierda", rayon: "puerta",
    combustible: "E", observaciones: "general" };
  for (const [k, value] of Object.entries(data)) trial.setField(k, value);
  await settle(trial);
  const saved = await storage.openTrialDraft("1");
  assert.deepEqual(saved.copia, before.copia);
  assert.ok(Object.isFrozen(saved.formulario.datos));
  assert.deepEqual(saved.formulario.datos, data);
  const resumed = await open();
  note(resumed, "nota corregida");
  resumed.send({ type: "physical", original: original(resumed), id, key: "parabrisasQuebrado", value: true });
  await settle(resumed);
  assert.deepEqual((await open()).fields, data);
  assert.deepEqual((await open("2")).fields, { conductor: "pendiente" });
});

test("Ficha de ensayo · no arrastra la licencia o el vencimiento a otra identidad", async () => {
  const trial = await open();
  trial.setField("conductor", "trabajador");
  trial.setField("licencia", "001");
  trial.setField("conductor", "otro");
  assert.equal(trial.fields.licencia, undefined);
  trial.setField("nombre", "A");
  trial.setField("interna", "02-01-2030");
  trial.setField("nombre", "B");
  trial.setField("faena1", "A");
  trial.setField("vence1", "01-01-2030");
  trial.setField("faena1", "B");
  await settle(trial);
  assert.deepEqual((await open()).fields, { conductor: "otro", nombre: "B", faena1: "B" });
});

test("Ficha de ensayo · distingue texto parcial, fechas civiles, hora y lectura sin inventar datos", () => {
  for (const v of ["29-02-2027","31-04-2030","2027-01-01","0"]) assert.ok(warning("fecha", v));
  for (const v of ["24:00","12:60","12"]) assert.ok(warning("hora", v));
  for (const v of ["","29-02-2028"]) assert.equal(warning("gases", v), undefined);
  assert.equal(warning("hora","00:00"), undefined);
  assert.equal(warning("kilometraje","0"), undefined);
  assert.ok(warning("kilometraje","-1"));
});

test("Ficha de ensayo · rechaza atribución de firmas, sustituciones de ficha y referencias ajenas", async () => {
  const trial = await open();
  const row = await storage.openTrialDraft("1");
  for (const field of ["firma","validador","trabajador","vehiculo","patente","soap","__proto__","nombre","licencia"]) {
    await assert.rejects(storage.writeTrialForm(row, { key: field, value: "ajeno" }));
  }
  await assert.rejects(storage.writeTrialForm(row, { key: "conductor", value: "administrador" }));
  await assert.rejects(storage.writeTrialForm({ ...row }, "reset"));
  assert.deepEqual(trial.fields, { conductor: "pendiente" });
});

test("Ficha de ensayo · concurrencia, sesión anterior y reinicio de una sola revisión", async () => {
  const a = await open(), b = await open();
  a.setField("observaciones","nueva");
  await settle(a);
  b.setField("observaciones","obsoleta");
  await settle(b,"error");
  assert.equal((await open()).fields.observaciones,"nueva");
  await login();
  assert.throws(() => a.setField("observaciones","otra sesión"));
  const active = await open();
  answer(active);
  await settle(active);
  active.send({type:"review"});
  resetReviewed(active);
  await settle(active);
  const clean = await open();
  assert.deepEqual(clean.fields, { conductor: "pendiente" });
  assert.equal(clean.state.answers.size,0);
});

test("Ficha de ensayo · fallo de escritura y reintento sin perder los campos ni duplicar registros", async () => {
  const trial = await open();
  const set = db.setItem;
  db.setItem = async () => { throw Error(); };
  try {
    trial.setField("observaciones","nota");
    await settle(trial,"error");
  } finally { db.setItem = set; }
  assert.equal((await open()).fields.observaciones, undefined);
  await trial.retry();
  await settle(trial);
  assert.equal((await open()).fields.observaciones,"nota");
  assert.equal(JSON.parse(await db.getItem(key)).registros.length,1);
});
