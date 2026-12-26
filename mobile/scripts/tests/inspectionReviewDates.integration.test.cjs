const { test, after } = require("node:test");
const assert = require("node:assert/strict");
const env = require("./setupTestEnvironment.cjs");
const { mockAsyncStorage: storage } = require("./mockAsyncStorage.cjs");
env.installTestEnvironment();
after(() => env.restoreTestEnvironment());

const { formatReviewDate } = require("../../src/utils/inspectionReviewDate.ts");
const { buildReportHTML } = require("../../src/templates/reportTemplate.ts");
const { loadInspections, getVisibleInspections, updateInspection } = require("../../src/services/inspection.service.ts");
const { loadSession } = require("../../src/services/auth.service.ts");
const fixtures = require("./reportFixtures.cjs");
const row = Object.freeze({
  id: "I", vehicleId: "V", fecha: "2025-10-11", estado: "Aprobada",
  estadoRevision: "Revisada", inspectorId: "3", fechaRevision: "2026-01-02T03:00:00Z",
});
const pdf = inspection => buildReportHTML([], [], [inspection], [], "inspections");

for (const [label, fechaRevision, expected] of [
  ["medianoche de verano", row.fechaRevision, "02-01-2026 · 00:00 h"],
  ["invierno con cambio de día", "2026-07-02T03:59:59Z", "01-07-2026 · 23:59 h"],
  ["desplazamiento explícito", "2026-07-02T05:59:59+02:00", "01-07-2026 · 23:59 h"],
  ["civil anterior sin hora", "2024-02-29", "29-02-2024"],
  ["sin zona", "2026-01-02T03:00:00", "Fecha sin confirmar"],
  ["orden ambiguo", "01/02/2026", "Fecha sin confirmar"],
  ["día imposible", "2026-02-29", "Fecha inválida"],
  ["ausente", undefined, "Sin registrar"],
  ["nula", null, "Sin registrar"],
  ["entrada inválida", "<script>fecha</script>", "Fecha inválida"],
]) {
  test("Revisión en pantalla y PDF · " + label, () => {
    const record = Object.freeze({ ...row, fechaRevision });
    assert.equal(formatReviewDate(record), expected);
    const html = pdf(record);
    assert.ok(html.includes("Realización: 11-10-2025<br/>Revisión: " + expected + "</td>"));
    assert.doesNotMatch(html, /<script>fecha/);
  });
}

test("Una evaluación automática pendiente de revisión no aporta fecha humana", () => {
  for (const resultadoAutomatico of ["Aprobada", "Rechazada", "Por evaluar"]) {
    const record = { ...row, estado: "Pendiente", estadoRevision: "Pendiente", resultadoAutomatico };
    assert.equal(formatReviewDate(record), null);
    assert.doesNotMatch(pdf(record), /02-01-2026/);
  }
});

test("Un estado contradictorio no confirma el instante", () => {
  assert.equal(formatReviewDate({ ...row, estadoRevision: "Pendiente" }), "Fecha sin confirmar");
});

test("La migración conserva la fecha original sin reconstruir la revisión", () => {
  const legacy = { ...row, id: "LEGACY-1", origen: "legacy" };
  assert.equal(formatReviewDate(legacy), "Sin registrar");
  assert.match(pdf(legacy), /Fecha de revisión sin registrar/);
  assert.doesNotMatch(pdf(legacy), /02-01-2026/);
});

for (const estado of ["Aprobada", "Rechazada"]) {
  test(estado + " conserva el instante del servicio tras recargar", async t => {
    const stamp = "2026-12-26T02:59:37.123Z";
    t.mock.timers.enable({ apis: ["Date"], now: Date.parse(stamp) });
    const data = await fixtures.seedReportStorage();
    const [pending, compliant] = data.currentInspections;
    if (estado === "Aprobada") {
      const records = JSON.parse(await storage.getItem("inspections"));
      Object.assign(records.find(i => i.id === pending.id), {
        checklist: compliant.checklist, resultadoAutomatico: "Aprobada",
      });
      await storage.setItem("inspections", JSON.stringify(records));
    }
    await storage.setItem("segea_user_session", JSON.stringify({ userId: fixtures.REPORT_INSPECTOR.id }));
    await loadSession();
    await loadInspections();
    const original = getVisibleInspections().find(i => i.id === pending.id);
    await updateInspection({ ...original, estado, motivoRechazo: "Prueba", fechaRevision: row.fechaRevision });
    t.mock.timers.tick(86400000);
    await loadInspections();
    const stored = getVisibleInspections().find(i => i.id === pending.id);
    assert.equal(stored.estado, estado);
    assert.equal(stored.fecha, pending.fecha);
    assert.equal(stored.fechaRevision, stamp);
    assert.equal(formatReviewDate(stored), "25-12-2026 · 23:59 h");
    assert.match(pdf(stored), /Revisión: 25-12-2026 · 23:59 h/);
  });
}
