"use strict";
const { test, after } = require("node:test");
const assert = require("node:assert/strict");
const env = require("./setupTestEnvironment.cjs");
const fixtures = require("./inspectionWorkflowFixtures.cjs");
env.installTestEnvironment();
after(() => env.restoreTestEnvironment());

const { createChecklistCatalog } = require("../../src/utils/checklistTemplate.ts");
const { checklistCatalog: catalog, PROVISIONAL_REFERENCE } = require("../../src/config/checklistCatalog.ts");
const { validateInspectionWorkflowInput } = require("../../src/services/inspectionWorkflowValidation.service.ts");
const { validatePendingWorkflow } = require("../../src/services/inspectionWorkflowStorage.service.ts");
const v7 = [{ codigo: "R-PREV-05", version: "7" }];
const refs = [{ codigo: "sintetica", version: "01" }];
const options = ["Bueno", "Malo o No Funciona", "No Aplica", "Falta Colocar / Implementar"];
const states = ["aplica", "no_aplica", "pendiente"];
const general = "general.01";
const special = "especial.01";

function configuration(mask = 0) {
  return {
    referencia: refs[0],
    opciones: options.map(condicion => ({ condicion, requiereObservacion: false, requiereMotivo: false })),
    secciones: ["general", "especial"].map(id => ({
      id, nombre: id, aplicabilidad: id === "general" ? "fija" : "condicional",
      preguntas: [{
        id: id + ".01", numero: 1, nombre: id,
        requisitos: options.map(condicion => ({
          condicion, estado: "permitida", observacion: !!(mask & 1), fotografia: !!(mask & 2),
          justificacion: !!(mask & 4), campos: mask & 8 ? [{ id: "dato", tipo: "texto" }] : [],
        })),
      }],
    })),
  };
}

function answer(itemId, condicion, mask = 0) {
  return {
    itemId, item: itemId.split(".")[0], condicion, observacion: mask & 1 ? "Texto" : "",
    ...(mask & 2 && { fotos: ["file:///prueba.jpg"] }),
    ...(mask & 4 && { justificacion: "Motivo" }),
    ...(mask & 8 && { complementos: [{ id: "dato", valor: "Prueba" }] }),
  };
}

function base(c) {
  return c.changeApplicability(refs, c.start(refs), "especial", "no_aplica");
}

for (const condicion of options) {
  for (const state of states) {
    test("R-PREV-05 · " + condicion + " y sección especial " + state, () => {
      const template = catalog.resolve(v7);
      const initial = catalog.start(v7);
      assert.equal(initial.secciones[1].aplicabilidad, "pendiente");
      const active = catalog.changeApplicability(v7, initial, "especial", state);
      const count = state === "aplica" ? 60 : 49;
      const draft = { ...active, secciones: active.secciones.map((group, index) => ({
        ...group, respuestas: group.aplicabilidad !== "aplica" ? [] :
          template.secciones[index].preguntas.map(q => ({
            itemId: q.id, item: q.nombre, condicion, observacion: "",
          })),
      })) };
      const p = catalog.progress(v7, draft);
      assert.equal(p.aplicables, count);
      assert.equal(p.respondidas, count);
      assert.equal(p.total, state === "pendiente" ? null : count);
      assert.equal(p.porcentajeRespondido, state === "pendiente" ? null : 100);
      assert.equal(p.completas, 0);
      assert.ok(p.reglasPendientes && !p.finalizable);
      assert.ok(p.faltantes.every(f => f.motivos.includes("regla")));
      assert.throws(() => catalog.snapshot(v7, draft), /pendientes de definición/);
    });
  }

  test("Todas las combinaciones de requisitos y datos · " + condicion, () => {
    for (let required = 0; required < 16; required++) {
      const c = createChecklistCatalog([configuration(required)]);
      const empty = base(c);
      for (let provided = 0; provided < 16; provided++) {
        const value = answer(general, condicion, provided);
        if ((provided & 8) && !(required & 8)) {
          assert.throws(() => c.replaceAnswer(refs, empty, "general", general, value));
          continue;
        }
        const draft = c.replaceAnswer(refs, empty, "general", general, value);
        const p = c.progress(refs, draft);
        const complete = (required & provided) === required;
        assert.equal(p.finalizable, complete);
        assert.equal(p.porcentaje, complete ? 100 : 0);
        assert.equal(p.respondidas, 1);
        if (complete) assert.deepEqual(c.snapshot(refs, draft).envio, draft);
        else assert.throws(() => c.snapshot(refs, draft));
      }
    }
  });
}

