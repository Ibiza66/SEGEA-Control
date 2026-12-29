"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
require("./setupTestEnvironment.cjs").installTestEnvironment();
const f = require("./inspectionWorkflowFixtures.cjs");
const { checklistCatalog } = require("../../src/config/checklistCatalog.ts");
const { provisionalMapping, rPrev05Mapping } = require("../../src/config/operationalMappings.ts");
const { evaluateOperationalConditions: evaluate, R_PREV_05_DIAGNOSTIC_VERSION } =
  require("../../src/services/operationalEvaluation.service.ts");

const day = "2028-02-29";
const yesterday = "2028-02-28";
const instant = "2028-03-01T01:00:00.000Z"; // Aún es 29 en Santiago.
const ref = rPrev05Mapping.plantilla;
const template = checklistCatalog.resolve([ref]);
const pending = "informacion_insuficiente";
const critical = "incumplimiento_critico";

function draft() {
  return {
    id: "001", vehicleId: "007", origen: "check-in",
    versionMotor: R_PREV_05_DIAGNOSTIC_VERSION, versionChecklist: ref.version,
    versionCorrespondencias: rPrev05Mapping.versionCorrespondencias,
    envio: structuredClone(checklistCatalog.start([ref])),
    identidadVehicular: { version: 1, vehicleId: "007", capturedAt: instant },
    evidenciaRevisionTecnica: {
      fechaEvaluacion: instant, diaEvaluacion: day, estado: "Vence hoy", diasRestantes: 0,
      fechaDocumental: day, precision: "mensual", mesDocumental: "2028-02", versionCalculo: "2.0",
    },
    evidenciaDocumental: {
      version: 1, inspectionId: "001", vehicleId: "007", fechaEvaluacion: "2028-02-29T22:00:00-03:00",
      diaEvaluacion: day, registro: {
        permisoVigenteHasta: day, soapVigenteHasta: day, completos: true,
        extintores: [{ id: "01", ubicacion: "cabina", vigenteHasta: day }],
      },
    },
    kilometrajeActual: 99400, kilometrajeAnterior: 98000, kilometrajeProximaMantencion: 100000,
    estadoProgramacionPreventiva: "registrada",
  };
}

function extra(row) {
  return { inspectionId: row.id, vehicleId: row.vehicleId, diaEvaluacion: day,
    lucesQuemadas: true, parabrisasQuebrado: true, aireAcondicionadoMalo: true };
}

function provisional() {
  return f.createWorkflowInspection({ id: "2", nombre: "Prueba", apellido: "Local" }, {
    checklist: f.createWorkflowChecklist({ brakeFailure: false }), versionReglas: "1.0-provisional",
  });
}

for (const failure of [false, true]) test("Compatibilidad provisional, falla de frenos " + failure, () => {
  const original = provisional();
  original.checklist = f.createWorkflowChecklist({ brakeFailure: failure });
  const previous = structuredClone(original);
  const versioned = { ...original, versionCorrespondencias: provisionalMapping.versionCorrespondencias };
  assert.deepEqual(evaluate(versioned), evaluate(original));
  assert.equal(evaluate(original).reglas.frenos, failure ? "critico" : "cumple");
  assert.deepEqual(original, previous);
});

for (const option of template.opciones) test("60 respuestas sin equivalencias para " + option.condicion, () => {
  const row = draft();
  row.envio.secciones = template.secciones.map(section => ({
    seccionId: section.id, aplicabilidad: "aplica",
    respuestas: section.preguntas.map(q => ({
      itemId: q.id, item: q.nombre, condicion: option.condicion, observacion: "Prueba",
    })),
  }));
  const original = structuredClone(row);
  const result = evaluate(row);
  assert.equal(result.resultado, pending);
  assert.equal(result.checklistCompleto, false);
  assert.deepEqual(result.criticas, []);
  assert.deepEqual(result.pendientes, ["neumaticos", "parabrisas", "aireAcondicionado", "luces", "frenos"]);
  assert.deepEqual(row, original);
});

