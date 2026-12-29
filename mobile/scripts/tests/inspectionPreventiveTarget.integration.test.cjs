const { test } = require("node:test");
const assert = require("node:assert/strict");
require("./setupTestEnvironment.cjs").installTestEnvironment();
const { mockAsyncStorage: db, resetStorage } = require("./mockAsyncStorage.cjs");
const f = require("./inspectionWorkflowFixtures.cjs");
const auth = require("../../src/services/auth.service.ts");
const storage = require("../../src/services/checklistStorage.service.ts");
const { PROVISIONAL_REFERENCE: ref } = require("../../src/config/checklistCatalog.ts");
const workflow = require("../../src/services/inspectionWorkflow.service.ts");
const service = require("../../src/services/inspection.service.ts");
const { evaluateOperationalConditions } = require("../../src/services/operationalEvaluation.service.ts");

async function login(userId) {
  await db.setItem("segea_user_session", JSON.stringify({ userId }));
  await auth.loadSession();
}

async function setup(id, delta, plan = {}) {
  resetStorage();
  await f.seedWorkflowStorage({ vehicles: [f.createWorkflowVehicle(plan)] });
  await login("2");
  const input = f.createWorkflowInspection(auth.getCurrentUser(), {
    id, kilometrajeActual: f.TARGET_MILEAGE + delta,
  });
  delete input.kilometrajeProximaMantencion;
  return input;
}

async function capture(mode, input, controls) {
  if (mode === "direct") {
    const job = await service.prepareInspectionSubmission(input, controls);
    await job.save();
    return (await f.readStoredInspections())[0];
  }
  if (mode === "sealed") {
    const draft = await storage.createChecklistDraft(input.id, input.vehicleId, [ref], {
      referencia: ref, secciones: [{ seccionId: "general", aplicabilidad: "aplica",
        respuestas: input.checklist }],
    });
    await workflow.prepareSealedInspectionWorkflow(await storage.sealChecklist(draft), {
      fecha: input.fecha, kilometrajeActual: input.kilometrajeActual, observaciones: "",
    }, controls);
  } else await workflow.prepareInspectionWorkflow(input, controls);
  return (await f.readStoredWorkflow()).inspection;
}

for (const mode of ["direct", "plain", "sealed"]) {
  for (const delta of [-601, -600, -1, 0, 1, 499, 500, 501]) {
    test(mode + " conserva objetivo con diferencia " + delta, async () => {
      const input = await setup(mode + "_" + delta, delta);
      const tolerance = delta > 0 && delta <= 500;
      const row = await capture(mode, input, tolerance ? {
        vehicleId: input.vehicleId, kilometraje: input.kilometrajeActual,
        objetivo: f.TARGET_MILEAGE, estadoGeneral: "Favorable",
      } : undefined);
      assert.equal(row.kilometrajeProximaMantencion, f.TARGET_MILEAGE);
      assert.equal(row.evidenciaTolerancia?.exceso, tolerance ? delta : undefined);
      if (delta === 501) assert.equal(evaluateOperationalConditions(row).reglas.mantencionPreventiva, "critico");
    });
  }
  for (const [name, target, state] of [
    ["ausente", null, "sin_programacion"], ["inválido", "100000", "datos_invalidos"],
    ["cero", 0, "datos_invalidos"],
  ]) test(mode + " objetivo " + name, async () => {
    const input = await setup(mode + name, 501, { kilometrajeProximaMantencion: target });
    const row = await capture(mode, input);
    assert.equal(row.kilometrajeProximaMantencion, undefined);
    assert.equal(row.estadoProgramacionPreventiva, state);
    const extra = { inspectionId: row.id, vehicleId: row.vehicleId, objetivoPreventivo: 120000 };
    assert.equal(evaluateOperationalConditions(row, extra).reglas.mantencionPreventiva, "pendiente");
  });
  test(mode + " contradicción auxiliar conserva exceso verificable", async () => {
    const input = await setup(mode + "aux", 501, { kilometrajeUltimaMantencion: 100000 });
    const row = await capture(mode, input);
    assert.equal(row.estadoProgramacionPreventiva, "datos_contradictorios");
    assert.equal(evaluateOperationalConditions(row).reglas.mantencionPreventiva, "critico");
  });
}

