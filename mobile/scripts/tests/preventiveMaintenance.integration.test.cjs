const { test, after } = require("node:test");
const assert = require("node:assert/strict");
const env = require("./setupTestEnvironment.cjs");
const { mockAsyncStorage: storage, failNextWrite } = require("./mockAsyncStorage.cjs");
const fixtures = require("./inspectionWorkflowFixtures.cjs");
env.installTestEnvironment();
after(() => env.restoreTestEnvironment());
const { loadSession } = require("../../src/services/auth.service.ts");
const vehicles = require("../../src/services/vehicle.service.ts");
const { getMaintenanceInfo: evaluate, getVehiclesWithMaintenanceAlerts: alerts } = vehicles;
const { legacyMaintenanceInfo } = require("../../src/services/preventiveMaintenance.service.ts");
const { getNotifications, groupNotifications } = require("../../src/services/notification.service.ts");
const { syncVehicleMaintenanceTask } = require("../../src/services/task.service.ts");

const target = 103217;
const plan = { kilometrajeProximaMantencion: target, intervaloMantencionKm: 7500,
  kilometrajeUltimaMantencion: 90000 };
for (const [remaining, situation] of [
  [601, "vigente"], [600, "proxima"], [1, "proxima"], [0, "requerida"],
  [-1, "tolerancia_condicionada"], [-499, "tolerancia_condicionada"],
  [-500, "tolerancia_condicionada"], [-501, "limite_superado"],
]) {
  test("Objetivo explícito · diferencia " + remaining + " km", () => {
    const input = Object.freeze({ ...plan, kilometraje: target - remaining });
    const result = evaluate(input);
    assert.equal(result.situacion, situation);
    assert.equal(result.kilometrajeActual, input.kilometraje);
    assert.equal(result.kilometrajeProgramado, target);
    assert.equal(result.kilometrosRestantes, Math.max(0, remaining));
    assert.equal(result.kilometrosExcedidos, Math.max(0, -remaining));
    if (situation === "tolerancia_condicionada") {
      assert.match(result.mensaje, /aceite.*refrigerante.*estado general.*No autoriza/);
    }
    assert.equal("apto" in result, false);
    assert.equal("rechazo" in result, false);
  });
}

test("Sin programación no se infieren múltiplos, intervalos ni fechas", () => {
  for (const value of [null, undefined]) {
    const result = evaluate({ ...plan, kilometraje: 100000, kilometrajeProximaMantencion: value,
      intervaloMantencionKm: 10000, mantencion: "2000-01-01" });
    assert.equal(result.situacion, "sin_programacion");
    assert.equal(result.kilometrosExcedidos, null);
    assert.equal(result.kilometrosRestantes, null);
    assert.equal(evaluate({ ...plan, kilometraje: value }).situacion, "sin_lectura");
  }
  assert.equal(evaluate({ kilometraje: 0, kilometrajeProximaMantencion: 1234 }).situacion, "vigente");
});

