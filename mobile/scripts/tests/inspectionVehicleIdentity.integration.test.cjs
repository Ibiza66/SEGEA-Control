"use strict";
const { test, beforeEach, afterEach, after, mock } = require("node:test");
const path = require("node:path");
const assert = require("node:assert/strict");
const env = require("./setupTestEnvironment.cjs");
const { mockAsyncStorage: storage, failNextWrite, failNextRemove, failOnWrite } =
  require("./mockAsyncStorage.cjs");
const f = require("./inspectionWorkflowFixtures.cjs");
env.installTestEnvironment();
after(() => env.restoreTestEnvironment());
const auth = require("../../src/services/auth.service.ts");
const inspections = require("../../src/services/inspection.service.ts");
const vehicles = require("../../src/services/vehicle.service.ts");
const workflow = require("../../src/services/inspectionWorkflow.service.ts");
const markers = require("../../src/services/inspectionWorkflowStorage.service.ts");
const { loadReportSnapshot } = require("../../src/services/report.service.ts");
const { formatReportDates } = require("../../src/utils/reportPresentation.ts");
const { buildReportHTML } = require("../../src/templates/reportTemplate.ts");
const { formatReportVehicleIdentity: format } = require("../../src/utils/reportVehicleIdentity.ts");
const { createReportLegacyInspections } = require("./reportFixtures.cjs");

const save = (key, data) => storage.setItem(key, JSON.stringify(data));
const markerKey = f.WORKFLOW_STORAGE_KEY;
const original = { patente: "AA-BB-11", marca: "Toyota", modelo: "Hilux" };
const changed = { patente: "CC-DD-22", marca: "Ford", modelo: "Ranger" };
let input, vehicle;
async function session(userId) {
  await save("segea_user_session", { userId });
  return auth.loadSession();
}
beforeEach(async t => {
  vehicle = f.createWorkflowVehicle(original);
  await f.seedWorkflowStorage({ vehicles: [vehicle] });
  const worker = await session("2");
  await vehicles.loadVehicles();
  await inspections.loadInspections();
  input = f.createWorkflowInspection(worker, { id: t.name });
});
afterEach(() => mock.restoreAll());

function check(row, fields = original) {
  assert.deepEqual(row.identidadVehicular, {
    version: 1, vehicleId: row.vehicleId,
    capturedAt: row.evidenciaRevisionTecnica.fechaEvaluacion, ...fields,
  });
  assert.equal(new Date(row.identidadVehicular.capturedAt).toISOString(), row.identidadVehicular.capturedAt);
}
async function edit() {
  await session("1");
  await vehicles.updateVehicle({ ...vehicles.getVehicleById(vehicle.id), ...changed });
  await session("2");
}
async function onlyRecord() {
  const rows = await f.readStoredInspections();
  assert.equal(rows.length, 1);
  return rows[0];
}
async function projection() {
  return (await loadReportSnapshot()).vehicleIdentities[input.id];
}

test("F09.7 · Del envío directo al reporte y HTML tras editar la ficha", async () => {
  const fields = { ...original, marca: "Toyota & <Sur>" };
  await save("vehicles", [{ ...vehicle, ...fields }]);
  const submission = await inspections.prepareInspectionSubmission(input);
  await submission.save();
  const stored = await onlyRecord();
  check(stored, fields);
  await edit();
  await vehicles.loadVehicles();
  const current = vehicles.getVehicleById(vehicle.id);
  for (const [key, value] of Object.entries(changed)) assert.equal(current[key], value);

  const snapshot = await loadReportSnapshot();
  const { generatedAt, inspections: records, vehicleIdentities, tasks, members, scope } = snapshot;
  assert.equal(records.length, 1);
  assert.equal(records[0].estado, "Pendiente");
  assert.equal(vehicleIdentities[input.id].identity.source, "inspection_snapshot");
  const [item] = formatReportDates(generatedAt, records, vehicleIdentities).pendingItems;
  assert.equal(item.inspectionId, input.id);
  assert.equal(item.vehicleLabel, "AA-BB-11 · Toyota & <Sur> Hilux");
  const html = buildReportHTML(snapshot.vehicles, tasks, records, members, scope, vehicleIdentities);
  const cell = html.split("<h2>Inspecciones</h2>")[1].match(/<td>([^<]*)<\/td>/)[1];
  assert.equal(cell, "AA-BB-11 · Toyota &amp; &lt;Sur&gt; Hilux");
  assert.equal(cell.replaceAll("&lt;", "<").replaceAll("&gt;", ">").replaceAll("&amp;", "&"), item.vehicleLabel);
  assert.doesNotMatch(html, /CC-DD-22|Ford|Ranger|Ficha actual/);
  assert.deepEqual(await onlyRecord(), stored);
});

