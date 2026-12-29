"use strict";
const { test, beforeEach, after } = require("node:test");
const assert = require("node:assert/strict");
const env = require("./setupTestEnvironment.cjs");
const { mockAsyncStorage: db, resetStorage, failOnOperation } = require("./mockAsyncStorage.cjs");
const f = require("./inspectionWorkflowFixtures.cjs");
env.installTestEnvironment();
after(() => env.restoreTestEnvironment());
const auth = require("../../src/services/auth.service.ts");
const store = require("../../src/services/checklistStorage.service.ts");
const workflow = require("../../src/services/inspectionWorkflow.service.ts");
const inspections = require("../../src/services/inspection.service.ts");
const { checklistCatalog, PROVISIONAL_REFERENCE } = require("../../src/config/checklistCatalog.ts");
const { validateInspectionWorkflowInput } = require("../../src/services/inspectionWorkflowValidation.service.ts");
const { evaluateCorrectiveIncidents } = require("../../src/services/correctiveMaintenance.service.ts");
const { captureTolerance } = require("../../src/services/maintenanceTolerance.ts");
const markerKey = f.WORKFLOW_STORAGE_KEY;
const key = "checklists_v1:2";
const refs = [PROVISIONAL_REFERENCE];
const prepare = workflow.prepareSealedInspectionWorkflow;
const recover = workflow.recoverInspectionWorkflow;
const markers = require("../../src/services/inspectionWorkflowStorage.service.ts");
let details;
let user;

async function login(userId = "2") {
  await db.setItem("segea_user_session", JSON.stringify({ userId }));
  return auth.loadSession();
}

beforeEach(async () => {
  resetStorage();
  await f.seedWorkflowStorage();
  user = await login();
  details = { fecha: new Date().toISOString(), kilometrajeActual: f.INSPECTION_MILEAGE, observaciones: "Original" };
});

async function create(id = "001") {
  return store.createChecklistDraft(id, f.VEHICLE_ID, refs, {
    referencia: refs[0],
    secciones: [{ seccionId: "general", aplicabilidad: "aplica", respuestas: f.createWorkflowChecklist() }],
  });
}

async function sealed(id) {
  return store.sealChecklist(await create(id));
}

async function onlyInspection(marker) {
  const rows = await f.readStoredInspections();
  assert.equal(rows.length, 1);
  const row = rows[0];
  for (const field of ["id", "trabajadorId", "trabajadorNombre", "vehicleId", "fecha", "checklist",
    "vinculoChecklist", "versionChecklist", "identidadVehicular", "evidenciaRevisionTecnica",
    "evidenciaDocumental", "evidenciaTolerancia", "kilometrajeActual", "kilometrajeProximaMantencion"]) {
    assert.deepEqual(row[field], marker.inspection[field], field);
  }
  assert.equal(await f.readStoredWorkflow(), null);
  assert.equal(await recover(), null);
  const tasks = await f.readStoredTasks();
  assert.equal(f.getCorrectiveTasks(tasks).length, 1);
  assert.equal(f.getPreventiveTasks(tasks).length, 1);
  return row;
}

test("Una sola proyección procede del sello y la ficha persistida", async () => {
  const seal = await sealed();
  const input = { ...details, id: "falso", trabajadorId: "otro", vehicleId: "ajeno", checklist: [],
    versionChecklist: "7", evidenciaRevisionTecnica: {}, kilometrajeAnterior: 0 };
  const pending = prepare(seal, input);
  input.observaciones = "Otra";
  const marker = await pending;
  assert.equal(marker.inspection.trabajadorId, user.id);
  assert.equal(marker.inspection.vehicleId, f.VEHICLE_ID);
  assert.equal(marker.inspection.kilometrajeAnterior, f.INITIAL_MILEAGE);
  assert.equal(marker.inspection.kilometrajeProximaMantencion, f.TARGET_MILEAGE);
  assert.equal(marker.inspection.observaciones, "Original");
  assert.deepEqual(marker.inspection.checklist, seal.copia.envio.secciones[0].respuestas);
  assert.equal(marker.inspection.vinculoChecklist.revision, seal.revision);
  assert.equal(marker.inspection.vinculoChecklist.id, "001");
  assert.deepEqual(await f.readStoredInspections(), []);
  const original = structuredClone(marker);
  marker.inspection.checklist.length = 0;
  await workflow.executeInspectionWorkflow(original.inspection.id);
  const row = await onlyInspection(original);
  assert.equal(row.estado, "Pendiente");
  assert.equal(row.resultadoAutomatico, inspections.evaluateChecklist(row.checklist).resultado);
  await assert.rejects(prepare(seal, details));
  assert.deepEqual(await store.loadOwnChecklists(), [seal]);
});

test("El flujo provisional sin vínculo y los marcadores anteriores siguen funcionando", async () => {
  const input = f.createWorkflowInspection(user);
  const marker = await workflow.prepareInspectionWorkflow(input);
  assert.equal(marker.registroEnvioSellado, undefined);
  assert.equal(marker.inspection.vinculoChecklist, undefined);
  await recover();
  await onlyInspection(marker);
});

test("Rechaza borradores, copias reconstruidas, versiones sintéticas y R-PREV-05 pendiente", async () => {
  const draft = await create();
  await assert.rejects(prepare(draft, details));
  const seal = await store.sealChecklist(draft);
  await assert.rejects(prepare(structuredClone(seal), details));
  const company = [{ codigo: "R-PREV-05", version: "7" }];
  const other = await store.createChecklistDraft("otro", f.VEHICLE_ID, company, checklistCatalog.start(company));
  await assert.rejects(prepare(other, details));
  await assert.rejects(prepare({ ...other, estado: "sellado" }, details));
  await assert.rejects(prepare({ ...seal, copia: { ...seal.copia, plantilla: { referencia: { codigo: "test" } } } }, details));
  assert.equal(await f.readStoredWorkflow(), null);
});

test("No se inyectan referencias por el canal directo ni por el coordinador anterior", async () => {
  const marker = await prepare(await sealed(), details);
  await db.removeItem(markerKey);
  const row = marker.inspection;
  for (const input of [row, { ...row, vinculoChecklist: undefined }, { ...row, id: "otro" }]) {
    await assert.rejects(inspections.addInspection(input));
    await assert.rejects(workflow.prepareInspectionWorkflow(input));
    await assert.rejects(inspections.persistInitialWorkflow(input));
  }
  assert.equal(await f.readStoredWorkflow(), null);
  assert.deepEqual(await f.readStoredInspections(), []);
});

test("Los consumidores rechazan una referencia sin correspondencias aprobadas", async () => {
  const { inspection } = await prepare(await sealed(), details);
  inspection.vinculoChecklist.referencia = { codigo: "R-PREV-05", version: "7" };
  for (const fn of [validateInspectionWorkflowInput, evaluateCorrectiveIncidents, captureTolerance]) {
    assert.throws(() => fn(inspection));
    assert.throws(() => fn(f.createWorkflowInspection(user, { versionChecklist: "sintetica" })));
  }
});

