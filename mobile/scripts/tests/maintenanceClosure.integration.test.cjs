const { test, after } = require("node:test");
const assert = require("node:assert/strict");
const Module = require("node:module");
const { Buffer } = require("node:buffer");
const env = require("./setupTestEnvironment.cjs");
const { mockAsyncStorage: storage, failNextWrite, failNextRead, failNextRemove } = require("./mockAsyncStorage.cjs");
const f = require("./inspectionWorkflowFixtures.cjs");
env.installTestEnvironment();
after(() => env.restoreTestEnvironment());

// Simular el directorio persistente por separado de la caché del selector.
const files = new Map();
const cache = "file:///cache/picker";
let selection, copyFails, shared;
class Directory {
  constructor(...parts) { this.uri = parts.map(p => p.uri ?? p).join("/"); }
  create() {}
}
class File extends Directory {
  get exists() { return files.has(this.uri); }
  get size() { return files.get(this.uri)?.length; }
  copy(dest) {
    files.set(dest.uri, files.get(this.uri).slice());
    if (copyFails) throw new Error("Copia interrumpida");
  }
  delete() { files.delete(this.uri); }
  open() {
    const data = files.get(this.uri);
    return { offset: 0, readBytes(n) { return data.slice(this.offset, this.offset += n); }, close() {} };
  }
}
const picker = { getDocumentAsync: async () => selection };
const sharing = { isAvailableAsync: async () => true, shareAsync: async () => { shared++; } };
const platform = { OS: "android" };
const legacy = { getContentUriAsync: async uri => "content://" + uri };
const opened = [];
const launcher = { startActivityAsync: async (_, options) => opened.push(options.data) };
const modules = {
  "expo-file-system/legacy": legacy, "react-native": { Platform: platform },
  "expo-intent-launcher": launcher,
  "expo-file-system": { File, Directory, Paths: { document: "file:///documents" } },
  "expo-document-picker": picker, "expo-sharing": sharing,
};
const load = Module._load;
Module._load = function (name, ...args) { return modules[name] ?? load.call(this, name, ...args); };
const docs = require("../../src/services/maintenanceDocument.service.ts");
const service = require("../../src/services/maintenance.service.ts");
const flow = require("../../src/services/maintenanceWorkflow.service.ts");
const auth = require("../../src/services/auth.service.ts");
Module._load = load;

