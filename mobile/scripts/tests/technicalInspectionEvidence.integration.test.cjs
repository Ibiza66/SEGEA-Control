const { test, after } = require("node:test");
const assert = require("node:assert/strict");
const environment = require("./setupTestEnvironment.cjs");
const { mockAsyncStorage: storage, failNextRead, failNextWrite } = require("./mockAsyncStorage.cjs");
const fixtures = require("./inspectionWorkflowFixtures.cjs");

environment.installTestEnvironment();
after(() => environment.restoreTestEnvironment());
const auth = require("../../src/services/auth.service.ts");
const vehicles = require("../../src/services/vehicle.service.ts");
const inspections = require("../../src/services/inspection.service.ts");
const workflow = require("../../src/services/inspectionWorkflow.service.ts");
const pending = require("../../src/services/inspectionWorkflowStorage.service.ts");
const { technicalInspectionSummary } = require("../../src/utils/technicalInspectionSummary.ts");

async function session(userId) {
  await storage.setItem("segea_user_session", JSON.stringify({ userId }));
  return auth.loadSession();
}

async function setup(t, revisionTecnica, source) {
  t.mock.timers.enable({ apis: ["Date"], now: new Date(2026, 8, 20, 12) });
  const vehicle = fixtures.createWorkflowVehicle({ revisionTecnica, origenRevisionTecnica: source });
  await fixtures.seedWorkflowStorage({ vehicles: [vehicle] });
  const worker = await session("2");
  await vehicles.loadVehicles();
  await inspections.loadInspections();
  return fixtures.createWorkflowInspection(worker, {
    checklist: fixtures.createWorkflowChecklist({ brakeFailure: false }),
  });
}

async function renew(id) {
  await session("1");
  await vehicles.updateVehicle(vehicles.getVehicleById(id), "2031-12-31");
  await vehicles.loadVehicles();
  await session("2");
}

for (const [date, status] of [
  ["2026-09-21", "Vigente"],
  ["2026-09-20", "Vence hoy"],
  ["2026-09-19", "Vencida"],
  [null, "Sin información"],
  ["2026-04-31", "Fecha inválida"],
  ["2026-09-20T00:00:00.000Z", "Sin información"],
]) {
  test(`Registro permitido sin cambiar respuestas ni resultado: ${date}`, async t => {
    const input = await setup(t, date);
    const original = structuredClone(input);
    const evaluation = inspections.evaluateChecklist(input.checklist);
    await inspections.addInspection(input);
    const [record] = await fixtures.readStoredInspections();
    assert.deepEqual(input, original);
    assert.deepEqual(record.checklist, original.checklist);
    assert.equal(record.resultadoAutomatico, evaluation.resultado);
    assert.equal(record.estado, "Pendiente");
    const evidence = record.evidenciaRevisionTecnica;
    assert.equal(evidence.estado, status);
    assert.equal(evidence.fechaDocumental,
      ["Sin información", "Fecha inválida"].includes(status) ? null : date);
    assert.equal(evidence.fechaEvaluacion, new Date().toISOString());
    assert.equal(evidence.diaEvaluacion, "2026-09-20");
    assert.equal(evidence.versionCalculo, "1.0");
    assert.equal(evidence.procedencia, undefined);
  });
}

test("Reintento tras escritura fallida, cambio de día y renovación conserva el envío", async t => {
  const input = await setup(t, "2026-09-20", "selector");
  input.evidenciaRevisionTecnica = { estado: "Vigente" };
  const submission = await inspections.prepareInspectionSubmission(input);
  const original = structuredClone(submission.inspection);
  assert.equal(original.evidenciaRevisionTecnica.estado, "Vence hoy");
  assert.equal(original.evidenciaRevisionTecnica.procedencia, "selector");
  failNextWrite("inspections");
  await assert.rejects(submission.save(), /simulado/);
  submission.inspection.evidenciaRevisionTecnica.estado = "Vigente";
  input.checklist[0].observacion = "Alterada";
  t.mock.timers.tick(86400000);
  await renew(input.vehicleId);
  await submission.save();
  const [record] = await fixtures.readStoredInspections();
  assert.ok(submission.matches(record));
  assert.deepEqual(record.evidenciaRevisionTecnica, original.evidenciaRevisionTecnica);
  assert.deepEqual(record.checklist, original.checklist);
  await assert.rejects(submission.save(), /identificador/);
  assert.equal((await fixtures.readStoredInspections()).length, 1);
});