test("Dos preparaciones y recuperaciones concurrentes no duplican la inspección ni las tareas", async () => {
  const seal = await sealed();
  const results = await Promise.allSettled([prepare(seal, details), prepare(seal, details)]);
  assert.deepEqual(results.map(r => r.status), ["fulfilled", "rejected"]);
  const recovered = await Promise.all([recover(), recover()]);
  assert.equal(recovered.filter(Boolean).length, 1);
  await onlyInspection(results[0].value);
});

test("El administrador recupera sin convertirse en autor ni consultar borradores ajenos", async () => {
  const seal = await sealed();
  const marker = await prepare(seal, details);
  for (const role of ["3", "4"]) {
    await login(role);
    await assert.rejects(recover());
    await assert.rejects(workflow.getPendingInspectionWorkflow());
    await assert.rejects(prepare(seal, details));
  }
  await login("1");
  await assert.rejects(store.loadOwnChecklists());
  await recover();
  await onlyInspection(marker);
});

test("Otra cuenta trabajadora no accede al marcador ni reutiliza el sello", async () => {
  const seal = await sealed();
  const marker = await prepare(seal, details);
  const current = auth.getCurrentUser;
  auth.getCurrentUser = () => ({ ...user, id: "otro" });
  try {
    await assert.rejects(prepare(seal, details));
    await assert.rejects(workflow.getPendingInspectionWorkflow());
    await assert.rejects(recover());
  } finally { auth.getCurrentUser = current; }
  assert.deepEqual(await f.readStoredWorkflow(), marker);
});

test("El reingreso durante la verificación impide escribir y requiere releer el sello", async () => {
  const seal = await sealed();
  const read = db.getItem;
  db.getItem = async k => {
    const value = await read(k);
    if (k === key) await login();
    return value;
  };
  try { await assert.rejects(prepare(seal, details)); } finally { db.getItem = read; }
  assert.equal(await f.readStoredWorkflow(), null);
  await assert.rejects(prepare(seal, details));
  await prepare((await store.loadOwnChecklists())[0], details);
});

test("Una ficha duplicada o sustituida invalida la preparación antes de guardar", async () => {
  const seal = await sealed();
  const v = f.createWorkflowVehicle();
  for (const rows of [[v, v], [v, { ...v, id: " " + v.id }], [{ ...v, patente: "CAMBIO" }]]) {
    await db.setItem("vehicles", JSON.stringify(rows));
    await assert.rejects(prepare(seal, details));
  }
  assert.equal(await f.readStoredWorkflow(), null);
});

test("La recuperación no recalcula tolerancia ni documentación después de una renovación", async () => {
  const seal = await sealed();
  const input = { ...details, kilometrajeActual: f.TARGET_MILEAGE + 1 };
  const controls = { vehicleId: f.VEHICLE_ID, objetivo: f.TARGET_MILEAGE, kilometraje: input.kilometrajeActual,
    estadoGeneral: "Favorable" };
  await assert.rejects(prepare(seal, input));
  const marker = await prepare(seal, input, controls);
  assert.equal(marker.inspection.evidenciaTolerancia.exceso, 1);
  const [v] = await f.readStoredVehicles();
  await db.setItem("vehicles", JSON.stringify([{ ...v, revisionTecnica: "2030-01-01", kilometrajeProximaMantencion: 120000 }]));
  await recover();
  const [saved] = await f.readStoredInspections();
  assert.deepEqual(saved.evidenciaTolerancia, marker.inspection.evidenciaTolerancia);
  assert.deepEqual(saved.evidenciaRevisionTecnica, marker.inspection.evidenciaRevisionTecnica);
  assert.deepEqual(saved.identidadVehicular, marker.inspection.identidadVehicular);
});

test("Una referencia repetida con otro id no permite registrar una segunda inspección", async () => {
  const marker = await prepare(await sealed(), details);
  await db.setItem("inspections", JSON.stringify([{ ...marker.inspection, id: "otro" }]));
  await assert.rejects(recover());
  assert.equal((await f.readStoredInspections()).length, 1);
  assert.equal((await f.readStoredVehicles())[0].kilometraje, f.INITIAL_MILEAGE);
});

test("El sello ausente, duplicado o corrupto conserva el marcador hasta su recuperación", async () => {
  const marker = await prepare(await sealed(), details);
  const raw = await db.getItem(key);
  const data = JSON.parse(raw);
  data.registros.push(data.registros[0]);
  for (const broken of [null, "{", JSON.stringify(data)]) {
    if (broken === null) await db.removeItem(key);
    else await db.setItem(key, broken);
    await assert.rejects(recover());
    assert.deepEqual(await f.readStoredWorkflow(), marker);
    assert.deepEqual(await f.readStoredInspections(), []);
  }
  await db.setItem(key, raw);
  await recover();
  await onlyInspection(marker);
});

test("No se sustituyen respuestas, vínculo o evidencias durante la recuperación", async () => {
  const marker = await prepare(await sealed(), details);
  for (const change of [
    r => { r.checklist[0].observacion = "Modificada"; },
    r => { r.vinculoChecklist.revision++; },
    r => { r.vinculoChecklist.referencia.version = "7"; },
    r => { delete r.vinculoChecklist; },
    r => { r.vehicleId = "otra"; },
    r => { r.identidadVehicular.patente = "otra"; },
    r => { r.kilometrajeActual++; },
    r => { r.evidenciaRevisionTecnica.estado = "Cambio"; },
    r => { r.trabajadorNombre = "Otra persona"; },
  ]) {
    const next = structuredClone(marker);
    change(next.inspection);
    await db.setItem(markerKey, JSON.stringify(next));
    await assert.rejects(recover());
    assert.deepEqual(await f.readStoredInspections(), []);
  }
  marker.inspection.checklist[0].observacion = "Modificada";
  marker.registroEnvioSellado = JSON.stringify(marker.inspection);
  await db.setItem(markerKey, JSON.stringify(marker));
  await assert.rejects(recover());
});

test("Antes del primer marcador, el reintento conserva la captura privada y sus documentos", async () => {
  const [v] = await f.readStoredVehicles();
  const documentos = { permisoVigenteHasta: "2026-12-31", completos: false, extintores: [] };
  await db.setItem("vehicles", JSON.stringify([{ ...v, documentos }]));
  const seal = await sealed();
  failOnOperation("setItem", markerKey);
  await assert.rejects(prepare(seal, details));
  assert.equal(await f.readStoredWorkflow(), null);
  await db.setItem("vehicles", JSON.stringify([v]));
  await assert.rejects(prepare(seal, { ...details, observaciones: "Otro envío" }));
  const marker = await prepare(seal, details);
  assert.deepEqual(marker.inspection.evidenciaDocumental.registro, documentos);
  await recover();
  await onlyInspection(marker);
});