test("La preparación usa almacenamiento actualizado, descarta datos inyectados y protege copias", async () => {
  await save("vehicles", [{ ...vehicle, ...changed }]);
  input.identidadVehicular = { ...original, vehicleId: "otro" };
  const prepared = await inspections.prepareInspectionSubmission(input);
  check(prepared.inspection, changed);
  prepared.inspection.identidadVehicular.marca = "Alteración";
  await prepared.save();
  await inspections.loadInspections();
  const copy = inspections.getInspectionById(input.id);
  check(copy, changed);
  copy.identidadVehicular.modelo = "Alteración";
  assert.equal(prepared.matches(copy), false);
  check(inspections.getInspectionById(input.id), changed);
  check(await onlyRecord(), changed);
});

for (const [name, overrides, expected] of [
  ["Parcial", { patente: " ", marca: " Toyota ", modelo: 5 }, { marca: "Toyota" }],
  ["Sin descriptores", { patente: null, marca: "", modelo: undefined }, {}],
]) {
  test(name, async () => {
    await save("vehicles", [{ ...vehicle, ...overrides }]);
    await inspections.addInspection(input);
    check(await onlyRecord(), expected);
    await edit();
    const row = await projection();
    if (expected.marca) {
      assert.equal(row.identity.source, "inspection_snapshot");
      assert.equal(format(row), "Toyota · Ref. " + input.vehicleId);
    } else assert.equal(row.status, "inconsistent");
  });
}