test("Valores no numéricos, negativos, fracciones y enteros inseguros", () => {
  const base = { ...plan, kilometraje: 98000 };
  for (const field of Object.keys(base)) {
    for (const value of ["98000", "", false, {}, -1, 0.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
      const result = evaluate({ ...base, [field]: value });
      assert.equal(result.situacion, "datos_invalidos");
      assert.equal(result.kilometrosRestantes, null);
      assert.equal(result.kilometrosExcedidos, null);
    }
  }
  assert.equal(evaluate({ ...base, kilometrajeProximaMantencion: 0 }).situacion, "datos_invalidos");
  assert.equal(evaluate({ ...base, intervaloMantencionKm: 0 }).situacion, "datos_invalidos");
});

test("Última intervención posterior al odómetro o sin avance del objetivo", () => {
  for (const input of [{ kilometraje: 89999 }, { kilometraje: 100000, kilometrajeProximaMantencion: 90000 }]) {
    assert.equal(evaluate({ ...plan, ...input }).situacion, "datos_contradictorios");
  }
});

async function session(userId = "1") {
  await storage.setItem("segea_user_session", JSON.stringify({ userId }));
  await loadSession();
}
async function setup(fields = {}) {
  const vehicle = fixtures.createWorkflowVehicle({ ...plan, kilometraje: 98000, ...fields });
  await fixtures.seedWorkflowStorage({ vehicles: [vehicle] });
  await session();
  await vehicles.loadVehicles();
  return vehicles.getVehicleById(vehicle.id);
}
const saved = async () => JSON.parse(await storage.getItem("vehicles"))[0];
const change = (original, values) => vehicles.updateVehicle({ ...original, ...values }, undefined,
  { original, plan: true, fecha: false });

test("Restauración sin plan ni cambios en fechas, datos heredados o historial", async () => {
  for (const mantencion of [undefined, null, "2026-10-14", "sin confirmar"]) {
    const vehicle = await setup({ mantencion, kilometrajeProximaMantencion: undefined,
      ultimaMantencionId: "M-1", fechaUltimaMantencion: "2025-05-01" });
    const before = await saved();
    await vehicles.updateVehicle({ ...vehicle, color: "Verde" });
    await vehicles.loadVehicles();
    assert.deepEqual(await saved(), { ...before, color: "Verde" });
    assert.equal(evaluate(vehicles.getVehicleById(vehicle.id)).situacion, "sin_programacion");
  }
});

test("Configuración explícita sin umbral antiguo y aviso independiente de tareas", async () => {
  const original = await setup({ kilometrajeProximaMantencion: undefined, umbralAlertaMantencionKm: undefined });
  const before = await storage.getItem("tasks");
  await change(original, { kilometrajeProximaMantencion: 98600 });
  await vehicles.loadVehicles();
  const current = vehicles.getVehicleById(original.id);
  assert.equal(evaluate(current).situacion, "proxima");
  assert.equal(alerts()[0].maintenance.kilometrosRestantes, 600);
  assert.equal(legacyMaintenanceInfo(current).estado, "Sin configurar");
  await syncVehicleMaintenanceTask(current.id);
  assert.equal(await storage.getItem("tasks"), before);
});

test("Un umbral histórico mayor conserva el aviso adicional y la fecha independiente", async t => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date(2026, 5, 1, 12) });
  const vehicle = await setup({ kilometraje: target - 1500, umbralAlertaMantencionKm: 5000,
    mantencion: "2026-05-01T12:00:00.000Z" });
  assert.equal(evaluate(vehicle).situacion, "vigente");
  assert.match(alerts()[0].maintenance.mensaje, /umbral anterior/);
  assert.equal(alerts()[0].avisoAnterior, true);
  assert.ok((await getNotifications()).some(n => n.id === vehicle.id + "-maintenance"));
  assert.equal((await saved()).umbralAlertaMantencionKm, 5000);
});

test("Un umbral antiguo menor no retrasa la advertencia de 600 km", async () => {
  const vehicle = await setup({ kilometraje: target - 600, umbralAlertaMantencionKm: 50 });
  assert.equal(legacyMaintenanceInfo(vehicle).estado, "Al dia");
  assert.equal(alerts()[0].maintenance.situacion, "proxima");
  assert.equal(alerts()[0].avisoAnterior, false);
});

test("Una contradicción conserva un aviso de verificación sin inventar distancias", async () => {
  await setup({ kilometraje: target + 800, kilometrajeUltimaMantencion: target });
  const [alert] = alerts();
  assert.equal(alert.maintenance.situacion, "datos_contradictorios");
  assert.equal(alert.maintenance.kilometrosExcedidos, null);
  assert.equal(alert.avisoAnterior, false);
});