const pdf = Buffer.from("%PDF-1.7\n1 0 obj\nendobj\n%%EOF\n");
const key = "pending_maintenance_workflow_v1";
const read = async name => JSON.parse(await storage.getItem(name));
async function session(userId = "1") {
  await storage.setItem("segea_user_session", JSON.stringify({ userId }));
  await auth.loadSession();
}
async function setup(corrective = false) {
  files.clear();
  shared = 0;
  opened.length = 0;
  platform.OS = "android";
  copyFails = false;
  const vehicle = f.createWorkflowVehicle({ intervaloMantencionKm: 8000 });
  const task = f.createPreventiveTask({ estado: "en_proceso", responsableId: "R", responsableNombre: "Taller",
    ...(corrective && { categoria: "mantencion_correctiva", claveAutomatica: undefined, kilometrajeObjetivo: undefined }) });
  await f.seedWorkflowStorage({ vehicles: [vehicle], tasks: [task] });
  await session();
  const now = new Date().toISOString();
  const user = auth.getCurrentUser();
  return {
    id: "MANT-1", vehicleId: vehicle.id, taskId: task.id, patente: vehicle.patente, marca: vehicle.marca, modelo: vehicle.modelo,
    taller: "Taller", trabajosRealizados: "Intervención", fechaMantencion: now, fechaRegistro: now,
    registradoPorId: user.id, registradoPorNombre: user.nombre + " " + user.apellido,
    responsableId: task.responsableId, responsableNombre: task.responsableNombre,
    kilometrajeMantencion: 100100, documentos: [],
    ...(corrective ? { tipo: "correctiva", fallaDetectada: "Falla" } : {
      tipo: "preventiva", kilometrajeUltimaMantencionAnterior: 90000,
      kilometrajeProximaMantencionAnterior: 100000, kilometrajeProximaMantencion: 112000,
    }),
  };
}
function pick(m, mimeType = "application/pdf", bytes = pdf) {
  files.set(cache, Uint8Array.from(bytes));
  selection = { canceled: false, assets: [{ name: "respaldo." + mimeType.split("/")[1], uri: cache, mimeType, size: bytes.length }] };
  return docs.pickMaintenanceDocument(m.vehicleId, m.id, "certificado");
}
for (const [mime, bytes] of [
  ["application/pdf", pdf],
  ["image/jpeg", [255,216,255,224,0,16,74,70,73,70,0,0,255,217]],
  ["image/png", [137,80,78,71,13,10,26,10,0,0,0,0,73,69,78,68,174,66,96,130]],
]) {
  test(mime + " sobrevive a retirada de caché y recarga del historial", async () => {
    const m = await setup();
    m.documentos.push(await pick(m, mime, bytes));
    files.delete(cache);
    await flow.registerMaintenance(m);
    await service.loadMaintenances();
    const saved = service.getMaintenanceById(m.id);
    assert.equal(docs.certificateStatus(saved), "Certificado adjunto");
    assert.deepEqual(saved, m);
    saved.documentos[0].uri = cache;
    assert.deepEqual(service.getMaintenanceById(m.id), m);
    const [v] = await read("vehicles");
    assert.equal(v.kilometrajeProximaMantencion, 112000);
    assert.equal(v.intervaloMantencionKm, 8000);
    assert.equal((await read("tasks"))[0].estado, "completada");
    assert.equal(await read(key), null);
  });
}
test("Cancelar, archivo vacío, firma, terminación, formato y fallo de copia", async () => {
  const m = await setup();
  selection = { canceled: true };
  assert.equal(await docs.pickMaintenanceDocument(m.vehicleId, m.id, "certificado"), null);
  for (const [mime, data] of [["application/pdf", []], ["image/jpeg", pdf], ["text/plain", pdf],
    ["application/pdf", pdf.slice(0, -6)]]) await assert.rejects(pick(m, mime, data));
  copyFails = true;
  await assert.rejects(pick(m));
  assert.deepEqual([...files.keys()], [cache]);
});
test("Documento ajeno, duplicado o perdido no inicia el cierre", async () => {
  const m = await setup();
  for (const other of [{ id: "MANT-2" }, { vehicleId: "otra" }]) {
    await assert.rejects(flow.registerMaintenance({ ...m, documentos: [await pick({ ...m, ...other })] }));
  }
  const doc = await pick(m);
  await assert.rejects(flow.registerMaintenance({ ...m, documentos: [doc, doc] }));
  files.delete(doc.uri);
  await assert.rejects(flow.registerMaintenance({ ...m, documentos: [doc] }));
  assert.equal(await read(key), null);
  assert.deepEqual(await read("maintenances"), []);
});
test("Certificado pendiente y carga posterior idempotente sin repetir el cierre", async () => {
  const m = await setup();
  const saved = await flow.registerMaintenance(m);
  assert.equal(docs.certificateStatus(saved), "Certificado pendiente");
  const before = await read("vehicles");
  const doc = await pick(m);
  failNextWrite("maintenances");
  await assert.rejects(service.appendCertificate(saved, doc));
  assert.deepEqual(await read("maintenances"), [saved]);
  await service.appendCertificate(saved, doc);
  await service.appendCertificate(saved, doc);
  assert.deepEqual((await read("maintenances"))[0].documentos, [doc]);
  assert.deepEqual(await read("vehicles"), before);
});
test("Correctiva conserva la programación y admite certificado", async () => {
  const m = await setup(true);
  m.documentos.push(await pick(m));
  await flow.registerMaintenance(m);
  const [v] = await read("vehicles");
  assert.equal(v.kilometraje, m.kilometrajeMantencion);
  assert.equal(v.kilometrajeUltimaMantencion, 90000);
  assert.equal(v.kilometrajeProximaMantencion, 100000);
  assert.equal(v.intervaloMantencionKm, 8000);
  assert.equal((await read("tasks")).length, 1);
});
for (const name of [key, "maintenances", "tasks", "vehicles"]) {
  test("Fallo de escritura y reintento sin duplicar en " + name, async () => {
    const m = await setup();
    m.documentos.push(await pick(m));
    failNextWrite(name);
    await assert.rejects(flow.registerMaintenance(m));
    assert.equal((await read("vehicles"))[0].kilometrajeProximaMantencion, 100000);
    if (name === key) await flow.registerMaintenance(m);
    else await flow.recoverPendingMaintenance();
    assert.equal((await read("vehicles"))[0].kilometrajeProximaMantencion, 112000);
    assert.equal((await read("tasks"))[0].historial.length, 1);
    assert.deepEqual(await read("maintenances"), [m]);
  });
}
test("Tres roles sin permisos para seleccionar, consultar, compartir o gestionar", async () => {
  const m = await setup();
  const doc = await pick(m);
  await flow.registerMaintenance({ ...m, documentos: [doc] });
  for (const id of ["2", "3", "4"]) {
    await session(id);
    assert.throws(() => service.getMaintenanceById(m.id));
    await assert.rejects(pick(m));
    await assert.rejects(docs.shareMaintenanceDocument(doc, m.vehicleId, m.id));
    await assert.rejects(flow.getPendingMaintenance());
    await assert.rejects(flow.registerMaintenance(m));
  }
  assert.equal(shared, 0);
});
test("Reingreso durante selección y antes de compartir", async t => {
  const m = await setup();
  const doc = await pick(m);
  await flow.registerMaintenance({ ...m, documentos: [doc] });
  t.mock.method(picker, "getDocumentAsync", async () => { await session(); return selection; });
  t.mock.method(sharing, "isAvailableAsync", async () => { await session(); return true; });
  await assert.rejects(pick(m));
  await assert.rejects(docs.shareMaintenanceDocument(doc, m.vehicleId, m.id));
  assert.equal(shared, 0);
});
test("Cambio de sesión durante la escritura de la tarea conserva el ciclo", async t => {
  const m = await setup();
  const write = storage.setItem.bind(storage);
  t.mock.method(storage, "setItem", async (name, value) => {
    if (name === "tasks") await session();
    return write(name, value);
  });
  await assert.rejects(flow.registerMaintenance(m));
  assert.equal((await read("vehicles"))[0].kilometrajeProximaMantencion, 100000);
  await flow.recoverPendingMaintenance();
  assert.equal((await read("tasks"))[0].historial.length, 1);
});
test("No cerrar otra meta ni referencias ambiguas", async () => {
  const m = await setup();
  for (const name of ["tasks", "vehicles"]) {
    const [row] = await read(name);
    await storage.setItem(name, JSON.stringify([row, row]));
    await assert.rejects(flow.registerMaintenance(m));
    await storage.setItem(name, JSON.stringify([row]));
  }
  const [task] = await read("tasks");
  await storage.setItem("tasks", JSON.stringify([{ ...task, kilometrajeObjetivo: 80000 }]));
  await assert.rejects(flow.registerMaintenance(m));
  assert.deepEqual(await read("maintenances"), []);
});
test("Dos solicitudes concurrentes y reintento contradictorio", async () => {
  const m = await setup();
  await Promise.all([flow.registerMaintenance(m), flow.registerMaintenance(m)]);
  await assert.rejects(flow.registerMaintenance({ ...m, kilometrajeProximaMantencion: 130000 }));
  assert.equal((await read("tasks"))[0].historial.length, 1);
  assert.deepEqual(await read("maintenances"), [m]);
});