test("Ceros iniciales no se confunden con otra referencia", async () => {
  input.vehicleId = "009";
  await save("vehicles", [{ ...vehicle, ...changed, id: "9" }, { ...vehicle, id: "009" }]);
  await inspections.addInspection(input);
  check(await onlyRecord());
  assert.equal((await projection()).vehicleId, "009");
});
test("Una referencia inexistente conserva el rechazo operacional", async () => {
  await save("vehicles", []);
  await assert.rejects(inspections.addInspection(input), /no encontrado/);
  assert.deepEqual(await f.readStoredInspections(), []);
});
for (const mode of ["duplicada", "numérica"]) {
  test(`Referencia ${mode} sin atribución arbitraria ni reconstrucción posterior`, async () => {
    input.vehicleId = "9";
    await save("vehicles", mode === "duplicada"
      ? [{ ...vehicle, id: "9" }, { ...vehicle, id: "9", ...changed }]
      : [{ ...vehicle, id: 9 }]);
    await inspections.addInspection(input);
    check(await onlyRecord(), {});
    await save("vehicles", [{ ...vehicle, id: "9" }]);
    assert.equal((await projection()).status, "inconsistent");
  });
}
for (const estado of ["Aprobada", "Rechazada"]) {
  test(`${estado} conserva identidad y F05, rechaza eliminación o sustitución`, async () => {
    input.checklist = f.createWorkflowChecklist({ brakeFailure: false });
    await inspections.addInspection(input);
    const row = await onlyRecord();
    await edit();
    await session("3");
    const review = { ...row, estado, motivoRechazo: "Prueba", observacionesRevision: "Revisada" };
    for (const identidadVehicular of [undefined, { ...row.identidadVehicular, ...changed }]) {
      await assert.rejects(inspections.updateInspection({ ...review, identidadVehicular }), /datos originales/);
    }
    await inspections.updateInspection(review);
    const stored = await onlyRecord();
    assert.equal(stored.estado, estado);
    assert.deepEqual(stored.identidadVehicular, row.identidadVehicular);
    assert.deepEqual(stored.evidenciaRevisionTecnica, row.evidenciaRevisionTecnica);
  });
}
test("Reintentos directos concurrentes después de fallo y edición", async () => {
  failNextWrite("inspections");
  await assert.rejects(inspections.addInspection(input));
  await edit();
  const results = await Promise.allSettled([inspections.addInspection(input), inspections.addInspection(input)]);
  assert.equal(results.filter(r => r.status === "fulfilled").length, 1);
  check(await onlyRecord());
});
test("Reintento del primer marcador tras fallo conserva la preparación privada", async () => {
  failNextWrite(markerKey);
  await assert.rejects(workflow.prepareInspectionWorkflow(input));
  await edit();
  await workflow.prepareInspectionWorkflow(input);
  check((await f.readStoredWorkflow()).inspection);
});
for (const [stage, interrupt] of [
  ["inspección", () => failNextWrite("inspections")],
  ["confirmación posterior a la inspección", () => failOnWrite(markerKey, 2)],
  ["kilometraje", () => failNextWrite("vehicles")],
  ["preventiva", () => failNextWrite("tasks")],
  ["correctiva", () => failOnWrite("tasks", 2)],
  ["eliminación del marcador", () => failNextRemove(markerKey)],
]) {
  test(`Recuperar tras fallo de ${stage} y edición administrativa`, async () => {
    input.identidadVehicular = { ...changed };
    const prepared = await workflow.prepareInspectionWorkflow(input);
    check(prepared.inspection);
    const expected = structuredClone(prepared.inspection);
    prepared.inspection.identidadVehicular.patente = "Mutada";
    interrupt();
    await assert.rejects(workflow.executeInspectionWorkflow(input.id), /simulado/);
    assert.deepEqual((await f.readStoredWorkflow()).inspection, expected);
    await edit();
    await inspections.loadInspections();
    await workflow.recoverInspectionWorkflow();
    const row = await onlyRecord();
    assert.deepEqual(row.identidadVehicular, expected.identidadVehicular);
    assert.deepEqual(row.evidenciaRevisionTecnica, expected.evidenciaRevisionTecnica);
    assert.equal(await f.readStoredWorkflow(), null);
  });
}
test("Rechaza fabricación y sustitución desde el escritor de avances", async () => {
  await assert.rejects(markers.writePendingInspectionWorkflow(f.createPendingWorkflow(input)), /No existe/);
  const marker = await workflow.prepareInspectionWorkflow(input);
  marker.inspection.identidadVehicular.marca = "Manipulada";
  await assert.rejects(markers.writePendingInspectionWorkflow(marker), /modificar los datos/);
  check((await f.readStoredWorkflow()).inspection);
});

test("D5 tras cambiar de sesión solo añade un diagnóstico fijo al último avance", async () => {
  await workflow.prepareInspectionWorkflow(input);
  const write = storage.setItem.bind(storage);
  let confirmed;
  mock.method(storage, "setItem", async (key, value) => {
    await write(key, value);
    if (key === "vehicles" && !confirmed) {
      confirmed = await f.readStoredWorkflow();
      await session("3");
      throw new Error("CENTINELA DE OTRA SESIÓN");
    }
  });
  await assert.rejects(workflow.executeInspectionWorkflow(input.id), /sesión cambió/);
  assert.equal(confirmed.etapa, "inspeccion_guardada");
  assert.deepEqual(await f.readStoredWorkflow(), {
    ...confirmed, ultimoError: "Ejecución interrumpida. Se conserva la última etapa confirmada.",
  });
  await assert.rejects(workflow.getPendingInspectionWorkflow(), /permisos/);
});

