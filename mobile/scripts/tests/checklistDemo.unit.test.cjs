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

test("Demo · reinicio limitado a la revisión confirmada, sin reutilizar el diálogo anterior", () => {
  const filled = special(photos(edit(answer(startDemo(), 1), "observacion", "nota"), ["file:///foto.jpg"]), "aplica");
  assert.equal(interact(filled, { type: "reset", expected: filled }), filled);
  const review = interact(filled, { type: "review" });
  const newer = interact(review, { type: "review" });
  assert.equal(interact(newer, { type: "reset", expected: review }), newer);
  const clean = interact(review, { type: "reset", expected: review });
  assert.deepEqual(clean, startDemo());
  assert.equal(review.answers.get(first).observacion, "nota");
});

test("Demo · conserva las preguntas, numeración, agrupación y cuatro opciones del catálogo", () => {
  assert.deepEqual(sections.map(s => s.preguntas.length), [49, 11]);
  const visible = s => [s.id, s.nombre, s.preguntas.map(q => [q.id, q.numero, q.nombre])];
  assert.deepEqual(sections.map(visible), source.secciones.map(visible));
  assert.deepEqual(options, source.opciones.map(o => o.condicion));
  assert.equal(options.length, 4);
});

for (const [id, next] of [["general.02", "general.03"], ["general.05", "general.06"]]) {
  test("Demo · solo Bueno avanza automáticamente en " + id, () => {
    for (const [index, option] of options.entries()) {
      let state = answer(startDemo(), index, id);
      if (option === "Bueno") {
        assert.deepEqual(state.target, { id: next, automatic: true });
        continue;
      }
      assert.equal(state.target, null);
      assert.equal(interact(state, { type: "next", id }), state);
      const field = ["", "observacion", "justificacion", "detalle"][index];
      state = interact(state, { type: "edit", id, field, value: "Prueba" });
      if (index === 1) state = interact(state, { type: "photos", id,
        original: state.answers.get(id), values: ["file:///prueba.jpg"] });
      assert.equal(state.target, null);
      assert.deepEqual(interact(state, { type: "next", id }).target, { id: next, automatic: false });
    }
  });
}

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

const { physicalControls } = require("../../src/dev/checklistDemo.ts");
const controls = (state, id) => physicalControls(state.answers.get(id), state.details.get(id));
const mark = (state, id, key, value, original = state.answers.get(id)) =>
  interact(state, { type: "physical", id, key, value, original });

for (const [id, keys] of [
  ...["01", "02", "03", "04", "05"].map(n => ["general." + n, ["luzQuemada"]]),
  ["general.06", ["luzQuemada", "alarmaSonoraMala"]],
  ["general.26", ["parabrisasQuebrado"]],
  ["general.27", ["aireAcondicionadoMalo", "calefaccionMala"]],
]) test("Demo física · tres estados y procedencia " + id, () => {
  let state = answer(startDemo(), 1, id);
  assert.deepEqual(controls(state, id).map(c => c.key), keys);
  const initial = state.answers.get(id);
  for (const key of keys) {
    const get = () => controls(state, id).find(c => c.key === key).value;
    assert.equal(get(), undefined);
    for (const value of [true, false, undefined]) {
      state = mark(state, id, key, value);
      assert.equal(get(), value);
      assert.equal(state.answers.get(id), initial);
      assert.equal(state.target, null);
      assert.equal(state.progress.completas, 0);
    }
  }
  assert.equal(state.details.size, 0);
  assert.equal(mark(state, id, "ajeno", true), state);
  assert.equal(mark(state, id, keys[0], "false"), state);
});

test("Demo física · alarma y calefacción independientes de la luz y del aire", () => {
  let state = startDemo();
  for (const [id, field, auxiliary] of [
    ["general.06", "luzQuemada", "alarmaSonoraMala"],
    ["general.27", "aireAcondicionadoMalo", "calefaccionMala"],
  ]) {
    state = mark(answer(state, 1, id), id, field, false);
    state = mark(state, id, auxiliary, true);
    assert.deepEqual(controls(state, id).map(c => c.value), [false, true]);
    state = mark(state, id, auxiliary, undefined);
    assert.deepEqual(controls(state, id).map(c => c.value), [false, undefined]);
  }
  const review = interact(special(state, "aplica"), { type: "review" });
  assert.equal(review.details.size, 2);
  assert.equal(mark(review, "general.06", "luzQuemada", true), review);
  const back = interact(review, { type: "go", id: "general.06" });
  assert.equal(controls(back, "general.06")[0].value, false);
  assert.equal(answer(back, 0, "general.06").details.size, 1);
});