for (const mode of ["direct", "plain"]) test(mode + " descarta objetivo ajeno", async () => {
  const input = await setup(mode + "spoof", 501);
  input.kilometrajeProximaMantencion = 120000;
  input.estadoProgramacionPreventiva = "sin_programacion";
  const row = await capture(mode, input);
  assert.equal(row.kilometrajeProximaMantencion, 100000);
  assert.equal(evaluateOperationalConditions(row).reglas.mantencionPreventiva, "critico");
});

async function reschedule() {
  await db.setItem("vehicles", JSON.stringify([f.createWorkflowVehicle({ kilometrajeProximaMantencion: 120000 })]));
}

test("reintentos directos concurrentes tras fallo conservan una única captura", async () => {
  const input = await setup("retry-direct", 501);
  const job = await service.prepareInspectionSubmission(input);
  job.inspection.kilometrajeProximaMantencion = 120000;
  require("./mockAsyncStorage.cjs").failNextWrite("inspections");
  await assert.rejects(job.save());
  await reschedule();
  const results = await Promise.allSettled([service.addInspection(input), service.addInspection(input)]);
  assert.equal(results.filter(result => result.status === "fulfilled").length, 1);
  const rows = await f.readStoredInspections();
  assert.equal(rows.length, 1);
  assert.equal(rows[0].kilometrajeProximaMantencion, 100000);
});

for (const mode of ["plain", "sealed"]) test(mode + " recuperación administrativa tras reprogramación", async () => {
  const input = await setup(mode + "admin", 501);
  await capture(mode, input);
  await reschedule();
  await login("1");
  await workflow.recoverInspectionWorkflow();
  const rows = await f.readStoredInspections();
  assert.equal(rows.length, 1);
  assert.equal(rows[0].kilometrajeProximaMantencion, 100000);
  assert.equal((await f.readStoredVehicles())[0].kilometrajeProximaMantencion, 120000);
  assert.equal(await f.readStoredWorkflow(), null);
});

test("el contraste independiente detecta sustitución del objetivo fuera de tolerancia", async () => {
  const input = await setup("tamper", 501);
  await capture("plain", input);
  const marker = await f.readStoredWorkflow();
  marker.inspection.kilometrajeProximaMantencion = 120000;
  await db.setItem(f.WORKFLOW_STORAGE_KEY, JSON.stringify(marker));
  await assert.rejects(workflow.recoverInspectionWorkflow());
  assert.deepEqual(await f.readStoredInspections(), []);
});

test("referencias ambiguas no acreditan el objetivo de la primera ficha", async () => {
  const input = await setup("duplicate", 501);
  await db.setItem("vehicles", JSON.stringify([f.createWorkflowVehicle(),
    f.createWorkflowVehicle({ kilometrajeProximaMantencion: 120000 })]));
  const row = await capture("direct", input);
  assert.equal(row.estadoProgramacionPreventiva, "datos_contradictorios");
  assert.equal(row.kilometrajeProximaMantencion, undefined);
});

test("una programación sin objetivo no se completa al recuperar tras regularización", async () => {
  const input = await setup("missing", 0, { kilometrajeProximaMantencion: undefined });
  await capture("plain", input);
  await reschedule();
  await workflow.recoverInspectionWorkflow();
  const [row] = await f.readStoredInspections();
  assert.equal(row.estadoProgramacionPreventiva, "sin_programacion");
  assert.equal(row.kilometrajeProximaMantencion, undefined);
});

test("un intervalo inválido no acredita cumplimiento ni borra el objetivo", async () => {
  const input = await setup("interval", -600, { intervaloMantencionKm: -1 });
  const row = await capture("direct", input);
  assert.equal(row.kilometrajeProximaMantencion, 100000);
  assert.equal(row.estadoProgramacionPreventiva, "datos_invalidos");
  assert.equal(evaluateOperationalConditions(row).reglas.mantencionPreventiva, "pendiente");
});