for (const scenario of ["ausente", "otra operación", "avance posterior", "otro diagnóstico"]) {
  test(`D5 descarta el diagnóstico obsoleto ante un cambio de marcador (${scenario})`, async () => {
    await workflow.prepareInspectionWorkflow(input);
    const write = storage.setItem.bind(storage);
    let expected;
    mock.method(storage, "setItem", async (key, value) => {
      await write(key, value);
      if (key !== "inspections") return;
      expected = await f.readStoredWorkflow();
      if (scenario === "ausente") {
        await storage.removeItem(markerKey);
        expected = null;
      } else {
        if (scenario === "otra operación") expected.inspection.id = "otra";
        if (scenario === "avance posterior") expected.intentos++;
        if (scenario === "otro diagnóstico") expected.ultimoError = "Diagnóstico posterior";
        await write(markerKey, JSON.stringify(expected));
      }
      await session("3");
    });
    await assert.rejects(workflow.executeInspectionWorkflow(input.id), /sesión cambió/);
    assert.deepEqual(await f.readStoredWorkflow(), expected);
  });
}

test("D5 un consumidor ajeno no puede escribir, avanzar ni eliminar con un verificador falso", async () => {
  const original = await workflow.prepareInspectionWorkflow(input);
  await session("3");
  const bypass = () => {};
  for (const patch of [
    { ultimoError: "Inyectado" }, { etapa: "inspeccion_guardada" },
    { etapa: "correctiva_sincronizada" }, { iniciadoPorId: "3" }, { intentos: 1 },
  ]) {
    await assert.rejects(markers.writePendingInspectionWorkflow(
      { ...original, ...patch }, bypass, original
    ), /permisos/);
  }
  await assert.rejects(markers.removePendingInspectionWorkflow(input.id, bypass), /permisos/);
  assert.deepEqual(await f.readStoredWorkflow(), original);
});

test("D5 el diagnóstico ligado al intento ignora argumentos y no puede repetirse", async () => {
  const marker = await workflow.prepareInspectionWorkflow(input);
  const confirmed = { ...marker, intentos: 1 };
  const diagnose = await markers.writePendingInspectionWorkflow(confirmed, () => {}, marker);
  const expected = structuredClone(confirmed);
  confirmed.inspection.identidadVehicular.marca = "Otra";
  confirmed.inspection.evidenciaRevisionTecnica.estado = "Alterada";
  confirmed.inspection.id = "otro";
  confirmed.inspection.trabajadorId = "3";
  confirmed.iniciadoPorId = "3";
  confirmed.etapa = "correctiva_sincronizada";
  await session("3");
  await diagnose(confirmed);
  const stored = await f.readStoredWorkflow();
  assert.ok(stored.ultimoError);
  delete stored.ultimoError;
  assert.deepEqual(stored, expected);
  await save(markerKey, expected);
  await diagnose();
  assert.deepEqual(await f.readStoredWorkflow(), expected);
});

test("Ni el propietario puede inyectar ultimoError ni reemplazar el marcador inicial", async () => {
  const marker = await workflow.prepareInspectionWorkflow(input);
  await assert.rejects(markers.writePendingInspectionWorkflow(
    { ...marker, ultimoError: "Falso" }, () => {}, marker
  ));
  await assert.rejects(inspections.persistInitialWorkflow({ ...input, id: "otra-operación" }), /pendiente/);
  assert.deepEqual(await f.readStoredWorkflow(), marker);
});
test("Marcador incompatible queda intacto sin insertar", async () => {
  const marker = await workflow.prepareInspectionWorkflow(input);
  marker.inspection.identidadVehicular.vehicleId = "otro";
  await save(markerKey, marker);
  await assert.rejects(workflow.recoverInspectionWorkflow(), /incompatible/);
  assert.deepEqual(await f.readStoredWorkflow(), marker);
  assert.deepEqual(await f.readStoredInspections(), []);
});
test("Marcador anterior sin identidad mantiene la ausencia tras editar el vehículo", async () => {
  const marker = await workflow.prepareInspectionWorkflow(input);
  delete marker.inspection.identidadVehicular;
  await save(markerKey, marker);
  await edit();
  await workflow.recoverInspectionWorkflow();
  assert.equal((await onlyRecord()).identidadVehicular, undefined);
  assert.equal((await projection()).identity.source, "current_vehicle");
});
test("Reinicio simulado con módulos nuevos recupera la identidad durable sin recapturar", async () => {
  const marker = await workflow.prepareInspectionWorkflow(input);
  await edit();
  const root = path.dirname(path.dirname(require.resolve("../../src/services/auth.service.ts"))) + path.sep;
  const modules = Object.entries(require.cache).filter(([file]) => file.startsWith(root));
  try {
    for (const [file] of modules) delete require.cache[file];
    const freshAuth = require("../../src/services/auth.service.ts");
    const freshWorkflow = require("../../src/services/inspectionWorkflow.service.ts");
    assert.notEqual(freshWorkflow, workflow);
    assert.equal(freshAuth.getCurrentUser(), null);
    await freshAuth.loadSession();
    await freshWorkflow.recoverInspectionWorkflow();
    assert.deepEqual((await onlyRecord()).identidadVehicular, marker.inspection.identidadVehicular);
    assert.equal(await f.readStoredWorkflow(), null);
  } finally {
    for (const [file, previous] of modules) require.cache[file] = previous;
  }
});
test("Interrupción de sesión durante la lectura del marcador conserva el original", async () => {
  const marker = await workflow.prepareInspectionWorkflow(input);
  const read = storage.getItem.bind(storage);
  const spy = mock.method(storage, "getItem", async key => {
    const value = await read(key);
    if (key === markerKey) await session("2");
    return value;
  });
  await assert.rejects(workflow.recoverInspectionWorkflow(), /sesión cambió/);
  spy.mock.restore();
  assert.deepEqual(await f.readStoredWorkflow(), marker);
  await workflow.recoverInspectionWorkflow();
  check(await onlyRecord());
});