test("La pérdida de confirmación inicial se resuelve desde el marcador durable", async () => {
  const seal = await sealed();
  const write = db.setItem;
  db.setItem = async (k, value) => {
    await write(k, value);
    if (k === markerKey) throw new Error("Confirmación perdida");
  };
  try { await assert.rejects(prepare(seal, details)); } finally { db.setItem = write; }
  const marker = await f.readStoredWorkflow();
  await assert.rejects(prepare(seal, details));
  await recover();
  await onlyInspection(marker);
});

test("La revisión posterior no sustituye el vínculo ni se pierde durante la recuperación", async () => {
  const marker = await prepare(await sealed(), details);
  failOnOperation("setItem", markerKey, 2);
  await assert.rejects(recover());
  const [original] = await f.readStoredInspections();
  const reviewer = await login("3");
  const rejected = { ...original, estado: "Rechazada", motivoRechazo: "Prueba" };
  await assert.rejects(inspections.updateInspection({ ...rejected, vinculoChecklist: undefined }));
  await inspections.updateInspection(rejected);
  await login();
  await recover();
  const row = await onlyInspection(marker);
  assert.equal(row.estado, "Rechazada");
  assert.equal(row.inspectorId, reviewer.id);
});

test("Cambio de sesión durante la escritura inicial conserva la autoría sin confirmar al nuevo usuario", async () => {
  const seal = await sealed();
  const write = db.setItem;
  db.setItem = async (k, value) => {
    await write(k, value);
    if (k === markerKey) await login("4");
  };
  try { await assert.rejects(prepare(seal, details)); } finally { db.setItem = write; }
  await assert.rejects(recover());
  const marker = await f.readStoredWorkflow();
  assert.equal(marker.iniciadoPorId, user.id);
  await login();
  await recover();
  await onlyInspection(marker);
});

test("Una inspección persistida con respuestas sustituidas detiene la recuperación antes del odómetro", async () => {
  const marker = await prepare(await sealed(), details);
  failOnOperation("setItem", markerKey, 2);
  await assert.rejects(recover());
  const [changed] = await f.readStoredInspections();
  changed.checklist[0].observacion = "Cambio posterior";
  await db.setItem("inspections", JSON.stringify([changed]));
  await assert.rejects(recover());
  assert.equal((await f.readStoredVehicles())[0].kilometraje, f.INITIAL_MILEAGE);
  assert.deepEqual((await f.readStoredWorkflow()).inspection, marker.inspection);
});

test("D02 · una fecha de 2099 no puede bloquear la recuperación del marcador", async () => {
  const marker = await prepare(await sealed(), details);
  await assert.rejects(markers.writePendingInspectionWorkflow({
    ...marker, intentos: 1, fechaActualizacion: "2099-01-01T00:00:00.000Z",
  }, undefined, marker));
  assert.deepEqual(await f.readStoredWorkflow(), marker);
  await recover();
  await onlyInspection(marker);
});

const clockKeys = async () => (await db.getAllKeys()).filter(k => k.startsWith("inspection_clock_v1:"));
const future = "2099-01-01T00:00:00.000Z";
const contractKey = "pending_inspection_accreditation_v2";

// Simula una instalación anterior a la introducción de ambas marcas de versión.
async function legacyFixture(marker) {
  delete marker.versionAcreditacion;
  delete marker.cantidadAjustes;
  await db.removeItem(contractKey);
}

test("D03 · quitar los campos de versión y contraste no convierte un envío nuevo en histórico", async t => {
  const pending = await interruptedReading(t);
  delete pending.versionAcreditacion;
  delete pending.cantidadAjustes;
  delete pending.registroLecturaConservada;
  await db.setItem(markerKey, JSON.stringify(pending));
  await assert.rejects(recover(), /versión de acreditación/);
  assert.deepEqual(await f.readStoredWorkflow(), pending);
});

test("D03 · la pérdida de ajustes registrados bloquea el retiro", async () => {
  const marker = await prepare(await sealed(), details);
  await db.setItem(markerKey, JSON.stringify({ ...marker, fechaActualizacion: future }));
  const pending = await interruptAfter(4);
  assert.equal(pending.cantidadAjustes, 1);
  delete pending.ajustesReloj;
  await db.setItem(markerKey, JSON.stringify(pending));
  await assert.rejects(recover());
  assert.deepEqual(await f.readStoredWorkflow(), pending);
});

for (const legacy of [false, true]) {
  for (const failure of ["referencia", "antes del marcador", "después del marcador"]) {
    test("D03 · pérdida de confirmación " + failure + " · anterior " + legacy, async t => {
      const now = Date.now();
      t.mock.timers.enable({ apis: ["Date"], now });
      const marker = await prepare(await sealed(), { ...details, kilometrajeActual: 99400 });
      assert.equal(marker.versionAcreditacion, 2);
      if (legacy) {
        await legacyFixture(marker);
        await db.setItem(markerKey, JSON.stringify(marker));
      }
      t.mock.timers.setTime(now + 120000);
      await laterReading("posterior", 99500);
      const write = db.setItem;
      db.setItem = async (k, v) => {
        const mileage = k === markerKey && JSON.parse(v).etapa === "kilometraje_procesado";
        if (mileage && failure === "antes del marcador") throw new Error("Interrupción");
        await write(k, v);
        if ((k === contractKey && failure === "referencia") || mileage) throw new Error("Interrupción");
      };
      try { await assert.rejects(recover(), /Interrupción/); } finally { db.setItem = write; }
      const saved = await f.readStoredWorkflow();
      assert.equal(saved.etapa, failure === "después del marcador" ? "kilometraje_procesado" : "inspeccion_guardada");
      if (!legacy && failure === "referencia") {
        const reduced = { ...saved };
        delete reduced.versionAcreditacion;
        delete reduced.cantidadAjustes;
        await db.setItem(markerKey, JSON.stringify(reduced));
        await assert.rejects(recover());
        assert.deepEqual(await f.readStoredWorkflow(), reduced);
        await db.setItem(markerKey, JSON.stringify(saved));
      }
      if (failure === "después del marcador") t.mock.timers.setTime(now);
      await login("1");
      const results = (await Promise.all([recover(), recover()])).filter(Boolean);
      assert.equal(results.length, 1);
      assert.equal(results[0].versionAcreditacion, 2);
      assert.ok(results[0].registroLecturaConservada);
      assert.equal(results[0].acreditacion.kilometraje.lectura, 99500);
      assert.equal((await f.readStoredInspections()).length, 2);
      assert.equal(f.getPreventiveTasks(await f.readStoredTasks()).length, 1);
      assert.equal(await f.readStoredWorkflow(), null);
    });
  }
}

