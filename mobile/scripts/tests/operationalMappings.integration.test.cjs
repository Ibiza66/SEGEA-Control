"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
require("./setupTestEnvironment.cjs").installTestEnvironment();
const { mockAsyncStorage: db, resetStorage, failNextWrite } = require("./mockAsyncStorage.cjs");
const f = require("./inspectionWorkflowFixtures.cjs");
const auth = require("../../src/services/auth.service.ts");
const inspections = require("../../src/services/inspection.service.ts");
const workflow = require("../../src/services/inspectionWorkflow.service.ts");
const storage = require("../../src/services/checklistStorage.service.ts");
const { checklistCatalog } = require("../../src/config/checklistCatalog.ts");
const { provisionalMapping: old, rPrev05Mapping: v7, resolveMapping,
  resolveQuestions, historicalMapping } = require("../../src/config/operationalMappings.ts");
const clone = value => JSON.parse(JSON.stringify(value));
const question = (ref, preguntaId, seccionId = "general") => ({ ...ref, seccionId, preguntaId });

for (const [reference, count] of [[old, 13], [v7, 60]]) {
  test("Cobertura exacta y orden original de " + count + " preguntas", () => {
    const template = checklistCatalog.resolve([reference.plantilla]);
    const requests = template.secciones.flatMap(section => section.preguntas.map(item =>
      question(reference, item.id, section.id)));
    const rows = resolveQuestions(clone(reference), clone(requests));
    assert.equal(rows.length, count);
    assert.deepEqual(rows, resolveMapping(reference).preguntas);
    assert.deepEqual(Object.keys(resolveMapping(reference).causas).sort(), [
      "permisoCirculacion", "soap", "revisionTecnica", "extintores", "neumaticos",
      "parabrisas", "aireAcondicionado", "luces", "frenos", "mantencionPreventiva",
    ].sort());
  });
}

test("Matriz auditada, sin interpretar la respuesta ni activar incidencias", () => {
  const mapping = resolveMapping(v7);
  const links = mapping.preguntas.filter(q => q.operacional);
  assert.equal(mapping.estado, "pendiente");
  assert.equal(mapping.correctivas, "pendientes");
  assert.deepEqual(mapping.completitud, v7.plantilla);
  assert.equal(links.length, 18);
  assert.deepEqual(links.filter(q => q.operacional.estado === "pendiente").map(q => q.preguntaId),
    ["general.07", "general.11", "general.12", "general.32", "general.33", "general.47", "general.48", "especial.07"]);
  const byId = id => mapping.preguntas.find(q => q.preguntaId === id);
  assert.equal(byId("especial.07").aplicabilidad, "condicional");
  assert.equal(byId("especial.01").operacional, null);
  assert.equal(byId("general.45").operacional, null);
  assert.deepEqual(byId("general.06").operacional.complementos, ["luz_quemada", "separar_alarma"]);
  assert.deepEqual(byId("general.26").operacional.complementos, ["rotura"]);
  assert.deepEqual(byId("general.27").operacional.complementos, ["separar_calefaccion"]);
  assert.deepEqual(mapping.causas.mantencionPreventiva.controlesTolerancia,
    ["aceite", "refrigerante", "estado_general"]);
  assert.equal(byId("general.46").operacional.causa, "mantencionPreventiva");
  assert.equal(byId("general.47").operacional.estado, "pendiente");
  assert.equal(byId("general.09").operacional.causa, "neumaticos");
  assert.equal(byId("general.32").operacional.causa, "frenos");
});

test("Documentos y extintores no se deducen de preguntas genéricas", () => {
  const [documents, extinguisher] = resolveQuestions(old, [
    question(old, "documentacion"), question(old, "extintor"),
  ]);
  assert.equal(documents.operacional, null);
  assert.equal(extinguisher.operacional, null);
  assert.deepEqual(resolveMapping(old).causas.revisionTecnica.fuentes, ["evidenciaRevisionTecnica"]);
  assert.deepEqual(resolveMapping(old).causas.extintores.fuentes,
    ["evidenciaDocumental.registro.extintores", "evidenciaDocumental.registro.completos"]);
});

