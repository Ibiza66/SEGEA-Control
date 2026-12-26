const { test } = require("node:test");
const assert = require("node:assert/strict");
const environment = require("./setupTestEnvironment.cjs");

environment.installTestEnvironment();
const {
  formatCivilDate,
  formatInstantDate,
  formatInstantDateTime,
  formatInspectionDate,
} = require("../../src/utils/dateFormatting.ts");
const { buildReportHTML } = require("../../src/templates/reportTemplate.ts");
environment.restoreTestEnvironment();

const all = [formatCivilDate, formatInstantDate, formatInstantDateTime, formatInspectionDate];
const instantFormats = [formatInstantDate, formatInstantDateTime, formatInspectionDate];
const confirmed = Object.freeze({ historicalOrder: "DMY" });

for (const [scenario, input, expected] of [
  ["invierno", "2026-07-18T10:30:00.000Z", "18-07-2026 · 06:30 h"],
  ["verano", "2026-01-18T10:30:00Z", "18-01-2026 · 07:30 h"],
  ["día anterior en invierno", "2026-07-18T03:00:00Z", "17-07-2026 · 23:00 h"],
  ["día anterior en verano", "2026-01-18T02:00:00Z", "17-01-2026 · 23:00 h"],
  ["fin de año sin redondeo", "2026-01-01T02:59:59.999999Z", "31-12-2025 · 23:59 h"],
  ["medianoche de verano", "2026-01-01T03:00Z", "01-01-2026 · 00:00 h"],
  ["medianoche de invierno", "2026-07-18T04:00:00Z", "18-07-2026 · 00:00 h"],
  ["antes del adelanto", "2026-09-06T03:59:59Z", "05-09-2026 · 23:59 h"],
  ["después del adelanto", "2026-09-06T04:00:00Z", "06-09-2026 · 01:00 h"],
  ["antes del retroceso", "2026-04-05T02:59:59Z", "04-04-2026 · 23:59 h"],
  ["después del retroceso", "2026-04-05T03:00:00Z", "04-04-2026 · 23:00 h"],
  ["desplazamiento positivo", "2026-07-18T16:00:00+05:30", "18-07-2026 · 06:30 h"],
  ["desplazamiento negativo", "2026-07-18T06:30:00.1-04:00", "18-07-2026 · 06:30 h"],
  ["desplazamiento compacto", "2026-07-18T06:30-0400", "18-07-2026 · 06:30 h"],
  ["desplazamiento en horas", "2026-07-18T06:30-04", "18-07-2026 · 06:30 h"],
  ["instante de época explícito", "1970-01-01T00:00:00Z", "31-12-1969 · 21:00 h"],
]) {
  test(scenario, () => {
    assert.equal(formatInstantDateTime(input), expected);
    assert.equal(formatInstantDate(input), expected.slice(0, 10));
    assert.equal(formatInspectionDate(input), expected);
    assert.equal(formatCivilDate(input), "Fecha inválida");
  });
}

test("Los días civiles no adquieren hora ni cambian de zona", () => {
  for (const [input, expected] of [
    ["2026-10-15", "15-10-2026"], ["2026-09-06", "06-09-2026"],
    ["2000-02-29", "29-02-2000"], ["2024-02-29", "29-02-2024"],
  ]) {
    assert.equal(formatCivilDate(input), expected);
    assert.equal(formatInspectionDate(input), expected);
    assert.equal(formatInstantDate(input), "Fecha inválida");
    assert.equal(formatInstantDateTime(input), "Fecha inválida");
  }
});

test("Calendario estricto sin normalización de días inexistentes", () => {
  for (const day of ["1900-02-29", "2100-02-29", "2026-02-30", "2026-04-31",
    "2026-00-01", "2026-13-01", "2026-03-00", "0000-01-01", "2026-1-01"]) {
    assert.equal(formatCivilDate(day), "Fecha inválida");
    assert.equal(formatInspectionDate(day), "Fecha inválida");
    assert.equal(formatInstantDateTime(day + "T10:30:00Z"), "Fecha inválida");
  }
});

test("El orden histórico se confirma por procedencia y conserva solo el día", () => {
  for (const format of [formatCivilDate, formatInspectionDate]) {
    for (const input of ["04/05/2026", "04-05-2026", "15-10-2026"]) {
      assert.equal(format(input), "Fecha sin confirmar");
      assert.equal(format(input, confirmed), input.replaceAll("/", "-"));
    }
    assert.equal(format("29/02/2024", confirmed), "29-02-2024");
    assert.equal(format("02/13/2026", confirmed), "Fecha inválida");
    assert.equal(format("31/04/2026"), "Fecha inválida");
    assert.equal(format("29-02-2025", confirmed), "Fecha inválida");
    assert.equal(format("04-05/2026", confirmed), "Fecha inválida");
  }
});

test("Una hora válida sin zona no recibe una zona implícita", () => {
  for (const input of ["2026-07-18T10:30", "2026-07-18T10:30:00.123"]) {
    for (const format of instantFormats) assert.equal(format(input), "Fecha sin confirmar");
  }
});

test("Rechaza horas y desplazamientos imposibles o incompletos", () => {
  for (const suffix of ["24:00:00Z", "10:60Z", "10:30:60Z", "10:30:00.Z", "25:00",
    "10:30+24:00", "10:30-03:60", "10:30+03:", "10:30+3", "10:30Zextra"]) {
    for (const format of instantFormats) {
      assert.equal(format("2026-07-18T" + suffix), "Fecha inválida", suffix);
    }
  }
});

test("Distingue ausencia de valores inválidos sin coerción a 1970", () => {
  for (const format of all) {
    for (const value of [null, undefined, "", " \n\t"]) {
      assert.equal(format(value), "Sin registrar");
    }
    for (const value of [0, 123456, NaN, false, [], {}, new Date(NaN), Object.create(Date.prototype), "<b>texto</b>",
      { toString() { throw new Error("No convertir"); } }]) {
      assert.equal(format(value), "Fecha inválida");
    }
  }
});

test("Date conserva su instante, segundos y milisegundos", () => {
  const original = "2026-07-18T10:30:59.987Z";
  const date = Object.freeze(new Date(original));
  assert.equal(formatInstantDate(date), "18-07-2026");
  assert.equal(formatInstantDateTime(date), "18-07-2026 · 06:30 h");
  assert.equal(formatInspectionDate(date), "18-07-2026 · 06:30 h");
  assert.equal(formatCivilDate(date), "Fecha inválida");
  assert.equal(date.toISOString(), original);
});

test("Coincide con las celdas válidas de la plantilla PDF existente", () => {
  const dates = ["2026-07-18T10:30:00.000Z", "2026-01-18T02:00:00Z",
    "2026-07-18T04:00:00Z", "2026-10-15", "15-10-2026"];
  const rows = dates.map((fecha, index) => ({
    id: String(index), vehicleId: "V", estado: "Pendiente", fecha,
  }));
  const html = buildReportHTML([], [], rows, [], "personal");
  const cells = [...html.matchAll(/<tr>([\s\S]*?)<\/tr>/g)]
    .map(row => [...row[1].matchAll(/<td(?:\s[^>]*)?>([\s\S]*?)<\/td>/g)])
    .filter(row => row.length === 6)
    .map(row => row[3][1].trim());
  assert.deepEqual(cells, dates.map(value => formatInspectionDate(value, confirmed)));
});