test("Fallo de lectura del archivo o del historial y error del selector", async t => {
  const m = await setup();
  failNextRead("maintenances");
  await assert.rejects(flow.registerMaintenance(m));
  assert.equal(await read(key), null);
  t.mock.method(File.prototype, "open", () => { throw new Error("Lectura fallida"); });
  await assert.rejects(pick(m), /Lectura/);
  t.mock.method(picker, "getDocumentAsync", async () => { throw new Error("Selector interrumpido"); });
  await assert.rejects(pick(m), /Selector/);
  assert.deepEqual(await read("maintenances"), []);
});

test("La recuperación rechaza una nueva programación y mantiene su historial", async () => {
  const m = await setup();
  failNextWrite("tasks");
  await assert.rejects(flow.registerMaintenance(m));
  const [vehicle] = await read("vehicles");
  vehicle.kilometrajeProximaMantencion = 103000;
  await storage.setItem("vehicles", JSON.stringify([vehicle]));
  await assert.rejects(flow.recoverPendingMaintenance(), /ciclo/);
  assert.deepEqual(await read("vehicles"), [vehicle]);
  assert.equal((await read("tasks"))[0].estado, "en_proceso");
  assert.deepEqual(await read("maintenances"), [m]);
});

test("Pérdida de un archivo antes de aplicar el ciclo impide confirmarlo", async t => {
  const m = await setup();
  const doc = await pick(m);
  m.documentos.push(doc);
  const write = storage.setItem.bind(storage);
  t.mock.method(storage, "setItem", async (name, value) => {
    if (name === "tasks") files.delete(doc.uri);
    return write(name, value);
  });
  await assert.rejects(flow.registerMaintenance(m));
  assert.equal((await read("vehicles"))[0].kilometrajeProximaMantencion, 100000);
  assert.ok(await read(key));
  const [saved] = await read("maintenances");
  assert.equal(docs.certificateStatus(saved), "Certificado no disponible");
  files.set(doc.uri, files.get(cache));
  await flow.recoverPendingMaintenance();
  assert.equal((await read("tasks"))[0].historial.length, 1);
});