test("Una respuesta individual No Aplica jamás desactiva su sección", () => {
  const c = createChecklistCatalog([configuration()]);
  const first = c.replaceAnswer(refs, c.start(refs), "general", general, answer(general, options[2]));
  assert.deepEqual(c.progress(refs, first).seccionesPendientes, ["especial"]);
  assert.equal(c.progress(refs, first).porcentaje, null);
  assert.throws(() => c.snapshot(refs, first), /pendiente/);
  const active = c.changeApplicability(refs, first, "especial", "aplica");
  assert.equal(c.progress(refs, active).porcentaje, 50);
  const full = c.replaceAnswer(refs, active, "especial", special, answer(special, options[2]));
  assert.equal(c.progress(refs, full).completas, 2);
  assert.equal(c.snapshot(refs, full).envio.secciones[1].aplicabilidad, "aplica");
});

for (const from of states) {
  test("Transiciones sin reactivar evidencia · " + from, () => {
    const c = createChecklistCatalog([configuration(15)]);
    let draft = c.changeApplicability(refs, c.start(refs), "especial", from);
    if (from === "aplica") draft = c.replaceAnswer(refs, draft, "especial", special, answer(special, options[1], 15));
    const original = structuredClone(draft);
    for (const to of states) {
      const next = c.changeApplicability(refs, draft, "especial", to);
      const active = c.changeApplicability(refs, next, "especial", "aplica");
      assert.equal(active.secciones[1].respuestas.length, from === "aplica" && to === from ? 1 : 0);
      if (to !== "aplica") {
        assert.throws(() => c.replaceAnswer(refs, next, "especial", special, answer(special, options[0])));
        const mixed = structuredClone(next);
        mixed.secciones[1].respuestas.push(answer(special, options[1]));
        assert.throws(() => c.progress(refs, mixed));
      }
    }
    assert.deepEqual(draft, original);
  });
}

test("Corrección completa y borrado recalculan requisitos sin arrastrar evidencias", () => {
  const config = configuration();
  const rules = config.secciones[0].preguntas[0].requisitos;
  rules[1] = configuration(15).secciones[0].preguntas[0].requisitos[1];
  const c = createChecklistCatalog([config]);
  for (const previous of options) for (const current of options) {
    const first = c.replaceAnswer(refs, base(c), "general", general,
      answer(general, previous, previous === options[1] ? 15 : 7));
    const changed = c.replaceAnswer(refs, first, "general", general, answer(general, current));
    assert.deepEqual(changed.secciones[0].respuestas, [answer(general, current)]);
    assert.equal(c.progress(refs, changed).finalizable, current !== options[1]);
    assert.equal(c.progress(refs, first).finalizable, true);
    const cleared = c.replaceAnswer(refs, changed, "general", general, null);
    assert.equal(c.progress(refs, cleared).respondidas, 0);
    assert.equal(c.progress(refs, cleared).finalizable, false);
  }
});

test("Las prohibiciones son locales a la pregunta y las reglas pendientes impiden el cierre", () => {
  const config = configuration();
  const rules = config.secciones[0].preguntas[0].requisitos;
  rules[2] = { condicion: options[2], estado: "prohibida" };
  rules[3] = { condicion: options[3], estado: "pendiente" };
  const c = createChecklistCatalog([config]);
  assert.throws(() => c.replaceAnswer(refs, base(c), "general", general, answer(general, options[2])));
  const active = c.changeApplicability(refs, c.start(refs), "especial", "aplica");
  assert.doesNotThrow(() => c.replaceAnswer(refs, active, "especial", special, answer(special, options[2])));
  const draft = c.replaceAnswer(refs, base(c), "general", general, answer(general, options[0]));
  assert.equal(c.progress(refs, draft).completas, 1);
  assert.equal(c.progress(refs, draft).finalizable, false);
  assert.throws(() => c.snapshot(refs, draft), /pendientes/);
});

test("Campos complementarios respetan tipos, cero y falso y se congelan en profundidad", () => {
  const config = configuration();
  const fields = [{ id: "numero", tipo: "numero" }, { id: "booleano", tipo: "booleano" }];
  config.secciones[0].preguntas[0].requisitos[0].campos = fields;
  const c = createChecklistCatalog([config]);
  fields[0].id = "ajeno";
  const value = answer(general, options[0]);
  value.complementos = [{ id: "numero", valor: 0 }, { id: "booleano", valor: false }];
  const set = () => c.replaceAnswer(refs, base(c), "general", general, value);
  const draft = set();
  const copy = c.snapshot(refs, draft);
  const stored = copy.envio.secciones[0].respuestas[0].complementos;
  assert.deepEqual(stored, value.complementos);
  assert.throws(() => { stored[0].valor = 1; });
  assert.throws(() => { copy.plantilla.secciones[0].preguntas[0].requisitos[0].campos.pop(); });
  for (const invalid of [null, NaN, Infinity, "0", false, {}]) {
    value.complementos[0].valor = invalid;
    assert.throws(set);
  }
  assert.equal(stored[0].valor, 0);
});