test("D03 · el alta no publica un marcador sin confirmar su referencia", async () => {
  const copy = await sealed();
  failOnOperation("setItem", contractKey, 1);
  await assert.rejects(prepare(copy, details));
  assert.equal(await f.readStoredWorkflow(), null);
  await prepare(copy, details);
  await recover();
  assert.equal((await f.readStoredInspections()).length, 1);
});

test("D03 · el registro recalculado dentro del marcador no sustituye el contraste independiente", async t => {
  const pending = await interruptedReading(t);
  t.mock.timers.setTime(Date.parse(future) + 120000);
  await laterReading("actual", 99600);
  const current = (await f.readStoredInspections()).find(row => row.id === "actual");
  Object.assign(pending.acreditacion.kilometraje, {
    inspeccionOrigenId: current.id, fecha: current.fecha, lectura: current.kilometrajeActual,
  });
  pending.registroLecturaConservada = markers.retainedReadingRecord(pending);
  await db.setItem(markerKey, JSON.stringify(pending));
  await assert.rejects(recover());
  assert.deepEqual(await f.readStoredWorkflow(), pending);
});

for (const key of ["acreditacion", "registroEnvioSellado", "registroDocumentalOriginal"]) {
  test("D03 · no permite omitir " + key + " en un marcador nuevo", async () => {
    const marker = await prepare(await sealed(), details);
    assert.ok(marker[key]);
    delete marker[key];
    await db.setItem(markerKey, JSON.stringify(marker));
    await assert.rejects(recover());
    assert.deepEqual(await f.readStoredWorkflow(), marker);
  });
}

for (const restored of [false, true]) {
  for (const [index, variant] of [
    "solo registro", "sustitución", "reducción", "reducción y sustitución",
    "sin versión", "sin versión ni registro", "sin referencia independiente", "versión desconocida",
  ].entries()) {
    test("D03 · " + variant + " · reloj " + (restored ? "restaurado" : "normal"), async t => {
      const now = Date.now();
      t.mock.timers.enable({ apis: ["Date"], now });
      await prepare(await sealed(), { ...details, kilometrajeActual: 99400 });
      const time = restored ? Date.parse(future) : now + 120000;
      t.mock.timers.setTime(time);
      await laterReading("origen", 99500);
      const pending = await interruptAfter(2 + index % 3);
      t.mock.timers.setTime(time + 120000);
      await laterReading("actual", 99600);
      if (restored) t.mock.timers.setTime(now);
      if (index % 2) await login("1");
      if (variant.includes("sustitución")) {
        const row = (await f.readStoredInspections()).find(r => r.id === "actual");
        Object.assign(pending.acreditacion.kilometraje, {
          inspeccionOrigenId: row.id, fecha: row.fecha, lectura: row.kilometrajeActual,
        });
      }
      if (variant.includes("reducción")) pending.versionAcreditacion = 1;
      if (variant.includes("sin versión")) delete pending.versionAcreditacion;
      if (variant === "versión desconocida") pending.versionAcreditacion = 99;
      if (variant === "sin referencia independiente") await db.removeItem(contractKey);
      if ([0, 1, 3, 5].includes(index)) delete pending.registroLecturaConservada;
      await db.setItem(markerKey, JSON.stringify(pending));
      const tasks = await f.readStoredTasks();
      await assert.rejects(recover());
      assert.deepEqual(await f.readStoredWorkflow(), pending);
      assert.deepEqual(await f.readStoredTasks(), tasks);
    });
  }
}

for (const restored of [false, true]) {
  for (const [index, [name, alter]] of [
    ["referencia inexistente", proof => { proof.inspeccionOrigenId = "ausente"; }],
    ["kilometraje", proof => { proof.lectura--; }],
    ["fecha", proof => { proof.fecha = new Date(Date.parse(proof.fecha) + 10000).toISOString(); }],
    ["duplicado", (_, rows) => rows.push(rows.find(r => r.id === "origen"))],
    ["origen incompatible", (_, rows) => { rows.find(r => r.id === "origen").origen = "otro"; }],
    ["alteraciones simultáneas", proof => {
      proof.inspeccionOrigenId = "otra";
      proof.lectura--;
      proof.fecha = new Date(Date.parse(proof.fecha) + 10000).toISOString();
    }],
    ["sin referencia histórica", proof => { delete proof.inspeccionOrigenId; }],
    ["sin acreditación", (_, rows, pending) => { delete pending.acreditacion; }],
    ["identidad incompatible", (_, rows) => { rows.find(r => r.id === "origen").identidadVehicular.version = 99; }],
    ["documentación ajena", (_, rows) => { rows.find(r => r.id === "origen").evidenciaDocumental.inspectionId = "actual"; }],
    ["sustitución completa por lectura válida", (proof, rows) => {
      const current = rows.find(row => row.id === "actual");
      proof.inspeccionOrigenId = current.id;
      proof.fecha = current.fecha;
      proof.lectura = current.kilometrajeActual;
    }],
    ["actualización legítima", null],
  ].entries()) {
    test("D03 · reloj " + (restored ? "restaurado" : "normal") + " · " + name, async t => {
      const now = Date.now();
      t.mock.timers.enable({ apis: ["Date"], now });
      await prepare(await sealed(), { ...details, kilometrajeActual: 99400 });
      const time = restored ? Date.parse(future) : now + 120000;
      t.mock.timers.setTime(time);
      await laterReading("origen", 99500);
      const pending = await interruptAfter(2 + index % 3);
      t.mock.timers.setTime(time + 120000);
      await laterReading("actual", 99600);
      if (restored) t.mock.timers.setTime(now);
      if (Boolean(index % 2) !== restored) await login("1");
      const vehicles = await f.readStoredVehicles();
      const tasks = await f.readStoredTasks();
      const rows = await f.readStoredInspections();
      if (alter) {
        // Probar también la verificación directa de marcadores anteriores al registro de contraste.
        if (name !== "sustitución completa por lectura válida") {
          await legacyFixture(pending);
          delete pending.registroLecturaConservada;
        }
        alter(pending.acreditacion.kilometraje, rows, pending);
        await db.setItem(markerKey, JSON.stringify(pending));
        await db.setItem("inspections", JSON.stringify(rows));
        await assert.rejects(recover());
        assert.deepEqual(await f.readStoredWorkflow(), pending);
        assert.deepEqual(await f.readStoredTasks(), tasks);
      } else {
        const result = await recover();
        assert.deepEqual(result.acreditacion.kilometraje, pending.acreditacion.kilometraje);
        assert.equal(await f.readStoredWorkflow(), null);
      }
      assert.deepEqual(await f.readStoredVehicles(), vehicles);
      assert.deepEqual(await f.readStoredInspections(), rows);
    });
  }
}

