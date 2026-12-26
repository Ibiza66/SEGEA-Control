const { test, after } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { compileFunction } = require("node:vm");
const ts = require("typescript");
const env = require("./setupTestEnvironment.cjs");
const { mockAsyncStorage: storage, resetStorage } = require("./mockAsyncStorage.cjs");
env.installTestEnvironment();
after(() => env.restoreTestEnvironment());

const { inspectorPresentation: present, unconfirmedName } = require("../../src/utils/inspectionInspector.ts");
const { buildReportHTML } = require("../../src/templates/reportTemplate.ts");
const { loadInspections, getVisibleInspections, updateInspection } = require("../../src/services/inspection.service.ts");
const { loadSession } = require("../../src/services/auth.service.ts");
const fixtures = require("./reportFixtures.cjs");
const pending = Object.freeze({
  id: "I", vehicleId: "V", estado: "Pendiente", estadoRevision: "Pendiente",
  inspector: "", trabajadorNombre: "Autor del checklist", resultadoAutomatico: "Rechazada",
});
const reviewed = Object.freeze({
  ...pending, estado: "Rechazada", estadoRevision: "Revisada",
  inspectorId: "003", inspectorNombre: "Nombre registrado", fechaRevision: "2026-12-25T12:00:00Z",
});
const pdf = rows => buildReportHTML([], [], rows, [], "inspections");

test("El resultado automático y el nombre del trabajador no acreditan revisión", () => {
  for (const resultadoAutomatico of ["Aprobada", "Rechazada", "Por evaluar"]) {
    assert.equal(present({ ...pending, resultadoAutomatico }).display, "Pendiente de revisión");
  }
});

test("Las dos semillas anteriores conservan el nombre con rol no confirmado", () => {
  const { inspections } = require("../../src/data/inspections.ts");
  for (const row of inspections) {
    const before = structuredClone(row);
    const result = present(row);
    assert.ok(result.display.includes(unconfirmedName(row.inspector)));
    assert.equal(result.summary, row.estado === "Pendiente" ? "Pendiente de revisión" : "Revisión sin trazabilidad");
    assert.deepEqual(row, before);
  }
});

for (const marker of [{ origen: "legacy" }, { legacyId: "001" }, { id: "LEGACY-001" }]) {
  test("Histórica por " + Object.keys(marker)[0] + " sin reconstrucción", () => {
    const row = Object.freeze({ ...reviewed, ...marker, inspector: "  Dato original  " });
    assert.equal(present(row).display, "Nombre registrado (rol no confirmado): Dato original");
    for (const inspector of ["", "   ", null, undefined, 1, {}]) {
      assert.equal(present({ ...row, estado: "Pendiente", inspector }).display, "Inspector no registrado");
    }
  });
}

test("Aprobación y rechazo con trazabilidad usan el nombre persistido", () => {
  for (const estado of ["Aprobada", "Rechazada"]) {
    const row = { ...reviewed, estado, inspector: "Otro dato", fechaRevision: "2026-12-25T09:00:00-03:00" };
    assert.equal(present(row).summary, reviewed.inspectorNombre);
    assert.doesNotMatch(present(row).display, /Otro dato|Autor del checklist/);
  }
});

test("Una revisión sin nombre no convierte el campo anterior en identidad autenticada", () => {
  const row = { ...reviewed, inspectorNombre: " ", inspector: "Anterior" };
  assert.equal(present(row).summary, "Inspector no registrado");
  assert.match(present(row).display, /rol no confirmado.*Anterior/);
  assert.doesNotMatch(pdf([row]), /Anterior/);
});

test("Metadatos incompletos o contradictorios no acreditan al revisor", () => {
  for (const fields of [{ inspectorId: " " }, { inspectorId: 4 }, { fechaRevision: null },
    { fechaRevision: "2026-02-30T12:00:00Z" }, { fechaRevision: "2026-12-25" },
    { estadoRevision: "Pendiente" }, { estado: "Pendiente" }]) {
    const result = present({ ...reviewed, ...fields });
    assert.equal(result.summary, "Revisión sin trazabilidad");
    assert.match(result.display, /rol no confirmado/);
  }
});