test("Dos inspecciones del mismo vehículo conservan fichas distintas sin inventario disponible", async () => {
  input.id = "__proto__";
  await inspections.addInspection(input);
  await edit();
  await inspections.addInspection({ ...input, id: "constructor" });
  await save("vehicles", []);
  const spy = mock.method(storage, "getItem");
  const report = await loadReportSnapshot();
  const rows = report.vehicleIdentities;
  assert.equal(Object.getPrototypeOf(rows), null);
  assert.equal(format(rows.__proto__), "AA-BB-11 · Toyota Hilux");
  assert.equal(format(rows.constructor), "CC-DD-22 · Ford Ranger");
  assert.ok(Object.isFrozen(rows.constructor.identity));
  assert.ok(!spy.mock.calls.some(c => c.arguments[0] === "vehicles"));
  assert.ok(report.inspections.every(row => !("identidadVehicular" in row)));
});
test("Una identidad dañada nunca recurre a la ficha actual ni expone atributos extra", async () => {
  await inspections.addInspection(input);
  const record = await onlyRecord();
  for (const patch of [null, { version: 2 }, { vehicleId: "otro" }, { capturedAt: "ayer" },
    { nfc: "CENTINELA" }, { patente: 42 }]) {
    const identidadVehicular = patch && { ...record.identidadVehicular, ...patch };
    await save("inspections", [{ ...record, identidadVehicular }]);
    const snapshot = await loadReportSnapshot();
    assert.equal(snapshot.vehicleIdentities[input.id].status, "inconsistent");
    assert.doesNotMatch(JSON.stringify(snapshot), /CENTINELA/);
  }
});
for (const user of ["1", "2", "3", "4"]) {
  test(`Alcance de sesión ${user} con evidencia propia, ajena e histórica migrada`, async () => {
    await inspections.addInspection(input);
    const record = await onlyRecord();
    const foreign = { ...record, id: "other", trabajadorId: "otro",
      identidadVehicular: { ...record.identidadVehicular, marca: "AJENA" } };
    const [legacy] = createReportLegacyInspections();
    await save("inspections", [record, foreign, legacy]);
    await session(user);
    const snapshot = await loadReportSnapshot();
    const rows = snapshot.vehicleIdentities;
    assert.equal(rows[input.id].identity.source, "inspection_snapshot");
    if (user === "2") assert.doesNotMatch(JSON.stringify(snapshot), /AJENA/);
    else assert.equal(rows.other.identity.marca, "AJENA");
    assert.equal(rows[legacy.id]?.status, ["1", "3"].includes(user) ? "historical_incomplete" : undefined);
    assert.equal(snapshot.vehicles.length, user === "1" ? 1 : 0);
  });
}