for (const stage of [2, 3, 4]) {
  test("D02 · recuperación administrativa concurrente tras retroceso en etapa " + stage, async t => {
    const now = Date.now();
    t.mock.timers.enable({ apis: ["Date"], now });
    await prepare(await sealed(), { ...details, kilometrajeActual: 99400 });
    t.mock.timers.setTime(Date.parse(future));
    await laterReading("posterior", 99500);
    const pending = await interruptAfter(stage);
    t.mock.timers.setTime(Date.parse(future) + 120000);
    await laterReading("siguiente", 99600);
    const vehicles = await f.readStoredVehicles();
    const rows = await f.readStoredInspections();
    const tasks = await f.readStoredTasks();
    t.mock.timers.setTime(now);
    await login("1");
    const results = (await Promise.all([recover(), recover()])).filter(Boolean);
    assert.equal(results.length, 1);
    assert.deepEqual(results[0].acreditacion.kilometraje, pending.acreditacion.kilometraje);
    assert.deepEqual(await f.readStoredVehicles(), vehicles);
    assert.deepEqual(await f.readStoredInspections(), rows);
    if (stage === 4) assert.deepEqual(await f.readStoredTasks(), tasks);
    assert.equal(await f.readStoredWorkflow(), null);
    assert.equal((await clockKeys()).length, 1);
  });
}

for (const [name, change] of [
  ["fecha", p => { p.acreditacion.kilometraje.fecha = future; }],
  ["lectura", p => { p.acreditacion.kilometraje.lectura--; }],
  ["referencia", p => { p.acreditacion.kilometraje.inspeccionOrigenId = p.inspection.id; }],
  ["vehículo", (_, source) => { source.vehicleId = "otro"; }],
  ["autor", (_, source) => { source.trabajadorId = "otro"; }],
  ["duplicado", (_, source, rows) => rows.push(source)],
  ["sin origen", (_, source, rows) => rows.splice(rows.indexOf(source), 1)],
]) {
  test("D02 · bloquea lectura futura sin correspondencia por " + name, async t => {
    const pending = await interruptedReading(t);
    const rows = await f.readStoredInspections();
    change(pending, rows.find(row => row.id === "posterior"), rows);
    await db.setItem(markerKey, JSON.stringify(pending));
    await db.setItem("inspections", JSON.stringify(rows));
    const tasks = await f.readStoredTasks();
    await assert.rejects(recover());
    assert.deepEqual(await f.readStoredWorkflow(), pending);
    assert.deepEqual(await f.readStoredTasks(), tasks);
  });
}

test("D02 · el retroceso no acredita una lectura futura sin confirmar", async t => {
  const now = Date.now();
  t.mock.timers.enable({ apis: ["Date"], now });
  await prepare(await sealed(), { ...details, kilometrajeActual: 99400 });
  await interruptAfter(1);
  t.mock.timers.setTime(Date.parse(future));
  await laterReading("posterior", 99500);
  t.mock.timers.setTime(now);
  await assert.rejects(recover());
  assert.equal((await f.readStoredWorkflow()).etapa, "inspeccion_guardada");
});

async function laterReading(id, km) {
  const row = f.createWorkflowInspection(user, {
    id, fecha: new Date(Date.now() - 60000).toISOString(), kilometrajeActual: km,
  });
  await inspections.addInspection(row);
  await require("../../src/services/vehicle.service.ts").processInspectionMileage(id);
}

async function interruptedReading(t) {
  const now = Date.now();
  t.mock.timers.enable({ apis: ["Date"], now });
  await prepare(await sealed(), { ...details, kilometrajeActual: 99400 });
  t.mock.timers.setTime(Date.parse(future));
  await laterReading("posterior", 99500);
  failOnOperation("setItem", "tasks", 1);
  await assert.rejects(recover(), /almacenamiento/);
  const pending = await f.readStoredWorkflow();
  assert.equal(pending.etapa, "kilometraje_procesado");
  assert.equal(pending.acreditacion.kilometraje.resultado, "historico_conservado");
  t.mock.timers.setTime(now);
  return pending;
}

for (const restored of [false, true]) {
  test("D03 · sin procedencia demostrable conserva el marcador, reloj restaurado " + restored, async t => {
    const pending = await interruptedReading(t);
    if (!restored) t.mock.timers.setTime(Date.parse(future));
    const [vehicle] = await f.readStoredVehicles();
    delete vehicle.ultimaInspeccionKilometrajeId;
    await db.setItem("vehicles", JSON.stringify([vehicle]));
    await assert.rejects(recover());
    assert.deepEqual(await f.readStoredWorkflow(), pending);
    assert.deepEqual(await f.readStoredVehicles(), [vehicle]);
  });
}

test("D02 · restaura el reloj con lectura posterior acreditada", async t => {
  const pending = await interruptedReading(t);
  const vehicles = await f.readStoredVehicles();
  const rows = await f.readStoredInspections();
  const done = await recover();
  assert.deepEqual(done.acreditacion.kilometraje, pending.acreditacion.kilometraje);
  assert.deepEqual(await f.readStoredVehicles(), vehicles);
  assert.deepEqual(await f.readStoredInspections(), rows);
  assert.equal(await f.readStoredWorkflow(), null);
  assert.equal((await clockKeys()).length, 1);
});

test("D02 · marcador previo sin identificador admite solo cotejo directo y conserva la acreditación", async t => {
  const pending = await interruptedReading(t);
  delete pending.acreditacion.kilometraje.inspeccionOrigenId;
  await legacyFixture(pending);
  delete pending.registroLecturaConservada;
  await db.setItem(markerKey, JSON.stringify(pending));
  const done = await recover();
  assert.deepEqual(done.acreditacion.kilometraje, pending.acreditacion.kilometraje);
});

test("D02 · el reintento conserva el ajuste tras otra interrupción y cambio de sesión", async t => {
  const pending = await interruptedReading(t);
  failOnOperation("setItem", "tasks", 1);
  await assert.rejects(recover(), /almacenamiento/);
  const adjusted = await f.readStoredWorkflow();
  assert.equal(adjusted.ajustesReloj.length, 1);
  await login("3");
  await assert.rejects(recover());
  assert.deepEqual(await f.readStoredWorkflow(), adjusted);
  await login("1");
  const done = await recover();
  assert.deepEqual(done.ajustesReloj, adjusted.ajustesReloj);
  assert.deepEqual(done.acreditacion.kilometraje, pending.acreditacion.kilometraje);
  assert.equal((await clockKeys()).length, 1);
});