test("Cambio de marcador antes de cerrar la tarea detiene las escrituras", async t => {
  const m = await setup();
  const write = storage.setItem.bind(storage);
  t.mock.method(storage, "setItem", async (name, value) => {
    if (name === "maintenances") await storage.removeItem(key);
    return write(name, value);
  });
  await assert.rejects(flow.registerMaintenance(m));
  assert.equal((await read("tasks"))[0].estado, "en_proceso");
  assert.equal((await read("vehicles"))[0].kilometrajeProximaMantencion, 100000);
});

test("Un error de limpieza no confirma el cierre ni duplica un ciclo ya aplicado", async () => {
  const m = await setup();
  failNextRemove(key);
  await assert.rejects(flow.registerMaintenance(m));
  const vehicle = await read("vehicles");
  assert.ok(await read(key));
  await flow.recoverPendingMaintenance();
  assert.deepEqual(await read("vehicles"), vehicle);
  assert.equal((await read("tasks"))[0].historial.length, 1);
  assert.equal(await read(key), null);
});

test("Una tarea completada sin actualización vehicular ni marcador no confirma el cierre", async () => {
  const m = await setup();
  failNextWrite("vehicles");
  await assert.rejects(flow.registerMaintenance(m));
  await storage.removeItem(key);
  await assert.rejects(flow.registerMaintenance(m), /sin un cierre confirmado/);
  assert.equal((await read("vehicles"))[0].kilometrajeProximaMantencion, 100000);
});

test("Una preventiva sin meta explícita y una correctiva con nuevo ciclo no se registran", async () => {
  const m = await setup();
  await assert.rejects(flow.registerMaintenance({ ...m, kilometrajeProximaMantencion: undefined }));
  const corrective = await setup(true);
  await assert.rejects(flow.registerMaintenance({ ...corrective, kilometrajeProximaMantencion: 125000 }));
  assert.equal(await read(key), null);
  assert.deepEqual(await read("maintenances"), []);
});

async function registered() {
  const m = await setup();
  const doc = await pick(m);
  m.documentos.push(doc);
  await flow.registerMaintenance(m);
  return { m, doc };
}