test("la reprogramación no sustituye la captura al reintentar la primera escritura del marcador", async () => {
  const input = await setup("interrupt", 501);
  require("./mockAsyncStorage.cjs").failNextWrite(f.WORKFLOW_STORAGE_KEY);
  await assert.rejects(workflow.prepareInspectionWorkflow(input));
  await reschedule();
  const row = await capture("plain", input);
  assert.equal(row.kilometrajeProximaMantencion, 100000);
});

function evaluateWithTarget(row, objetivoPreventivo) {
  return evaluateOperationalConditions(row, {
    inspectionId: row.id, vehicleId: row.vehicleId, objetivoPreventivo,
    diaEvaluacion: row.evidenciaRevisionTecnica.diaEvaluacion,
  });
}

for (const mode of ["direct", "plain", "sealed"]) {
  for (const excess of [500, 501]) {
    test("D01 " + mode + " prioriza el objetivo acreditado en +" + excess, async () => {
      const input = await setup(mode + "limit" + excess, excess, { revisionTecnica: null });
      input.checklist = f.createWorkflowChecklist({ brakeFailure: false });
      const row = await capture(mode, input, excess === 500 ? {
        vehicleId: input.vehicleId, kilometraje: input.kilometrajeActual,
        objetivo: f.TARGET_MILEAGE, estadoGeneral: "Favorable",
      } : undefined);
      const critical = excess === 501;
      for (const target of [undefined, 100000, 120000, 98000, 0, -1, NaN, Infinity, null, "100000"]) {
        const result = evaluateWithTarget(row, target);
        const compatible = target === undefined || target === 100000;
        assert.equal(result.reglas.mantencionPreventiva,
          critical ? "critico" : compatible ? "cumple" : "pendiente", String(target));
        assert.deepEqual(result.criticas, critical ? ["mantencionPreventiva"] : []);
        assert.equal(result.resultado, critical ? "incumplimiento_critico" : "informacion_insuficiente");
      }
      if (!critical) {
        const missing = { ...row, evidenciaTolerancia: undefined };
        assert.equal(evaluateWithTarget(missing, 100000).reglas.mantencionPreventiva, "pendiente");
        for (const changes of [{ kilometrajeActual: 100501 }, { kilometrajeProximaMantencion: 99999 }]) {
          const altered = { ...row, ...changes };
          assert.equal(evaluateWithTarget(altered, 120000).reglas.mantencionPreventiva, "pendiente");
        }
      }
    });
  }

  test("D01 " + mode + " conserva frenos y exceso aun con anomalías auxiliares", async () => {
    const row = await capture(mode, await setup(mode + "both", 501, { intervaloMantencionKm: -1 }));
    for (const target of [0, 120000]) {
      const result = evaluateWithTarget(row, target);
      assert.ok(result.criticas.includes("frenos"));
      assert.ok(result.criticas.includes("mantencionPreventiva"));
    }
  });

  test("D01 " + mode + " no atribuye un exceso sin datos verificables", async () => {
    const row = await capture(mode, await setup(mode + "invalid", 501));
    for (const changes of [
      { kilometrajeActual: undefined }, { kilometrajeActual: "100501" },
      { kilometrajeAnterior: 100502 }, { kilometrajeProximaMantencion: undefined },
      { kilometrajeProximaMantencion: -1 }, { estadoProgramacionPreventiva: "sin_programacion" },
      { estadoProgramacionPreventiva: "desconocida" }, { identidadVehicular: undefined },
      { vehicleId: "otra-ficha" }, { identidadVehicular: { ...row.identidadVehicular, version: 99 } },
    ]) {
      assert.equal(evaluateWithTarget({ ...row, ...changes }, 100000).reglas.mantencionPreventiva,
        "pendiente", JSON.stringify(changes));
    }
  });
}

test("D01 mantiene la regla de fuentes contradictorias del contrato anterior", async () => {
  const row = await capture("direct", await setup("legacyContract", 501));
  delete row.estadoProgramacionPreventiva;
  assert.equal(evaluateWithTarget(row, 120000).reglas.mantencionPreventiva, "pendiente");
  assert.equal(evaluateWithTarget(row, undefined).reglas.mantencionPreventiva, "critico");
});