test("El catálogo y los resultados son independientes e inmutables", () => {
  const input = clone(question(v7, "general.01"));
  const rows = resolveQuestions(v7, [input]);
  input.plantilla.version = "8";
  assert.equal(rows[0].plantilla.version, "7");
  assert.throws(() => rows.pop());
  assert.throws(() => { rows[0].operacional.estado = "pendiente"; });
  assert.throws(() => rows[0].operacional.complementos.pop());
  assert.throws(() => resolveMapping(old).causas.soap.fuentes.pop());
  assert.throws(() => resolveMapping(v7).causas.mantencionPreventiva.controlesTolerancia.pop());
});

for (const [label, invalid] of [
  ["versión no textual", { ...v7, plantilla: { codigo: "R-PREV-05", version: 7 } }],
  ["versión desconocida", { ...v7, versionCorrespondencias: "futura" }],
  ["sin versión", { plantilla: old.plantilla }],
  ["plantilla de otra regla", { ...v7, plantilla: old.plantilla }],
  ["plantilla desconocida", { ...v7, plantilla: { codigo: "R-PREV-05", version: "6" } }],
  ["aprobación externa", { ...v7, estado: "confirmada" }],
]) test("Rechaza " + label, () => assert.throws(() => resolveMapping(invalid)));

const first = question(v7, "general.01");
for (const [label, requests] of [
  ["vacías", []], ["repetidas", [first, clone(first)]],
  ["cruzadas", [first, question(old, "luces")]],
  ["sin sección válida", [question(v7, "general.01", "especial")]],
  ["inexistentes", [question(v7, "general.50")]],
  ["con coincidencia parcial", [question(v7, "general.1")]],
  ["con reglas inyectadas", [{ ...first, operacional: { estado: "confirmada" } }]],
  ["con huecos", new Array(1)],
]) test("Rechaza referencias " + label, () => assert.throws(() => resolveQuestions(v7, requests)));

async function setup(id) {
  resetStorage();
  await f.seedWorkflowStorage();
  await db.setItem("segea_user_session", JSON.stringify({ userId: "2" }));
  return f.createWorkflowInspection(await auth.loadSession(), { id });
}

test("El historial anterior no se completa con la versión vigente", async () => {
  const input = await setup("anterior");
  const original = JSON.stringify(input);
  assert.equal(historicalMapping(input), undefined);
  assert.equal(JSON.stringify(input), original);
  assert.equal(historicalMapping({ ...input, origen: "legacy" }), undefined);
});

test("Recupera el formato de contraste anterior sin atribuirle correspondencias", async () => {
  await workflow.prepareInspectionWorkflow(await setup("anterior-v2"));
  const marker = await f.readStoredWorkflow();
  const row = marker.inspection;
  delete row.versionCorrespondencias;
  const previous = [2, row.id, row.vehicleId, marker.iniciadoPorId, marker.fechaInicio,
    false, !!row.evidenciaDocumental, !!row.evidenciaTolerancia, !!row.evidenciaRevisionTecnica,
    row.estadoProgramacionPreventiva, row.kilometrajeProximaMantencion, row.kilometrajeActual];
  await db.setItem("pending_inspection_accreditation_v2", JSON.stringify(previous));
  await db.setItem(f.WORKFLOW_STORAGE_KEY, JSON.stringify(marker));
  await workflow.recoverInspectionWorkflow();
  const [stored] = await f.readStoredInspections();
  assert.equal(historicalMapping(stored), undefined);
  assert.deepEqual(stored.checklist, row.checklist);
  assert.equal(await f.readStoredWorkflow(), null);
});

