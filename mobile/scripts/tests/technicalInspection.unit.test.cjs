const { test } = require("node:test");
const assert = require("node:assert/strict");
const environment = require("./setupTestEnvironment.cjs");

environment.installTestEnvironment();
const { getTechnicalInspectionValidity: evaluate } =
  require("../../src/services/technicalInspection.service.ts");
environment.restoreTestEnvironment();

const today = "2026-12-01";
const utc = instante => ({ instante, calendario: "UTC" });
const local = instante => ({ instante, calendario: "local" });

for (const [expiry, estado, diasRestantes] of [
  ["2026-11-30", "Vencida", -1],
  ["2026-12-01", "Vence hoy", 0],
  ["2026-12-02", "Vigente", 1],
  ["2026-12-08", "Vigente", 7],
  ["2026-12-09", "Vigente", 8],
  ["2026-12-31", "Vigente", 30],
  ["2027-01-01", "Vigente", 31],
]) {
  test(`Vigencia documental a ${diasRestantes} días sin inferir aptitud`, () => {
    assert.deepEqual(evaluate(expiry, today), { estado, diasRestantes });
  });
}

test("Ausencia de fecha sin conversión al inicio de 1970", () => {
  for (const value of [null, undefined, "", "   "]) {
    assert.deepEqual(evaluate(value, today), {
      estado: "Sin información", diasRestantes: null, motivo: "ausente",
    });
  }
  assert.equal(evaluate("1970-01-01", today).estado, "Vencida");
});

test("Rechaza fechas imposibles, formatos no admitidos y objetos inválidos", () => {
  for (const value of [
    "2026-02-29", "1900-02-29", "2026-04-31", "2026-00-01", "2026-13-01",
    "2026-01-00", "0000-01-01", "01/02/2026", "2026-2-1", "texto",
    "2026-02-30T00:00:00.000Z", "2026-12-01T24:00:00Z", new Date(NaN),
    utc("2026-04-31T11:30:00.000Z"), local(null), 0, false,
  ]) {
    assert.deepEqual(evaluate(value, today), {
      estado: "Fecha inválida", diasRestantes: null,
    });
  }
});

test("Respeta las reglas de años bisiestos", () => {
  assert.equal(evaluate("2000-03-01", "2000-02-28").diasRestantes, 2);
  assert.equal(evaluate("2028-02-29", "2028-02-28").diasRestantes, 1);
});

test("Un instante histórico sin calendario conocido no acredita vigencia", () => {
  const date = new Date("2026-09-20");
  for (const value of [date, date.toJSON(), "2026-09-20T22:00:00Z"]) {
    assert.deepEqual(evaluate(value, today), {
      estado: "Sin información", diasRestantes: null, motivo: "calendario desconocido",
    });
  }
});

test("Conserva el día UTC de las fechas iniciales y su serialización", () => {
  const date = new Date("2026-09-20");
  for (const value of [date, date.toJSON()]) {
    assert.equal(evaluate(utc(value), "2026-09-20").estado, "Vence hoy");
  }
});

test("Respeta el día del selector local antes y después de serializar", () => {
  for (const hour of [0, 23]) {
    const date = new Date(2026, 8, 20, hour, 59);
    for (const value of [date, date.toJSON()]) {
      assert.equal(evaluate(local(value), "2026-09-20").estado, "Vence hoy");
    }
  }
});

test("Cuenta días civiles incluso al cambiar el horario y no muta las fechas", () => {
  for (const month of [3, 8]) {
    const start = new Date(2026, month, 1, 23, 30);
    const end = new Date(2026, month, 10, 1, 15);
    const times = [start.getTime(), end.getTime()];
    assert.equal(evaluate(local(end), local(start)).diasRestantes, 9);
    assert.deepEqual([start.getTime(), end.getTime()], times);
  }
});

test("Una referencia inválida o ambigua no se atribuye al documento", () => {
  for (const reference of [undefined, null, "2026-02-29", new Date(today)]) {
    assert.throws(() => evaluate(today, reference), RangeError);
  }
});