test("Una fecha editada explícitamente se conserva al guardar otra ficha anterior", async () => {
  const old = await setup();
  const nextDate = new Date("2030-05-10T15:00:00.000Z");
  const options = { original: old, plan: false, fecha: true };
  await vehicles.updateVehicle({ ...old, mantencion: nextDate }, undefined, options);
  await vehicles.updateVehicle(old);
  await assert.rejects(vehicles.updateVehicle(old, undefined, options), /programación preventiva cambió/);
  assert.equal((await saved()).mantencion, nextDate.toISOString());
  assert.equal((await saved()).kilometrajeProximaMantencion, target);
});

test("Una edición en cola usa copias y mantiene los permisos administrativos", async () => {
  const old = await setup();
  const edit = { ...old, kilometrajeProximaMantencion: 101000 };
  const operation = vehicles.updateVehicle(edit, undefined, { original: old, plan: true, fecha: false });
  old.intervaloMantencionKm = 1;
  edit.kilometrajeProximaMantencion = 2;
  await operation;
  const current = await saved();
  assert.equal(current.kilometrajeProximaMantencion, 101000);
  await session("2");
  await assert.rejects(change(vehicles.getVehicleById(old.id), { intervaloMantencionKm: 9000 }), /administrador/);
  assert.deepEqual(await saved(), current);
});

test("Dos ediciones concurrentes no sustituyen la primera programación confirmada", async () => {
  const old = await setup();
  const results = await Promise.allSettled([
    change(old, { kilometrajeProximaMantencion: 102000 }),
    change(old, { kilometrajeProximaMantencion: 104000 }),
  ]);
  assert.equal(results[0].status, "fulfilled");
  assert.match(results[1].reason.message, /programación preventiva cambió/);
  await vehicles.updateVehicle({ ...old, color: "Rojo" });
  assert.equal((await saved()).kilometrajeProximaMantencion, 102000);
  assert.equal((await saved()).color, "Rojo");
});

test("El kilometraje del check-in y la programación se conservan al coincidir", async () => {
  const old = await setup();
  await Promise.all([
    vehicles.updateVehicleMileage({ vehicleId: old.id, kilometraje: 100001,
      trabajadorId: "2", trabajadorNombre: "Prueba", inspeccionId: "I-1", fecha: new Date().toISOString() }),
    change(old, { kilometrajeProximaMantencion: 100000 }),
  ]);
  await vehicles.loadVehicles();
  const current = vehicles.getVehicleById(old.id);
  assert.equal(current.ultimaInspeccionKilometrajeId, "I-1");
  assert.equal(evaluate(current).kilometrosExcedidos, 1);
});

test("Rechazo de datos inválidos y reversión ante fallo de escritura", async () => {
  const old = await setup();
  const before = await saved();
  await assert.rejects(change(old, { intervaloMantencionKm: 0 }));
  await assert.rejects(change(old, { kilometrajeUltimaMantencion: 98001 }));
  await assert.rejects(vehicles.addVehicle({ ...old, id: "otro", kilometraje: -1 }));
  failNextWrite("vehicles");
  await assert.rejects(change(old, { kilometrajeProximaMantencion: 99000 }), /simulado/);
  assert.deepEqual(await saved(), before);
  assert.deepEqual(vehicles.getVehicleById(old.id), old);
});

test("La correctiva puede aumentar la lectura sin cambiar el plan preventivo", async () => {
  const old = await setup({ ultimaMantencionId: "P-0", fechaUltimaMantencion: "2020-01-01" });
  const before = await saved();
  const date = new Date(Date.now() - 1000).toISOString();
  await vehicles.applyVehicleMaintenance({ id: "C-1", tipo: "correctiva", vehicleId: old.id,
    documentos: [], kilometrajeMantencion: target + 501, fechaMantencion: date, fechaRegistro: date });
  const current = await saved();
  for (const key of [...Object.keys(plan), "ultimaMantencionId", "fechaUltimaMantencion", "mantencion"]) {
    assert.equal(current[key], before[key]);
  }
  assert.equal(evaluate(current).situacion, "limite_superado");
});

