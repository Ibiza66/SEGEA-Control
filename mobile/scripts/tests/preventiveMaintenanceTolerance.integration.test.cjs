const { test, after } = require("node:test");
const assert = require("node:assert/strict");
const env = require("./setupTestEnvironment.cjs");
const { mockAsyncStorage: storage, failNextWrite } = require("./mockAsyncStorage.cjs");
const f = require("./inspectionWorkflowFixtures.cjs");
env.installTestEnvironment();
after(() => env.restoreTestEnvironment());
const auth = require("../../src/services/auth.service.ts");
const inspections = require("../../src/services/inspection.service.ts");
const workflow = require("../../src/services/inspectionWorkflow.service.ts");
const { toleranceExcess } = require("../../src/services/maintenanceTolerance.ts");

async function session(userId = "2") {
  await storage.setItem("segea_user_session", JSON.stringify({ userId }));
  await auth.loadSession();
}

async function setup(extra = 1) {
  const vehicle = f.createWorkflowVehicle();
  await f.seedWorkflowStorage({ vehicles: [vehicle], inspections: [], tasks: [] });
  await session();
  const objetivo = vehicle.kilometrajeProximaMantencion;
  const kilometraje = objetivo + extra;
  const inspection = f.createWorkflowInspection(auth.getCurrentUser(), {
    id: "TOL-" + extra, kilometrajeActual: kilometraje,
    checklist: f.createWorkflowChecklist({ brakeFailure: false }),
  });
  const input = { vehicleId: vehicle.id, kilometraje, objetivo, estadoGeneral: "Favorable" };
  return { vehicle, inspection, input };
}

for (const extra of [0, 1, 499, 500, 501]) {
  test("Exceso de " + extra + " km", async () => {
    const { inspection, input } = await setup(extra);
    const applies = extra > 0 && extra <= 500;
    assert.equal(toleranceExcess(input.kilometraje, input.objetivo), applies ? extra : null);
    if (applies) await assert.rejects(inspections.addInspection(inspection), /tolerancia/);
    await inspections.addInspection(inspection, applies ? input : undefined);
    const [stored] = await f.readStoredInspections();
    assert.deepEqual(stored.evidenciaTolerancia, applies ? {
      ...input, exceso: extra, aceite: "Bueno", refrigerante: "Bueno", resultado: "Favorable",
    } : undefined);
    assert.equal(stored.estado, "Pendiente");
    assert.equal(stored.checklist.length, 13);
    assert.ok(stored.evidenciaRevisionTecnica && stored.identidadVehicular);
  });
}

for (const [condicion, estadoGeneral, resultado] of [
  ["Malo", "Favorable", "Desfavorable"],
  ["Con observaciones", "Favorable", "No verificado"],
  ["No aplica", "Favorable", "No verificado"],
  ["Bueno", "No verificado", "No verificado"],
  ["Bueno", "Desfavorable", "Desfavorable"],
]) {
  test(condicion + " con estado general " + estadoGeneral, async () => {
    const { inspection, input } = await setup();
    Object.assign(inspection.checklist.find(i => i.itemId === "nivel_refrigerante"), {
      condicion, cumple: condicion === "Bueno" ? true : condicion === "Malo" ? false : null,
      observacion: "Registro original", motivoNoAplica: "Justificación",
    });
    inspection.evidenciaTolerancia = { resultado: "Favorable", exceso: 0 };
    await inspections.addInspection(inspection, { ...input, estadoGeneral });
    const [stored] = await f.readStoredInspections();
    assert.equal(stored.evidenciaTolerancia.resultado, resultado);
    assert.equal(stored.evidenciaTolerancia.refrigerante, condicion);
    assert.deepEqual(stored.checklist, inspection.checklist);
  });
}

test("Datos incompletos, tipo, vehículo, lectura y objetivo incompatibles", async () => {
  const { inspection, input } = await setup();
  for (const changes of [{ estadoGeneral: undefined }, { estadoGeneral: true },
    { vehicleId: "otro" }, { kilometraje: input.kilometraje + 1 }, { objetivo: input.objetivo - 1 }]) {
    await assert.rejects(inspections.addInspection(inspection, { ...input, ...changes }));
  }
  inspection.checklist.find(i => i.itemId === "nivel_aceite").cumple = false;
  await assert.rejects(inspections.addInspection(inspection, input));
  assert.deepEqual(await f.readStoredInspections(), []);
});

test("Cambio de meta incluso dentro de la ventana y referencia duplicada", async () => {
  const { inspection, input, vehicle } = await setup(499);
  for (const fleet of [[{ ...vehicle, kilometrajeProximaMantencion: input.objetivo + 1 }],
    [vehicle, vehicle], [vehicle, { ...vehicle, id: " " + vehicle.id }]]) {
    await storage.setItem("vehicles", JSON.stringify(fleet));
    await assert.rejects(inspections.addInspection(inspection, input));
  }
  assert.deepEqual(await f.readStoredInspections(), []);
});