test("Revisión humana conserva la versión y rechaza su sustitución", async () => {
  await inspections.addInspection(await setup("revisable"));
  const [row] = await f.readStoredInspections();
  await db.setItem("segea_user_session", JSON.stringify({ userId: "3" }));
  await auth.loadSession();
  const review = { ...row, estado: "Rechazada", motivoRechazo: "Prueba de revisión" };
  await assert.rejects(inspections.updateInspection({ ...review, versionCorrespondencias: undefined }),
    /datos originales/);
  await inspections.updateInspection(review);
  const [reviewed] = await f.readStoredInspections();
  assert.equal(reviewed.estado, "Rechazada");
  assert.equal(historicalMapping(reviewed), resolveMapping(old));
});

test("No atribuye una versión nueva a referencias reservadas para migración", async () => {
  await assert.rejects(inspections.addInspection(await setup("LEGACY-001")));
  assert.deepEqual(await f.readStoredInspections(), []);
});

test("No ejecuta accesores de referencias de preguntas ni de versiones", () => {
  let reads = 0;
  const get = () => { reads++; return "general.01"; };
  const requests = Object.defineProperty([], 0, { enumerable: true, get });
  assert.throws(() => resolveQuestions(v7, requests));
  assert.throws(() => resolveMapping(Object.defineProperty(clone(v7), "versionCorrespondencias", { get })));
  assert.equal(reads, 0);
});

test("Una configuración pendiente no se acredita en un registro definitivo", async () => {
  const row = await setup("incompatible");
  for (const changes of [
    { versionCorrespondencias: v7.versionCorrespondencias },
    { versionChecklist: "7", vinculoChecklist: { referencia: v7.plantilla }, versionCorrespondencias: v7.versionCorrespondencias },
    { versionCorrespondencias: old.versionCorrespondencias, vinculoChecklist: { referencia: v7.plantilla } },
    { versionCorrespondencias: old.versionCorrespondencias, origen: "legacy" },
  ]) assert.throws(() => historicalMapping({ ...row, ...changes }));
});

for (const mode of ["directo", "recuperable", "sellado"]) {
  test("Versión histórica después de persistir y reintentar el canal " + mode, async () => {
    const input = await setup(mode);
    input.versionCorrespondencias = v7.versionCorrespondencias;
    if (mode === "directo") {
      const job = await inspections.prepareInspectionSubmission(input);
      job.inspection.versionCorrespondencias = "alterada";
      failNextWrite("inspections");
      await assert.rejects(job.save());
      await inspections.addInspection(input);
    } else {
      if (mode === "sellado") {
        const draft = await storage.createChecklistDraft(mode, f.VEHICLE_ID, [old.plantilla], {
          referencia: old.plantilla,
          secciones: [{ seccionId: "general", aplicabilidad: "aplica", respuestas: input.checklist }],
        });
        await workflow.prepareSealedInspectionWorkflow(await storage.sealChecklist(draft), {
          fecha: input.fecha, kilometrajeActual: input.kilometrajeActual, observaciones: "",
        });
      } else await workflow.prepareInspectionWorkflow(input);
      assert.equal(historicalMapping((await f.readStoredWorkflow()).inspection), resolveMapping(old));
      await db.setItem("segea_user_session", JSON.stringify({ userId: "1" }));
      await auth.loadSession();
      await workflow.recoverInspectionWorkflow();
      await workflow.recoverInspectionWorkflow();
    }
    const rows = await f.readStoredInspections();
    assert.equal(rows.length, 1);
    assert.equal(rows[0].versionReglas, "1.0-provisional");
    assert.equal(rows[0].versionChecklist, "vehiculo-provisional-1");
    assert.equal(historicalMapping(rows[0]), resolveMapping(old));
  });
}

for (const value of [undefined, "desconocida", v7.versionCorrespondencias]) {
  test("El marcador rechaza sustituir la referencia por " + value, async () => {
    await workflow.prepareInspectionWorkflow(await setup("alteracion"));
    const marker = await f.readStoredWorkflow();
    marker.inspection.versionCorrespondencias = value;
    await db.setItem(f.WORKFLOW_STORAGE_KEY, JSON.stringify(marker));
    await assert.rejects(workflow.recoverInspectionWorkflow());
    assert.deepEqual(await f.readStoredInspections(), []);
    assert.deepEqual(await f.readStoredWorkflow(), clone(marker));
  });
}
