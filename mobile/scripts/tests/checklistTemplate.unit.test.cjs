"use strict";
const { test, after } = require("node:test");
const assert = require("node:assert/strict");
const env = require("./setupTestEnvironment.cjs");
const fixtures = require("./inspectionWorkflowFixtures.cjs");
env.installTestEnvironment();
after(() => env.restoreTestEnvironment());
const { createChecklistCatalog, isApplicability } = require("../../src/utils/checklistTemplate.ts");
const { checklistCatalog, PROVISIONAL_REFERENCE: ref } = require("../../src/config/checklistCatalog.ts");
const current = require("../../src/config/vehicleChecklist.ts");
const { validateInspectionWorkflowInput } = require("../../src/services/inspectionWorkflowValidation.service.ts");
const { validatePendingWorkflow } = require("../../src/services/inspectionWorkflowStorage.service.ts");

function example(version = "01") {
  const referencia = { codigo: "prueba", version };
  const secciones = ["general", "especial"].map(id => ({
    id, nombre: id, aplicabilidad: id === "general" ? "fija" : "condicional",
    preguntas: [{ id: id + ".01", numero: 1, nombre: "Prueba " + id }],
  }));
  const template = { referencia, secciones, opciones: [
    { condicion: "Prueba", requiereObservacion: false, requiereMotivo: false },
  ] };
  const submission = { referencia: { ...referencia }, secciones: secciones.map(section => ({
    seccionId: section.id, aplicabilidad: "aplica", respuestas: [{
      itemId: section.preguntas[0].id, item: section.preguntas[0].nombre,
      condicion: "Prueba", observacion: "", fotos: ["file:///test.jpg"],
    }],
  })) };
  return { template, submission, refs: [{ ...referencia }] };
}

function snapshot({ template, submission, refs }) {
  return createChecklistCatalog([template]).snapshot(refs, submission);
}

test("El catálogo conserva los 13 identificadores, textos, orden, criticidad y opciones vigentes", () => {
  const template = checklistCatalog.resolve([ref]);
  assert.equal(ref.version, "vehiculo-provisional-1");
  assert.equal(template.secciones.length, 1);
  const items = template.secciones[0].preguntas;
  assert.equal(items.length, 13);
  assert.deepEqual(items, current.VEHICLE_CHECKLIST_ITEMS.map((q, i) => ({ ...q, numero: i + 1 })));
  assert.deepEqual(template.opciones.map(o => o.condicion), current.VEHICLE_CHECKLIST_CONDITIONS);
  // La v.7 ya figura en el catálogo. La v.6 sigue sin estar registrada.
  assert.throws(() => checklistCatalog.resolve([{ codigo: "R-PREV-05", version: "6" }]));
  assert.throws(() => checklistCatalog.resolve([ref, { codigo: "R-PREV-05", version: "7" }]));
});

function provisional(row) {
  return checklistCatalog.snapshot([ref], {
    referencia: { codigo: ref.codigo, version: row.versionChecklist },
    secciones: [{ seccionId: "general", aplicabilidad: "aplica", respuestas: row.checklist }],
  });
}

const inspection = () => fixtures.createWorkflowInspection({ id: "2", nombre: "Prueba", apellido: "Local" });
for (const [condicion, cumple] of [["Bueno", true], ["Malo", false], ["Con observaciones", null], ["No aplica", null]]) {
  test("Compatibilidad con validación vigente y marcador · " + condicion, () => {
    const row = inspection();
    Object.assign(row.checklist[0], { condicion, cumple, observacion: "Dato original" });
    if (condicion === "No aplica") row.checklist[0].motivoNoAplica = "Motivo original";
    const marker = fixtures.createPendingWorkflow(row);
    const before = structuredClone(marker);
    validateInspectionWorkflowInput(marker.inspection);
    validatePendingWorkflow(marker);
    assert.deepEqual(provisional(marker.inspection).envio.secciones[0].respuestas, marker.inspection.checklist);
    assert.deepEqual(marker, before);
    assert.equal(Object.isFrozen(marker.inspection.checklist), false);
  });
}