test("D02 · los llamadores no fijan el reloj, el inicio ni el historial de ajustes", async () => {
  const marker = await prepare(await sealed(), details);
  const altered = ["ayer", null, 0, "", "2026-02-30T09:00:00Z", "2026-10-03T10:00:00",
    "2000-01-01T00:00:00Z", new Date(Date.parse(marker.fechaInicio) + 1).toISOString()];
  for (const patch of [...altered.map(fechaActualizacion => ({ fechaActualizacion })),
    { fechaInicio: future }, { ajustesReloj: [] }, { intentos: 9 }]) {
    await assert.rejects(markers.writePendingInspectionWorkflow(
      { ...marker, intentos: 1, ...patch }, () => {}, marker));
  }
  assert.deepEqual(await f.readStoredWorkflow(), marker);
  assert.deepEqual(await clockKeys(), []);
});

for (const [stamp, reason, account] of [
  [future, "retroceso", "2"], [future, "retroceso", "1"],
  ["2000-01-01T00:00:00Z", "anterior_al_inicio", "2"],
  ["2099-02-30T12:00:00Z", "invalida", "1"], [null, "invalida", "2"],
  ["sin hora", "invalida", "2"], [undefined, "ausente", "1"],
]) {
  test("D02 · recuperación documentada de " + String(stamp) + " por cuenta " + account, async () => {
    const original = await prepare(await sealed(), details);
    const old = { ...original, fechaActualizacion: stamp };
    await legacyFixture(old);
    delete old.acreditacion;
    await db.setItem(markerKey, JSON.stringify(old));
    await login(account);
    const result = await recover();
    assert.equal(result.fechaInicio, original.fechaInicio);
    assert.deepEqual(result.inspection, original.inspection);
    assert.equal(result.ajustesReloj.length, 1);
    const [event] = result.ajustesReloj;
    assert.equal(event.anterior, stamp);
    assert.equal(event.motivo, reason);
    assert.equal(event.rol, account === "1" ? "administrador" : "trabajador");
    assert.equal(event.etapa, "pendiente");
    assert.equal(event.intento, 1);
    const keys = await clockKeys();
    assert.equal(keys.length, 1);
    assert.deepEqual(JSON.parse(await db.getItem(keys[0])), event);
    await onlyInspection(original);
  });
}

test("D02 · un inicio inválido o una evidencia cambiada no se regulariza", async () => {
  const marker = await prepare(await sealed(), details);
  for (const patch of [{ fechaInicio: "inválida" }, { fechaInicio: future },
    { ajustesReloj: [{ intento: 0 }] }, { inspection: { ...marker.inspection, fecha: future } }]) {
    const broken = { ...marker, fechaActualizacion: future, ...patch };
    await db.setItem(markerKey, JSON.stringify(broken));
    await assert.rejects(recover());
    assert.deepEqual(await f.readStoredWorkflow(), broken);
  }
  assert.deepEqual(await clockKeys(), []);
});

test("D02 · adelanto y restauración de hora automática después de procesar kilometraje", async t => {
  const automatic = Date.now();
  t.mock.timers.enable({ apis: ["Date"], now: automatic });
  const marker = await prepare(await sealed(), details);
  t.mock.timers.setTime(Date.parse(future));
  const advanced = await interruptAfter(2);
  assert.equal(advanced.fechaActualizacion, future);
  t.mock.timers.setTime(automatic);
  const [result, other] = await Promise.all([recover(), recover()]);
  assert.equal(other, null);
  assert.equal(result.ajustesReloj[0].anterior, future);
  assert.equal(result.ajustesReloj[0].etapa, "kilometraje_procesado");
  assert.deepEqual(result.acreditacion.kilometraje, advanced.acreditacion.kilometraje);
  assert.equal(result.intentos, 2);
  await onlyInspection(marker);
});

test("D02 · retroceso anterior a la captura original sin cambiar la fecha del checklist", async t => {
  const now = Date.now();
  t.mock.timers.enable({ apis: ["Date"], now });
  const marker = await prepare(await sealed(), details);
  t.mock.timers.setTime(now - 86400000);
  const result = await recover();
  assert.equal(result.fechaActualizacion, new Date(now - 86400000).toISOString());
  assert.equal(result.ajustesReloj.length, 1);
  assert.equal(result.ajustesReloj[0].anterior, marker.fechaInicio);
  await onlyInspection(marker);
  await assert.rejects(workflow.prepareInspectionWorkflow(f.createWorkflowInspection(user, { fecha: details.fecha })));
});

test("D02 · fallo al guardar la regularización mantiene el valor original y la etapa", async () => {
  const marker = await prepare(await sealed(), details);
  const damaged = { ...marker, fechaActualizacion: future };
  await db.setItem(markerKey, JSON.stringify(damaged));
  failOnOperation("setItem", markerKey);
  await assert.rejects(recover());
  assert.deepEqual(await f.readStoredWorkflow(), damaged);
  assert.deepEqual(await f.readStoredInspections(), []);
  const saved = await interruptAfter(1);
  assert.equal(saved.ajustesReloj[0].anterior, future);
  await login("1");
  const result = await recover();
  assert.deepEqual(result.ajustesReloj, saved.ajustesReloj);
  await onlyInspection(marker);
});

test("D02 · cambio de sesión al archivar impide retirar y el reintento no duplica el historial", async () => {
  const marker = await prepare(await sealed(), details);
  await db.setItem(markerKey, JSON.stringify({ ...marker, fechaActualizacion: future }));
  const write = db.setItem;
  db.setItem = async (k, v) => {
    await write(k, v);
    if (k.startsWith("inspection_clock_v1:")) await login("3");
  };
  try { await assert.rejects(recover()); } finally { db.setItem = write; }
  assert.equal((await f.readStoredWorkflow()).etapa, "correctiva_sincronizada");
  await assert.rejects(recover());
  const keys = await clockKeys();
  assert.equal(keys.length, 1);
  const data = await db.getItem(keys[0]);
  await login();
  await recover();
  assert.deepEqual(await clockKeys(), keys);
  assert.equal(await db.getItem(keys[0]), data);
  await onlyInspection(marker);
});

test("D02 · marcador provisional anterior sin sello ni acreditación con actualización futura", async () => {
  const marker = await workflow.prepareInspectionWorkflow(f.createWorkflowInspection(user));
  await legacyFixture(marker);
  delete marker.acreditacion;
  marker.fechaActualizacion = future;
  await db.setItem(markerKey, JSON.stringify(marker));
  await login("1");
  const result = await workflow.executeInspectionWorkflow(marker.inspection.id);
  assert.equal(result.ajustesReloj[0].anterior, future);
  assert.equal(result.inspection.vinculoChecklist, undefined);
  assert.equal(result.inspection.trabajadorId, user.id);
  await onlyInspection(marker);
});

