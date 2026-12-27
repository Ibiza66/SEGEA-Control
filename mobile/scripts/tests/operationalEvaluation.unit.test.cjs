const { test, after } = require("node:test");
const assert = require("node:assert/strict");
const env = require("./setupTestEnvironment.cjs");
const f = require("./inspectionWorkflowFixtures.cjs");
env.installTestEnvironment();
after(() => env.restoreTestEnvironment());
const { evaluateOperationalConditions: evaluate } = require("../../src/services/operationalEvaluation.service.ts");
const { captureTolerance } = require("../../src/services/maintenanceTolerance.ts");

const day = "2028-02-29";
const expired = "2028-02-28";
const ok = "condiciones_evaluadas_cumplidas";
const pending = "informacion_insuficiente";
const critical = "incumplimiento_critico";

function sample() {
  const row = f.createWorkflowInspection({ id: "2", nombre: "Prueba", apellido: "Local" }, {
    fecha: day + "T12:00:00.000Z",
    checklist: f.createWorkflowChecklist({ brakeFailure: false }),
    evidenciaRevisionTecnica: {
      fechaDocumental: day, diaEvaluacion: day, fechaEvaluacion: day + "T12:00:00.000Z",
      versionCalculo: "2.0", precision: "mensual", mesDocumental: "2028-02", estado: "Vence hoy", diasRestantes: 0,
    },
  });
  // Datos sintéticos. Estos campos todavía no se capturan en la interfaz.
  const extra = {
    inspectionId: row.id, vehicleId: row.vehicleId, diaEvaluacion: day,
    permisoVigenteHasta: day, soapVigenteHasta: day,
    extintores: { completos: true, vigentesHasta: [day, "2028-03-10"] },
    parabrisasQuebrado: false, aireAcondicionadoMalo: false, lucesQuemadas: false,
  };
  return { row, extra };
}

function mark(row, id, condicion = "Malo") {
  Object.assign(row.checklist.find(i => i.itemId === id), {
    condicion, cumple: condicion === "Malo" ? false : null, observacion: "Prueba", motivoNoAplica: "Prueba",
  });
}

const causes = {
  permisoCirculacion: (_, e) => { e.permisoVigenteHasta = expired; },
  soap: (_, e) => { e.soapVigenteHasta = expired; },
  revisionTecnica: row => {
    row.evidenciaRevisionTecnica = { fechaDocumental: expired, diaEvaluacion: day,
      fechaEvaluacion: row.fecha, versionCalculo: "1.0", estado: "Vencida" };
  },
  extintores: (_, e) => { e.extintores.vigentesHasta.push(expired); },
  neumaticos: row => mark(row, "neumaticos"),
  parabrisas: (_, e) => { e.parabrisasQuebrado = true; },
  aireAcondicionado: (_, e) => { e.aireAcondicionadoMalo = true; },
  luces: (row, e) => { mark(row, "luces"); e.lucesQuemadas = true; },
  frenos: row => mark(row, "frenos"),
  mantencionPreventiva: row => { row.kilometrajeActual = 100501; },
};

for (const [name, fail] of Object.entries(causes)) {
  test("Causa independiente · " + name, () => {
    const { row, extra } = sample();
    assert.equal(evaluate(row, extra).resultado, ok);
    fail(row, extra);
    const result = evaluate(row, extra);
    assert.equal(result.resultado, critical);
    assert.deepEqual(result.criticas, [name]);
    assert.deepEqual(result.pendientes, []);
  });
}

test("Las diez causas persisten tras aprobación humana o resultado automático favorable", () => {
  const { row, extra } = sample();
  for (const fail of Object.values(causes)) fail(row, extra);
  const before = evaluate(row, extra);
  assert.deepEqual(before.criticas, Object.keys(causes));
  Object.assign(row, { estado: "Aprobada", estadoRevision: "Revisada", inspectorNombre: "Prueba",
    fechaRevision: "2028-03-01T10:00:00Z", resultadoAutomatico: "Aprobada" });
  assert.deepEqual(evaluate(row, extra), before);
});