async function session(user) {
  await storage.setItem("segea_user_session", JSON.stringify({ userId: user.id }));
  assert.equal((await loadSession()).id, user.id);
}

test("Migración real en almacenamiento simulado conserva el original y el alcance por rol", async () => {
  resetStorage();
  const original = { id: "anterior", vehicleId: "V", inspector: "Dato <&>", fecha: "25-12-2026",
    estado: "Pendiente", checklist: [{ id: "1", descripcion: "Luces", realizado: true }] };
  const raw = JSON.stringify([original]);
  await storage.setItem("vehicleInspections", raw);
  await storage.setItem("inspections", "[]");
  await loadInspections();
  const stored = await storage.getItem("inspections");
  for (const user of [fixtures.REPORT_ADMIN, fixtures.REPORT_INSPECTOR]) {
    await session(user);
    const rows = getVisibleInspections();
    assert.equal(rows.length, 1);
    assert.equal(present(rows[0]).display, unconfirmedName(original.inspector));
    const html = pdf(rows);
    assert.match(html, /históricas: rol no confirmado/);
    assert.match(html, /Dato &lt;&amp;&gt;/);
    assert.doesNotMatch(html, /Dato <&>|Pendiente de revisión/);
  }
  for (const user of [fixtures.REPORT_WORKER, fixtures.REPORT_SUPERVISOR]) {
    await session(user);
    assert.deepEqual(getVisibleInspections(), []);
  }
  assert.equal(await storage.getItem("vehicleInspections"), raw);
  assert.equal(await storage.getItem("inspections"), stored);
});

test("Cambiar la sesión después de revisar no sustituye la firma registrada", async () => {
  const data = await fixtures.seedReportStorage();
  await session(fixtures.REPORT_INSPECTOR);
  await loadInspections();
  const row = data.currentInspections[0];
  await updateInspection({ ...row, estado: "Rechazada", motivoRechazo: "Prueba", inspectorNombre: "Inyectado" });
  await session(fixtures.REPORT_ADMIN);
  await loadInspections();
  const stored = getVisibleInspections().find(i => i.id === row.id);
  assert.equal(stored.inspectorId, fixtures.REPORT_INSPECTOR.id);
  assert.equal(present(stored).summary, "Inspector Prueba");
  assert.equal(stored.trabajadorNombre, row.trabajadorNombre);
});

test("El formulario de equipos guarda sin atribuir un inspector fijo", async () => {
  const fileName = require.resolve("../../app/equipment/inspection/create.tsx");
  const { outputText } = ts.transpileModule(readFileSync(fileName, "utf8"), {
    fileName, compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  let saved;
  const mocks = {
    react: { useState: value => [value] },
    "expo-router": { useLocalSearchParams: () => ({ equipmentId: "E" }) },
    "react-native": { StyleSheet: { create: styles => styles }, Text: "Text", TextInput: "Input", Alert: { alert() {} } },
    "@/src/components/layout/ScreenScrollView": { default: "Screen" },
    "../../../src/checklists": { getChecklistByCategory: () => [] },
    "../../../src/components/inspection/Checklist": { default: "Checklist" },
    "../../../src/components/ui/PrimaryButton": { default: "Button" },
    "../../../src/services/equipment.service": { getEquipmentById: () => ({ id: "E" }) },
    "../../../src/services/equipmentInspection.service": { addEquipmentInspection: row => { saved = row; } },
  };
  const exports = {};
  compileFunction(outputText, ["require", "exports"])(name => mocks[name] ?? require(name), exports);
  const button = exports.default().props.children.find(child => child.type === "Button");
  await button.props.onPress();
  assert.equal(saved.inspector, "");
  assert.equal(saved.estado, "Pendiente");
  assert.equal(unconfirmedName(saved.inspector), "Inspector no registrado");
});
