const { test } = require("node:test");
const assert = require("node:assert/strict");
const environment = require("./setupTestEnvironment.cjs");

environment.installTestEnvironment();
const { formatReportVehicleIdentity: format } = require("../../src/utils/reportVehicleIdentity.ts");
environment.restoreTestEnvironment();

const original = Object.freeze({
  source: "inspection_snapshot",
  vehicleId: "1",
  patente: "AA-BB-11",
  marca: "Toyota",
  modelo: "Hilux",
});
const resolved = (identity = original, vehicleId = "1") => ({ status: "resolved", vehicleId, identity });
const inconsistent = "Referencia vehicular inconsistente · Ref. 1";

for (const [name, fields, expected] of [
  ["Instantánea completa", {}, "AA-BB-11 · Toyota Hilux"],
  ["Ficha actual", { source: "current_vehicle" }, "AA-BB-11 · Toyota Hilux — Ficha actual · Ref. 1"],
  ["Solo patente", { marca: "", modelo: undefined }, "AA-BB-11"],
  ["Solo marca y modelo", { patente: undefined }, "Toyota Hilux · Ref. 1"],
  ["Solo marca", { patente: "", modelo: "  " }, "Toyota · Ref. 1"],
  ["Solo modelo en ficha actual", { source: "current_vehicle", patente: "", marca: "" }, "Hilux — Ficha actual · Ref. 1"],
  ["Patente y marca", { modelo: "" }, "AA-BB-11 · Toyota"],
  ["Patente y modelo", { marca: "  " }, "AA-BB-11 · Hilux"],
  ["Campos vacíos", { patente: "", marca: "", modelo: "" }, inconsistent],
  ["Campos en blanco", { patente: " ", marca: "\t", modelo: "   " }, inconsistent],
  ["Fuente desconocida", { source: "other" }, inconsistent],
  ["Fuentes múltiples", { source: ["inspection_snapshot", "current_vehicle"] }, inconsistent],
  ["Identificador diferente", { vehicleId: "01" }, inconsistent],
  ["Ficha ajena", { source: "current_vehicle", vehicleId: "2" }, inconsistent],
  ["Identificador numérico en evidencia", { vehicleId: 1 }, inconsistent],
  ["Texto plano sin escape HTML", { marca: "<A&B>", modelo: "'X'" }, "AA-BB-11 · <A&B> 'X'"],
]) {
  test(name, () => assert.equal(format(resolved({ ...original, ...fields })), expected));
}

for (const [status, expected] of [
  ["unidentified", "Vehículo no identificado"],
  ["unavailable", "Vehículo no disponible · Ref. 1"],
  ["historical_incomplete", "Información histórica incompleta · Ref. 1"],
  ["inconsistent", inconsistent],
  ["restricted", "Vehículo · Ref. 1"],
  ["unknown", "Vehículo no identificado"],
]) {
  test(`El estado ${status} ignora cualquier identidad añadida`, () => {
    const row = status === "unidentified" ? { status } : { status, vehicleId: "1" };
    assert.equal(format(row), expected);
    assert.equal(format({ ...row, identity: original }), expected);
  });
}

test("Restricción sin consultar datos ajenos ni revelar su existencia", () => {
  const row = { ...original, status: "restricted", vehicleId: "009" };
  assert.equal(format({ ...row, identity: original }), "Vehículo · Ref. 009");
  Object.defineProperty(row, "identity", { get() { assert.fail("Lectura restringida"); } });
  assert.equal(format(row), "Vehículo · Ref. 009");
});

test("Nunca sustituye la referencia ausente por el ID de la ficha", () => {
  for (const vehicleId of [undefined, null, "", " ", " 1", 1, {}, ["1"]]) {
    for (const status of ["resolved", "restricted", "historical_incomplete"]) {
      assert.equal(format({ status, vehicleId, identity: original }), "Vehículo no identificado");
    }
  }
});

test("Conserva ceros iniciales y no aproxima referencias", () => {
  const identity = { ...original, vehicleId: "009", patente: "" };
  assert.equal(format(resolved(identity, "009")), "Toyota Hilux · Ref. 009");
  assert.equal(format(resolved(identity, "9")), "Referencia vehicular inconsistente · Ref. 9");
});

test("No elige candidatos duplicados ni convierte valores inesperados", () => {
  for (const identity of [null, {}, [original, original], false, "1"]) {
    assert.equal(format(resolved(identity)), inconsistent);
  }
  for (const field of ["marca", "modelo", "patente"]) {
    for (const value of [1, false, null, {}, ["texto"]]) {
      assert.equal(format(resolved({ ...original, [field]: value })), inconsistent);
    }
  }
  for (const value of [null, undefined, 1, [], "1"]) assert.equal(format(value), "Vehículo no identificado");
});

test("Resultado determinista sin cambios en el original ni referencias retenidas", () => {
  const row = Object.freeze(resolved(Object.freeze({ ...original, marca: " Toyota " })));
  const before = structuredClone(row);
  const first = format(row);
  assert.equal(first, "AA-BB-11 · Toyota Hilux");
  format({ status: "restricted", vehicleId: "1" });
  assert.equal(format(row), first);
  assert.deepEqual(row, before);
});