test("El último día sigue vigente en Santiago y el borrador nunca autoriza", () => {
  const result = evaluate(draft());
  assert.equal(result.identidad, "verificada");
  for (const key of ["permisoCirculacion", "soap", "revisionTecnica", "extintores"]) {
    assert.equal(result.reglas[key], "cumple");
  }
  assert.equal(result.resultado, pending);
});

test("Vencimientos diarios y mensuales, tres fallas físicas y exceso simultáneos", () => {
  const row = draft();
  const docs = row.evidenciaDocumental.registro;
  docs.permisoVigenteHasta = docs.soapVigenteHasta = docs.extintores[0].vigenteHasta = yesterday;
  docs.extintores.push({ id: "02", ubicacion: "pick-up" });
  docs.completos = false;
  Object.assign(row.evidenciaRevisionTecnica, {
    fechaDocumental: "2028-01-31", mesDocumental: "2028-01", diasRestantes: -29, estado: "Vencida",
  });
  row.kilometrajeActual = 100501;
  const evidence = extra(row);
  const result = evaluate(row, evidence);
  assert.equal(result.resultado, critical);
  assert.deepEqual(result.criticas, ["permisoCirculacion", "soap", "revisionTecnica", "extintores",
    "parabrisas", "aireAcondicionado", "luces", "mantencionPreventiva"]);
  assert.deepEqual(result.pendientes, ["neumaticos", "frenos"]);
  result.criticas.length = 0;
  assert.equal(evaluate(row, evidence).criticas.length, 8);
});

test("F05 diaria vencida se conserva ante documentos ajenos o ausentes", () => {
  const row = draft();
  row.evidenciaRevisionTecnica = { versionCalculo: "1.0", fechaDocumental: yesterday,
    estado: "Vencida", fechaEvaluacion: instant, diaEvaluacion: day };
  row.evidenciaDocumental.vehicleId = "7";
  row.evidenciaDocumental.registro.soapVigenteHasta = yesterday;
  assert.deepEqual(evaluate(row).criticas, ["revisionTecnica"]);
  delete row.evidenciaDocumental;
  assert.deepEqual(evaluate(row).criticas, ["revisionTecnica"]);
});

test("La falta de F05 no oculta vencimientos independientes ni inventa fechas", () => {
  const row = draft();
  delete row.evidenciaRevisionTecnica;
  row.evidenciaDocumental.registro.soapVigenteHasta = yesterday;
  row.evidenciaDocumental.registro.permisoVigenteHasta = "2028-02-30";
  assert.deepEqual(evaluate(row, extra(row)).criticas, ["soap", "parabrisas", "aireAcondicionado", "luces"]);
  assert.equal(evaluate(row).reglas.permisoCirculacion, "pendiente");
  assert.equal(evaluate(row).reglas.revisionTecnica, "pendiente");
});

test("Sin registro documental ni objetivo no se sustituyen por valores externos", () => {
  const row = draft();
  delete row.evidenciaDocumental;
  delete row.kilometrajeProximaMantencion;
  const result = evaluate(row, { inspectionId: row.id, vehicleId: row.vehicleId, diaEvaluacion: day,
    objetivoPreventivo: 100, permisoVigenteHasta: yesterday, soapVigenteHasta: day });
  assert.equal(result.resultado, pending);
  assert.equal(result.reglas.mantencionPreventiva, "pendiente");
  assert.equal(result.reglas.permisoCirculacion, "pendiente");
  assert.equal(result.reglas.soap, "pendiente");
});