test("13 buenos y campos genéricos no acreditan documentos, extintores ni averías específicas", () => {
  const { row } = sample();
  delete row.kilometrajeProximaMantencion;
  const result = evaluate(row);
  assert.equal(result.resultado, pending);
  assert.equal(result.checklistCompleto, true);
  assert.deepEqual(result.pendientes, ["permisoCirculacion", "soap", "extintores", "parabrisas",
    "aireAcondicionado", "luces", "mantencionPreventiva"]);
  assert.equal("autorizado" in result, false);
});

test("Luces malas, extintor malo o limpiaparabrisas no demuestran las causas específicas", () => {
  const { row, extra } = sample();
  for (const id of ["luces", "extintor", "limpiaparabrisas", "documentacion"]) mark(row, id);
  assert.deepEqual(evaluate(row).criticas, []);
  assert.equal(evaluate(row, extra).reglas.luces, "pendiente");
});

test("F05 mensual conserva el último día y vence al siguiente, sin usar el reloj local", () => {
  const { row, extra } = sample();
  assert.equal(evaluate(row, extra).reglas.revisionTecnica, "cumple");
  Object.assign(row.evidenciaRevisionTecnica, { diaEvaluacion: "2028-03-01", estado: "Vencida",
    fechaEvaluacion: "2028-03-01T12:00:00.000Z", diasRestantes: -1 });
  assert.equal(evaluate(row).reglas.revisionTecnica, "critico");
});

test("F05 ausente, inválida, desconocida o contradictoria no se reconstruye", () => {
  const { row, extra } = sample();
  const original = row.evidenciaRevisionTecnica;
  for (const change of [{ estado: "Vigente" }, { versionCalculo: "3.0" }, { diasRestantes: 3 },
    { mesDocumental: "2028-03" }, { precision: "diaria" }, { fechaDocumental: "2028-02-30" },
    { estado: "Sin información", fechaDocumental: null }, { diaEvaluacion: "" }]) {
    row.evidenciaRevisionTecnica = { ...original, ...change };
    assert.equal(evaluate(row, extra).reglas.revisionTecnica, "pendiente");
  }
  delete row.evidenciaRevisionTecnica;
  assert.equal(evaluate(row, extra).resultado, pending);
});

test("Otros documentos requieren día civil explícito y un inventario completo de extintores", () => {
  const { row, extra } = sample();
  for (const date of ["2028-02", "2027-02-29", "02/03/2028", null, 0, undefined, day + "T00:00:00Z"]) {
    extra.permisoVigenteHasta = extra.soapVigenteHasta = date;
    extra.extintores.vigentesHasta = [date];
    assert.deepEqual(evaluate(row, extra).pendientes, ["permisoCirculacion", "soap", "extintores"]);
  }
  extra.extintores.vigentesHasta = [];
  assert.equal(evaluate(row, extra).reglas.extintores, "pendiente");
  extra.extintores = { completos: false, vigentesHasta: [day] };
  assert.equal(evaluate(row, extra).reglas.extintores, "pendiente");
  extra.extintores.vigentesHasta.push(expired);
  assert.equal(evaluate(row, extra).resultado, critical);
});

function tolerance(row, excess, estadoGeneral = "Favorable") {
  row.kilometrajeActual = 100000 + excess;
  row.evidenciaTolerancia = captureTolerance(row, 100000, {
    vehicleId: row.vehicleId, kilometraje: row.kilometrajeActual, objetivo: 100000, estadoGeneral,
  });
}

for (const excess of [-600, 0, 1, 499, 500, 501]) {
  test("F06 · diferencia de " + excess + " km", () => {
    const { row, extra } = sample();
    row.kilometrajeActual = 100000 + excess;
    if (excess >= 1 && excess <= 500) {
      assert.equal(evaluate(row, extra).resultado, pending);
      tolerance(row, excess);
    }
    assert.equal(evaluate(row, extra).resultado, excess > 500 ? critical : ok);
  });
}

test("Controles desfavorables o no acreditados no crean una regla de rechazo adicional", () => {
  for (const id of ["nivel_aceite", "nivel_refrigerante", "general", "sin verificar"]) {
    const { row, extra } = sample();
    if (id.startsWith("nivel")) mark(row, id);
    tolerance(row, 500, id === "general" ? "Desfavorable" : id === "sin verificar" ? "No verificado" : "Favorable");
    assert.equal(evaluate(row, extra).resultado, pending);
  }
});