test("El coordinador conserva el documento original al recuperar tras renovar", async t => {
  const input = await setup(t, "2026-09-19", "semilla-utc");
  const prepared = await workflow.prepareInspectionWorkflow(input);
  const original = prepared.inspection.evidenciaRevisionTecnica;
  assert.equal(original.estado, "Vencida");
  assert.equal(original.procedencia, "semilla-utc");
  assert.equal(original.fechaEvaluacion, prepared.fechaInicio);
  const changed = structuredClone(prepared);
  changed.inspection.evidenciaRevisionTecnica.estado = "Vigente";
  await assert.rejects(pending.writePendingInspectionWorkflow(changed), /modificar los datos/);
  failNextWrite("inspections");
  await assert.rejects(workflow.executeInspectionWorkflow(input.id));
  await renew(input.vehicleId);
  await workflow.recoverInspectionWorkflow();
  const [record] = await fixtures.readStoredInspections();
  assert.deepEqual(record.evidenciaRevisionTecnica, original);
  assert.equal(await fixtures.readStoredWorkflow(), null);
});

test("Recuperar una operación anterior sin evidencia no reconstruye su vigencia", async t => {
  const input = await setup(t, "2030-01-01");
  // Simular un marcador ya persistido por una versión anterior.
  await storage.setItem(fixtures.WORKFLOW_STORAGE_KEY, JSON.stringify(fixtures.createPendingWorkflow(input)));
  await workflow.recoverInspectionWorkflow();
  const [record] = await fixtures.readStoredInspections();
  assert.equal(record.evidenciaRevisionTecnica, undefined);
  assert.match(technicalInspectionSummary(record.evidenciaRevisionTecnica).message, /histórica/);
});

test("El reintento después de persistir respeta una revisión humana intermedia", async t => {
  const input = await setup(t, "2026-09-20", "selector");
  const prepared = await workflow.prepareInspectionWorkflow(input);
  failNextWrite("vehicles");
  await assert.rejects(workflow.executeInspectionWorkflow(input.id));
  const [stored] = await fixtures.readStoredInspections();
  assert.deepEqual(stored.evidenciaRevisionTecnica, prepared.inspection.evidenciaRevisionTecnica);
  await session("3");
  await inspections.updateInspection({
    ...stored, estado: "Rechazada", motivoRechazo: "Revisión de prueba",
  });
  await renew(input.vehicleId);
  await workflow.recoverInspectionWorkflow();
  const records = await fixtures.readStoredInspections();
  assert.equal(records.length, 1);
  assert.equal(records[0].estado, "Rechazada");
  assert.equal(records[0].estadoRevision, "Revisada");
  assert.deepEqual(records[0].evidenciaRevisionTecnica, stored.evidenciaRevisionTecnica);
});

test("Solo el revisor autorizado puede decidir y no puede sustituir ni eliminar evidencia", async t => {
  const input = await setup(t, "2026-09-19", "selector");
  await inspections.addInspection(input);
  const record = inspections.getInspectionById(input.id);
  const decision = { ...record, estado: "Aprobada" };
  await assert.rejects(inspections.updateInspection(decision));
  await renew(input.vehicleId);
  await session("3");
  for (const replacement of [undefined, { ...record.evidenciaRevisionTecnica, estado: "Vigente" }]) {
    await assert.rejects(inspections.updateInspection({
      ...decision, evidenciaRevisionTecnica: replacement,
    }), /datos originales/);
  }
  await inspections.updateInspection(decision);
  await inspections.loadInspections();
  const reviewed = inspections.getVisibleInspectionById(input.id);
  assert.equal(reviewed.estado, "Aprobada");
  assert.equal(reviewed.estadoRevision, "Revisada");
  assert.deepEqual(reviewed.evidenciaRevisionTecnica, record.evidenciaRevisionTecnica);
  assert.deepEqual(reviewed.checklist, record.checklist);
});

async function failedAttempt(input) {
  failNextWrite("inspections");
  await assert.rejects(inspections.addInspection(input), /simulado/);
  assert.deepEqual(await fixtures.readStoredInspections(), []);
}