test("No se completan ni reinterpretan envíos históricos sin referencia reconocida", () => {
  for (const version of [undefined, null, "", "antigua", 1]) {
    const row = { versionChecklist: version, checklist: [{ item: "Original", cumple: true }] };
    const before = structuredClone(row);
    assert.throws(() => provisional(row));
    assert.deepEqual(row, before);
  }
});

test("Las opciones nuevas, criticidad, motivos y cumplimiento incompatibles se rechazan", () => {
  for (const change of [{ condicion: "Falta Colocar / Implementar" }, { criticidad: "Critico" },
    { cumple: false }, { condicion: "No aplica", cumple: null, observacion: "Texto" },
    { condicion: "Malo", cumple: false, observacion: " " }, { condicion: "Con observaciones", cumple: null }]) {
    const row = inspection();
    Object.assign(row.checklist[0], change);
    assert.throws(() => validateInspectionWorkflowInput(row));
    assert.throws(() => provisional(row));
  }
});

test("Sin configuración, con varias referencias o con versiones desconocidas no hay selección", () => {
  const unknown = { ...ref, version: "otro" };
  for (const refs of [undefined, null, [], [null], [ref, ref], [unknown, ref], [ref, unknown],
    [unknown], [{ ...ref, codigo: "otro" }], [{ ...ref, version: ref.version + " " }]]) {
    assert.throws(() => checklistCatalog.resolve(refs));
  }
  assert.throws(() => createChecklistCatalog([]).resolve([ref]));
});

test("Las versiones preservan ceros iniciales y el envío debe coincidir con la asignación", () => {
  const a = example("01"), b = example("1");
  const catalog = createChecklistCatalog([a.template, b.template]);
  assert.equal(catalog.resolve(a.refs).referencia.version, "01");
  assert.throws(() => catalog.snapshot(a.refs, b.submission));
  assert.throws(() => catalog.resolve([{ codigo: "prueba", version: 1 }]));
  assert.throws(() => createChecklistCatalog([a.template, structuredClone(a.template)]));
});

test("La numeración se reinicia sin mezclar preguntas generales y especiales", () => {
  const value = example();
  const copy = snapshot(value);
  assert.deepEqual(copy.plantilla.secciones.map(s => s.preguntas[0].numero), [1, 1]);
  assert.deepEqual(copy.envio.secciones.map(s => s.respuestas[0].itemId), ["general.01", "especial.01"]);
});

test("Una sección condicional no aplicable conserva la decisión sin crear respuestas", () => {
  const value = example();
  Object.assign(value.submission.secciones[1], { aplicabilidad: "no_aplica", respuestas: [] });
  assert.deepEqual(snapshot(value).envio.secciones[1], value.submission.secciones[1]);
});

test("Pendiente es una decisión de borrador y nunca completa una sección", () => {
  for (const state of ["pendiente", "aplica", "no_aplica"]) assert.equal(isApplicability(state), true);
  for (const state of [null, false, "No aplica", undefined]) assert.equal(isApplicability(state), false);
  const value = example();
  Object.assign(value.submission.secciones[1], { aplicabilidad: "pendiente", respuestas: [] });
  assert.throws(() => snapshot(value), /pendiente/);
});

for (const [label, corrupt] of [
  ["sección duplicada", t => { t.secciones[1].id = "general"; }],
  ["pregunta repetida entre secciones", t => { t.secciones[1].preguntas[0].id = "general.01"; }],
  ["número repetido en la misma sección", t => t.secciones[0].preguntas.push({ id: "otro", numero: 1, nombre: "Otra" })],
  ["numeración fraccionaria", t => { t.secciones[0].preguntas[0].numero = 1.5; }],
  ["opción duplicada", t => t.opciones.push({ ...t.opciones[0] })],
  ["pregunta sin identificador", t => { t.secciones[0].preguntas[0].id = " "; }],
  ["modalidad desconocida", t => { t.secciones[1].aplicabilidad = "otra"; }],
  ["catálogo sin opciones", t => { t.opciones = []; }],
  ["preguntas dispersas", t => { t.secciones[0].preguntas.length = 2; }],
]) {
  test("Plantilla inválida · " + label, () => {
    const { template } = example();
    corrupt(template);
    assert.throws(() => createChecklistCatalog([template]));
  });
}

