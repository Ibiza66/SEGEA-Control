const { test, after } = require("node:test");
const assert = require("node:assert/strict");
const env = require("./setupTestEnvironment.cjs");
const { mockAsyncStorage: storage, failNextWrite } = require("./mockAsyncStorage.cjs");
const fixtures = require("./inspectionWorkflowFixtures.cjs");
env.installTestEnvironment();
after(() => env.restoreTestEnvironment());
const { loadSession } = require("../../src/services/auth.service.ts");
const vehicles = require("../../src/services/vehicle.service.ts");
const inspections = require("../../src/services/inspection.service.ts");
const { getNotifications } = require("../../src/services/notification.service.ts");
const { technicalInspectionSummary } = require("../../src/utils/technicalInspectionSummary.ts");
const { lastInspectionDay, inspectionMonthInput, localCalendarDate, inspectionNotice } =
  require("../../src/services/technicalInspection.service.ts");

async function session(userId) {
  await storage.setItem("segea_user_session", JSON.stringify({ userId }));
  return loadSession();
}

async function setup(fields = {}) {
  const vehicle = fixtures.createWorkflowVehicle({ mantencion: "2040-12-01T12:00:00.000Z", ...fields });
  await fixtures.seedWorkflowStorage({ vehicles: [vehicle] });
  await session("1");
  await vehicles.loadVehicles();
  return vehicle.id;
}

const stored = async () => JSON.parse(await storage.getItem("vehicles"))[0];
const renew = (id, month) => vehicles.updateVehicle(vehicles.getVehicleById(id), month);
const evaluate = vehicles.getVehicleTechnicalInspectionValidity;

for (const [month, end, next] of [
  ["2026-02", "2026-02-28", "2026-03-01"],
  ["2028-02", "2028-02-29", "2028-03-01"],
  ["2100-02", "2100-02-28", "2100-03-01"],
  ["2000-02", "2000-02-29", "2000-03-01"],
  ["2026-09", "2026-09-30", "2026-10-01"],
  ["2026-12", "2026-12-31", "2027-01-01"],
]) {
  test("Fin de mes inclusivo y vencimiento posterior · " + month, async () => {
    assert.equal(lastInspectionDay(month), end);
    const id = await setup();
    await renew(id, month);
    await vehicles.loadVehicles();
    assert.deepEqual(evaluate(id, end), { estado: "Vence hoy", diasRestantes: 0 });
    assert.deepEqual(evaluate(id, next), { estado: "Vencida", diasRestantes: -1 });
    assert.equal(evaluate(id, month + "-01").diasRestantes, Number(end.slice(-2)) - 1);
    const evidence = vehicles.captureTechnicalInspectionEvidence(id, new Date(next + "T12:00:00"));
    assert.equal(evidence.fechaDocumental, end);
    assert.equal(evidence.mesDocumental, month);
    assert.equal(evidence.precision, "mensual");
    assert.match(technicalInspectionSummary(evidence).message, /1 día de atraso/);
  });
}

test("Formulario opcional, selección explícita y rechazo de datos parciales", () => {
  assert.equal(inspectionMonthInput("", ""), undefined);
  assert.equal(inspectionMonthInput("2", "2028"), "2028-02");
  for (const [month, year] of [["", "2028"], ["02", ""], ["00", "2028"], ["13", "2028"],
    ["02", "28"], ["02", "0000"], ["-2", "2028"], ["1", " 2028"]]) {
    assert.equal(inspectionMonthInput(month, year), null);
  }
});

test("Alta mensual y edición sin cambios documentales en distintas zonas", async () => {
  await fixtures.seedWorkflowStorage({ vehicles: [] });
  await session("1");
  await vehicles.loadVehicles();
  const vehicle = fixtures.createWorkflowVehicle({ revisionTecnica: undefined, mantencion: new Date() });
  await vehicles.addVehicle(vehicle, inspectionMonthInput("02", "2028"));
  const previous = process.env.TZ;
  try {
    for (const zone of ["America/Santiago", "UTC", "Asia/Tokyo"]) {
      process.env.TZ = zone;
      await vehicles.loadVehicles();
      const copy = vehicles.getVehicleById(vehicle.id);
      assert.equal(localCalendarDate(copy.revisionTecnica), "2028-02-29");
      await vehicles.updateVehicle({ ...copy, color: "Verde" });
      const saved = await stored();
      assert.equal(saved.revisionTecnica, "2028-02");
      assert.equal(saved.precisionRevisionTecnica, "mensual");
      assert.equal(evaluate(vehicle.id, "2028-02-28").diasRestantes, 1);
    }
  } finally {
    if (previous === undefined) delete process.env.TZ;
    else process.env.TZ = previous;
  }
});