test("D01 · copia seleccionada sin vínculo persistido", async () => {
  const m = await setup();
  const doc = await pick(m);
  await flow.registerMaintenance(m);
  await assert.rejects(docs.shareMaintenanceDocument(doc, m.vehicleId, m.id));
  assert.equal(shared, 0);
  assert.ok(files.has(doc.uri));
});

test("D01 · sustitución por otra copia del mismo directorio", async () => {
  const { m, doc } = await registered();
  const other = await pick(m);
  await assert.rejects(docs.shareMaintenanceDocument({ ...doc, id: other.id, uri: other.uri }, m.vehicleId, m.id));
  assert.equal(shared, 0);
});

test("D01 · eliminación durante la consulta de disponibilidad", async t => {
  const { m, doc } = await registered();
  t.mock.method(sharing, "isAvailableAsync", async () => {
    await storage.setItem("maintenances", "[]");
    return true;
  });
  await assert.rejects(docs.shareMaintenanceDocument(doc, m.vehicleId, m.id));
  assert.equal(shared, 0);
});

test("D01 · compartir y abrir usan la referencia registrada, independiente del consumidor", async t => {
  const { m, doc } = await registered();
  const initial = await read("maintenances");
  const input = { ...doc };
  const spy = t.mock.method(sharing, "shareAsync", async (uri, options) => {
    assert.equal(uri, doc.uri);
    assert.equal(options.mimeType, "application/pdf");
  });
  const result = docs.shareMaintenanceDocument(input, m.vehicleId, m.id);
  input.uri = cache;
  await result;
  await docs.openMaintenancePdf(doc, m.vehicleId, m.id);
  assert.deepEqual(opened, ["content://" + doc.uri]);
  platform.OS = "ios";
  await docs.openMaintenancePdf(doc, m.vehicleId, m.id);
  assert.equal(spy.mock.callCount(), 2);
  assert.deepEqual(await read("maintenances"), initial);
});

test("D01 · foto incorporada posteriormente, vista previa y compartición tras recarga", async () => {
  const m = await setup();
  const saved = await flow.registerMaintenance(m);
  const photo = await pick(m, "image/jpeg", [255,216,255,224,0,16,74,70,73,70,0,0,255,217]);
  await service.appendCertificate(saved, photo);
  files.delete(cache);
  await service.loadMaintenances();
  const resolved = await docs.resolveMaintenanceDocument(m.id, photo.id);
  assert.deepEqual(resolved.document, photo);
  assert.ok(Object.isFrozen(resolved.document));
  await docs.shareMaintenanceDocument(photo, m.vehicleId, m.id);
  await assert.rejects(docs.openMaintenancePdf(photo, m.vehicleId, m.id));
  assert.equal(shared, 1);
  assert.equal(opened.length, 0);
  assert.deepEqual(await read("maintenances"), [{ ...saved, documentos: [photo] }]);
});

test("D01 · rechazar metadatos, ruta, tamaño o referencias manipuladas", async () => {
  const { m, doc } = await registered();
  for (const change of [{ uri: cache }, { tipo: "factura" }, { nombre: "otro.pdf" },
    { mimeType: "image/png" }, { tamanoBytes: doc.tamanoBytes + 1 }, { fechaCarga: "2000-01-01" },
    { cargadoPorId: "2" }, { id: "../otra" }]) {
    await assert.rejects(docs.shareMaintenanceDocument({ ...doc, ...change }, m.vehicleId, m.id));
  }
  await assert.rejects(docs.shareMaintenanceDocument(doc, "otro", m.id));
  await assert.rejects(docs.openMaintenancePdf(doc, m.vehicleId, "otra"));
  assert.equal(shared + opened.length, 0);
});

