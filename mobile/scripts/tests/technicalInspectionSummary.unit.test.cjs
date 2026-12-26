const { test } = require("node:test");
const assert = require("node:assert/strict");
const environment = require("./setupTestEnvironment.cjs");
environment.installTestEnvironment();
const {
  technicalInspectionSummary: summarize,
  evidenceDetails,
} = require("../../src/utils/technicalInspectionSummary.ts");
environment.restoreTestEnvironment();

const base = Object.freeze({
  fechaDocumental: "2026-09-20",
  fechaEvaluacion: "2026-09-21T02:30:00.000Z",
  diaEvaluacion: "2026-09-20",
  versionCalculo: "1.0",
  procedencia: "selector",
  estado: "Vence hoy",
});

for (const [estado, tone] of [
  ["Vigente", "valid"], ["Vence hoy", "today"], ["Vencida", "expired"],
]) {
  test(`Presenta ${estado} según el dato histórico sin cambiar el día`, () => {
    const summary = summarize({ ...base, estado });
    assert.equal(summary.label, estado);
    assert.equal(summary.tone, tone);
    assert.match(summary.message, /20\/09\/2026/);
  });
}

test("Una fecha ausente, ambigua o inválida requiere verificación y no inventa plazos", () => {
  for (const detail of [
    { estado: "Sin información", motivo: "ausente" },
    { estado: "Sin información", motivo: "calendario desconocido" },
    { estado: "Fecha inválida" },
  ]) {
    const summary = summarize({ ...base, ...detail, fechaDocumental: null });
    assert.equal(summary.label, "Verificación documental pendiente");
    assert.equal(summary.tone, "pending");
    assert.doesNotMatch(summary.message, /\d|vigente|vencida/i);
  }
});

test("La ausencia de evidencia histórica se distingue de una verificación pendiente", () => {
  const summary = summarize(undefined);
  assert.equal(summary.tone, "neutral");
  assert.match(summary.message, /No existe información histórica disponible/);
});

test("El día local de evaluación se conserva aunque el instante UTC sea del día siguiente", () => {
  const details = evidenceDetails(base);
  assert.match(details, /20\/09\/2026/);
  assert.match(details, /Selección manual/);
  assert.match(details, /v1\.0/);
  assert.match(evidenceDetails({ ...base, procedencia: undefined }), /Origen sin confirmar/);
});