test("Tolerancia favorable no neutraliza frenos deficientes ni oculta datos faltantes", () => {
  const { row } = sample();
  tolerance(row, 1);
  mark(row, "frenos");
  const result = evaluate(row);
  assert.equal(result.resultado, critical);
  assert.deepEqual(result.criticas, ["frenos"]);
  assert.ok(result.pendientes.includes("soap"));
});

test("F06 no admite otra ficha, meta, exceso ni evidencia manipulada", () => {
  const { row, extra } = sample();
  tolerance(row, 10);
  const original = row.evidenciaTolerancia;
  for (const change of [{ vehicleId: "otro" }, { exceso: 0 }, { objetivo: 100009 },
    { aceite: "Malo" }, { estadoGeneral: "Desfavorable" }, { kilometraje: "100010" }]) {
    row.evidenciaTolerancia = { ...original, ...change };
    assert.equal(evaluate(row, extra).resultado, pending);
  }
});

test("Sin kilometrajes válidos o con fuentes incompatibles no hay cumplimiento", () => {
  const { row, extra } = sample();
  for (const value of [0, -1, 100000.5, "100000", undefined, null, NaN, Infinity]) {
    assert.equal(evaluate({ ...row, kilometrajeProximaMantencion: value }, extra).resultado, pending);
    assert.equal(evaluate({ ...row, kilometrajeActual: value }, extra).resultado, pending);
  }
  extra.objetivoPreventivo = 98000;
  assert.equal(evaluate(row, extra).resultado, pending);
  delete row.kilometrajeProximaMantencion;
  assert.equal(evaluate(row, extra).resultado, critical);
});

test("Respuestas ambiguas, duplicadas, faltantes o discordantes", () => {
  for (const condition of ["No aplica", "Con observaciones", undefined, "Malo", "Bueno"]) {
    const { row, extra } = sample();
    const item = row.checklist.find(i => i.itemId === "neumaticos");
    if (condition === "Bueno") row.checklist.push({ ...item, condicion: "Malo", cumple: false });
    else item.condicion = condition;
    assert.equal(evaluate(row, extra).resultado, pending);
    row.checklist = row.checklist.filter(i => i.itemId !== "neumaticos");
    assert.equal(evaluate(row, extra).checklistCompleto, false);
  }
});

test("Una respuesta incompleta fuera de las diez reglas tampoco habilita cumplimiento global", () => {
  const { row, extra } = sample();
  row.checklist = row.checklist.filter(i => i.itemId !== "botiquin");
  assert.equal(evaluate(row, extra).resultado, pending);
  mark(row, "frenos");
  assert.equal(evaluate(row, extra).resultado, critical);
});

test("Observaciones justificadas y No aplica válidos no confirman el estado de los frenos", () => {
  for (const value of ["No aplica", "Con observaciones"]) {
    const { row, extra } = sample();
    mark(row, "frenos", value);
    const result = evaluate(row, extra);
    assert.equal(result.checklistCompleto, true);
    assert.deepEqual(result.pendientes, ["frenos"]);
    assert.equal(result.resultado, pending);
  }
});

test("Contextos ajenos, registros migrados y tipos no booleanos no sirven de prueba", () => {
  const { row, extra } = sample();
  for (const change of [{ inspectionId: "otro" }, { vehicleId: 1 }, { diaEvaluacion: expired },
    { lucesQuemadas: 0 }, { parabrisasQuebrado: "false" }, { aireAcondicionadoMalo: null }]) {
    assert.equal(evaluate(row, { ...extra, ...change }).resultado, pending);
  }
  mark(row, "frenos");
  for (const change of [{ origen: "legacy" }, { identidadVehicular: { vehicleId: "otro" } }]) {
    assert.equal(evaluate({ ...row, ...change }, extra).resultado, pending);
  }
});

test("Evaluación repetible sin mutar ni compartir referencias de la evidencia", () => {
  const { row, extra } = sample();
  tolerance(row, 499);
  const original = structuredClone({ row, extra });
  const first = evaluate(row, extra);
  first.pendientes.push("soap");
  assert.equal(evaluate(row, extra).resultado, ok);
  assert.deepEqual({ row, extra }, original);
});