for (const [label, corrupt] of [
  ["sección ausente", groups => groups.pop()],
  ["sección duplicada", groups => groups.push(groups[0])],
  ["omisión de una sección fija", groups => Object.assign(groups[0], { aplicabilidad: "no_aplica", respuestas: [] })],
  ["respuestas en sección no aplicable", groups => { groups[1].aplicabilidad = "no_aplica"; }],
  ["pregunta ausente", groups => { groups[0].respuestas = []; }],
  ["pregunta duplicada", groups => groups[0].respuestas.push(groups[0].respuestas[0])],
  ["pregunta de otra sección", groups => { groups[0].respuestas = groups[1].respuestas; }],
  ["texto sustituido", groups => { groups[0].respuestas[0].item = "Otro"; }],
  ["cumplimiento no definido", groups => { groups[1].respuestas[0].cumple = true; }],
  ["fotografía incompatible", groups => { groups[0].respuestas[0].fotos = [{}]; }],
  ["propiedad desconocida", groups => { groups[0].respuestas[0].extra = {}; }],
]) {
  test("Envío incompatible · " + label, () => {
    const value = example();
    corrupt(value.submission.secciones);
    assert.throws(() => snapshot(value));
  });
}

test("Identificadores especiales no leen propiedades heredadas ni evaden duplicados", () => {
  for (const id of ["__proto__", "constructor", "toString", "hasOwnProperty"]) {
    const value = example();
    value.submission.secciones[0].respuestas[0].itemId = id;
    assert.throws(() => snapshot(value));
    value.template.secciones[0].preguntas[0].id = id;
    assert.equal(snapshot(value).envio.secciones[0].respuestas[0].itemId, id);
    value.template.secciones[1].preguntas[0].id = id;
    assert.throws(() => snapshot(value));
  }
});

test("Rechaza referencias heredadas y accesores sin invocarlos", () => {
  let reads = 0;
  const dynamic = { codigo: "vehiculo", get version() { reads++; return ref.version; } };
  assert.throws(() => checklistCatalog.resolve([dynamic]));
  assert.throws(() => checklistCatalog.resolve([Object.create(ref)]));
  const refs = [ref];
  Object.defineProperty(refs, "0", { get() { reads++; return ref; } });
  assert.throws(() => checklistCatalog.resolve(refs));
  assert.equal(reads, 0);
});

test("Copias privadas e inmutables en todos los niveles sin congelar datos originales", () => {
  const { template, submission, refs } = example();
  const catalog = createChecklistCatalog([template]);
  const original = structuredClone({ plantilla: template, envio: submission });
  template.secciones[0].preguntas[0].nombre = "Cambio posterior";
  const first = catalog.snapshot(refs, submission);
  const second = catalog.snapshot(refs, submission);
  submission.secciones[0].respuestas[0].fotos[0] = "sustituida";
  function check(value, other) {
    if (!value || typeof value !== "object") return;
    assert.ok(Object.isFrozen(value));
    assert.notEqual(value, other);
    for (const key of Object.keys(value)) check(value[key], other[key]);
  }
  check(first, second);
  assert.deepEqual(first, original);
  assert.throws(() => { first.envio.secciones[0].respuestas[0].fotos.push("nueva"); });
  assert.throws(() => { catalog.resolve(refs).secciones[0].preguntas[0].nombre = "otra"; });
  assert.deepEqual(JSON.parse(JSON.stringify(first)), original);
});