test("El cierre exige un objetivo explícito y resiste ediciones antiguas", async () => {
  const old = await setup();
  const date = new Date(Date.now() - 1000).toISOString();
  const maintenance = { id: "P-1", tipo: "preventiva", vehicleId: old.id, documentos: [],
    kilometrajeMantencion: 99000, fechaMantencion: date, fechaRegistro: date,
    kilometrajeUltimaMantencionAnterior: 90000, kilometrajeProximaMantencionAnterior: target };
  await assert.rejects(vehicles.applyVehicleMaintenance(maintenance), /kilometraje/);
  await vehicles.applyVehicleMaintenance({ ...maintenance, kilometrajeProximaMantencion: 113412,
    fechaProximaMantencion: "2050-01-01T12:00:00.000Z" });
  await vehicles.updateVehicle({ ...old, color: "Rojo" });
  await assert.rejects(change(old, { intervaloMantencionKm: 9999 }), /programación preventiva cambió/);
  const current = await saved();
  assert.equal(current.kilometrajeProximaMantencion, 113412);
  assert.equal(current.ultimaMantencionId, "P-1");
  assert.equal(current.mantencion, "2050-01-01T12:00:00.000Z");
  assert.equal(current.fechaUltimaMantencion, date);
});

// Resultados de referencia del sincronizador de 87b16a6, con la colección vacía.
for (const [label, fields, priority] of [
  ["exceso de 501 con intervalo cero", { intervaloMantencionKm: 0 }, "alta"],
  ["exceso de 501 con intervalo válido", { intervaloMantencionKm: 10000 }, "alta"],
  ["objetivo alcanzado sin umbral", { kilometraje: 100000, umbralAlertaMantencionKm: undefined }, "alta"],
  ["última intervención contradictoria", { kilometraje: 99500, kilometrajeUltimaMantencion: 100000 }, "media"],
  ["fuera del umbral anterior", { kilometraje: 99500, umbralAlertaMantencionKm: 100 }, null],
  ["sin umbral anterior", { kilometraje: 99500, umbralAlertaMantencionKm: undefined }, null],
  ["lectura inválida", { kilometraje: "100501" }, null],
  ["objetivo ausente", { kilometrajeProximaMantencion: undefined }, null],
]) {
  test("Compatibilidad de tareas · " + label, async () => {
    const vehicle = await setup({ kilometraje: 100501, kilometrajeUltimaMantencion: 70000,
      kilometrajeProximaMantencion: 100000, umbralAlertaMantencionKm: 500, ...fields });
    await storage.setItem("tasks", "[]");
    const task = await syncVehicleMaintenanceTask(vehicle.id);
    assert.equal(task?.prioridad ?? null, priority);
    await syncVehicleMaintenanceTask(vehicle.id);
    assert.equal(JSON.parse(await storage.getItem("tasks")).length, priority ? 1 : 0);
    if (fields.intervaloMantencionKm === 0 || fields.kilometrajeUltimaMantencion === 100000) {
      assert.equal(alerts()[0].maintenance.estado, "Sin configurar");
      assert.equal(alerts()[0].maintenance.kilometrosExcedidos, null);
    }
  });
}

for (const [km, count] of [[80000, 0], [99400, 1], [100501, 1]]) {
  test("La referencia de hoy se separa del aviso por kilometraje · " + km, async t => {
    const today = new Date(2026, 11, 25, 12);
    t.mock.timers.enable({ apis: ["Date"], now: today });
    const vehicle = await setup({ kilometraje: km, kilometrajeUltimaMantencion: 70000,
      kilometrajeProximaMantencion: 100000, mantencion: today.toISOString() });
    const before = await saved();
    const { references, deadlines } = groupNotifications(await getNotifications());
    assert.ok(deadlines.every(n => n.id !== vehicle.id + "-maintenance"));
    assert.equal(references.length, 1);
    assert.equal(references[0].type, "info");
    assert.match(references[0].title, /heredad/i);
    assert.equal(references[0].fechaReferencia, "25-12-2026");
    assert.equal(alerts().length, count);
    assert.deepEqual(await saved(), before);
  });
}

