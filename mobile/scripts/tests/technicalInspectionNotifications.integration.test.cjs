const { test, beforeEach, after } = require("node:test");
const assert = require("node:assert/strict");
const environment = require("./setupTestEnvironment.cjs");
const { mockAsyncStorage: storage, resetStorage } = require("./mockAsyncStorage.cjs");
const { createWorkflowVehicle } = require("./inspectionWorkflowFixtures.cjs");

environment.installTestEnvironment();
after(() => environment.restoreTestEnvironment());
const { getNotifications } = require("../../src/services/notification.service.ts");
const { getVehicleTechnicalInspectionValidity } = require("../../src/services/vehicle.service.ts");

beforeEach(async () => {
  resetStorage();
  await storage.setItem("equipments", "[]");
});

async function saveVehicles(dates) {
  const records = dates.map((revisionTecnica, index) => createWorkflowVehicle({
    id: String(index),
    revisionTecnica,
    mantencion: "2030-12-01T12:00:00.000Z",
  }));
  await storage.setItem("vehicles", JSON.stringify(records));
}

test("Santiago: el día siguiente al salto horario sigue a un día de distancia", async t => {
  const previous = process.env.TZ;
  try {
    process.env.TZ = "America/Santiago";
    const start = new Date(2026, 8, 6);
    const end = new Date(2026, 8, 7);
    assert.equal(end - start, 23 * 60 * 60 * 1000);
    t.mock.timers.enable({ apis: ["Date"], now: new Date(2026, 8, 6, 12) });
    await saveVehicles(["2026-09-07", "2026-09-12T00:00:00.000Z"]);
    const [tomorrow, ambiguous] = await getNotifications();
    assert.equal(tomorrow.id, "0-revision");
    assert.equal(tomorrow.daysRemaining, 1);
    assert.equal(tomorrow.type, "urgent");
    assert.equal(ambiguous.id, "1-revision");
    assert.equal(ambiguous.daysRemaining, null);
    assert.equal(ambiguous.type, "warning");
  } finally {
    if (previous === undefined) delete process.env.TZ;
    else process.env.TZ = previous;
  }
});

for (const [day, expectedDays, severity] of [
  ["2026-11-30", -1, "critical"],
  ["2026-12-01", 0, "critical"],
  ["2026-12-02", 1, "urgent"],
  ["2026-12-08", 7, "urgent"],
  ["2026-12-09", 8, "warning"],
  ["2026-12-31", 30, "warning"],
  ["2027-01-01", 31, null],
]) {
  test(`El aviso coincide con el cálculo documental a ${expectedDays} días`, async t => {
    t.mock.timers.enable({ apis: ["Date"], now: new Date(2026, 11, 1, 23, 55) });
    await saveVehicles([day]);
    const alerts = await getNotifications();
    const validity = getVehicleTechnicalInspectionValidity("0", "2026-12-01");
    assert.equal(validity.diasRestantes, expectedDays);
    if (severity === null) return assert.deepEqual(alerts, []);
    assert.equal(alerts.length, 1);
    assert.equal(alerts[0].id, "0-revision");
    assert.equal(alerts[0].type, severity);
    assert.equal(alerts[0].daysRemaining, validity.diasRestantes);
  });
}

test("Cada dato no verificable produce una sola advertencia sin plazo", async t => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date(2026, 11, 1, 12) });
  const dates = [undefined, null, "", "2026-02-30", "inválida", "2030-12-31T00:00:00.000Z"];
  await saveVehicles(dates);
  const alerts = await getNotifications();
  assert.equal(alerts.length, dates.length);
  for (const index of dates.keys()) {
    const validity = getVehicleTechnicalInspectionValidity(String(index), "2026-12-01");
    assert.equal(validity.diasRestantes, null);
    const alert = alerts.find(item => item.id === index + "-revision");
    assert.equal(alert.type, "warning");
    assert.equal(alert.daysRemaining, null);
    assert.equal(alert.message, "Verificación documental pendiente");
  }
});

test("Mantención y calibración conservan plazos, severidad y orden con avisos pendientes", async t => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date(2026, 11, 1, 12) });
  await storage.setItem("vehicles", JSON.stringify([createWorkflowVehicle({
    id: "v", revisionTecnica: null, mantencion: new Date(2026, 11, 3, 12),
  })]));
  await storage.setItem("equipments", JSON.stringify([{
    id: "e", nombre: "Equipo", fechaCertificacion: new Date(2025, 10, 30),
    vencimientoCertificacion: new Date(2026, 10, 30, 12),
  }]));
  const alerts = await getNotifications();
  assert.deepEqual(alerts.map(a => [a.id, a.daysRemaining, a.type]), [
    ["e-calibration", -1, "critical"],
    ["v-maintenance", 2, "urgent"],
    ["v-revision", null, "warning"],
  ]);
});