test("D02 · un archivo de ajustes incompatible impide retirar el marcador sin sobrescribirlo", async () => {
  const original = await prepare(await sealed(), details);
  await db.setItem(markerKey, JSON.stringify({ ...original, fechaActualizacion: future }));
  const current = await interruptAfter(4);
  const [event] = current.ajustesReloj;
  const key = "inspection_clock_v1:" + JSON.stringify([
    current.iniciadoPorId, current.inspection.id, current.fechaInicio, event.intento, event.etapa,
  ]);
  const prior = JSON.stringify({ ...event, anterior: "otro" });
  await db.setItem(key, prior);
  await assert.rejects(recover(), /regularización/);
  assert.equal(await db.getItem(key), prior);
  const retained = await f.readStoredWorkflow();
  assert.equal(retained.etapa, "correctiva_sincronizada");
  assert.deepEqual(retained.ajustesReloj, [event]);
  assert.deepEqual(retained.inspection, original.inspection);
  assert.equal((await f.readStoredInspections()).length, 1);
});

test("D02 · el reloj vuelve atrás entre etapas sin perder la secuencia lógica", async t => {
  const now = Date.now();
  t.mock.timers.enable({ apis: ["Date"], now });
  const marker = await prepare(await sealed(), details);
  const write = db.setItem;
  db.setItem = async (k, v) => {
    await write(k, v);
    if (k !== markerKey) return;
    const step = JSON.parse(v).etapa;
    if (step === "inspeccion_guardada") t.mock.timers.setTime(Date.parse(future));
    if (step === "kilometraje_procesado") t.mock.timers.setTime(now);
  };
  let result;
  try { result = await recover(); } finally { db.setItem = write; }
  assert.equal(result.intentos, 1);
  assert.equal(result.ajustesReloj.length, 1);
  assert.equal(result.ajustesReloj[0].etapa, "preventiva_sincronizada");
  assert.equal(result.ajustesReloj[0].anterior, future);
  assert.equal(result.ajustesReloj[0].horaLocal, new Date(now).toISOString());
  await onlyInspection(marker);
});

test("D01 · no se puede fingir una preventiva sin tarea tras fallar la escritura", async () => {
  const marker = await prepare(await sealed(), details);
  failOnOperation("setItem", "tasks", 1);
  await assert.rejects(recover());
  const current = await f.readStoredWorkflow();
  assert.equal(current.etapa, "kilometraje_procesado");
  await assert.rejects(markers.writePendingInspectionWorkflow({
    ...current, ultimoError: undefined, etapa: "preventiva_sincronizada",
  }, undefined, current));
  assert.deepEqual(await f.readStoredWorkflow(), current);
  await recover();
  await onlyInspection(marker);
});

test("D01 · no se puede recorrer las etapas y retirar el marcador sin ejecutar servicios", async () => {
  const marker = await prepare(await sealed(), details);
  await assert.rejects(async () => {
    let previous = marker;
    for (const etapa of ["inspeccion_guardada", "kilometraje_procesado", "preventiva_sincronizada", "correctiva_sincronizada"]) {
      const next = { ...previous, etapa };
      await markers.writePendingInspectionWorkflow(next, undefined, previous);
      previous = next;
    }
    await markers.removePendingInspectionWorkflow(marker.inspection.id, undefined, previous);
  });
  assert.deepEqual(await f.readStoredWorkflow(), marker);
  assert.deepEqual(await f.readStoredInspections(), []);
});

const stages = ["pendiente", "inspeccion_guardada", "kilometraje_procesado",
  "preventiva_sincronizada", "correctiva_sincronizada"];

async function interruptAfter(index, during = async () => {}) {
  const write = db.setItem;
  let writes = 0;
  db.setItem = async (k, value) => {
    await write(k, value);
    if (k === markerKey && ++writes === index + 1) {
      await during();
      throw new Error("Confirmación perdida");
    }
  };
  try { await assert.rejects(recover()); } finally { db.setItem = write; }
  const saved = await f.readStoredWorkflow();
  assert.equal(saved.etapa, stages[index]);
  return saved;
}

for (const [index, etapa] of stages.entries()) {
  test("D01 · interrupción después de confirmar " + etapa + " y recuperación concurrente",
    { timeout: 10000 }, async () => {
      const original = await prepare(await sealed(), details);
      const current = await interruptAfter(index);
      assert.equal(current.acreditacion.etapa, etapa);
      const direct = { ...current, ultimoError: undefined, intentos: current.intentos + 1,
        etapa: stages[index + 1] ?? etapa, resultadoKilometraje: "actualizado",
        resumenCorrectivo: { incidencias: 0, creadas: 0, actualizadas: 0, omitidas: 0, taskIds: [] } };
      await assert.rejects(markers.writePendingInspectionWorkflow(direct, () => {}, current));
      await assert.rejects(markers.writePendingInspectionWorkflow({
        ...current, intentos: current.intentos + 1, acreditacion: { etapa, preventiva: null },
      }, undefined, current));
      await assert.rejects(markers.removePendingInspectionWorkflow(current.inspection.id, () => {}, current));
      await assert.rejects(markers.removePendingInspectionWorkflow(current.inspection.id));
      assert.deepEqual(await f.readStoredWorkflow(), current);
      const recovered = await Promise.all([recover(), recover(), recover()]);
      assert.equal(recovered.filter(Boolean).length, 1);
      await onlyInspection(original);
    });
}

test("D01 · una ejecución sin tareas se distingue de una etapa nunca ejecutada", async () => {
  const draft = await store.createChecklistDraft("sin-tareas", f.VEHICLE_ID, refs, {
    referencia: refs[0], secciones: [{ seccionId: "general", aplicabilidad: "aplica",
      respuestas: f.createWorkflowChecklist({ brakeFailure: false }) }],
  });
  await prepare(await store.sealChecklist(draft), { ...details, kilometrajeActual: f.TARGET_MILEAGE - 601 });
  const current = await interruptAfter(4);
  assert.equal(current.acreditacion.preventiva, null);
  assert.deepEqual(current.acreditacion.correctivas, []);
  assert.equal(current.resumenCorrectivo.incidencias, 0);
  const broken = structuredClone(current);
  delete broken.acreditacion.preventiva;
  await db.setItem(markerKey, JSON.stringify(broken));
  await assert.rejects(recover());
  assert.deepEqual(await f.readStoredWorkflow(), broken);
  await db.setItem(markerKey, JSON.stringify(current));
  const final = await recover();
  assert.equal(final.tareaPreventivaId, undefined);
  assert.equal(f.getPreventiveTasks(await f.readStoredTasks()).length, 0);
  assert.equal(f.getCorrectiveTasks(await f.readStoredTasks()).length, 0);
  assert.equal(await f.readStoredWorkflow(), null);
});

test("D01 · marcador antiguo con evidencia suficiente conserva su objetivo confirmado", async () => {
  const marker = await prepare(await sealed(), details);
  const current = await interruptAfter(3);
  await legacyFixture(current);
  delete current.acreditacion;
  await db.setItem(markerKey, JSON.stringify(current));
  const [v] = await f.readStoredVehicles();
  await db.setItem("vehicles", JSON.stringify([{ ...v, kilometrajeProximaMantencion: 150000 }]));
  const result = await recover();
  assert.equal(result.tareaPreventivaId, current.tareaPreventivaId);
  assert.equal(result.acreditacion.preventiva.objetivo, f.TARGET_MILEAGE);
  await onlyInspection(marker);
});

