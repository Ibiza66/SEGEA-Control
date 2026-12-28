"use strict";
const { test, after } = require("node:test");
const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const env = require("./setupTestEnvironment.cjs");
env.installTestEnvironment();
after(() => env.restoreTestEnvironment());
const { checklistCatalog: catalog, PROVISIONAL_REFERENCE: provisional } =
  require("../../src/config/checklistCatalog.ts");
const { createChecklistCatalog } = require("../../src/utils/checklistTemplate.ts");
const { createRPrev05V7 } = require("../../src/config/rPrev05V7.ts");
const { createWorkflowInspection, createPendingWorkflow } = require("./inspectionWorkflowFixtures.cjs");
const { validateInspectionWorkflowInput } = require("../../src/services/inspectionWorkflowValidation.service.ts");
const { validatePendingWorkflow } = require("../../src/services/inspectionWorkflowStorage.service.ts");
const ref = { codigo: "R-PREV-05", version: "7" };
const template = catalog.resolve([ref]);

test("R-PREV-05 · cabecera y procedencia de la única planilla verificada", () => {
  assert.deepEqual(template.referencia, ref);
  assert.deepEqual(template.fuente, {
    archivo: "R-PREV-05 Check list v.7.xls", hoja: "r-prev-05", fecha: "2026-08-05",
    sha256: "6dcc9686e0e1d4a26212ae57aef639e8f5ca76a85081a7cdae64af6614c1fbe5",
  });
});

test("R-PREV-05 · A20 y J29 conservan dos grupos independientes sin decidir aplicabilidad", () => {
  assert.deepEqual(template.secciones.map(({ id, nombre, aplicabilidad }) => [id, nombre, aplicabilidad]), [
    ["general", "ESTADO DE ACCESORIOS O EQUIPAMIENTO", "fija"],
    ["especial", "Equipamiento de Invierno / Especial", "condicional"],
  ]);
});

// Huellas calculadas desde los pares [número, texto] del Excel, en orden de lectura.
// A22:B42, E22:F42 y J22:K28 para el grupo general. J32:K42 para el especial.
// JSON UTF-8 sin espacios de relleno exteriores. No requiere distribuir el archivo.
for (const [index, id, count, digest] of [
  [0, "general", 49, "381e15f7090d89a0a6a04534427aeb17657cb7925a5a45416deb8cea0d2a3f99"],
  [1, "especial", 11, "bddf5145abd77b08bb550351999943a41bec5a2c7e61c635c706011e10fc364f"],
]) {
  const questions = template.secciones[index].preguntas;
  test(id + " · texto literal y orden contrastados con el original", () => {
    const pairs = questions.map(q => [q.numero, q.nombre]);
    assert.equal(createHash("sha256").update(JSON.stringify(pairs), "utf8").digest("hex"), digest);
  });

  test(id + " · numeración consecutiva e identificadores estables", () => {
    assert.equal(questions.length, count);
    questions.forEach((q, i) => {
      assert.equal(q.numero, i + 1);
      assert.equal(q.id, id + "." + String(i + 1).padStart(2, "0"));
      assert.equal(Object.hasOwn(q, "criticidad"), false);
    });
  });
}

test("R-PREV-05 · 60 identificadores únicos y ambas comprobaciones de linterna", () => {
  const ids = template.secciones.flatMap(group => group.preguntas.map(q => q.id));
  assert.equal(new Set(ids).size, 60);
  const special = template.secciones[1].preguntas;
  assert.equal(special[5].nombre, "Linterna");
  assert.equal(special[10].nombre, "Linterna/Pilas");
});

test("R-PREV-05 · A21 sin equivalencias de cumplimiento ni decisiones implícitas", () => {
  assert.deepEqual(template.opciones.map(o => o.condicion),
    ["Bueno", "Malo o No Funciona", "No Aplica", "Falta Colocar / Implementar"]);
  for (const option of template.opciones) {
    assert.equal(Object.hasOwn(option, "cumple"), false);
    assert.equal(option.requiereObservacion, "pendiente");
    assert.equal(option.requiereMotivo, "pendiente");
  }
});

