const { test, beforeEach, after } = require("node:test");
const assert = require("node:assert/strict");
const environment = require("./setupTestEnvironment.cjs");
const {
  mockAsyncStorage: storage, resetStorage, failNextWrite,
} = require("./mockAsyncStorage.cjs");
const { createWorkflowVehicle } = require("./inspectionWorkflowFixtures.cjs");

environment.installTestEnvironment();
after(() => environment.restoreTestEnvironment());
const auth = require("../../src/services/auth.service.ts");
const vehicles = require("../../src/services/vehicle.service.ts");
const { localCalendarDate } = require("../../src/services/technicalInspection.service.ts");

const reference = "2026-09-20";
const stored = async () => JSON.parse(await storage.getItem("vehicles"));
const evaluate = id => vehicles.getVehicleTechnicalInspectionValidity(id, reference);

async function restore(records) {
  await storage.setItem("vehicles", JSON.stringify(records));
  await vehicles.loadVehicles();
}

function newVehicle(id) {
  const record = createWorkflowVehicle({ id });
  return { ...record, revisionTecnica: undefined, mantencion: new Date(record.mantencion) };
}

beforeEach(async () => {
  resetStorage();
  await storage.setItem("segea_user_session", JSON.stringify({ userId: "1" }));
  await auth.loadSession();
});

test("Solo la semilla nueva tiene procedencia UTC conocida", async () => {
  await vehicles.loadVehicles();
  const [seed] = await stored();
  assert.equal(seed.origenRevisionTecnica, "semilla-utc");
  assert.equal(seed.revisionTecnica, reference);
  assert.equal(evaluate(seed.id).estado, "Vence hoy");
  const legacy = { ...seed, revisionTecnica: reference + "T00:00:00.000Z" };
  delete legacy.origenRevisionTecnica;
  await restore([legacy]);
  assert.equal(evaluate(seed.id).motivo, "calendario desconocido");
});

test("Crear sin seleccionar y editar otros campos no confirma la fecha de hoy", async () => {
  await restore([]);
  await vehicles.addVehicle(newVehicle("nuevo"));
  await vehicles.loadVehicles();
  const vehicle = vehicles.getVehicleById("nuevo");
  assert.equal(vehicle.revisionTecnica, undefined);
  await vehicles.updateVehicle({ ...vehicle, color: "Azul", revisionTecnica: new Date() });
  const [saved] = await stored();
  assert.equal(saved.color, "Azul");
  assert.equal(Object.hasOwn(saved, "revisionTecnica"), false);
  assert.equal(evaluate("nuevo").motivo, "ausente");
});

test("Una selección explícita conserva el día civil y el origen al recargar", async () => {
  await restore([]);
  await vehicles.addVehicle(newVehicle("nuevo"), "2028-02-29");
  await vehicles.loadVehicles();
  const vehicle = vehicles.getVehicleById("nuevo");
  assert.equal(vehicle.origenRevisionTecnica, "selector");
  assert.equal(localCalendarDate(vehicle.revisionTecnica), "2028-02-29");
  assert.equal(evaluate("nuevo").estado, "Vigente");
  assert.equal((await stored())[0].revisionTecnica, "2028-02-29");
});

test("Los valores heredados sobreviven a carga, edición y escritura de la colección", async () => {
  const cases = [
    [undefined, "Sin información"], [null, "Sin información"], ["", "Sin información"],
    ["2026-02-30", "Fecha inválida"], ["2026-04-31T00:00:00.000Z", "Fecha inválida"],
    [0, "Fecha inválida"], [false, "Fecha inválida"], [{ dato: "original" }, "Fecha inválida"],
    ["2026-09-19", "Vencida"], ["2026-09-20T00:00:00Z", "Sin información"],
    ["2026-09-20T23:59:59.999Z", "Sin información"],
  ];
  const records = cases.map(([revisionTecnica], i) =>
    createWorkflowVehicle({ id: String(i), revisionTecnica }));
  await restore(records);
  const original = await stored();
  for (const vehicle of vehicles.getVehicles()) {
    const [raw, expected] = cases[Number(vehicle.id)];
    assert.equal(evaluate(vehicle.id).estado, expected);
    if (!raw || expected === "Fecha inválida") assert.equal(vehicle.revisionTecnica, undefined);
    await vehicles.updateVehicle({ ...vehicle, color: "Verde" });
  }
  assert.deepEqual(await stored(), original.map(v => ({ ...v, color: "Verde" })));
  await vehicles.loadVehicles();
  for (const [index, [, expected]] of cases.entries()) {
    assert.equal(evaluate(String(index)).estado, expected);
  }
});