test("D01 · marcador antiguo sin tarea ni constancia de ejecución se conserva", async () => {
  await prepare(await sealed(), details);
  const current = await interruptAfter(2);
  await legacyFixture(current);
  delete current.acreditacion;
  current.etapa = "preventiva_sincronizada";
  await db.setItem(markerKey, JSON.stringify(current));
  await assert.rejects(recover());
  assert.deepEqual(await f.readStoredWorkflow(), current);
  assert.equal(f.getCorrectiveTasks(await f.readStoredTasks()).length, 0);
});

test("D01 · no reconstruye efectos confirmados desaparecidos ni acepta sustituciones", async () => {
  await prepare(await sealed(), details);
  const current = await interruptAfter(4);
  const tasks = await f.readStoredTasks();
  const vehicles = await f.readStoredVehicles();
  const inspections = await f.readStoredInspections();
  const changed = structuredClone(tasks);
  f.getCorrectiveTasks(changed)[0].deteccionesCorrectivas[0].descripcion = "Cambiada";
  for (const [k, bad, original] of [
    ["inspections", [], inspections], ["inspections", [...inspections, ...inspections], inspections],
    ["vehicles", [{ ...vehicles[0], kilometraje: 1 }], vehicles],
    ["tasks", tasks.filter(t => t.id !== current.tareaPreventivaId), tasks],
    ["tasks", tasks.filter(t => t.categoria !== "mantencion_correctiva"), tasks],
    ["tasks", changed, tasks],
    [markerKey, { ...current, resumenCorrectivo: { ...current.resumenCorrectivo, creadas: 99 } }, current],
  ]) {
    await db.setItem(k, JSON.stringify(bad));
    await assert.rejects(recover());
    assert.deepEqual(await f.readStoredWorkflow(), k === markerKey ? bad : current);
    assert.equal(await db.getItem(k), JSON.stringify(bad));
    await db.setItem(k, JSON.stringify(original));
  }
  await recover();
});

test("D01 · un odómetro posterior y tareas gestionadas no reemplazan las acreditaciones", async () => {
  await prepare(await sealed(), { ...details, fecha: new Date(Date.now() - 60000).toISOString() });
  const current = await interruptAfter(4, () => login("3"));
  await assert.rejects(recover());
  await login("1");
  const [v] = await f.readStoredVehicles();
  const newer = [{ ...v, kilometraje: v.kilometraje + 1, ultimaInspeccionKilometrajeId: "otra",
    fechaActualizacionKilometraje: new Date().toISOString(), kilometrajeActualizadoPorId: "otro" }];
  const source = f.createWorkflowInspection(user, {
    id: "otra", trabajadorId: "otro", trabajadorNombre: newer[0].kilometrajeActualizadoPorNombre,
    fecha: newer[0].fechaActualizacionKilometraje, kilometrajeActual: newer[0].kilometraje,
  });
  await db.setItem("inspections", JSON.stringify([...(await f.readStoredInspections()), source]));
  const tasks = (await f.readStoredTasks()).map(t => ({ ...t, observacionesSeguimiento: "Gestión posterior" }));
  await db.setItem("vehicles", JSON.stringify(newer));
  await db.setItem("tasks", JSON.stringify(tasks));
  const result = await recover();
  assert.deepEqual(result.acreditacion, current.acreditacion);
  assert.deepEqual(await f.readStoredVehicles(), newer);
  assert.deepEqual(await f.readStoredTasks(), tasks);
});

for (const [km, brakeFailure, preventivas, correctivas] of [
  [f.TARGET_MILEAGE - 600, false, 1, 0],
  [f.TARGET_MILEAGE - 601, true, 0, 1],
]) {
  test("D01 · independencia de resultados preventivos y correctivos a " + km + " km", async () => {
    const draft = await store.createChecklistDraft("independiente", f.VEHICLE_ID, refs, {
      referencia: refs[0], secciones: [{ seccionId: "general", aplicabilidad: "aplica",
        respuestas: f.createWorkflowChecklist({ brakeFailure }) }],
    });
    await prepare(await store.sealChecklist(draft), { ...details, kilometrajeActual: km });
    const marker = await interruptAfter(4);
    const result = await recover();
    assert.deepEqual(result.acreditacion, marker.acreditacion);
    assert.equal(result.acreditacion.preventiva !== null, !!preventivas);
    assert.equal(result.acreditacion.correctivas.length, correctivas);
    const tasks = await f.readStoredTasks();
    assert.equal(f.getPreventiveTasks(tasks).length, preventivas);
    assert.equal(f.getCorrectiveTasks(tasks).length, correctivas);
  });
}

test("D01 · pérdida de confirmación de la retirada final no reactiva la operación", async () => {
  const seal = await sealed();
  const original = await prepare(seal, details);
  const remove = db.removeItem;
  db.removeItem = async k => {
    await remove(k);
    if (k === markerKey) throw new Error("Confirmación perdida");
  };
  try { await assert.rejects(recover(), /Confirmación perdida/); } finally { db.removeItem = remove; }
  await assert.rejects(prepare(seal, details));
  await onlyInspection(original);
});

test("D01 · reingreso durante la acreditación conserva efectos sin avance obsoleto", async () => {
  const marker = await prepare(await sealed(), details);
  const read = db.getItem;
  let changed = false;
  db.getItem = async k => {
    const raw = await read(k);
    if (!changed && k === "vehicles" && JSON.parse(raw)[0].ultimaInspeccionKilometrajeId === marker.inspection.id) {
      changed = true;
      await login();
    }
    return raw;
  };
  try { await assert.rejects(recover()); } finally { db.getItem = read; }
  assert.equal(changed, true);
  assert.equal((await f.readStoredWorkflow()).etapa, "inspeccion_guardada");
  const completed = await recover();
  assert.equal(completed.resultadoKilometraje, "ya_registrado");
  await onlyInspection(marker);
});

for (const [operation, storage, n] of [
  ["setItem", "inspections", 1], ["setItem", "vehicles", 1], ["setItem", "tasks", 1],
  ["setItem", "tasks", 2], ["setItem", markerKey, 2], ["setItem", markerKey, 3],
  ["setItem", markerKey, 4], ["setItem", markerKey, 5], ["removeItem", markerKey, 1],
]) {
  test("Reintento sin duplicados · " + operation + " " + storage + " " + n, async () => {
    const marker = await prepare(await sealed(), details);
    failOnOperation(operation, storage, n);
    await assert.rejects(recover());
    await recover();
    await onlyInspection(marker);
  });
}