test("La renovación mensual no extiende el día anterior ni admite una edición obsoleta", async () => {
  const id = await setup({ revisionTecnica: "2026-02-10", origenRevisionTecnica: "selector" });
  const stale = vehicles.getVehicleById(id);
  assert.equal(evaluate(id, "2026-02-11").diasRestantes, -1);
  const original = vehicles.captureTechnicalInspectionEvidence(id);
  assert.equal(original.precision, "diaria");
  await renew(id, "2026-02");
  await vehicles.updateVehicle(stale);
  await vehicles.loadVehicles();
  assert.equal((await stored()).revisionTecnicaHeredada, "2026-02-10");
  assert.equal(evaluate(id, "2026-02-11").diasRestantes, 17);
  assert.equal(original.fechaDocumental, "2026-02-10");
  await renew(id, "2026-03-03");
  assert.equal(evaluate(id, "2026-03-04").diasRestantes, -1);
});

test("Ausencias, ambigüedades y precisiones incompatibles sobreviven sin plazos", async () => {
  for (const [revisionTecnica, precisionRevisionTecnica] of [
    [undefined], [null], ["2026-02"], ["2026-02-10T00:00:00Z"], ["2026-02-30"],
    ["2026-13", "mensual"], ["2026-02-10", "mensual"], ["2026-02", "diaria"],
  ]) {
    const id = await setup({ revisionTecnica, precisionRevisionTecnica });
    const before = await stored();
    await vehicles.updateVehicle(vehicles.getVehicleById(id));
    assert.deepEqual(await stored(), before);
    assert.equal(evaluate(id, "2026-02-01").diasRestantes, null);
    const evidence = vehicles.captureTechnicalInspectionEvidence(id);
    assert.equal(evidence.fechaDocumental, null);
    assert.equal(evidence.precision, undefined);
    assert.equal(technicalInspectionSummary(evidence).tone, "pending");
  }
});

for (const [today, days, severity] of [
  ["2026-11-30", 31, null], ["2026-12-01", 30, "warning"],
  ["2026-12-24", 7, "urgent"], ["2026-12-30", 1, "urgent"],
  ["2026-12-31", 0, "critical"], ["2027-01-01", -1, "critical"],
]) {
  test("Ficha y avisos mensuales a " + days + " días", async t => {
    t.mock.timers.enable({ apis: ["Date"], now: new Date(today + "T12:00:00") });
    const id = await setup();
    await renew(id, "2026-12");
    const alerts = (await getNotifications()).filter(a => a.id === id + "-revision");
    const evidence = vehicles.captureTechnicalInspectionEvidence(id);
    const summary = technicalInspectionSummary(evidence);
    assert.equal(evidence.diasRestantes, days);
    assert.match(summary.message, /12\/2026.*31\/12\/2026/);
    if (days > 0) assert.ok(summary.message.includes(days + " día"));
    if (!severity) return assert.deepEqual(alerts, []);
    assert.equal(alerts.length, 1);
    assert.equal(alerts[0].daysRemaining, days);
    assert.equal(alerts[0].type, severity);
    assert.equal(alerts[0].description.includes("jefatura"), days >= 0);
    if (days >= 0) assert.ok(alerts[0].description.includes(inspectionNotice(days)));
  });
}

test("Reintento, renovación y revisión humana conservan la captura mensual", async t => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date(2028, 1, 28, 12) });
  const id = await setup();
  await renew(id, "2028-02");
  const worker = await session("2");
  await inspections.loadInspections();
  const submission = await inspections.prepareInspectionSubmission(fixtures.createWorkflowInspection(worker));
  const original = structuredClone(submission.inspection.evidenciaRevisionTecnica);
  assert.equal(original.versionCalculo, "2.0");
  assert.equal(original.fechaDocumental, "2028-02-29");
  assert.equal(original.mesDocumental, "2028-02");
  assert.equal(original.diasRestantes, 1);
  failNextWrite("inspections");
  await assert.rejects(submission.save(), /simulado/);
  await session("1");
  await renew(id, "2029-03");
  await session("2");
  t.mock.timers.tick(2 * 86400000);
  await submission.save();
  const [storedInspection] = await fixtures.readStoredInspections();
  await session("3");
  await inspections.updateInspection({ ...storedInspection, estado: "Rechazada", motivoRechazo: "Prueba" });
  const [reviewed] = await fixtures.readStoredInspections();
  assert.deepEqual(reviewed.evidenciaRevisionTecnica, original);
  assert.deepEqual(reviewed.identidadVehicular, storedInspection.identidadVehicular);
});