test("Demo física · fotos, nota, corrección, navegación e independencia de la captura real", async () => {
  const before = await mockAsyncStorage.getAllKeys();
  let state = edit(answer(startDemo(), 1), "observacion", "Prueba");
  const original = state.answers.get(first);
  state = mark(state, first, "luzQuemada", true);
  assert.equal(interact(state, { type: "next", id: first }), state);
  state = photos(state, ["foto"], original);
  state = mark(state, first, "luzQuemada", false);
  assert.equal(state.answers.get(first).observacion, "Prueba");
  assert.deepEqual(state.answers.get(first).fotos, ["foto"]);
  assert.equal(state.progress.completas, 1);
  assert.equal(interact(state, { type: "next", id: first }).target.id, second);
  state = answer(state, 0);
  assert.deepEqual(state.target, { id: second, automatic: true });
  assert.equal(mark(state, first, "luzQuemada", true), state);
  assert.equal(mark(state, first, "luzQuemada", false, original), state);
  assert.equal(state.details.size, 0);
  assert.equal(startDemo().details.size, 0);
  assert.deepEqual(await mockAsyncStorage.getAllKeys(), before);
  assert.throws(() => checklistCatalog.resolve([state.draft.referencia]));
});

test("Demo física · conserva detalle obligatorio y excluye No Aplica, baliza y especiales", () => {
  let state = mark(answer(startDemo(), 3), first, "luzQuemada", false);
  assert.deepEqual(state.gaps.get(first), ["campo:detalle"]);
  state = edit(state, "detalle", "Prueba");
  assert.equal(controls(state, first)[0].value, false);
  assert.equal(state.progress.completas, 1);
  state = answer(state, 2);
  assert.deepEqual(controls(state, first), []);
  assert.equal(state.details.size, 0);
  state = special(state, "aplica");
  for (const id of ["general.07", "especial.01"]) {
    state = answer(state, 1, id);
    assert.deepEqual(controls(state, id), []);
    assert.equal(mark(state, id, "luzQuemada", true), state);
  }
});

test("Interfaz compartida · la demo delega formulario y revisión sin trasladar su configuración", () => {
  const read = file => fs.readFileSync(path.join(__dirname, "../../src", file), "utf8");
  const entry = read("dev/ChecklistDemoScreen.tsx");
  const view = read("components/checklist/VehicleChecklistView.tsx");
  const helpers = read("components/checklist/checklistPresentation.ts");
  assert.match(entry, /<VehicleChecklistView form=\{form\} state=\{state\} send=\{send\}/);
  assert.doesNotMatch(entry, /<ScrollView|function Question\(|function ReviewRow\(/);
  assert.doesNotMatch(view + helpers, /demo-interaccion|checklistDemo|__DEV__|\/dev\/|AsyncStorage|\/services\/|expo-router|\.snapshot\(|startDemo|createChecklistCatalog/i);
  assert.match(view, /question\.requisitos\?\.find/);
  assert.doesNotMatch(view, /condicion === options\[[123]\]/);
});

test("Interfaz compartida · navegación y conteos equivalentes con 49 y 60 preguntas", () => {
  const { describeChecklist, advance } = require("../../src/components/checklist/checklistPresentation.ts");
  const items = sections.flatMap(s => s.preguntas.map(q => ({ ...q, section: s.id })));
  for (const value of ["pendiente", "aplica", "no_aplica"]) {
    const state = answer(answer(special(startDemo(), value), 0), 1, second);
    const model = describeChecklist(state.draft, state.progress, items);
    assert.equal(model.active.length, value === "aplica" ? 60 : 49);
    assert.equal(model.counts.completas, 1);
    assert.equal(model.counts.incompletas, 1);
    assert.equal(model.counts.sinRespuesta, model.active.length - 2);
    assert.equal(advance(state, second, true), state);
    assert.deepEqual(advance(state, first, true).target, { id: second, automatic: true });
  }
});

test("Interfaz compartida · controles separados por versión, sección y pregunta", () => {
  const { presentPhysicalControls } = require("../../src/components/checklist/checklistPresentation.ts");
  const id = "general.06";
  const state = mark(answer(startDemo(), 1, id), id, "alarmaSonoraMala", false);
  const item = state.answers.get(id);
  const details = state.details.get(id);
  const present = (ref, section) => presentPhysicalControls(ref, section, item, details);
  assert.deepEqual(present(source.referencia, "general").map(c => c.value), [undefined, false]);
  assert.deepEqual(present(source.referencia, "especial"), []);
  assert.deepEqual(present(PROVISIONAL_REFERENCE, "general"), []);
  assert.deepEqual(present(state.draft.referencia, "general"), []);
});