test("D01 · duplicados, alias y vehículo ausente o incompatible impiden incluso la vista previa", async () => {
  const { m, doc } = await registered();
  const [v] = await read("vehicles");
  const reject = async () => {
    await assert.rejects(docs.resolveMaintenanceDocument(m.id, doc.id));
    await assert.rejects(docs.shareMaintenanceDocument(doc, m.vehicleId, m.id));
    await assert.rejects(docs.openMaintenancePdf(doc, m.vehicleId, m.id));
  };
  for (const rows of [[m, m], [m, { ...m, id: " " + m.id }], [{ ...m, documentos: [doc, doc] }],
    [m, { ...m, id: "otra", documentos: [{ ...doc, id: "otro" }] }],
    [{ ...m, vehicleId: "otro" }], [{ ...m, documentos: [{ ...doc, uri: cache }] }],
    [{ ...m, documentos: [{ ...doc, fechaCarga: "inválida" }] }]]) {
    await storage.setItem("maintenances", JSON.stringify(rows));
    await reject();
  }
  await storage.setItem("maintenances", JSON.stringify([m]));
  for (const fleet of [[], [v, v], [v, { ...v, id: v.id + " " }]]) {
    await storage.setItem("vehicles", JSON.stringify(fleet));
    await reject();
  }
  assert.equal(shared + opened.length, 0);
});

for (const change of ["sustitución", "eliminación", "otro usuario", "reingreso", "archivo perdido"]) {
  test("D01 · " + change + " durante la conversión de URI en Android", async t => {
    const { m, doc } = await registered();
    const other = await pick(m);
    t.mock.method(legacy, "getContentUriAsync", async uri => {
      if (change === "sustitución") await storage.setItem("maintenances", JSON.stringify([{ ...m, documentos: [other] }]));
      if (change === "eliminación") await storage.setItem("maintenances", "[]");
      if (change === "otro usuario") await session("2");
      if (change === "reingreso") await session();
      if (change === "archivo perdido") files.delete(uri);
      return "content://" + uri;
    });
    await assert.rejects(docs.openMaintenancePdf(doc, m.vehicleId, m.id));
    assert.equal(opened.length, 0);
  });
}

test("D01 · sustitución durante disponibilidad con el mismo archivo y distinto tipo", async t => {
  const { m, doc } = await registered();
  t.mock.method(sharing, "isAvailableAsync", async () => {
    await storage.setItem("maintenances", JSON.stringify([{ ...m, documentos: [{ ...doc, tipo: "otro" }] }]));
    return true;
  });
  await assert.rejects(docs.shareMaintenanceDocument(doc, m.vehicleId, m.id));
  assert.equal(shared, 0);
});

test("D01 · una intervención sustituida con los mismos identificadores no autoriza compartir", async t => {
  const { m, doc } = await registered();
  t.mock.method(sharing, "isAvailableAsync", async () => {
    await storage.setItem("maintenances", JSON.stringify([{ ...m, taskId: "otra-tarea" }]));
    return true;
  });
  await assert.rejects(docs.shareMaintenanceDocument(doc, m.vehicleId, m.id));
  assert.equal(shared, 0);
});

test("D01 · cambio posterior a la entrega descarta confirmación sin repetirla", async t => {
  const { m, doc } = await registered();
  t.mock.method(sharing, "shareAsync", async () => {
    shared++;
    await storage.setItem("maintenances", "[]");
  });
  await assert.rejects(docs.shareMaintenanceDocument(doc, m.vehicleId, m.id));
  assert.equal(shared, 1);
});

test("D01 · recuperar un cierre conserva el acceso autorizado al original", async () => {
  const m = await setup();
  const doc = await pick(m);
  failNextWrite("tasks");
  await assert.rejects(flow.registerMaintenance({ ...m, documentos: [doc] }));
  await flow.recoverPendingMaintenance();
  failNextRead("maintenances");
  await assert.rejects(docs.shareMaintenanceDocument(doc, m.vehicleId, m.id));
  await docs.shareMaintenanceDocument(doc, m.vehicleId, m.id);
  assert.equal(shared, 1);
  for (const id of ["2", "3", "4"]) {
    await session(id);
    await assert.rejects(docs.resolveMaintenanceDocument(m.id, doc.id));
    await assert.rejects(docs.openMaintenancePdf(doc, m.vehicleId, m.id));
  }
  assert.equal(opened.length, 0);
});