for (const delta of [-601, -600, -1, 0, 1, 499, 500, 501]) test("F06 con diferencia " + delta, () => {
  const row = draft();
  row.kilometrajeActual = 100000 + delta;
  const expected = delta > 500 ? "critico" : delta > 0 ? "pendiente" : "cumple";
  assert.equal(evaluate(row).reglas.mantencionPreventiva, expected);
  const conflict = { inspectionId: row.id, vehicleId: row.vehicleId, diaEvaluacion: day, objetivoPreventivo: 200000 };
  assert.equal(evaluate(row, conflict).reglas.mantencionPreventiva, delta > 500 ? "critico" : "pendiente");
  if (delta > 0) {
    row.evidenciaTolerancia = { resultado: "Favorable" };
    assert.equal(evaluate(row).reglas.mantencionPreventiva, "pendiente");
  }
});

test("Exceso acreditado prevalece ante defectos auxiliares y referencias físicas ajenas", () => {
  const row = draft();
  row.kilometrajeActual = 100501;
  row.estadoProgramacionPreventiva = "datos_invalidos";
  for (const invalid of [{ vehicleId: "7" }, { inspectionId: "1" }, { diaEvaluacion: yesterday },
    { diaEvaluacion: undefined }, { diaEvaluacion: "2028-02-30" }]) {
    assert.deepEqual(evaluate(row, { ...extra(row), ...invalid }).criticas, ["mantencionPreventiva"]);
  }
  row.identidadVehicular.vehicleId = "7";
  assert.equal(evaluate(row, extra(row)).resultado, pending);
});

for (const [name, change] of [
  ["versión de motor", { versionMotor: "otra" }],
  ["versión de reglas provisional", { versionReglas: "1.0-provisional" }],
  ["correspondencia ausente", { versionCorrespondencias: undefined }],
  ["correspondencia provisional", { versionCorrespondencias: provisionalMapping.versionCorrespondencias }],
  ["versión numérica", { versionChecklist: 7 }],
  ["doble origen de respuestas", { checklist: [] }],
  ["vínculo contradictorio", { vinculoChecklist: {} }],
  ["inspección migrada", { origen: "legacy" }],
]) test("Rechazo de " + name, () => assert.throws(() => evaluate({ ...draft(), ...change })));

test("No completa versiones ausentes ni reinterpreta un registro como otra plantilla", () => {
  const row = provisional();
  assert.throws(() => evaluate({ ...row, versionCorrespondencias: rPrev05Mapping.versionCorrespondencias }));
  assert.throws(() => evaluate({ ...row, versionReglas: "futura" }));
  const other = draft();
  other.envio.referencia = provisionalMapping.plantilla;
  assert.throws(() => evaluate(other));
  delete other.envio;
  assert.throws(() => evaluate(other));
});

test("No admite secciones repetidas, respuestas duplicadas ni puntos ajenos", () => {
  const row = draft();
  const [general, special] = row.envio.secciones;
  row.envio.secciones = [general, general];
  assert.throws(() => evaluate(row));
  row.envio.secciones = [general, special];
  const answer = { itemId: "general.01", item: "Luces Altas", condicion: "Bueno", observacion: "" };
  general.respuestas = [answer, answer];
  assert.throws(() => evaluate(row));
  general.respuestas = [{ ...answer, itemId: "especial.01" }];
  assert.throws(() => evaluate(row));
  general.respuestas = [{ ...answer, cumple: true }];
  assert.throws(() => evaluate(row));
});

// D01: las tres capturas pertenecen al mismo envío, aun con zonas distintas.
function expiredDraft() {
  const row = draft();
  Object.assign(row.evidenciaRevisionTecnica, {
    fechaDocumental: "2028-01-31", mesDocumental: "2028-01", diasRestantes: -29, estado: "Vencida",
  });
  row.evidenciaDocumental.registro.soapVigenteHasta = yesterday;
  row.kilometrajeActual = 100501;
  return row;
}