test("El calendario conserva días civiles y separa los avisos de revisión técnica", async t => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date(2026, 8, 6, 12) });
  for (const [date, days] of [["2026-09-05", -1], ["2026-09-07", 1], ["2026-10-06", 30],
    ["2026-10-07", null], ["2026-09-31", null], [null, null], [false, null], [undefined, null]]) {
    const vehicle = await setup({ mantencion: date, revisionTecnica: "2026-09-06" });
    const { references, deadlines } = groupNotifications(await getNotifications());
    assert.equal(references.length, days === null ? 0 : 1);
    assert.equal(references[0]?.daysRemaining ?? null, days);
    assert.equal(deadlines.find(n => n.id === vehicle.id + "-revision").type, "critical");
    await vehicles.updateVehicle({ ...vehicle, color: "Azul" });
    assert.equal((await saved()).mantencion, date);
  }
});

function formHarness(vehicle) {
  const ts = require("typescript");
  const fileName = require.resolve("../../src/components/vehicles/VehicleForm.tsx");
  const { outputText } = ts.transpileModule(require("node:fs").readFileSync(fileName, "utf8"), {
    fileName, compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const states = [];
  let cursor;
  const alerts = [];
  const mocks = {
    react: { useRef: current => ({ current }), useState(initial) {
      const index = cursor++;
      if (!(index in states)) states[index] = initial;
      return [states[index], value => { states[index] = value; }];
    } },
    "react/jsx-runtime": require("react/jsx-runtime"),
    "react-native": { StyleSheet: { create: styles => styles }, Platform: { OS: "android" },
      Alert: { alert: title => alerts.push(title) }, Text: "Text", View: "View", Pressable: "Pressable",
      KeyboardAvoidingView: "Keyboard", ScrollView: "Scroll" },
    "react-native-safe-area-context": { useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) },
    "@/src/theme/theme": { Theme: { colors: {}, radius: {}, typography: {}, spacing: {} } },
    "../../services/vehicle.service": vehicles,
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
    visit(exports.default({ mode: vehicle ? "edit" : "create", vehicle }));
    return {
      elements,
      change: (label, value) => elements.find(e => e.props.label === label).props.onChangeText(value),
      save: elements.find(e => e.type === "../ui/PrimaryButton").props.onPress,
    };
  }
  return { render, alerts };
}

async function createFromForm(eventType, objective = "100000") {
  await fixtures.seedWorkflowStorage({ vehicles: [], tasks: [] });
  await session();
  await vehicles.loadVehicles();
  const { render, alerts } = formHarness();
  for (const [label, value] of Object.entries({ Patente: "AABB11", Marca: "Prueba", Modelo: "Test",
    Año: "2020", Color: "Rojo", "Kilometraje inicial": "80000", "Kilometraje de próxima mantención": objective })) {
    render().change(label, value);
  }
  if (eventType) {
    render().elements.find(e => e.type === "Pressable").props.onPress();
    const picker = render().elements.find(e => e.type === "@react-native-community/datetimepicker");
    picker.props.onChange({ type: eventType }, new Date(2026, 11, 25, 12));
  }
  await render().save();
  assert.equal(alerts.pop(), "Éxito");
  return saved();
}

for (const event of [undefined, "dismissed"]) {
  test("Alta sin fecha · selector " + (event ? "cancelado" : "sin abrir"), async () => {
    const record = await createFromForm(event);
    assert.equal(record.mantencion, undefined);
    assert.equal((await getNotifications()).some(n => n.id === record.id + "-maintenance"), false);
    assert.equal(vehicles.getVehicleById(record.id).mantencion, undefined);
  });
}

test("Alta con fecha confirmada · solo se guarda la selección explícita", async () => {
  const record = await createFromForm("set");
  assert.equal(record.mantencion, new Date(2026, 11, 25, 12).toISOString());
  await vehicles.loadVehicles();
  assert.equal(vehicles.getVehicleById(record.id).mantencion.toISOString(), record.mantencion);
});

test("El formulario exige corregir explícitamente una meta guardada como texto", async () => {
  const original = await setup({ patente: "AA-BB-11", kilometrajeProximaMantencion: "99000" });
  const { render, alerts } = formHarness(original);
  render().change("Intervalo de mantención (km)", "8000");
  await render().save();
  assert.equal(alerts.pop(), "Mantención inválida");
  assert.equal((await saved()).kilometrajeProximaMantencion, "99000");
  render().change("Kilometraje de próxima mantención", "99000");
  await render().save();
  assert.equal(alerts.pop(), "Éxito");
  assert.equal((await saved()).kilometrajeProximaMantencion, 99000);
});

test("Cobertura ausente en el alta sin objetivo ni valores supuestos", async () => {
  const record = await createFromForm(undefined, "");
  await vehicles.loadVehicles();
  assert.equal(record.kilometrajeProximaMantencion, undefined);
  assert.equal(record.intervaloMantencionKm, undefined);
  const info = evaluate(vehicles.getVehicleById(record.id));
  assert.equal(info.cobertura, "Ausente");
  assert.equal(info.estado, "Sin configurar");
});

test("Cobertura incompleta identifica las lecturas y metas faltantes", () => {
  for (const data of [{ intervaloMantencionKm: 10000 }, { kilometrajeUltimaMantencion: 500 }]) {
    const info = evaluate({ ...data, kilometraje: 1000 });
    assert.equal(info.cobertura, "Incompleta");
    assert.match(info.mensaje, /próxima/);
  }
  assert.equal(evaluate(plan).cobertura, "Incompleta");
  assert.match(evaluate({}).mensaje, /actual.*próxima/);
});

test("Una programación válida no garantiza vigencia ni aptitud", () => {
  const info = evaluate({ kilometraje: 1501, kilometrajeProximaMantencion: 1000 });
  assert.equal(info.cobertura, "Válida");
  assert.equal(info.situacion, "limite_superado");
  assert.equal("apto" in info, false);
});

test("El diagnóstico identifica los campos inválidos y ambos conflictos", () => {
  const invalid = evaluate({ kilometraje: -1, kilometrajeProximaMantencion: "2000",
    intervaloMantencionKm: 0, kilometrajeUltimaMantencion: -2 });
  assert.equal(invalid.cobertura, "Inconsistente");
  assert.match(invalid.mensaje, /actual.*próxima.*última.*intervalo/);
  const conflict = evaluate({ ...plan, kilometraje: 80000, kilometrajeProximaMantencion: 90000 });
  assert.equal(conflict.cobertura, "Inconsistente");
  assert.match(conflict.mensaje, /odómetro.*próxima/);
});

for (const previous of [undefined, "99000", 89000]) {
  test("Regularización explícita y persistencia desde " + String(previous), async () => {
    const original = await setup({ kilometrajeProximaMantencion: previous, ultimaMantencionId: "M-5" });
    const before = await saved();
    assert.notEqual(evaluate(original).cobertura, "Válida");
    await change(original, { kilometrajeProximaMantencion: 99001 });
    await vehicles.loadVehicles();
    assert.equal(evaluate(vehicles.getVehicleById(original.id)).cobertura, "Válida");
    await assert.rejects(change(original, { kilometrajeProximaMantencion: 99999 }), /programación preventiva cambió/);
    assert.deepEqual(await saved(), { ...before, kilometrajeProximaMantencion: 99001 });
  });
}

test("Trabajador, inspector y supervisor no pueden regularizar la ficha", async () => {
  const original = await setup({ kilometrajeProximaMantencion: undefined });
  const before = await saved();
  for (const id of ["2", "3", "4"]) {
    await session(id);
    await assert.rejects(change(original, { kilometrajeProximaMantencion: 99001 }), /administrador/);
    assert.deepEqual(await saved(), before);
  }
});
