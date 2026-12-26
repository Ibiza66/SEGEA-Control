const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { compileFunction } = require("node:vm");
const ts = require("typescript");
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const environment = require("./setupTestEnvironment.cjs");
const { getOperationCounts } = require("./mockAsyncStorage.cjs");
environment.installTestEnvironment();
const { formatReportDates } = require("../../src/utils/reportPresentation.ts");
environment.restoreTestEnvironment();

const generatedAt = "2026-01-18T03:00:00Z";
const row = Object.freeze({
  id: "I", vehicleId: "009", trabajadorNombre: "Nombre de prueba",
  fecha: "2026-07-18T03:00:00Z", fechaRevision: generatedAt,
});
const reference = "Vehículo · Ref. 009";
const inconsistent = "Referencia vehicular inconsistente · Ref. 009";
const full = { patente: "AA-BB-11", marca: "Toyota", modelo: "Hilux" };
function resolved(fields = full, source = "inspection_snapshot") {
  return { status: "resolved", vehicleId: "009", identity: { vehicleId: "009", source, ...fields } };
}
function label(projection, inspection = row) {
  return formatReportDates(generatedAt, [inspection], { [inspection.id]: projection })
    .pendingItems[0].vehicleLabel;
}

for (const [name, projection, expected] of [
  ["Instantánea completa", resolved(), "AA-BB-11 · Toyota Hilux"],
  ["Instantánea parcial", resolved({ marca: "Toyota" }), "Toyota · Ref. 009"],
  ["Ficha actual", resolved(full, "current_vehicle"), "AA-BB-11 · Toyota Hilux — Ficha actual · Ref. 009"],
  ["Referencia inexistente", { status: "unavailable", vehicleId: "009" }, "Vehículo no disponible · Ref. 009"],
  ["Histórica sin evidencia", { status: "historical_incomplete", vehicleId: "009" }, "Información histórica incompleta · Ref. 009"],
  ["Referencia inconsistente", { status: "inconsistent", vehicleId: "009" }, inconsistent],
  ["Restringida aunque incluya descriptores", { ...resolved(), status: "restricted" }, reference],
  ["Sin identificar", { status: "unidentified" }, "Vehículo no identificado"],
  ["Referencia exterior diferente", { ...resolved(), vehicleId: "9" }, inconsistent],
  ["Identidad interior diferente", resolved({ ...full, vehicleId: "9" }), inconsistent],
  ["Identidad incompleta", { status: "resolved", vehicleId: "009" }, inconsistent],
  ["Fuente desconocida", resolved(full, "otra"), inconsistent],
  ["Proyección nula", null, reference],
  ["Descriptores especiales como texto plano", resolved({ marca: "A&B <X>" }), "A&B <X> · Ref. 009"],
]) {
  test(name, () => assert.equal(label(projection), expected));
}

test("Una referencia inutilizable no se sustituye por el ID proyectado", () => {
  for (const vehicleId of [null, undefined, 9, "", " 009"]) {
    assert.equal(label(resolved(), { ...row, vehicleId }), "Vehículo no identificado");
  }
});

test("Sin entrada propia no busca en otras inspecciones del mismo vehículo", () => {
  const dict = Object.create({ I: resolved() });
  dict.otra = resolved({ marca: "AJENA" });
  for (const source of [dict, {}, undefined]) {
    assert.equal(formatReportDates(generatedAt, [row], source).pendingItems[0].vehicleLabel, reference);
  }
});

test("Descarta identidades heredadas y no ejecuta accesores", () => {
  const inherited = Object.create(resolved().identity);
  assert.equal(label({ ...resolved(), identity: inherited }), inconsistent);
  const dict = Object.defineProperty({}, row.id, { get() { assert.fail("Acceso indirecto"); } });
  assert.equal(formatReportDates(generatedAt, [row], dict).pendingItems[0].vehicleLabel, reference);
});

test("Identificadores especiales exigen una propiedad propia", () => {
  for (const id of ["__proto__", "constructor", "prototype", "toString", "hasOwnProperty"]) {
    const inspection = { ...row, id };
    const dict = Object.create(null);
    dict[id] = resolved();
    const present = formatReportDates(generatedAt, [inspection], dict).pendingItems[0];
    assert.equal(present.inspectionId, id);
    assert.equal(present.vehicleLabel, "AA-BB-11 · Toyota Hilux");
    assert.equal(formatReportDates(generatedAt, [inspection], {}).pendingItems[0].vehicleLabel, reference);
  }
});