test("Espacios en campos y foto vacía no acreditan completitud", () => {
  const c = createChecklistCatalog([configuration(15)]);
  const value = { ...answer(general, options[0]), observacion: " ", justificacion: " ", foto: " ",
    complementos: [{ id: "dato", valor: " " }] };
  const draft = c.replaceAnswer(refs, base(c), "general", general, value);
  assert.deepEqual(c.progress(refs, draft).faltantes[0].motivos,
    ["observacion", "justificacion", "fotografia", "campo:dato"]);
  assert.throws(() => c.snapshot(refs, draft));
});

test("Rechaza referencias ambiguas y modificaciones de secciones o preguntas ajenas", () => {
  const c = createChecklistCatalog([configuration()]);
  const draft = base(c);
  for (const invalid of [[], [...refs, ...refs], v7, [{ ...refs[0], version: 1 }]]) {
    assert.throws(() => c.start(invalid));
    assert.throws(() => c.progress(invalid, draft));
  }
  assert.throws(() => c.changeApplicability(refs, draft, "general", "no_aplica"));
  assert.throws(() => c.changeApplicability(refs, draft, "ajena", "aplica"));
  assert.throws(() => c.changeApplicability(refs, draft, "especial", "No Aplica"));
  assert.throws(() => c.replaceAnswer(refs, draft, "general", special, null));
  assert.throws(() => c.replaceAnswer(refs, draft, "general", general, answer(special, options[0])));
  assert.throws(() => c.replaceAnswer(refs, draft, "general", general, answer(general, "Con observaciones")));
});

test("No admite configuraciones incompletas, duplicadas ni contradictorias", () => {
  for (const change of [
    r => r.pop(), r => r.push(r[0]), r => { r[0].condicion = "otra"; },
    r => { r[0].fotografia = null; }, r => { r[0].estado = "pendiente"; },
    r => { r[0].campos = [{ id: "a", tipo: "texto" }, { id: "a", tipo: "numero" }]; },
    r => { r[0].campos = [{ id: "a", tipo: "otro" }]; },
    r => r.forEach((rule, i) => { r[i] = { estado: "prohibida", condicion: rule.condicion }; }),
  ]) {
    const config = configuration();
    change(config.secciones[0].preguntas[0].requisitos);
    assert.throws(() => createChecklistCatalog([config]));
  }
});

test("No admite complementos duplicados, heredados, dinámicos o sin definición", () => {
  const c = createChecklistCatalog([configuration(8)]);
  const value = answer(general, options[0], 8);
  let reads = 0;
  for (const field of [{ id: "dato", valor: "otro" }, { id: "constructor", valor: "a" },
    Object.create(value.complementos[0]), { id: "dato", get valor() { reads++; return "a"; } }]) {
    const changed = { ...value, complementos: [...value.complementos, field] };
    assert.throws(() => c.replaceAnswer(refs, base(c), "general", general, changed));
  }
  assert.equal(reads, 0);
});

test("El contrato provisional rechaza claves nuevas incluso sin valor", () => {
  const ref = [PROVISIONAL_REFERENCE];
  const row = fixtures.createWorkflowInspection({ id: "2", nombre: "Prueba", apellido: "Local" });
  const original = row.checklist[0];
  const replace = value => catalog.replaceAnswer(ref, catalog.start(ref), "general", original.itemId, value);
  assert.doesNotThrow(() => replace(original));
  for (const key of ["justificacion", "complementos"]) {
    assert.throws(() => replace({ ...original, [key]: undefined }));
  }
});

test("Una corrección no admite un motivo heredado ajeno a la opción", () => {
  const c = createChecklistCatalog([configuration()]);
  assert.throws(() => c.replaceAnswer(refs, base(c), "general", general,
    { ...answer(general, "Bueno"), motivoNoAplica: "Anterior" }));
});

test("Compatibilidad provisional en 624 combinaciones sin alterar el marcador original", () => {
  const row = fixtures.createWorkflowInspection({ id: "2", nombre: "Prueba", apellido: "Local" });
  const marker = fixtures.createPendingWorkflow(row);
  const before = structuredClone(marker);
  const ref = [PROVISIONAL_REFERENCE];
  validatePendingWorkflow(marker);
  const accepts = fn => { try { fn(); return true; } catch { return false; } };
  for (let i = 0; i < 13; i++) for (const condicion of ["Bueno", "Malo", "Con observaciones", "No aplica"]) {
    for (const cumple of [true, false, null]) for (const observacion of ["", "Texto"]) {
      for (const motivoNoAplica of ["", "Motivo"]) {
        const input = structuredClone(marker.inspection);
        Object.assign(input.checklist[i], { condicion, cumple, observacion, motivoNoAplica });
        const draft = { referencia: ref[0], secciones: [{
          seccionId: "general", aplicabilidad: "aplica", respuestas: input.checklist,
        }] };
        const expected = accepts(() => validateInspectionWorkflowInput(input));
        assert.equal(accepts(() => catalog.snapshot(ref, draft)), expected);
      }
    }
  }
  assert.deepEqual(marker, before);
});