test("Una edición desactualizada no revierte una selección posterior", async () => {
  await restore([createWorkflowVehicle({ id: "a" })]);
  const stale = vehicles.getVehicleById("a");
  await vehicles.updateVehicle(stale, reference);
  await vehicles.updateVehicle({ ...stale, color: "Rojo" });
  await vehicles.loadVehicles();
  const [saved] = await stored();
  assert.equal(saved.color, "Rojo");
  assert.equal(saved.revisionTecnica, reference);
  assert.equal(saved.origenRevisionTecnica, "selector");
  assert.equal(evaluate("a").estado, "Vence hoy");
});

test("La primera sustitución explícita conserva el original ambiguo sin exponerlo", async () => {
  const original = "2025-08-10T00:00:00Z";
  await restore([createWorkflowVehicle({ id: "a", revisionTecnica: original })]);
  for (const day of [reference, "2027-09-20"]) {
    await vehicles.updateVehicle(vehicles.getVehicleById("a"), day);
    await vehicles.loadVehicles();
    const [record] = await stored();
    assert.equal(record.revisionTecnicaHeredada, original);
    assert.equal(record.revisionTecnica, day);
    assert.equal("revisionTecnicaHeredada" in vehicles.getVehicleById("a"), false);
  }
});

test("Una revisión ausente o inválida requiere verificación sin un vencimiento ficticio", async () => {
  const { getNotifications } = require("../../src/services/notification.service.ts");
  await restore([null, "2026-04-31", "2000-01-01"].map((revisionTecnica, i) =>
    createWorkflowVehicle({ id: "v" + i, revisionTecnica })));
  const alerts = await getNotifications();
  assert.equal(alerts.find(item => item.id === "v2-revision").type, "critical");
  for (const id of ["v0-revision", "v1-revision"]) {
    const alert = alerts.find(item => item.id === id);
    assert.equal(alert.type, "warning");
    assert.equal(alert.daysRemaining, null);
    assert.equal(alert.message, "Verificación documental pendiente");
  }
});

test("Un error de escritura o una selección imposible conserva la revisión anterior", async () => {
  await restore([createWorkflowVehicle({ id: "a", revisionTecnica: null })]);
  const vehicle = vehicles.getVehicleById("a");
  const before = await stored();
  await assert.rejects(vehicles.updateVehicle(vehicle, "2026-02-29"));
  await assert.rejects(vehicles.addVehicle(newVehicle("b"), "2026-04-31"));
  failNextWrite("vehicles");
  await assert.rejects(vehicles.updateVehicle(vehicle, reference));
  assert.deepEqual(await stored(), before);
  assert.equal(evaluate("a").motivo, "ausente");
});

test("Selección en Santiago y restauración en Tokio y UTC sin desplazar el día", async () => {
  const previous = process.env.TZ;
  try {
    process.env.TZ = "America/Santiago";
    await restore([]);
    const selection = new Date(2026, 8, 20, 23, 55);
    assert.notEqual(selection.toISOString().slice(0, 10), reference);
    await vehicles.addVehicle(newVehicle("tz"), localCalendarDate(selection));
    for (const zone of ["Asia/Tokyo", "UTC", "America/Santiago"]) {
      process.env.TZ = zone;
      assert.equal(Intl.DateTimeFormat().resolvedOptions().timeZone, zone);
      await vehicles.loadVehicles();
      const vehicle = vehicles.getVehicleById("tz");
      assert.equal(localCalendarDate(vehicle.revisionTecnica), reference);
      assert.equal(evaluate("tz").estado, "Vence hoy");
      await vehicles.updateVehicle(vehicle);
      assert.equal((await stored())[0].revisionTecnica, reference);
    }
  } finally {
    if (previous === undefined) delete process.env.TZ;
    else process.env.TZ = previous;
  }
});
