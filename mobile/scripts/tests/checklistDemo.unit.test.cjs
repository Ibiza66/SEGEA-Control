"use strict";
/* global __dirname */
const { test, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const env = require("./setupTestEnvironment.cjs");
env.installTestEnvironment();
after(() => env.restoreTestEnvironment());
const { interact, startDemo, sections, options } = require("../../src/dev/checklistDemo.ts");
const { checklistCatalog, PROVISIONAL_REFERENCE } = require("../../src/config/checklistCatalog.ts");
const { mockAsyncStorage } = require("./mockAsyncStorage.cjs");
const source = checklistCatalog.resolve([{ codigo: "R-PREV-05", version: "7" }]);
const first = "general.01";
const second = "general.02";
const answer = (state, index, id = first) => interact(state, { type: "answer", id, option: options[index] });
const edit = (state, field, value) => interact(state, { type: "edit", id: first, field, value });
const photos = (state, values, original = state.answers.get(first)) =>
  interact(state, { type: "photos", id: first, original, values });
const special = (state, value) => interact(state, { type: "special", value });

test("Demo · conserva las preguntas, numeración, agrupación y cuatro opciones del catálogo", () => {
  assert.deepEqual(sections.map(s => s.preguntas.length), [49, 11]);
  const visible = s => [s.id, s.nombre, s.preguntas.map(q => [q.id, q.numero, q.nombre])];
  assert.deepEqual(sections.map(visible), source.secciones.map(visible));
  assert.deepEqual(options, source.opciones.map(o => o.condicion));
  assert.equal(options.length, 4);
});

test("Demo · sin respuesta ni decisión previa, sin total definitivo", () => {
  const state = startDemo();
  assert.equal(state.answers.size, 0);
  assert.equal(state.special, "pendiente");
  assert.equal(state.progress.aplicables, 49);
  assert.equal(state.progress.total, null);
  assert.equal(state.progress.completas, 0);
  assert.equal(state.target, null);
});

for (const [index, gaps] of [[], ["observacion", "fotografia"], ["justificacion"], ["campo:detalle"]].entries()) {
  test("Demo · progreso y desplazamiento con " + options[index], () => {
    const state = answer(startDemo(), index);
    assert.equal(state.progress.respondidas, 1);
    assert.equal(state.progress.completas, gaps.length ? 0 : 1);
    assert.deepEqual(state.gaps.get(first) ?? [], gaps);
    if (gaps.length) {
      assert.equal(state.target, null);
      assert.equal(interact(state, { type: "next", id: first }), state);
    } else assert.deepEqual(state.target, { id: second, automatic: true });
  });
}

test("Demo · completar nota y foto requiere continuar explícitamente, quitar foto vuelve a bloquear", () => {
  let state = edit(answer(startDemo(), 1), "observacion", "   ");
  state = photos(state, ["file:///prueba.jpg"]);
  assert.deepEqual(state.gaps.get(first), ["observacion"]);
  state = edit(state, "observacion", "Ejemplo");
  assert.equal(state.progress.completas, 1);
  assert.equal(state.target, null);
  assert.deepEqual(interact(state, { type: "next", id: first }).target, { id: second, automatic: false });
  assert.deepEqual(photos(state, []).gaps.get(first), ["fotografia"]);
});

test("Demo · una corrección descarta adjuntos y una selección tardía no se aplica", () => {
  const original = photos(edit(answer(startDemo(), 1), "observacion", "Prueba"), ["foto-a"]);
  const corrected = answer(original, 0);
  assert.equal(corrected.answers.get(first).observacion, "");
  assert.equal(corrected.answers.get(first).fotos, undefined);
  assert.equal(photos(corrected, ["foto-b"], original.answers.get(first)), corrected);
  assert.deepEqual(original.answers.get(first).fotos, ["foto-a"]);
  assert.equal(answer(original, 1), original);
});

test("Demo · No Aplica individual conserva la sección y exige justificación de prueba", () => {
  const state = edit(answer(special(startDemo(), "aplica"), 2), "justificacion", "Prueba");
  assert.equal(state.progress.completas, 1);
  assert.equal(state.special, "aplica");
  assert.equal(state.progress.total, 60);
  const changed = answer(state, 3);
  assert.equal(changed.answers.get(first).justificacion, undefined);
  assert.equal(edit(changed, "detalle", " ").progress.completas, 0);
  assert.equal(edit(changed, "detalle", "Ejemplo").progress.completas, 1);
});

for (const value of ["pendiente", "no_aplica"]) {
  test("Demo · desactivar especial elimina solo sus respuestas y protege la navegación · " + value, () => {
    const id = "especial.01";
    const state = answer(special(answer(startDemo(), 0), "aplica"), 0, id);
    const changed = special(state, value);
    assert.equal(changed.progress.respondidas, 1);
    assert.equal(changed.answers.get(first).condicion, options[0]);
    assert.equal(answer(changed, 0, id), changed);
    assert.equal(interact(changed, { type: "go", id }), changed);
    assert.equal(special(changed, "aplica").answers.has(id), false);
  });
}

test("Demo · salta las completas, vuelve a una incompleta y admite navegación manual", () => {
  const state = answer(answer(startDemo(), 0, second), 0);
  assert.equal(state.target.id, "general.03");
  const changed = answer(state, 1);
  assert.equal(answer(changed, 0, "general.49").target.id, first);
  assert.deepEqual(interact(changed, { type: "go", id: second }).target, { id: second, automatic: false });
});

test("Demo · revisión sin envío, permite volver a una pregunta, conserva los datos", () => {
  const state = answer(startDemo(), 1);
  const review = interact(state, { type: "review" });
  assert.equal(review.review, true);
  assert.equal(answer(review, 0), review);
  const back = interact(review, { type: "go", id: first });
  assert.equal(back.review, false);
  assert.equal(back.draft, state.draft);
  assert.equal(answer(back, 0).progress.completas, 1);
  assert.equal(startDemo().answers.size, 0);
});

test("Demo · el resumen distingue completas, incompletas y sin responder al editar desde una fila", () => {
  const draft = answer(answer(startDemo(), 0), 1, second);
  const review = interact(draft, { type: "review" });
  assert.deepEqual(review.counts, { completas: 1, incompletas: 1, sinRespuesta: 47 });
  const row = interact(review, { type: "go", id: second });
  assert.deepEqual(row.target, { id: second, automatic: false });
  const corrected = answer(row, 0, second);
  assert.deepEqual(corrected.counts, { completas: 2, incompletas: 0, sinRespuesta: 47 });
  assert.equal(corrected.target.id, "general.03");
  assert.equal(review.counts.incompletas, 1);
});

test("Demo · el resumen refleja las 11 especiales y permite editar E01 sin modificar G01", () => {
  const general = answer(startDemo(), 0);
  const review = interact(answer(special(general, "aplica"), 3, "especial.01"), { type: "review" });
  assert.deepEqual(review.counts, { completas: 1, incompletas: 1, sinRespuesta: 58 });
  const row = interact(review, { type: "go", id: "especial.01" });
  assert.equal(row.target.id, "especial.01");
  const completed = interact(row, { type: "edit", id: "especial.01", field: "detalle", value: "Prueba" });
  assert.deepEqual(completed.counts, { completas: 2, incompletas: 0, sinRespuesta: 58 });
  assert.deepEqual(special(completed, "no_aplica").counts, general.counts);
  assert.equal(completed.answers.get(first).condicion, options[0]);
});

test("Demo · completar 49 y 60 nunca envía ni abre revisión automáticamente", async () => {
  const before = await mockAsyncStorage.getAllKeys();
  let state = startDemo();
  for (const q of sections[0].preguntas) state = answer(state, 0, q.id);
  assert.equal(state.target.id, "especial");
  assert.equal(state.progress.finalizable, false);
  assert.equal(special(state, "no_aplica").progress.porcentaje, 100);
  state = special(state, "aplica");
  assert.equal(state.progress.completas, 49);
  assert.equal(state.progress.total, 60);
  for (const q of sections[1].preguntas) state = answer(state, 0, q.id);
  assert.equal(state.progress.porcentaje, 100);
  assert.equal(state.review, false);
  assert.equal(state.target.id, "fin");
  assert.deepEqual(await mockAsyncStorage.getAllKeys(), before);
  assert.throws(() => checklistCatalog.resolve([state.draft.referencia]));
  assert.equal(checklistCatalog.resolve([PROVISIONAL_REFERENCE]).secciones[0].preguntas.length, 13);
  assert.equal(checklistCatalog.progress([source.referencia], checklistCatalog.start([source.referencia])).reglasPendientes, true);
});

test("Demo · entrada limitada a desarrollo y sin importaciones de persistencia o servicios de negocio", () => {
  const read = file => fs.readFileSync(path.join(__dirname, "../..", file), "utf8");
  assert.match(read("app/login.tsx"), /const DemoEntry = __DEV__[^?]*\?\s*\(require\("\.\.\/src\/dev\/ChecklistDemoScreen"\)/);
  const ui = read("src/dev/ChecklistDemoScreen.tsx");
  assert.match(ui, /if \(!__DEV__\) return null/);
  assert.match(ui, /useReducer\(interact, undefined, startDemo\)/);
  assert.doesNotMatch(ui + read("src/dev/checklistDemo.ts"), /AsyncStorage|\/services\/|expo-router|\.snapshot\(/);
});