function identity(row) {
  return { version: 1, vehicleId: row.vehicleId, capturedAt: row.evidenciaRevisionTecnica.fechaEvaluacion };
}

test("D01 · F09 ausente no se reconstruye y una captura válida se comprueba sin cambios", () => {
  const { row, extra } = sample();
  assert.equal(evaluate(row, extra).identidad, "sin_captura");
  row.identidadVehicular = Object.freeze(identity(row));
  const original = structuredClone(row);
  assert.equal(evaluate(row, extra).identidad, "verificada");
  assert.deepEqual(row, original);
  row.identidadVehicular = { ...identity(row), capturedAt: "2028-02-29T12:00:00Z" };
  assert.equal(evaluate(row, extra).identidad, "inconsistente");
  assert.equal(evaluate(row, extra).resultado, pending);
});

test("D02 · medianoche de Santiago en verano, invierno y cambio de año", () => {
  for (const [civil, before, start] of [
    ["2028-01-01", "2028-01-01T02:59:59.999Z", "2028-01-01T03:00:00.000Z"],
    ["2028-07-01", "2028-07-01T03:59:59.999Z", "2028-07-01T04:00:00.000Z"],
  ]) {
    const { row } = sample();
    row.evidenciaRevisionTecnica = { versionCalculo: "1.0", estado: "Vence hoy",
      fechaDocumental: civil, diaEvaluacion: civil, fechaEvaluacion: before };
    assert.equal(evaluate(row).reglas.revisionTecnica, "pendiente");
    row.evidenciaRevisionTecnica.fechaEvaluacion = start;
    assert.equal(evaluate(row).reglas.revisionTecnica, "cumple");
  }
});

test("D02 · último instante de febrero bisiesto, desplazamiento explícito y primer día vencido", () => {
  const { row } = sample();
  const e = row.evidenciaRevisionTecnica;
  for (const instant of ["2028-03-01T02:59:59.999Z", "2028-02-29T23:59:59-03:00"]) {
    e.fechaEvaluacion = instant;
    assert.equal(evaluate(row).reglas.revisionTecnica, "cumple");
  }
  e.fechaEvaluacion = "2028-03-01T03:00:00Z";
  assert.equal(evaluate(row).reglas.revisionTecnica, "pendiente");
  Object.assign(e, { diaEvaluacion: "2028-03-01", diasRestantes: -1, estado: "Vencida" });
  assert.equal(evaluate(row).reglas.revisionTecnica, "critico");
});

test("D02 · no sustituir un instante desconocido con la fecha del checklist o de revisión", () => {
  const { row, extra } = sample();
  row.fechaRevision = row.fecha;
  for (const value of [undefined, null, day, day + "T12:00:00", "2028-02-30T10:00Z", 0]) {
    row.evidenciaRevisionTecnica.fechaEvaluacion = value;
    assert.equal(evaluate(row, extra).resultado, pending);
    assert.equal(row.evidenciaRevisionTecnica.fechaEvaluacion, value);
  }
});

test("D03 · la fecha del complemento solo condiciona sus reglas de calendario", () => {
  const { row, extra } = sample();
  delete row.kilometrajeProximaMantencion;
  Object.assign(extra, { objetivoPreventivo: 98000, lucesQuemadas: true, parabrisasQuebrado: true });
  for (const reference of [expired, undefined, "2028-02-30"]) {
    extra.diaEvaluacion = reference;
    const result = evaluate(row, extra);
    assert.deepEqual(result.criticas, ["parabrisas", "luces", "mantencionPreventiva"]);
    assert.deepEqual(result.pendientes, ["permisoCirculacion", "soap", "extintores"]);
  }
  for (const other of [{ inspectionId: "ajena" }, { vehicleId: "ajeno" }]) {
    assert.deepEqual(evaluate(row, { ...extra, ...other }).criticas, []);
  }
});