test("D01: marzo en F05 no convierte el último día de febrero bisiesto en vencido", () => {
  const row = draft();
  Object.assign(row.evidenciaRevisionTecnica, {
    fechaEvaluacion: "2028-03-02T01:00:00Z", diaEvaluacion: "2028-03-01", estado: "Vencida", diasRestantes: -1,
  });
  assert.equal(evaluate(row).resultado, pending);
  row.evidenciaDocumental.registro.soapVigenteHasta = yesterday;
  assert.deepEqual(evaluate(row, extra(row)).criticas, ["soap", "parabrisas", "aireAcondicionado", "luces"]);
});

for (const source of ["F05", "F07", "F09", "equivalentes"]) test("D01: aislamiento temporal " + source, () => {
  const row = expiredDraft();
  const different = "2028-03-01T01:00:00.0001Z";
  if (source === "F05") row.evidenciaRevisionTecnica.fechaEvaluacion = different;
  if (source === "F07") row.evidenciaDocumental.fechaEvaluacion = different;
  if (source === "F09") row.identidadVehicular.capturedAt = "2028-03-02T01:00:00Z";
  if (source === "equivalentes") row.identidadVehicular.capturedAt = "2028-03-01T10:00:00+09:00";
  const result = evaluate(row, extra(row));
  assert.equal(result.reglas.revisionTecnica, source === "F05" ? "pendiente" : "critico");
  assert.equal(result.reglas.soap, source === "F07" ? "pendiente" : "critico");
  for (const key of ["parabrisas", "aireAcondicionado", "luces", "mantencionPreventiva"])
    assert.equal(result.reglas[key], "critico");
});

test("D01: sin un instante corroborado no elegir entre dos capturas contradictorias", () => {
  const row = expiredDraft();
  delete row.identidadVehicular;
  row.evidenciaDocumental.fechaEvaluacion = "2028-02-29T23:00:00-03:00";
  const result = evaluate(row);
  assert.equal(result.reglas.revisionTecnica, "pendiente");
  assert.equal(result.reglas.soap, "pendiente");
});

for (const [label, capture, evaluation, civil] of [
  ["F05 con desplazamiento", instant, "2028-02-29T22:00:00-03:00", day],
  ["F09 en Tokio", "2028-03-01T10:00:00+09:00", instant, day],
  ["cambio de año", "2029-01-01T01:00:00Z", "2028-12-31T22:00:00-03:00", "2028-12-31"],
  ["fracciones equivalentes", "2028-03-01T01:00:00.0001Z", "2028-02-29T22:00:00.000100-03:00", day],
]) test("D02: identidad equivalente " + label, () => {
  const row = draft();
  row.identidadVehicular.capturedAt = capture;
  Object.assign(row.evidenciaRevisionTecnica, {
    fechaEvaluacion: evaluation, diaEvaluacion: civil, fechaDocumental: civil, mesDocumental: civil.slice(0, 7),
  });
  Object.assign(row.evidenciaDocumental, { fechaEvaluacion: capture, diaEvaluacion: civil });
  const original = structuredClone(row);
  const result = evaluate(row);
  assert.equal(result.identidad, "verificada");
  assert.equal(result.reglas.revisionTecnica, "cumple");
  assert.deepEqual(row, original);
  const { validStoredIdentity } = require("../../src/utils/inspectionVehicleIdentity.ts");
  assert.equal(validStoredIdentity(row), false);
  row.identidadVehicular.marca = " ";
  assert.equal(evaluate(row).identidad, "inconsistente");
});

for (const at of ["2028-03-01T01:00:00.0001Z", "2028-02-30T22:00:00-03:00",
  "2028-03-01T01:00:00", "2028-03-01T01:00:01Z"]) test("D02: fecha incompatible " + at, () => {
  for (const source of ["F05", "F09"]) {
    const row = expiredDraft();
    if (source === "F09") row.identidadVehicular.capturedAt = at;
    else row.evidenciaRevisionTecnica.fechaEvaluacion = at;
    const result = evaluate(row);
    assert.equal(result.identidad, "inconsistente");
    assert.equal(result.reglas.soap, "critico");
    assert.equal(result.reglas.mantencionPreventiva, "critico");
  }
});