for (const change of ["renovación", "día", "zona horaria"]) {
  test(`Reintento directo conserva la captura original ante cambios de ${change}`, async t => {
    const input = await setup(t, "2026-09-20", "selector");
    const original = vehicles.captureTechnicalInspectionEvidence(input.vehicleId);
    await failedAttempt(input);
    if (change === "renovación") await renew(input.vehicleId);
    if (change === "día") t.mock.timers.tick(86400000);
    if (change === "zona horaria") {
      const previous = process.env.TZ;
      t.after(() => {
        if (previous === undefined) delete process.env.TZ;
        else process.env.TZ = previous;
      });
      process.env.TZ = "Pacific/Kiritimati";
      if (new Date().getDate() === 20) process.env.TZ = "Pacific/Pago_Pago";
      assert.notEqual(new Date().getDate(), 20);
    }
    assert.notDeepEqual(vehicles.captureTechnicalInspectionEvidence(input.vehicleId), original);
    await inspections.addInspection(structuredClone(input));
    const [record] = await fixtures.readStoredInspections();
    assert.deepEqual(record.evidenciaRevisionTecnica, original);
  });
}

test("La primera captura usa el vehículo persistido aunque la memoria esté obsoleta", async t => {
  const input = await setup(t, "2030-01-01");
  const [saved] = await fixtures.readStoredVehicles();
  await storage.setItem("vehicles", JSON.stringify([{ ...saved, revisionTecnica: "2020-01-01" }]));
  assert.equal(vehicles.captureTechnicalInspectionEvidence(input.vehicleId).estado, "Vigente");
  await inspections.addInspection(input);
  const [record] = await fixtures.readStoredInspections();
  assert.equal(record.evidenciaRevisionTecnica.estado, "Vencida");
});

test("Ni la evidencia suministrada ni la copia pública sustituyen la captura privada", async t => {
  const input = await setup(t, null);
  input.evidenciaRevisionTecnica = { estado: "Vigente" };
  const prepared = await inspections.prepareInspectionSubmission(input);
  prepared.inspection.evidenciaRevisionTecnica.estado = "Vencida";
  await inspections.addInspection(prepared.inspection);
  const [record] = await fixtures.readStoredInspections();
  assert.equal(record.evidenciaRevisionTecnica.estado, "Sin información");
});

for (const [event, change] of [
  ["cambio de usuario", () => session("1")],
  ["cierre de sesión", () => auth.logout()],
  ["reingreso de la misma cuenta", async () => { await auth.logout(); await session("2"); }],
]) {
  test(`Interrumpir por ${event} durante la recarga vehicular`, async t => {
    const input = await setup(t, null);
    const read = storage.getItem.bind(storage);
    const mock = t.mock.method(storage, "getItem", async key => {
      const data = await read(key);
      if (key === "vehicles") await change();
      return data;
    });
    await assert.rejects(inspections.addInspection(input), /sesión cambió/);
    assert.deepEqual(await fixtures.readStoredInspections(), []);
    mock.mock.restore();
    await session("2");
    await inspections.addInspection(input);
  });
}

test("Un identificador reservado no acepta otras respuestas ni otro flujo", async t => {
  const input = await setup(t, null);
  await failedAttempt(input);
  const altered = structuredClone(input);
  altered.checklist[0].observacion = "Cambio";
  await assert.rejects(inspections.addInspection(altered), /identificador/);
  await assert.rejects(workflow.prepareInspectionWorkflow(input), /identificador/);
  await inspections.addInspection(input);
  await assert.rejects(inspections.addInspection(altered), /identificador/);
  const [record] = await fixtures.readStoredInspections();
  assert.deepEqual(record.checklist, input.checklist);
});

test("Fallo de escritura seguido de reintento sin segunda lectura del vehículo", async t => {
  const input = await setup(t, null);
  await failedAttempt(input);
  failNextRead("vehicles");
  await inspections.addInspection(input);
  await assert.rejects(storage.getItem("vehicles"), /simulado/);
  assert.equal((await fixtures.readStoredInspections()).length, 1);
});

test("Envíos concurrentes comparten una lectura y solo confirman una inspección", async t => {
  const input = await setup(t, null);
  const read = t.mock.method(storage, "getItem");
  const results = await Promise.allSettled([
    inspections.addInspection(input), inspections.addInspection(structuredClone(input)),
  ]);
  assert.equal(results.filter(r => r.status === "fulfilled").length, 1);
  assert.match(results.find(r => r.status === "rejected").reason.message, /identificador/);
  assert.equal(read.mock.calls.filter(c => c.arguments[0] === "vehicles").length, 1);
  assert.equal((await fixtures.readStoredInspections()).length, 1);
});