// Cada causa se enfrenta a nueve reglas distintas con información faltante
// o inválida, sin alterar los datos que sustentan la causa original.
const gaps = {
  permisoCirculacion: (_, e) => { delete e.permisoVigenteHasta; },
  soap: (_, e) => { e.soapVigenteHasta = "2028-02-31"; },
  revisionTecnica: row => { delete row.evidenciaRevisionTecnica.diaEvaluacion; },
  extintores: (_, e) => { e.extintores.completos = false; },
  neumaticos: row => { row.checklist.push({ ...row.checklist.find(i => i.itemId === "neumaticos") }); },
  parabrisas: (_, e) => { e.parabrisasQuebrado = null; },
  aireAcondicionado: (_, e) => { e.aireAcondicionadoMalo = "false"; },
  luces: row => mark(row, "luces"),
  frenos: row => { row.checklist.find(i => i.itemId === "frenos").cumple = false; },
  mantencionPreventiva: (_, e) => { e.objetivoPreventivo = 150000; },
};

for (const [name, fail] of Object.entries(causes)) {
  test("Independencia y prioridad · " + name, () => {
    for (const [other, gap] of Object.entries(gaps)) {
      if (other === name) continue;
      const { row, extra } = sample();
      fail(row, extra);
      gap(row, extra);
      row.estado = "Aprobada";
      row.estadoRevision = "Revisada";
      row.resultadoAutomatico = "Aprobada";
      const original = structuredClone({ row, extra });
      const result = evaluate(row, extra);
      assert.equal(result.resultado, critical, other);
      assert.deepEqual(result.criticas, [name], other);
      assert.ok(result.pendientes.includes(other), other);
      assert.deepEqual({ row, extra }, original);
      row.checklist.reverse();
      extra.extintores.vigentesHasta.reverse();
      assert.deepEqual(evaluate(row, Object.fromEntries(Object.entries(extra).reverse())), result);
    }
  });

  test("F09 inconsistente y duplicado independiente conservan la causa · " + name, () => {
    const { row, extra } = sample();
    fail(row, extra);
    row.identidadVehicular = { ...identity(row), version: 999 };
    row.checklist.unshift({ ...row.checklist.find(item => item.itemId === "bocina") });
    const result = evaluate(row, extra);
    assert.equal(result.identidad, "inconsistente");
    assert.equal(result.checklistCompleto, false);
    assert.deepEqual(result.criticas, [name]);
    assert.equal(result.resultado, critical);
  });
}

test("Las diez causas simultáneas se acumulan en cualquier orden de entrada", () => {
  const failures = Object.values(causes);
  for (let i = 0; i < failures.length; i++) {
    const { row, extra } = sample();
    for (const fail of failures) fail(row, extra);
    assert.deepEqual(evaluate(row, extra).criticas, Object.keys(causes));
    failures.push(failures.shift());
  }
});

for (const change of [{ version: 2 }, { capturedAt: "2027-01-01T00:00:00.000Z" },
  { patente: " " }, { vehicleId: "otro" }]) {
  test("D01 · identidad incompatible " + JSON.stringify(change), () => {
    const { row, extra } = sample();
    row.identidadVehicular = identity(row);
    assert.equal(evaluate(row, extra).resultado, ok);
    Object.assign(row.identidadVehicular, change);
    assert.equal(evaluate(row, extra).resultado, pending);
  });
}

test("D02 · instante de 2031 no acredita un día de febrero de 2028", () => {
  const { row, extra } = sample();
  row.evidenciaRevisionTecnica.fechaEvaluacion = "2031-01-01T12:00:00.000Z";
  assert.equal(evaluate(row, extra).reglas.revisionTecnica, "pendiente");
  assert.equal(evaluate(row, extra).resultado, pending);
});

for (const name of ["luces", "aireAcondicionado", "parabrisas", "mantencionPreventiva"]) {
  test("D03 · F05 incompleta conserva la incidencia de " + name, () => {
    const { row, extra } = sample();
    causes[name](row, extra);
    if (name === "mantencionPreventiva") {
      extra.objetivoPreventivo = row.kilometrajeProximaMantencion;
      delete row.kilometrajeProximaMantencion;
    }
    delete row.evidenciaRevisionTecnica.diaEvaluacion;
    const result = evaluate(row, extra);
    assert.deepEqual(result.criticas, [name]);
    assert.equal(result.resultado, critical);
    assert.ok(result.pendientes.includes("revisionTecnica"));
  });
}