test("R-PREV-05 · ninguna selección implícita o aproximada", () => {
  for (const refs of [[], [ref, provisional], [provisional, ref], [ref, ref],
    [{ ...ref, codigo: "r-prev-05" }], ...["6", "07", 7, "7 "].map(version => [{ ...ref, version }])]) {
    assert.throws(() => catalog.resolve(refs));
  }
});

test("R-PREV-05 · la consulta no habilita finalizar envíos con requisitos pendientes", () => {
  const secciones = template.secciones.map(section => ({
    seccionId: section.id, aplicabilidad: "aplica",
    respuestas: section.preguntas.map(q => ({
      itemId: q.id, item: q.nombre, condicion: "Bueno", observacion: "",
    })),
  }));
  assert.throws(() => catalog.snapshot([ref], { referencia: ref, secciones }), /pendientes de definición/);
  assert.throws(() => catalog.snapshot([provisional], { referencia: ref, secciones }), /versión/);
});

test("R-PREV-05 · el catálogo conserva una copia privada incluida la procedencia", () => {
  const input = createRPrev05V7();
  const local = createChecklistCatalog([input]);
  input.fuente.fecha = "2000-01-01";
  input.secciones[0].preguntas.reverse();
  input.opciones[0].condicion = "Otra";
  assert.deepEqual(local.resolve([ref]), template);
  assert.throws(() => { template.fuente.fecha = "2000-01-01"; });
  assert.throws(() => { template.secciones[1].preguntas[0].nombre = "Otra"; });
});

test("R-PREV-05 · rechazo de fuentes dañadas, accesores y campos adicionales", () => {
  for (const change of [{ fecha: "2026-02-29" }, { fecha: "05/08/2026" }, { sha256: "abc" },
    { hoja: " " }, { archivo: 1 }, { imagen: {} }]) {
    const input = createRPrev05V7();
    Object.assign(input.fuente, change);
    assert.throws(() => createChecklistCatalog([input]));
  }
  const input = createRPrev05V7();
  let reads = 0;
  Object.defineProperty(input.fuente, "hoja", { get() { reads++; return "otra"; } });
  assert.throws(() => createChecklistCatalog([input]));
  assert.equal(reads, 0);
});

test("R-PREV-05 · la procedencia no permite duplicar una referencia o pregunta", () => {
  const other = createRPrev05V7();
  other.fuente.hoja = "otra";
  assert.throws(() => createChecklistCatalog([template, other]));
  other.secciones[1].preguntas[0].id = "general.01";
  assert.throws(() => createChecklistCatalog([other]));
});

test("R-PREV-05 · no altera los marcadores ni convierte Con observaciones en Falta Colocar", () => {
  const row = createWorkflowInspection({ id: "2", nombre: "Prueba", apellido: "Local" });
  Object.assign(row.checklist[0], { condicion: "Con observaciones", observacion: "Original", cumple: null });
  const marker = createPendingWorkflow(row);
  const original = structuredClone(marker);
  validatePendingWorkflow(marker);
  validateInspectionWorkflowInput(marker.inspection);
  const envio = { referencia: provisional,
    secciones: [{ seccionId: "general", aplicabilidad: "aplica", respuestas: marker.inspection.checklist }] };
  assert.throws(() => catalog.snapshot([ref], envio), /versión/);
  const copy = catalog.snapshot([provisional], envio);
  assert.equal(copy.envio.secciones[0].respuestas[0].condicion, "Con observaciones");
  assert.equal(copy.plantilla.secciones[0].preguntas.length, 13);
  assert.equal(Object.hasOwn(copy.plantilla, "fuente"), false);
  assert.deepEqual(marker, original);
  assert.throws(() => validateInspectionWorkflowInput({ ...row, versionChecklist: "7" }), /versión/);
});
