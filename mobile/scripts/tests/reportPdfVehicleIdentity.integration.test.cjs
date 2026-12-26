const { test, after } = require("node:test");
const assert = require("node:assert/strict");
const env = require("./setupTestEnvironment.cjs");
const native = require("./mockPdfNativeModules.cjs");
const { mockAsyncStorage: storage, getOperationCounts } = require("./mockAsyncStorage.cjs");

env.installTestEnvironment();
native.installPdfNativeMocks();
after(() => {
  native.restorePdfNativeMocks();
  env.restoreTestEnvironment();
});
const fixtures = require("./reportFixtures.cjs");
const { loadSession } = require("../../src/services/auth.service.ts");
const { loadReportSnapshot } = require("../../src/services/report.service.ts");
const { generateReportPDF } = require("../../src/services/pdf.service.ts");
const { buildReportHTML } = require("../../src/templates/reportTemplate.ts");
const { formatReportDates } = require("../../src/utils/reportPresentation.ts");

const save = (key, value) => storage.setItem(key, JSON.stringify(value));
const at = "2026-07-18T03:00:00.000Z";
const base = Object.freeze({
  id: "I", vehicleId: "009", fecha: at, estado: "Pendiente", trabajadorNombre: "Prueba",
});
const full = { patente: "AA-BB-11", marca: "Toyota", modelo: "Hilux" };
const fallback = "Vehículo · Ref. 009";
const mismatch = "Referencia vehicular inconsistente · Ref. 009";
function resolved(fields = full, source = "inspection_snapshot") {
  return { status: "resolved", vehicleId: "009", identity: { vehicleId: "009", source, ...fields } };
}
function render(snapshot) {
  return buildReportHTML(snapshot.vehicles, snapshot.tasks, snapshot.inspections,
    snapshot.members, snapshot.scope, snapshot.vehicleIdentities);
}
function rows(html) {
  const section = html.split("<h2>Inspecciones</h2>")[1];
  assert.ok(section);
  const body = section.match(/<tbody>([\s\S]*?)<\/tbody>/)[1];
  return [...body.matchAll(/<tr>([\s\S]*?)<\/tr>/g)].map(row =>
    [...row[1].matchAll(/<td(?:\s[^>]*)?>([\s\S]*?)<\/td>/g)].map(cell => cell[1].trim()));
}
function compare(inspection, dict, expected) {
  const snapshot = { generatedAt: at, vehicles: [], tasks: [], inspections: [inspection],
    members: [], scope: "personal", vehicleIdentities: dict };
  const screen = formatReportDates(at, snapshot.inspections, dict).pendingItems[0];
  const html = render(snapshot);
  assert.equal(screen.vehicleLabel, expected);
  assert.equal(rows(html)[0][0], screen.vehicleLabel);
  assert.equal(rows(html)[0][3], screen.subtitle);
  assert.doesNotMatch(html, /CENTINELA/);
  return html;
}

for (const [name, projection, expected] of [
  ["Instantánea completa", resolved(), "AA-BB-11 · Toyota Hilux"],
  ["Instantánea parcial", resolved({ marca: "Toyota" }), "Toyota · Ref. 009"],
  ["Ficha actual", resolved(full, "current_vehicle"), "AA-BB-11 · Toyota Hilux — Ficha actual · Ref. 009"],
  ["Sin vehículo disponible", { status: "unavailable", vehicleId: "009" }, "Vehículo no disponible · Ref. 009"],
  ["Sin referencia", { status: "unidentified" }, "Vehículo no identificado"],
  ["Entrada ausente", undefined, fallback],
  ["Identidad restringida", { ...resolved({ marca: "CENTINELA" }), status: "restricted" }, fallback],
  ["Inconsistencia declarada", { status: "inconsistent", vehicleId: "009" }, mismatch],
  ["ID exterior sin ceros", { ...resolved({ marca: "CENTINELA" }), vehicleId: "9" }, mismatch],
  ["ID interior incompatible", resolved({ vehicleId: "9", marca: "CENTINELA" }), mismatch],
  ["Fuente no reconocida", resolved({ marca: "CENTINELA" }, "otra"), mismatch],
]) {
  test(`Pantalla y celda PDF coinciden · ${name}`, () => {
    const dict = { otra: resolved({ marca: "CENTINELA" }) };
    if (projection) dict.I = projection;
    compare(base, dict, expected);
  });
}