test("Otro trabajador no puede guardar ni reclamar una preparación", async t => {
  const input = await setup(t, null);
  const prepared = await inspections.prepareInspectionSubmission(input);
  const other = { ...auth.getCurrentUser(), id: "otro" };
  const user = t.mock.method(auth, "getCurrentUser", () => other);
  await assert.rejects(prepared.save(), /otro trabajador/);
  await assert.rejects(inspections.addInspection({ ...input, trabajadorId: other.id }), /identificador/);
  assert.deepEqual(await fixtures.readStoredInspections(), []);
  user.mock.restore();
  await prepared.save();
});

test("Un fallo de lectura no acepta la memoria ni reserva una captura inexistente", async t => {
  const input = await setup(t, null);
  failNextRead("vehicles");
  await assert.rejects(inspections.prepareInspectionSubmission(input), /simulado/);
  await renew(input.vehicleId);
  await inspections.addInspection(input);
  const [record] = await fixtures.readStoredInspections();
  assert.equal(record.evidenciaRevisionTecnica.fechaDocumental, "2031-12-31");
});

test("El fallo inicial del marcador tampoco permite sustituir la evidencia", async t => {
  const input = await setup(t, "2020-01-01");
  failNextWrite("pending_inspection_workflow_v1");
  await assert.rejects(workflow.prepareInspectionWorkflow(input), /simulado/);
  await renew(input.vehicleId);
  const marker = await workflow.prepareInspectionWorkflow(input);
  assert.equal(marker.inspection.evidenciaRevisionTecnica.estado, "Vencida");
});

for (const success of [true, false]) {
  test(`Captura en cola durante renovación administrativa ${success ? "confirmada" : "fallida"}`, async t => {
    const input = await setup(t, "2020-01-01");
    await session("1");
    const started = Promise.withResolvers();
    const proceed = Promise.withResolvers();
    const write = storage.setItem.bind(storage);
    t.mock.method(storage, "setItem", async (key, value) => {
      if (key === "vehicles") {
        started.resolve();
        await proceed.promise;
        if (!success) throw new Error("Renovación fallida");
      }
      return write(key, value);
    });
    const renewal = vehicles.updateVehicle(vehicles.getVehicleById(input.vehicleId), "2031-12-31");
    await started.promise;
    await session("2");
    const registration = inspections.addInspection(input);
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual(await fixtures.readStoredInspections(), []);
    proceed.resolve();
    if (success) await renewal;
    else await assert.rejects(renewal, /Renovación fallida/);
    await registration;
    const [record] = await fixtures.readStoredInspections();
    assert.equal(record.evidenciaRevisionTecnica.fechaDocumental, success ? "2031-12-31" : "2020-01-01");
  });
}

test("Una baja en almacenamiento impide capturar desde la ficha anterior", async t => {
  const input = await setup(t, "2020-01-01");
  await storage.setItem("vehicles", "[]");
  await assert.rejects(inspections.addInspection(input), /Vehículo no encontrado/);
  assert.deepEqual(await fixtures.readStoredInspections(), []);
});

test("Cambiar la sesión antes de escribir el marcador detiene la preparación", async t => {
  const input = await setup(t, "2020-01-01");
  const read = storage.getItem.bind(storage);
  let loaded = false;
  const mock = t.mock.method(storage, "getItem", async key => {
    const data = await read(key);
    if (key === "vehicles") loaded = true;
    if (loaded && key === "pending_inspection_workflow_v1") await auth.logout();
    return data;
  });
  await assert.rejects(workflow.prepareInspectionWorkflow(input), /sesión cambió/);
  mock.mock.restore();
  assert.equal(await fixtures.readStoredWorkflow(), null);
  await renew(input.vehicleId);
  const marker = await workflow.prepareInspectionWorkflow(input);
  assert.equal(marker.inspection.evidenciaRevisionTecnica.estado, "Vencida");
});

test("El límite de preparaciones no expulsa pendientes y una escritura libera espacio", async t => {
  const input = await setup(t, "2020-01-01");
  const handles = [];
  for (let i = 0; i < 32; i++) {
    handles.push(await inspections.prepareInspectionSubmission({ ...input, id: "limite-" + i }));
  }
  await assert.rejects(inspections.addInspection(input), /demasiadas/);
  await renew(input.vehicleId);
  await handles.shift().save();
  await inspections.addInspection(input);
  for (const handle of handles) await handle.save();
  const records = await fixtures.readStoredInspections();
  assert.equal(records.filter(r => r.evidenciaRevisionTecnica.estado === "Vencida").length, 32);
});