test("Una evidencia diaria v1 anterior a la ampliación se conserva sin agregarle campos", async () => {
  const id = await setup({ revisionTecnica: "2026-02-10" });
  const worker = await session("2");
  const original = {
    fechaDocumental: "2026-02-10", diaEvaluacion: "2026-02-11",
    fechaEvaluacion: "2026-02-11T15:00:00.000Z", estado: "Vencida",
    procedencia: "selector", versionCalculo: "1.0",
  };
  const row = fixtures.createWorkflowInspection(worker, { evidenciaRevisionTecnica: original });
  await storage.setItem("inspections", JSON.stringify([row]));
  await session("1");
  await renew(id, "2026-02");
  await inspections.loadInspections();
  await inspections.updateInspection({ ...row, estado: "Rechazada", motivoRechazo: "Prueba" });
  const [saved] = await fixtures.readStoredInspections();
  assert.deepEqual(saved.evidenciaRevisionTecnica, original);
  assert.equal(technicalInspectionSummary(saved.evidenciaRevisionTecnica).message, "Venció el 10/02/2026");
});

test("El formulario de edición conserva el día sin selección y solo guarda el mes completo", async () => {
  const ts = require("typescript");
  const fileName = require.resolve("../../src/components/vehicles/VehicleForm.tsx");
  const { outputText } = ts.transpileModule(require("node:fs").readFileSync(fileName, "utf8"), {
    fileName, compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const id = await setup({ revisionTecnica: "2026-02-10", kilometrajeProximaMantencion: undefined,
    umbralAlertaMantencionKm: undefined });
  const states = [];
  let cursor;
  const alerts = [];
  const mocks = {
    react: { useRef: current => ({ current }), useState(initial) {
      const index = cursor++;
      if (!(index in states)) states[index] = typeof initial === "function" ? initial() : initial;
      return [states[index], value => { states[index] = value; }];
    } },
    "react/jsx-runtime": require("react/jsx-runtime"),
    "react-native": { StyleSheet: { create: styles => styles }, Platform: { OS: "android" },
      Alert: { alert: title => alerts.push(title) }, Text: "Text", View: "View", Pressable: "Pressable",
      KeyboardAvoidingView: "Keyboard", ScrollView: "Scroll" },
    "react-native-safe-area-context": { useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) },
    "@/src/theme/theme": { Theme: { colors: {}, radius: {}, typography: {}, spacing: {} } },
    "../../services/vehicle.service": vehicles,
    "../../services/vehicleDocuments": require("../../src/services/vehicleDocuments.ts"),
    "./VehicleDocuments": { DocumentEditor: "DocumentEditor" },
    "../../services/auth.service": require("../../src/services/auth.service.ts"),
    "../../services/technicalInspection.service": require("../../src/services/technicalInspection.service.ts"),
    "../../services/task.service": { syncVehicleMaintenanceTask: async () => {} },
    "@expo/vector-icons": { Ionicons: "Icon" },
  };
  const exports = {};
  require("node:vm").compileFunction(outputText, ["require", "exports"])(
    name => mocks[name] ?? { default: name }, exports);
  function render() {
    cursor = 0;
    const elements = [];
    function visit(node) {
      if (Array.isArray(node)) return node.forEach(visit);
      if (!node?.props) return;
      elements.push(node);
      visit(node.props.children);
    }
    visit(exports.default({ mode: "edit", vehicle: vehicles.getVehicleById(id) }));
    return {
      change: (label, value) => elements.find(e => e.props.label === label).props.onChangeText(value),
      save: elements.find(e => e.type === "../ui/PrimaryButton").props.onPress,
    };
  }
  await render().save();
  assert.equal(alerts.pop(), "Éxito");
  assert.equal((await stored()).revisionTecnica, "2026-02-10");
  render().change("Mes de vencimiento", "02");
  await render().save();
  assert.equal(alerts.pop(), "Revisión técnica");
  assert.equal((await stored()).revisionTecnica, "2026-02-10");
  render().change("Año de vencimiento", "2028");
  await render().save();
  assert.equal(alerts.pop(), "Éxito");
  assert.equal((await stored()).revisionTecnica, "2028-02");
  assert.equal(evaluate(id, "2028-02-29").estado, "Vence hoy");
});