test("Reintento tras fallo conserva la captura y no permite sustituir las respuestas", async () => {
  const { inspection, input, vehicle } = await setup();
  const prepared = await inspections.prepareInspectionSubmission(inspection, input);
  const original = structuredClone(prepared.inspection.evidenciaTolerancia);
  prepared.inspection.evidenciaTolerancia.resultado = "Desfavorable";
  failNextWrite("inspections");
  await assert.rejects(prepared.save());
  await storage.setItem("vehicles", JSON.stringify([{ ...vehicle, kilometrajeProximaMantencion: 120000 }]));
  await assert.rejects(inspections.addInspection(inspection, { ...input, estadoGeneral: "Desfavorable" }));
  await inspections.addInspection(inspection, input);
  const records = await f.readStoredInspections();
  assert.equal(records.length, 1);
  assert.deepEqual(records[0].evidenciaTolerancia, original);
  assert.ok(prepared.matches(records[0]));
  records[0].evidenciaTolerancia.exceso++;
  assert.ok(!prepared.matches(records[0]));
});

test("Recuperación rechaza pérdida o alteración y conserva la meta anterior", async () => {
  const { inspection, input, vehicle } = await setup(500);
  const marker = await workflow.prepareInspectionWorkflow(inspection, input);
  assert.deepEqual(await f.readStoredWorkflow(), marker);
  for (const evidence of [undefined, { ...marker.inspection.evidenciaTolerancia, exceso: 1 },
    { ...marker.inspection.evidenciaTolerancia, resultado: "Desfavorable" }]) {
    const altered = structuredClone(marker);
    altered.inspection.evidenciaTolerancia = evidence;
    await storage.setItem(f.WORKFLOW_STORAGE_KEY, JSON.stringify(altered));
    await assert.rejects(workflow.recoverInspectionWorkflow());
    assert.deepEqual(await f.readStoredInspections(), []);
  }
  await storage.setItem(f.WORKFLOW_STORAGE_KEY, JSON.stringify(marker));
  await storage.setItem("vehicles", JSON.stringify([{ ...vehicle, kilometrajeProximaMantencion: 120000 }]));
  await workflow.recoverInspectionWorkflow();
  const [stored] = await f.readStoredInspections();
  assert.deepEqual(stored.evidenciaTolerancia, marker.inspection.evidenciaTolerancia);
  assert.equal(await f.readStoredWorkflow(), null);
});

test("Una ficha sin controles no oculta una duplicada dentro de tolerancia", async () => {
  const { vehicle, inspection } = await setup();
  const other = { ...vehicle, kilometrajeProximaMantencion: 120000 };
  for (const fleet of [[other, vehicle], [vehicle, other]]) {
    await storage.setItem("vehicles", JSON.stringify(fleet));
    await assert.rejects(inspections.addInspection(inspection), /ambigua/);
  }
  assert.deepEqual(await f.readStoredInspections(), []);
});

test("Envíos simultáneos conservan una sola inspección y una copia de los controles", async () => {
  const { inspection, input } = await setup();
  const submissions = [inspections.addInspection(inspection, input), inspections.addInspection(inspection, input)];
  input.estadoGeneral = "Desfavorable";
  const results = await Promise.allSettled(submissions);
  assert.equal(results.filter(r => r.status === "fulfilled").length, 1);
  const records = await f.readStoredInspections();
  assert.equal(records.length, 1);
  assert.equal(records[0].evidenciaTolerancia.estadoGeneral, "Favorable");
});

for (const estado of ["Aprobada", "Rechazada"]) {
  test(estado + " conserva la evidencia y rechaza sustituciones", async () => {
    const { inspection, input } = await setup();
    await inspections.addInspection(inspection, input);
    const [row] = await f.readStoredInspections();
    await session("3");
    const review = { ...row, estado, motivoRechazo: "Prueba", observacionesRevision: "Revisada" };
    await assert.rejects(inspections.updateInspection({ ...review, evidenciaTolerancia: undefined }), /datos originales/);
    await inspections.updateInspection(review);
    const [stored] = await f.readStoredInspections();
    for (const key of ["evidenciaTolerancia", "evidenciaRevisionTecnica", "identidadVehicular"]) {
      assert.deepEqual(stored[key], row[key]);
    }
  });
}

test("Cambio de sesión durante captura y trabajador ajeno", async t => {
  const { inspection, input } = await setup();
  const read = storage.getItem.bind(storage);
  t.mock.method(storage, "getItem", async key => {
    const result = await read(key);
    if (key === "vehicles") await session();
    return result;
  });
  await assert.rejects(inspections.addInspection(inspection, input), /sesión/);
  await session("1");
  await assert.rejects(inspections.addInspection(inspection, input));
  assert.deepEqual(await f.readStoredInspections(), []);
});