test("Sin referencia utilizable nunca se muestra la de la proyección", () => {
  for (const vehicleId of [undefined, null, 9, " ", " 009"]) {
    compare({ ...base, vehicleId }, { I: resolved({ marca: "CENTINELA" }) }, "Vehículo no identificado");
  }
});
test("Claves especiales, propiedades heredadas y accesores sin ejecución", () => {
  for (const id of ["__proto__", "constructor", "prototype", "toString", "hasOwnProperty"]) {
    const inspection = { ...base, id };
    const dict = Object.create({ [id]: resolved({ marca: "CENTINELA" }) });
    compare(inspection, dict, fallback);
    Object.defineProperty(dict, id, { get() { assert.fail("Accesor ejecutado"); } });
    compare(inspection, dict, fallback);
    const own = Object.create(null);
    own[id] = resolved();
    compare(inspection, own, "AA-BB-11 · Toyota Hilux");
  }
});
test("Escape único en la celda, sin etiquetas, atributos ni metadatos inyectados", () => {
  const marca = `Árbol & "Ñ" '</td><img src=x onerror="fallo()"><!--`;
  const html = buildReportHTML([], [], [base], [], "personal", { I: resolved({ marca }) });
  const expected = "Árbol &amp; &quot;Ñ&quot; &#39;&lt;/td&gt;&lt;img src=x onerror=&quot;fallo()&quot;&gt;&lt;!-- · Ref. 009";
  assert.equal(rows(html)[0][0], expected);
  assert.equal(html.split(expected).length, 2);
  assert.doesNotMatch(html, /<img src=x|&amp;(?:amp|lt|quot|gt|#39);|<[^>]+onerror=/);
});
test("Entidades literales conservan su texto y el ampersand independiente se escapa una vez", () => {
  const marca = "A & B &amp; &lt;img&gt; &#39; &quot;";
  const dict = { I: resolved({ marca }) };
  assert.equal(formatReportDates(at, [base], dict).pendingItems[0].vehicleLabel, marca + " · Ref. 009");
  const html = buildReportHTML([], [], [base], [], "personal", dict);
  assert.equal(rows(html)[0][0], "A &amp; B &amp;amp; &amp;lt;img&amp;gt; &amp;#39; &amp;quot; · Ref. 009");
});
test("Sin diccionario la fila general no busca la ficha disponible en el inventario", () => {
  const html = buildReportHTML([{ id: "009", ...full, kilometraje: 100 }], [], [base], [], "general");
  assert.match(html, /Toyota/);
  assert.equal(rows(html)[0][0], fallback);
});
test("Referencia técnica textual se escapa una vez incluso sin entrada", () => {
  const html = buildReportHTML([], [], [{ ...base, vehicleId: "00<&>" }], [], "personal");
  assert.equal(rows(html)[0][0], "Vehículo · Ref. 00&lt;&amp;&gt;");
});
test("Etiquetas largas conservan procedencia, fecha, estado y reglas de paginación", () => {
  const modelo = "Vehículo".repeat(80);
  const id = "009" + "X".repeat(160);
  const html = compare({ ...base, vehicleId: id }, { I: {
    status: "resolved", vehicleId: id, identity: { vehicleId: id, source: "current_vehicle", modelo },
  } }, `${modelo} — Ficha actual · Ref. ${id}`);
  const [cells] = rows(html);
  assert.equal(cells.length, 6);
  assert.equal(cells[3], "17-07-2026 · 23:00 h");
  assert.match(cells[4], /badge-warning[^>]*>\s*Pendiente/);
  assert.match(html, /thead\s*\{[^}]*display: table-header-group/);
  assert.match(html, /tr\s*\{[^}]*page-break-inside: avoid/);
  assert.match(html, /td\s*\{[^}]*overflow-wrap: anywhere/);
  assert.doesNotMatch(html, /text-overflow:\s*ellipsis/);
});
test("Sin inspecciones no se vuelcan entradas sobrantes", () => {
  const html = buildReportHTML([], [], [], [], "personal", { I: resolved({ marca: "CENTINELA" }) });
  assert.deepEqual(rows(html), [["No hay registros disponibles."]]);
  assert.doesNotMatch(html, /CENTINELA/);
});

async function prepare(user) {
  native.resetPdfMock();
  const data = await fixtures.seedReportStorage();
  const own = { ...data.currentInspections[0], id: "I", vehicleId: "009", fecha: at };
  const prior = { ...own, id: "prev" };
  const legacy = { ...data.legacyInspections[0], vehicleId: "009" };
  const foreign = { ...data.currentInspections[2], vehicleId: "9", trabajadorNombre: "AJENO" };
  const fleet = [
    { ...data.vehicles[0], id: "009", ...full, marca: "FichaModificada" },
    { ...data.vehicles[1], id: "9", ...full, marca: "OtraMarca" },
    { ...data.vehicles[0], id: "privado", marca: "InventarioExclusivo" },
  ];
  await save("vehicles", fleet);
  await save("segea_user_session", { userId: user.id });
  assert.equal((await loadSession()).id, user.id);
  return { own, prior, legacy, foreign, fleet };
}
function captured(inspection, fields = full) {
  return { ...inspection, evidenciaRevisionTecnica: { fechaEvaluacion: at },
    identidadVehicular: { version: 1, capturedAt: at, vehicleId: inspection.vehicleId, ...fields } };
}
test("Los tres roles no administrativos excluyen campos privados de la propia ficha contextual", async () => {
  const privateFields = {
    nfcId: "PRIV-NFC", qrId: "PRIV-QR", color: "PRIV-COLOR", anio: 1987,
    kilometraje: 812345, kilometrajeActualizadoPorId: "PRIV-ID", kilometrajeActualizadoPorNombre: "PRIV-NOMBRE",
    ultimaInspeccionKilometrajeId: "PRIV-INSPECCION", kilometrajeUltimaMantencion: 811234,
    kilometrajeProximaMantencion: 823456, intervaloMantencionKm: 12222, umbralAlertaMantencionKm: 4321,
    ultimaMantencionId: "PRIV-MANTENCION", proyectoId: "PRIV-PROYECTO", proyectoNombre: "PRIV-OBRA",
    observaciones: "PRIV-NOTA", foto: "PRIV-FOTO", permisoCirculacion: "2091-01-01", soap: "2092-02-02",
    revisionTecnica: "2093-03-03T12:00:00Z", mantencion: "2094-04-04T12:00:00Z",
    fechaActualizacionKilometraje: "2095-05-05", fechaUltimaMantencion: "2096-06-06",
  };
  for (const user of [fixtures.REPORT_WORKER, fixtures.REPORT_INSPECTOR, fixtures.REPORT_SUPERVISOR]) {
    const { own, fleet } = await prepare(user);
    await save("vehicles", [{ ...fleet[0], ...privateFields }, ...fleet.slice(1)]);
    await save("inspections", [own]);
    await generateReportPDF();
    const html = native.getPdfCalls("printToFileAsync")[0].options.html;
    assert.equal(rows(html)[0][0], "AA-BB-11 · FichaModificada Hilux — Ficha actual · Ref. 009");
    assert.doesNotMatch(html, /PRIV-|209[1-6]|InventarioExclusivo|OtraMarca/);
    for (const value of Object.values(privateFields).filter(Number.isInteger)) {
      assert.ok(!html.includes(String(value)) && !html.includes(value.toLocaleString("es-CL")));
    }
  }
});
for (const user of [fixtures.REPORT_WORKER, fixtures.REPORT_INSPECTOR,
  fixtures.REPORT_SUPERVISOR, fixtures.REPORT_ADMIN]) {
  test(`Exportación real con impresión simulada · ${user.rol}`, async () => {
    const { own, prior, legacy, foreign } = await prepare(user);
    await save("inspections", [captured(own), prior, legacy, foreign]);
    const admin = user.rol === "administrador";
    const historical = admin || user.rol === "inspector";
    const personal = user.rol === "trabajador";
    await generateReportPDF();
    const calls = native.getPdfCalls("printToFileAsync");
    assert.equal(calls.length, 1);
    const html = calls[0].options.html;
    const expected = ["AA-BB-11 · Toyota Hilux", "AA-BB-11 · FichaModificada Hilux — Ficha actual · Ref. 009"];
    if (historical) expected.push("Información histórica incompleta · Ref. 009");
    if (!personal) expected.push("AA-BB-11 · OtraMarca Hilux — Ficha actual · Ref. 9");
    assert.deepEqual(rows(html).map(c => c[0]), expected);
    assert.equal(html.includes("InventarioExclusivo"), admin);
    assert.equal(html.includes("<h2>Vehículos</h2>"), admin);
    assert.equal(html.includes("REPORT-PRIVATE-TASK"), admin);
    assert.equal(html.includes("REPORT-PRIVATE-MEMBER"), admin);
    assert.equal(html.includes("Registros históricos:"), historical);
    assert.equal(html.includes("Inspector histórico de prueba"), historical);
    assert.equal(html.includes("OtraMarca"), !personal);
    assert.equal(html.includes("AJENO"), !personal);
    assert.match(html, new RegExp("Inspecciones\\s*</div>\\s*<div class=\"card-value\">\\s*" + expected.length + "\\s*</div>"));
    if (admin) assert.equal(html.match(/<table>/g).length, 5);
  });
}
test("Mismo snapshot, dos capturas distintas sin ficha, sin mutar ni consultar almacenamiento", async () => {
  const { own } = await prepare(fixtures.REPORT_WORKER);
  await save("inspections", [captured(own), captured({ ...own, id: "B" }, { patente: "CC-DD-22" })]);
  await save("vehicles", []);
  const snapshot = await loadReportSnapshot();
  const before = JSON.stringify(snapshot);
  const operations = getOperationCounts();
  const screen = formatReportDates(snapshot.generatedAt, snapshot.inspections, snapshot.vehicleIdentities);
  const labels = rows(render(snapshot)).map(c => c[0]);
  assert.deepEqual(labels, ["AA-BB-11 · Toyota Hilux", "CC-DD-22"]);
  assert.deepEqual(labels, screen.pendingItems.map(item => item.vehicleLabel));
  assert.equal(JSON.stringify(snapshot), before);
  assert.deepEqual(getOperationCounts(), operations);
});
test("La evidencia dañada o mínima no se completa desde el inventario administrativo", async () => {
  const { own } = await prepare(fixtures.REPORT_ADMIN);
  await save("inspections", [captured(own, { marca: "CENTINELA", version: 99 }), captured({ ...own, id: "B" }, {})]);
  const html = render(await loadReportSnapshot());
  assert.deepEqual(rows(html).map(c => c[0]), [mismatch, mismatch]);
  assert.match(html, /FichaModificada/);
  assert.doesNotMatch(html, /CENTINELA/);
});
