const { test } = require("node:test");
const assert = require("node:assert/strict");
const environment = require("./setupTestEnvironment.cjs");

environment.installTestEnvironment();
const { formatReportDates } = require("../../src/utils/reportPresentation.ts");
const { buildReportHTML } = require("../../src/templates/reportTemplate.ts");
environment.restoreTestEnvironment();

const generatedAt = "2026-01-01T03:00:00.000Z";

function inspection(fecha) {
  return Object.freeze({
    id: "I-1",
    vehicleId: "V-001",
    estado: "Pendiente",
    fecha,
    evidenciaRevisionTecnica: Object.freeze({ diaEvaluacion: "2026-09-20" }),
  });
}

function cells(html, heading) {
  const table = [...html.matchAll(/<table>([\s\S]*?)<\/table>/g)]
    .find(match => match[1].includes("<th>" + heading + "</th>"));
  assert.ok(table, heading);
  const body = table[1].match(/<tbody>([\s\S]*?)<\/tbody>/);
  assert.ok(body);
  return [...body[1].matchAll(/<tr>([\s\S]*?)<\/tr>/g)].map(row =>
    [...row[1].matchAll(/<td(?:\s[^>]*)?>([\s\S]*?)<\/td>/g)].map(cell => cell[1].trim())
  );
}

function compare(fecha, expected, pdfExpected = expected) {
  const rows = Object.freeze([inspection(fecha)]);
  const before = structuredClone(rows);
  const screen = formatReportDates(generatedAt, rows, {});
  assert.equal(screen.pendingItems[0].subtitle, expected);
  assert.equal(screen.pendingItems[0].vehicleLabel, "Vehículo · Ref. V-001");
  for (const scope of ["personal", "inspections", "operational", "general"]) {
    const html = buildReportHTML([], [], rows, [], scope);
    const [row] = cells(html, "Fecha");
    assert.equal(row[3], pdfExpected, scope);
    assert.equal(row[5], "Actual");
  }
  assert.deepEqual(rows, before);
}

for (const [scenario, input, expected] of [
  ["invierno", "2026-07-18T10:30:55.987Z", "18-07-2026 · 06:30 h"],
  ["verano", "2026-01-18T10:30:00Z", "18-01-2026 · 07:30 h"],
  ["desplazamiento positivo", "2026-07-18T16:00:00+05:30", "18-07-2026 · 06:30 h"],
  ["desplazamiento negativo", "2026-07-18T06:30-04", "18-07-2026 · 06:30 h"],
  ["cambio de día", "2026-07-18T03:00:00Z", "17-07-2026 · 23:00 h"],
  ["cambio de año", "2026-01-01T02:59:59Z", "31-12-2025 · 23:59 h"],
  ["medianoche", "2026-07-18T04:00:00Z", "18-07-2026 · 00:00 h"],
  ["fecha civil", "2026-10-15", "15-10-2026"],
  ["día bisiesto", "2024-02-29", "29-02-2024"],
  ["hora sin zona", "2026-07-18T10:30:00", "Fecha sin confirmar"],
  ["orden ambiguo con barras", "04/05/2026", "Fecha sin confirmar"],
]) {
  test("Reportes y PDF coinciden en " + scenario, () => compare(input, expected));
}

test("R21 conserva registros históricos sin reconstruir la hora de realización", () => {
  const rows = ["15-10-2026", "2026-10-15", "04-05-2026", "04/05/2026"].map((fecha, index) =>
    Object.freeze({ ...inspection(fecha), id: "LEGACY-" + index, origen: "legacy" })
  );
  const html = buildReportHTML([], [], rows, [], "inspections");
  assert.deepEqual(cells(html, "Fecha").map(row => [row[3], row[5]]), [
    ["15-10-2026", "Histórica"], ["15-10-2026", "Histórica"], ["04-05-2026", "Histórica"],
    ["04/05/2026", "Histórica"],
  ]);
});

test("El PDF conserva el literal con guiones sin imponer DMY en pantalla", () => {
  compare("04-05-2026", "Fecha sin confirmar", "04-05-2026");
});

test("Ausencias sin fechas de época y con las etiquetas propias de cada salida", () => {
  for (const value of [null, undefined, "", "  "]) compare(value, "Sin registrar", "No registrada");
});

test("R22 mantiene el original inválido escapado una sola vez", () => {
  compare("<b>&\"'</b>", "Fecha inválida", "&lt;b&gt;&amp;&quot;&#39;&lt;/b&gt;");
  compare("2026-02-30", "Fecha inválida", "2026-02-30");
});

test("El encabezado usa la hora de generación, independiente de la inspección y revisión", t => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.parse(generatedAt) });
  const rows = [{ ...inspection("2025-07-18T10:30:00Z"), fechaRevision: "2025-07-19T10:30:00Z" }];
  const screen = formatReportDates(generatedAt, rows, {});
  const render = () => buildReportHTML([], [], rows, [], "personal");
  const first = render();
  assert.equal(screen.updatedAt, "01-01-2026 · 00:00 h");
  assert.ok(first.includes("Generado el " + screen.updatedAt));
  t.mock.timers.tick(90_000);
  const later = render();
  assert.ok(later.includes("Generado el 01-01-2026 · 00:01 h"));
  assert.equal(cells(later, "Fecha")[0][3], "18-07-2025 · 06:30 h");
  assert.deepEqual(cells(later, "Fecha"), cells(first, "Fecha"));
});

test("Los límites de tareas conservan su presentación anterior sin hora", () => {
  const tasks = ["2026-07-18", "2026-07-18T03:00:00Z", "15-10-2026"].map(fechaLimite =>
    ({ titulo: "Prueba", asignadoA: "Equipo", prioridad: "media", estado: "pendiente", fechaLimite })
  );
  const html = buildReportHTML([], tasks, [], [], "general");
  assert.deepEqual(cells(html, "Fecha límite").map(row => row[2]),
    ["18-07-2026", "17-07-2026", "15-10-2026"]);
});