test("Dos inspecciones del mismo vehículo conservan orden, identidad, nombre, ID y realización", () => {
  const pending = Object.freeze([row, Object.freeze({ ...row, id: "B", fecha: "2026-07-20" })]);
  const dict = { B: resolved({ patente: "CC-DD-22" }), I: resolved(), oculta: resolved({ marca: "AJENA" }) };
  const before = structuredClone(dict);
  const result = formatReportDates(generatedAt, pending, dict);
  assert.deepEqual(result.pendingItems, [
    { inspectionId: "I", title: row.trabajadorNombre, vehicleLabel: "AA-BB-11 · Toyota Hilux",
      subtitle: "17-07-2026 · 23:00 h" },
    { inspectionId: "B", title: row.trabajadorNombre, vehicleLabel: "CC-DD-22", subtitle: "20-07-2026" },
  ]);
  assert.deepEqual(result, formatReportDates(generatedAt, pending, dict));
  assert.deepEqual(dict, before);
});

test("Nombre y etiqueta extensos conservan el texto y la procedencia completa", () => {
  const long = "Descripción extensa ".repeat(30).trim();
  const [item] = formatReportDates(generatedAt, [{ ...row, trabajadorNombre: long }], {
    I: resolved({ ...full, modelo: long }, "current_vehicle"),
  }).pendingItems;
  assert.equal(item.title, long);
  assert.equal(item.vehicleLabel, `AA-BB-11 · Toyota ${long} — Ficha actual · Ref. 009`);
});

test("Lista vacía y pendientes no consultan almacenamiento ni cargan el servicio vehicular", () => {
  const before = getOperationCounts();
  const dict = { I: resolved() };
  assert.deepEqual(formatReportDates(generatedAt, [], dict).pendingItems, []);
  formatReportDates(generatedAt, [row], dict);
  assert.deepEqual(getOperationCounts(), before);
  assert.equal(require.cache[require.resolve("../../src/services/vehicle.service.ts")], undefined);
});

// Renderizar el TSX real con sustitutos locales de React Native. No mide el diseño en Android.
function renderSection(items) {
  const fileName = require.resolve("../../src/components/reports/ReportSection.tsx");
  const { outputText } = ts.transpileModule(readFileSync(fileName, "utf8"), {
    fileName,
    compilerOptions: {
      jsx: ts.JsxEmit.ReactJSX,
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  });
  const native = {
    StyleSheet: { create: styles => styles },
    View: "div",
    Text({ children, numberOfLines, ellipsizeMode }) {
      assert.equal(numberOfLines, undefined);
      assert.equal(ellipsizeMode, undefined);
      return React.createElement("span", null, children);
    },
  };
  const exports = {};
  compileFunction(outputText, ["require", "exports"], { filename: fileName })(
    name => name === "react-native" ? native : require(name), exports
  );
  const before = structuredClone(items);
  const html = renderToStaticMarkup(React.createElement(exports.default, { title: "Sección", items }));
  assert.deepEqual(items, before);
  return [...html.matchAll(/<span>(.*?)<\/span>/gs)].map(match => match[1]);
}

test("ReportSection conserva nombre, ficha actual extensa y fecha en ese orden", () => {
  const nombre = "Nombre largo ".repeat(30).trim();
  const modelo = "Modelo extenso ".repeat(30).trim();
  const { pendingItems } = formatReportDates(generatedAt, [{ ...row, trabajadorNombre: nombre }], {
    I: resolved({ ...full, modelo }, "current_vehicle"),
  });
  assert.deepEqual(renderSection(pendingItems), [
    "Sección", nombre, `AA-BB-11 · Toyota ${modelo} — Ficha actual · Ref. 009`, "17-07-2026 · 23:00 h",
  ]);
});

test("ReportSection conserva las tareas sin una línea de identidad vehicular", () => {
  assert.deepEqual(renderSection([{ title: "Mantención", subtitle: "Pendiente" }]),
    ["Sección", "Mantención", "Pendiente"]);
});
