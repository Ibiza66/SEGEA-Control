const { test } = require("node:test");
const assert = require("node:assert/strict");
const environment = require("./setupTestEnvironment.cjs");

environment.installTestEnvironment();
const { formatReportDates } = require("../../src/utils/reportPresentation.ts");
environment.restoreTestEnvironment();

const generatedAt = "2026-01-18T03:00:59.999Z";

test("Actualización y realización son instantes distintos en Santiago", () => {
  const inspection = Object.freeze({
    id: "I-1",
    trabajadorNombre: "Trabajador de prueba",
    vehicleId: "VH-001",
    fecha: "2026-07-18T03:00:00.000Z",
    fechaRevision: "2026-07-19T13:30:00.000Z",
    evidenciaRevisionTecnica: Object.freeze({ diaEvaluacion: "2026-07-18" }),
  });
  const pending = Object.freeze([inspection]);
  const original = structuredClone(pending);
  assert.deepEqual(formatReportDates(generatedAt, pending, {}), {
    updatedAt: "18-01-2026 · 00:00 h",
    pendingItems: [{
      title: "Trabajador de prueba",
      inspectionId: "I-1",
      vehicleLabel: "Vehículo · Ref. VH-001",
      subtitle: "17-07-2026 · 23:00 h",
    }],
  });
  assert.deepEqual(pending, original);
});

test("Conserva orden, identificadores, nombre alternativo y días sin hora", () => {
  const { pendingItems } = formatReportDates(generatedAt, [
    { id: "I-2", vehicleId: "009", fecha: "2026-09-06" },
    { id: "I-1", vehicleId: "A-2", fecha: "2026-01-18T10:30:00+02:00", trabajadorNombre: "Prueba" },
  ], {});
  assert.deepEqual(pendingItems, [
    { inspectionId: "I-2", title: "Trabajador sin identificar", subtitle: "06-09-2026", vehicleLabel: "Vehículo · Ref. 009" },
    { inspectionId: "I-1", title: "Prueba", subtitle: "18-01-2026 · 05:30 h", vehicleLabel: "Vehículo · Ref. A-2" },
  ]);
});

for (const [scenario, fecha, label] of [
  ["fecha ausente", null, "Sin registrar"],
  ["fecha vacía", " ", "Sin registrar"],
  ["fecha imposible", "2026-02-30", "Fecha inválida"],
  ["instante sin zona", "2026-07-18T10:30:00", "Fecha sin confirmar"],
  ["orden sin confirmar con barras", "04/05/2026", "Fecha sin confirmar"],
  ["orden sin confirmar con guiones", "15-10-2026", "Fecha sin confirmar"],
]) {
  test(scenario, () => {
    const { pendingItems } = formatReportDates(generatedAt, [{ id: "I-1", vehicleId: "1", fecha }], {});
    assert.equal(pendingItems[0].subtitle, label);
    assert.equal(pendingItems[0].vehicleLabel, "Vehículo · Ref. 1");
  });
}

test("Sin pendientes, conserva la actualización y sus mensajes de respaldo", () => {
  for (const [value, updatedAt] of [
    [generatedAt, "18-01-2026 · 00:00 h"],
    [undefined, "Sin registrar"],
    ["incorrecta", "Fecha inválida"],
    ["2026-07-18T10:30", "Fecha sin confirmar"],
  ]) {
    assert.deepEqual(formatReportDates(value, [], {}), { updatedAt, pendingItems: [] });
  }
});
