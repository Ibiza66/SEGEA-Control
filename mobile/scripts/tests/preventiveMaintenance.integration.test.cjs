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

test("Configuración explícita sin umbral antiguo genera tarea a 600 km", async () => {
  const original = await setup({ kilometrajeProximaMantencion: undefined, umbralAlertaMantencionKm: undefined });
  const before = await fixtures.readStoredTasks();
  await change(original, { kilometrajeProximaMantencion: 98600 });
  await vehicles.loadVehicles();
  const current = vehicles.getVehicleById(original.id);
  assert.equal(evaluate(current).situacion, "proxima");
  assert.equal(alerts()[0].maintenance.kilometrosRestantes, 600);
  assert.equal((await syncVehicleMaintenanceTask(current.id)).prioridad, "media");
  assert.equal((await fixtures.readStoredTasks()).length, before.length + 1);
});

test("Un umbral histórico mayor no anticipa obligaciones y conserva la fecha independiente", async t => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date(2026, 5, 1, 12) });
  const vehicle = await setup({ kilometraje: target - 1500, umbralAlertaMantencionKm: 5000,
    mantencion: "2026-05-01T12:00:00.000Z" });
  assert.equal(evaluate(vehicle).situacion, "vigente");
  assert.equal(alerts().length, 0);
  assert.equal(await syncVehicleMaintenanceTask(vehicle.id), null);
  assert.ok((await getNotifications()).some(n => n.id === vehicle.id + "-maintenance"));
  assert.equal((await saved()).umbralAlertaMantencionKm, 5000);
});

test("Un umbral antiguo menor no retrasa la advertencia de 600 km", async () => {
  const vehicle = await setup({ kilometraje: target - 600, umbralAlertaMantencionKm: 50 });
  assert.equal((await syncVehicleMaintenanceTask(vehicle.id)).prioridad, "media");
  assert.equal(alerts()[0].maintenance.situacion, "proxima");

});

test("Una contradicción conserva un aviso de verificación sin inventar distancias", async () => {
  await setup({ kilometraje: target + 800, kilometrajeUltimaMantencion: target });
  const [alert] = alerts();
  assert.equal(alert.maintenance.situacion, "limite_superado");
  assert.equal(alert.maintenance.kilometrosExcedidos, 800);
  assert.equal(alert.maintenance.cobertura, "Inconsistente");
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

// F06 sustituye los umbrales heredados por la ventana de 600 km.
for (const [label, fields, priority] of [
  ["exceso de 501 con intervalo cero", { intervaloMantencionKm: 0 }, "alta"],
  ["exceso de 501 con intervalo válido", { intervaloMantencionKm: 10000 }, "alta"],
  ["objetivo alcanzado sin umbral", { kilometraje: 100000, umbralAlertaMantencionKm: undefined }, "alta"],
  ["última intervención contradictoria", { kilometraje: 99500, kilometrajeUltimaMantencion: 100000 }, "media"],
  ["fuera del umbral anterior", { kilometraje: 99500, umbralAlertaMantencionKm: 100 }, "media"],
  ["sin umbral anterior", { kilometraje: 99500, umbralAlertaMantencionKm: undefined }, "media"],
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
      assert.equal(alerts()[0].maintenance.cobertura, "Inconsistente");
      assert.match(alerts()[0].maintenance.mensaje, /Verificar programación/);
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

const readTasks = fixtures.readStoredTasks;
const storeTasks = records => storage.setItem("tasks", JSON.stringify(records));
async function prepareSync(remaining = 600, fields = {}) {
  const vehicle = await setup({ kilometraje: target - remaining, umbralAlertaMantencionKm: 5000, ...fields });
  await storeTasks([]);
  return vehicle;
}

for (const [distance, status, priority] of [
  [601, "vigente", null], [600, "proxima", "media"], [1, "proxima", "media"],
  [0, "requerida", "alta"], [-1, "tolerancia_condicionada", "alta"],
  [-499, "tolerancia_condicionada", "alta"], [-500, "tolerancia_condicionada", "alta"],
  [-501, "limite_superado", "alta"],
]) {
  test("Aviso y tarea coinciden a " + distance + " km", async () => {
    const vehicle = await prepareSync(distance);
    const task = await syncVehicleMaintenanceTask(vehicle.id);
    assert.equal(task?.prioridad ?? null, priority);
    assert.equal(alerts().length, priority ? 1 : 0);
    assert.equal((await readTasks()).length, priority ? 1 : 0);
    if (task) {
      const info = alerts()[0].maintenance;
      assert.equal(info.situacion, status);
      assert.ok(task.descripcion.includes(info.mensaje));
      assert.equal(task.criterioPreventivo, "km_600");
      assert.equal(task.kilometrosRestantes, Math.max(distance, 0));
    }
  });
}

test("Recargas concurrentes y reintento tras fallo conservan una sola preventiva", async () => {
  const v = await prepareSync();
  failNextWrite("tasks");
  await assert.rejects(syncVehicleMaintenanceTask(v), /simulado/);
  assert.deepEqual(await readTasks(), []);
  const results = await Promise.all(Array.from({ length: 6 }, () => syncVehicleMaintenanceTask(v)));
  assert.equal(new Set(results.map(t => t.id)).size, 1);
  const [only] = await readTasks();
  assert.deepEqual(await readTasks(), [only]);
  assert.equal(only.historial.length, 1);
});

test("El avance de odómetro actualiza la prioridad una sola vez sin perder el historial", async () => {
  const v = await prepareSync();
  await syncVehicleMaintenanceTask(v);
  const [task] = await readTasks();
  await storage.setItem("vehicles", JSON.stringify([{ ...await saved(), kilometraje: target }]));
  failNextWrite("tasks");
  await assert.rejects(syncVehicleMaintenanceTask(v), /simulado/);
  assert.equal((await readTasks())[0].prioridad, "media");
  await Promise.all([syncVehicleMaintenanceTask(v), syncVehicleMaintenanceTask(v.id)]);
  const [current] = await readTasks();
  assert.equal(current.id, task.id);
  assert.equal(current.prioridad, "alta");
  assert.equal(current.historial.length, 2);
  assert.deepEqual(current.historial[0], task.historial[0]);
});

test("El cambio de objetivo conserva el ciclo previo y la vuelta a la meta no duplica", async () => {
  const v = await prepareSync();
  await syncVehicleMaintenanceTask(v);
  const [first] = await readTasks();
  await change(v, { kilometrajeProximaMantencion: target + 1 });
  assert.equal(await syncVehicleMaintenanceTask(v), null);
  assert.deepEqual(await readTasks(), [first]);
  await change(vehicles.getVehicleById(v.id), { kilometrajeProximaMantencion: target - 1 });
  const next = await syncVehicleMaintenanceTask(v);
  assert.notEqual(next.id, first.id);
  await change(vehicles.getVehicleById(v.id), { kilometrajeProximaMantencion: target });
  assert.equal((await syncVehicleMaintenanceTask(v)).id, first.id);
  assert.equal((await readTasks()).length, 2);
  assert.deepEqual((await readTasks())[0], first);
});

for (const [label, fields] of [
  ["heredada", { criterioPreventivo: undefined }],
  ["asignada", { responsableId: "R", asignadoA: "Responsable" }],
  ["en proceso", { estado: "en_proceso", observacionesSeguimiento: "En taller" }],
  ["con evidencias", { evidencias: ["archivo"] }],
  ["completada", { estado: "completada", mantencionId: "M" }],
]) {
  test("Conservación íntegra de tarea " + label, async () => {
    const v = await prepareSync(0);
    const created = await syncVehicleMaintenanceTask(v);
    await storeTasks([{ ...created, ...fields, descripcion: "Texto original", prioridad: "media" }]);
    const before = await storage.getItem("tasks");
    await syncVehicleMaintenanceTask(v);
    assert.equal(await storage.getItem("tasks"), before);
  });
}

test("No se elimina, fusiona ni escoge entre duplicados previos", async () => {
  const v = await prepareSync();
  const task = await syncVehicleMaintenanceTask(v);
  await storeTasks([task, { ...task, id: "otra", criterioPreventivo: undefined }]);
  const before = await storage.getItem("tasks");
  await assert.rejects(syncVehicleMaintenanceTask(v), /revisión administrativa/);
  assert.equal(await storage.getItem("tasks"), before);
});

test("Una meta anterior conserva su fecha literal e historial al crear otra tarea", async () => {
  const v = await prepareSync();
  const old = await syncVehicleMaintenanceTask(v);
  await storeTasks([{ ...old, criterioPreventivo: undefined, fechaCreacion: "2025-02-02",
    fechaLimite: null, responsableId: "R" }]);
  const [snapshot] = await readTasks();
  await change(v, { kilometrajeProximaMantencion: target - 300 });
  await syncVehicleMaintenanceTask(v);
  assert.equal((await readTasks()).length, 2);
  assert.deepEqual((await readTasks())[0], snapshot);
});

test("Una meta o lectura desconocida no reemplaza la preventiva existente", async () => {
  const v = await prepareSync();
  await syncVehicleMaintenanceTask(v);
  const before = await storage.getItem("tasks");
  for (const fields of [{ kilometraje: null }, { kilometrajeProximaMantencion: "100000" }]) {
    await storage.setItem("vehicles", JSON.stringify([{ ...v, ...fields }]));
    assert.equal(await syncVehicleMaintenanceTask(v), null);
    assert.equal(await storage.getItem("tasks"), before);
  }
});

test("Sincronización restringida a administración o check-in propio", async () => {
  const v = await prepareSync();
  for (const id of ["3", "4"]) {
    await session(id);
    await assert.rejects(syncVehicleMaintenanceTask(v), /permiso/);
  }
  await session("2");
  await assert.rejects(syncVehicleMaintenanceTask(v), /propia/);
  for (const fields of [{ trabajadorId: "1" }, { vehicleId: "otro" }]) {
    await storage.setItem("inspections", JSON.stringify([{ id: "I", origen: "check-in",
      trabajadorId: "2", vehicleId: v.id, ...fields }]));
    await assert.rejects(syncVehicleMaintenanceTask(v, "I"), /no autorizada/);
  }
  assert.deepEqual(await readTasks(), []);
});

test("La sincronización de flota no repite vehículos y exige administración", async () => {
  const { syncAllMaintenanceTasks } = require("../../src/services/task.service.ts");
  const v = await prepareSync();
  const results = await syncAllMaintenanceTasks([v, v]);
  assert.equal(results.length, 1);
  await session("2");
  await assert.rejects(syncAllMaintenanceTasks([v]), /administrador/);
  assert.equal((await readTasks()).length, 1);
});

test("Las claves contradictorias requieren revisión sin reasignar la tarea", async () => {
  const v = await prepareSync();
  const previous = await syncVehicleMaintenanceTask(v);
  await storeTasks([{ ...previous, kilometrajeObjetivo: target - 4 }]);
  const before = await storage.getItem("tasks");
  await assert.rejects(syncVehicleMaintenanceTask(v), /revisión administrativa/);
  assert.equal(await storage.getItem("tasks"), before);
});

test("El reingreso durante la lectura cancela la sincronización sin duplicar", async t => {
  const v = await prepareSync();
  const read = storage.getItem.bind(storage);
  t.mock.method(storage, "getItem", async key => {
    const value = await read(key);
    if (key === "tasks") await session();
    return value;
  });
  await assert.rejects(syncVehicleMaintenanceTask(v), /sesión cambió/);
  assert.equal(await read("tasks"), "[]");
});

const workerCheck = (v, fields = {}) => fixtures.createWorkflowInspection(
  { id: "2", nombre: "Prueba", apellido: "Local" }, { vehicleId: v.id, ...fields });

async function seedReferences(fleet, checks, role = "2", tasks = []) {
  await fixtures.seedWorkflowStorage({ vehicles: fleet, inspections: checks, tasks });
  await session(role);
}
async function refuseWithoutChanges(vehicle, id, reason) {
  const snapshot = () => Promise.all(["tasks", "vehicles", "inspections"].map(key => storage.getItem(key)));
  const before = await snapshot();
  await assert.rejects(syncVehicleMaintenanceTask(vehicle, id), reason);
  assert.deepEqual(await snapshot(), before);
}

for (const reverse of [false, true]) {
  const order = reverse ? "inverso" : "original";
  for (const [label, fields] of [
    ["mismo trabajador", {}], ["otro trabajador", { trabajadorId: "1" }],
    ["otro vehículo", { vehicleId: "OTRO" }], ["otra procedencia", { origen: "legacy" }],
  ]) {
    test("D01 · ID repetido con " + label + " en orden " + order, async () => {
      const v = fixtures.createWorkflowVehicle({ kilometraje: 99400 });
      const own = workerCheck(v);
      const checks = [own, workerCheck(v, fields)];
      await seedReferences([v], reverse ? checks.reverse() : checks);
      await refuseWithoutChanges(v.id, own.id, /Inspección no autorizada/);
    });
  }
  for (const role of ["1", "2"]) {
    for (const goal of [100000, 99401]) {
      test("D02 · vehículo repetido, meta " + goal + ", rol " + role + ", orden " + order, async () => {
        const v = fixtures.createWorkflowVehicle({ kilometraje: 99400 });
        const fleet = [v, { ...v, kilometrajeProximaMantencion: goal }];
        const check = workerCheck(v);
        await seedReferences(reverse ? fleet.reverse() : fleet, [check], role);
        await refuseWithoutChanges(v.id, role === "2" ? check.id : undefined, /vehículo/i);
      });
    }
  }
}

test("D01 y D02 · una referencia ambigua tampoco modifica una tarea actualizable", async () => {
  const v = await prepareSync();
  const task = await syncVehicleMaintenanceTask(v);
  const moved = { ...v, kilometraje: target };
  const check = workerCheck(v);
  await seedReferences([moved], [check, check], "2", [task]);
  await refuseWithoutChanges(v.id, check.id, /Inspección no autorizada/);
  await seedReferences([moved, moved], [check], "1", [task]);
  await refuseWithoutChanges(v.id, undefined, /vehículo/i);
});

test("D01 · ID inválido o datos de origen contradictorios no autorizan", async () => {
  const v = fixtures.createWorkflowVehicle({ kilometraje: 99400 });
  for (const fields of [{ id: 42 }, { id: " " }, { id: " I " }, { id: "LEGACY-42" },
    { legacyId: "anterior" }, { trabajadorId: 2 }, { origen: "legacy" }]) {
    const check = workerCheck(v, fields);
    await seedReferences([v], [check]);
    await refuseWithoutChanges(v.id, check.id, /Inspección no autorizada/);
  }
});

test("D02 · no convertir identificadores numéricos ni normalizar espacios", async () => {
  for (const [stored, requested] of [[1, "1"], ["001", "1"], [" 1", " 1"], ["1", "1 "], [["1"], "1"]]) {
    await seedReferences([fixtures.createWorkflowVehicle({ id: stored, kilometraje: 99400 })], [], "1");
    await refuseWithoutChanges(requested, undefined, /vehículo/i);
  }
});

test("D01 y D02 · referencias textuales distintas conservan ceros iniciales", async () => {
  const v = fixtures.createWorkflowVehicle({ id: "001", kilometraje: 99400 });
  const own = workerCheck(v, { id: "0007" });
  await seedReferences([{ ...v, id: "1" }, v], [{ ...own, id: "7", trabajadorId: "otro" }, own]);
  const task = await syncVehicleMaintenanceTask(v.id, own.id);
  assertOnlyStatus(task, "pendiente");
  assert.equal((await readTasks())[0].vehicleId, "001");
  assert.equal((await readTasks()).length, 1);
});

test("D01 · una sesión distinta durante la lectura no puede continuar", async t => {
  const v = fixtures.createWorkflowVehicle({ kilometraje: 99400 });
  const own = workerCheck(v);
  await seedReferences([v], [own]);
  const read = storage.getItem.bind(storage);
  t.mock.method(storage, "getItem", async key => {
    const value = await read(key);
    if (key === "inspections") await session("1");
    return value;
  });
  await assert.rejects(syncVehicleMaintenanceTask(v.id, own.id), /sesión cambió/);
  assert.deepEqual(await readTasks(), []);
});

for (const key of ["vehicles", "inspections"]) {
  test("Recuperación del coordinador después de resolver externamente duplicados en " + key, async () => {
    const workflow = require("../../src/services/inspectionWorkflow.service.ts");
    const v = fixtures.createWorkflowVehicle();
    await seedReferences([v], []);
    const check = fixtures.createWorkflowInspection(require("../../src/services/auth.service.ts").getCurrentUser());
    await workflow.prepareInspectionWorkflow(check);
    failNextWrite("tasks");
    await assert.rejects(workflow.executeInspectionWorkflow(check.id), /simulado/);
    const original = await storage.getItem(key);
    const records = JSON.parse(original);
    const ambiguous = JSON.stringify([...records, records[0]]);
    await storage.setItem(key, ambiguous);
    await assert.rejects(workflow.recoverInspectionWorkflow(), /autorizada|vehículo|duplicad/i);
    assert.equal(await storage.getItem(key), ambiguous);
    assert.equal((await fixtures.readStoredWorkflow()).etapa, "kilometraje_procesado");
    assert.deepEqual(await readTasks(), []);
    await storage.setItem(key, original);
    await workflow.recoverInspectionWorkflow();
    assert.equal(await fixtures.readStoredWorkflow(), null);
    assert.equal(fixtures.getPreventiveTasks(await readTasks()).length, 1);
  });
}

test("D02 · el odómetro no sobrescribe duplicados aparecidos después de cargar la ficha", async () => {
  const v = await prepareSync();
  await session("2");
  const raw = JSON.stringify([v, { ...v, kilometrajeProximaMantencion: target + 1 }]);
  await storage.setItem("vehicles", raw);
  await assert.rejects(vehicles.updateVehicleMileage({
    vehicleId: v.id, kilometraje: target, inspeccionId: "CHECK-2",
    trabajadorId: "2", trabajadorNombre: "Prueba", fecha: new Date().toISOString(),
  }), /vehículo/i);
  assert.equal(await storage.getItem("vehicles"), raw);
});

test("D01 · la instantánea de otro vehículo no acredita la referencia del check-in", async () => {
  const v = fixtures.createWorkflowVehicle({ kilometraje: 99400 });
  const check = workerCheck(v, { identidadVehicular: { vehicleId: "otro" } });
  await seedReferences([v], [check]);
  await refuseWithoutChanges(v.id, check.id, /Inspección no autorizada/);
});

test("D01 y D02 · colisiones de claves no canónicas con texto exacto", async () => {
  const v = fixtures.createWorkflowVehicle({ id: "1", kilometraje: 99400 });
  const own = workerCheck(v, { id: "7" });
  for (const malformed of [1, "1 "]) {
    await seedReferences([v, { ...v, id: malformed }], [own]);
    await refuseWithoutChanges(v.id, own.id, /vehículo/i);
  }
  for (const malformed of [7, " 7"]) {
    await seedReferences([v], [own, { ...own, id: malformed }]);
    await refuseWithoutChanges(v.id, own.id, /Inspección no autorizada/);
  }
});

test("Sin colecciones persistidas no reutiliza inspecciones ni vehículos en memoria", async () => {
  const v = await prepareSync();
  await session("2");
  const own = workerCheck(v);
  await storage.setItem("inspections", JSON.stringify([own]));
  await require("../../src/services/inspection.service.ts").loadInspections();
  await storage.removeItem("inspections");
  await refuseWithoutChanges(v.id, own.id, /Inspección no autorizada/);
  await session();
  await storage.removeItem("vehicles");
  await refuseWithoutChanges(v.id, undefined, /vehículo/i);
});

const taskApi = require("../../src/services/task.service.ts");

async function privateTaskScenario(fields = {}) {
  const v = await prepareSync();
  const created = await syncVehicleMaintenanceTask(v);
  const check = workerCheck(v);
  const task = {
    ...created, responsableId: "otro", responsableNombre: "Persona de prueba",
    observacionesSeguimiento: "Nota interna", evidencias: ["archivo-privado"],
    historial: [{ ...created.historial[0], descripcion: "Historial interno" }],
    ...fields,
  };
  await seedReferences([v], [check], "2", [task]);
  return { v, check, task };
}

function assertOnlyStatus(result, status) {
  assert.deepEqual(Reflect.ownKeys(result), ["estado"]);
  assert.deepEqual(result, { estado: status });
}

for (const [label, fields] of [
  ["heredada", { criterioPreventivo: undefined }],
  ["asignada a otra persona", { asignadoA: "Otra persona" }],
  ["gestionada", { estado: "en_proceso", observacionesCierre: "Privado" }],
  ["con evidencias", { certificadoMantencion: "documento", facturaMantencion: "factura" }],
]) {
  test("D03 · solo estado para tarea " + label, async () => {
    const { v, check, task } = await privateTaskScenario(fields);
    const before = await storage.getItem("tasks");
    const result = await syncVehicleMaintenanceTask(v, check.id);
    assertOnlyStatus(result, task.estado);
    assert.equal(await storage.getItem("tasks"), before);
  });
}

test("D03 · creación, reintento sin cambios y actualización solo devuelven estado", async () => {
  const v = await prepareSync();
  const own = workerCheck(v);
  await seedReferences([v], [own]);
  for (const km of [v.kilometraje, v.kilometraje, target]) {
    await storage.setItem("vehicles", JSON.stringify([{ ...v, kilometraje: km }]));
    assertOnlyStatus(await syncVehicleMaintenanceTask(v.id, own.id), "pendiente");
  }
  const stored = await readTasks();
  assert.equal(stored.length, 1);
  assert.equal(stored[0].prioridad, "alta");
});

test("D03 · mutar la respuesta del trabajador no cambia la tarea interna", async () => {
  const { v, check, task } = await privateTaskScenario();
  const result = await syncVehicleMaintenanceTask(v.id, check.id);
  const internal = taskApi.getTaskById(task.id);
  const before = structuredClone(internal);
  Reflect.set(result, "estado", "completada");
  Reflect.set(result, "responsableId", "sustituto");
  assert.deepEqual(internal, before);
  assert.notEqual(result, internal);
});

test("D03 · una tarea completada no devuelve datos ni se reabre", async () => {
  const { v, check } = await privateTaskScenario({ estado: "completada" });
  const before = await storage.getItem("tasks");
  assert.equal(await syncVehicleMaintenanceTask(v, check.id), null);
  assert.equal(await storage.getItem("tasks"), before);
});

for (const batch of [false, true]) {
  test("D03 · copia administrativa independiente " + (batch ? "por flota" : "individual"), async () => {
    const { v, task } = await privateTaskScenario();
    await session("1");
    const before = await storage.getItem("tasks");
    const result = batch ? (await taskApi.syncAllMaintenanceTasks([v]))[0] : await syncVehicleMaintenanceTask(v.id);
    const internal = taskApi.getTaskById(task.id);
    assert.deepEqual(result, internal);
    const snapshot = structuredClone(internal);
    result.historial[0].descripcion = "alterada";
    result.evidencias.push("extra");
    result.fechaCreacion.setTime(0);
    result.fechaLimite.setTime(0);
    result.estado = "completada";
    assert.deepEqual(internal, snapshot);
    assert.equal(await storage.getItem("tasks"), before);
  });
}

test("D03 · inspector y supervisor no recuperan la tarea con una referencia válida", async () => {
  const { v, check } = await privateTaskScenario();
  for (const role of ["3", "4"]) {
    await session(role);
    await refuseWithoutChanges(v.id, check.id, /permiso/);
  }
});

test("D03 · solo el paso pendiente obtiene el vínculo y el estado", async () => {
  const { v, check, task } = await privateTaskScenario({ estado: "en_proceso" });
  const pending = fixtures.createPendingWorkflow(check, {
    etapa: "kilometraje_procesado", intentos: 1, resultadoKilometraje: "actualizado",
  });
  await storage.setItem(fixtures.WORKFLOW_STORAGE_KEY, JSON.stringify(pending));
  assertOnlyStatus(await syncVehicleMaintenanceTask(v, check.id), "en_proceso");
  const link = await taskApi.syncPendingPreventiveTask(v.id, check.id);
  assert.deepEqual(Reflect.ownKeys(link).sort(), ["estado", "id"]);
  assert.deepEqual(link, { estado: "en_proceso", id: task.id });
  assert.equal(Object.isFrozen(link), true);
  assert.notEqual(link, taskApi.getTaskById(task.id));
});

test("D03 · sin marcador coincidente o con el paso ya resuelto no se entrega el ID", async () => {
  const { v, check } = await privateTaskScenario();
  const sync = () => taskApi.syncPendingPreventiveTask(v.id, check.id);
  await assert.rejects(sync, /autorización/);
  for (const [fields, etapa] of [
    [{}, "preventiva_sincronizada"], [{}, "pendiente"],
    [{ id: "otra" }, "kilometraje_procesado"],
    [{ vehicleId: "otro" }, "kilometraje_procesado"],
    [{ trabajadorId: "1" }, "kilometraje_procesado"],
  ]) {
    const pending = fixtures.createPendingWorkflow({ ...check, ...fields }, { etapa });
    await storage.setItem(fixtures.WORKFLOW_STORAGE_KEY, JSON.stringify(pending));
    await assert.rejects(sync, /autorización/);
  }
});

test("D03 · un estado malformado no transporta objetos privados", async () => {
  const { v, check } = await privateTaskScenario({ estado: { observaciones: "privado" } });
  await refuseWithoutChanges(v.id, check.id, /Estado de tarea preventiva inválido/);
});

test("D03 · administración recibe copias también al crear, repetir y actualizar", async () => {
  const v = await prepareSync();
  for (const kilometraje of [v.kilometraje, v.kilometraje, target]) {
    await storage.setItem("vehicles", JSON.stringify([{ ...v, kilometraje }]));
    const result = await syncVehicleMaintenanceTask(v.id);
    const internal = taskApi.getTaskById(result.id);
    assert.notEqual(result, internal);
    assert.ok(result.fechaCreacion instanceof Date);
    assert.ok(result.fechaLimite instanceof Date);
    const before = structuredClone(internal);
    result.historial[0].descripcion = "cambio";
    result.fechaCreacion.setTime(0);
    result.fechaLimite.setTime(0);
    assert.deepEqual(internal, before);
  }
});

const markerKey = fixtures.WORKFLOW_STORAGE_KEY;
async function pendingScenario() {
  const v = fixtures.createWorkflowVehicle({ kilometraje: fixtures.INSPECTION_MILEAGE });
  const check = workerCheck(v);
  const at = new Date().toISOString();
  check.evidenciaRevisionTecnica = { estado: "Vigente", fechaEvaluacion: at,
    diaEvaluacion: at.slice(0, 10), fechaDocumental: "2030-01-31", versionCalculo: "1.0" };
  check.identidadVehicular = { version: 1, capturedAt: at, vehicleId: v.id, patente: "AA-BB-11" };
  await seedReferences([v], [check]);
  const marker = fixtures.createPendingWorkflow(check, { etapa: "kilometraje_procesado",
    intentos: 1, resultadoKilometraje: "actualizado", fechaInicio: at, fechaActualizacion: at });
  const save = () => storage.setItem(markerKey, JSON.stringify(marker));
  await save();
  return { marker, save, v, check, sync: () => taskApi.syncPendingPreventiveTask(v.id, check.id) };
}

for (const [label, change] of [
  ["kilometraje", i => i.kilometrajeActual++],
  ["respuesta", i => i.checklist[0].observacion = "distinta"],
  ["evidencia F05", i => i.evidenciaRevisionTecnica.fechaDocumental = "2029-01-31"],
  ["identidad F09", i => i.identidadVehicular.patente = "OT-RA-00"],
  ["fotografías", i => i.fotos = ["otra"]],
]) {
  test("D04 · marcador contradictorio en " + label, async () => {
    const { marker, save, sync } = await pendingScenario();
    change(marker.inspection);
    await save();
    await assert.rejects(sync);
    assert.deepEqual(await readTasks(), []);
  });
}

for (const label of ["eliminado", "avanzado", "sustituido", "nuevo intento"]) {
  test("D04 · marcador " + label + " mientras espera la cola", { timeout: 3000 }, async t => {
    const { marker, save, sync } = await pendingScenario();
    const read = storage.getItem.bind(storage);
    let release, notify;
    const gate = new Promise(resolve => { release = resolve; });
    const captured = new Promise(resolve => { notify = resolve; });
    t.mock.method(storage, "getItem", async key => {
      const data = await read(key);
      if (key === "tasks") await gate;
      if (key === markerKey) notify();
      return data;
    });
    const busy = taskApi.loadTasks();
    const result = sync();
    try {
      await captured;
      await new Promise(resolve => setImmediate(resolve));
      if (label === "eliminado") await storage.removeItem(markerKey);
      else {
        if (label === "avanzado") marker.etapa = "preventiva_sincronizada";
        if (label === "sustituido") marker.inspection.id = "OTRA";
        if (label === "nuevo intento") marker.intentos++;
        await save();
      }
    } finally { release(); }
    await busy;
    await assert.rejects(result);
    assert.deepEqual(await readTasks(), []);
  });
}

for (const label of ["marcador", "inspección", "vehículo"]) {
  test("D04 · cambio de " + label + " antes de iniciar escritura", async t => {
    const { check, v, sync } = await pendingScenario();
    const read = storage.getItem.bind(storage);
    let changed = false;
    t.mock.method(storage, "getItem", async key => {
      const data = await read(key);
      if (key === "vehicles" && !changed) {
        changed = true;
        if (label === "marcador") await storage.removeItem(markerKey);
        if (label === "inspección") await storage.setItem("inspections", JSON.stringify([check, check]));
        if (label === "vehículo") await storage.setItem("vehicles", JSON.stringify([v, v]));
      }
      return data;
    });
    await assert.rejects(sync);
    assert.equal(changed, true);
    assert.deepEqual(await readTasks(), []);
  });
}

for (const label of ["marcador", "sesión", "inspección", "vehículo"]) {
  test("D04 · descarta confirmación por cambio de " + label + " durante la escritura", async t => {
    const { check, v, sync, save } = await pendingScenario();
    const write = storage.setItem.bind(storage);
    let writes = 0;
    t.mock.method(storage, "setItem", async (key, value) => {
      if (key === "tasks" && ++writes === 1) {
        if (label === "marcador") await storage.removeItem(markerKey);
        if (label === "sesión") await session("2");
        if (label === "inspección") await write("inspections", JSON.stringify([{ ...check, kilometrajeActual: 99401 }]));
        if (label === "vehículo") await write("vehicles", JSON.stringify([v, v]));
      }
      return write(key, value);
    });
    await assert.rejects(sync);
    const [savedTask] = await readTasks();
    assert.ok(savedTask);
    await save();
    await write("inspections", JSON.stringify([check]));
    await write("vehicles", JSON.stringify([v]));
    assert.deepEqual(await sync(), { id: savedTask.id, estado: "pendiente" });
    assert.deepEqual(await readTasks(), [savedTask]);
    assert.equal(writes, 1);
  });
}

test("D04 · el marcador debe corresponder al intento confirmado del coordinador", async () => {
  const { marker, check, v, save } = await pendingScenario();
  const expected = structuredClone(marker);
  marker.intentos++;
  await save();
  await assert.rejects(taskApi.syncPendingPreventiveTask(v.id, check.id, expected));
  assert.deepEqual(await readTasks(), []);
});

test("D04 · no vincular avances sin ejecución o con resultados incompatibles", async () => {
  const { marker, sync } = await pendingScenario();
  for (const fields of [{ intentos: 0 }, { resultadoKilometraje: undefined },
    { ultimoError: "interrumpida" }, { tareaPreventivaId: "anterior" }, { iniciadoPorId: "ajeno" }]) {
    await storage.setItem(markerKey, JSON.stringify({ ...marker, ...fields }));
    await assert.rejects(sync);
    assert.deepEqual(await readTasks(), []);
  }
});

test("D04 · una revisión humana posterior no altera los originales comparados", async () => {
  const { check, sync } = await pendingScenario();
  const reviewed = { ...check, estadoRevision: "Aprobada", inspectorId: "3",
    fechaRevision: new Date().toISOString() };
  await storage.setItem("inspections", JSON.stringify([reviewed]));
  const result = await sync();
  assert.deepEqual(result, { estado: "pendiente", id: (await readTasks())[0].id });
  assert.deepEqual(await fixtures.readStoredInspections(), [JSON.parse(JSON.stringify(reviewed))]);
});

test("D04 · no confirmar una tarea existente si el marcador cambia sin escritura", async t => {
  const { sync, marker, save } = await pendingScenario();
  await sync();
  const before = await storage.getItem("tasks");
  const read = storage.getItem.bind(storage);
  t.mock.method(storage, "getItem", async key => {
    const data = await read(key);
    if (key === "tasks") {
      marker.intentos++;
      await save();
    }
    return data;
  });
  await assert.rejects(sync);
  assert.equal(await read("tasks"), before);
});

test("D04 · se conserva el historial si el marcador desaparece antes de actualizar", async t => {
  const { sync, v } = await pendingScenario();
  await sync();
  const before = await storage.getItem("tasks");
  await storage.setItem("vehicles", JSON.stringify([{ ...v, kilometraje: 100000 }]));
  const read = storage.getItem.bind(storage);
  t.mock.method(storage, "getItem", async key => {
    if (key === "vehicles") await storage.removeItem(markerKey);
    return read(key);
  });
  await assert.rejects(sync);
  assert.equal(await read("tasks"), before);
});

test("D04 · una tarea de ID duplicado no genera un vínculo ambiguo", async () => {
  const { sync } = await pendingScenario();
  const task = await sync();
  const [original] = await readTasks();
  await storeTasks([original, { ...fixtures.createManualTask(), id: task.id }]);
  const before = await storage.getItem("tasks");
  await assert.rejects(sync, /ambigua/);
  assert.equal(await storage.getItem("tasks"), before);
});

test("D04 · no sobrescribir una gestión concurrente ni revelar sus datos", async t => {
  const { sync } = await pendingScenario();
  await sync();
  const [prior] = await readTasks();
  await storeTasks([{ ...prior, descripcion: "anterior" }]);
  const managed = { ...prior, responsableId: "otro", observacionesSeguimiento: "privado" };
  const read = storage.getItem.bind(storage);
  t.mock.method(storage, "getItem", async key => {
    const data = await read(key);
    if (key === "vehicles") await storeTasks([managed]);
    return data;
  });
  await assert.rejects(sync, /tareas cambiaron/);
  assert.deepEqual(await readTasks(), [managed]);
});

test("D04 · no reutilizar el vínculo en memoria sin tareas persistidas", async () => {
  const { sync } = await pendingScenario();
  await sync();
  await storage.removeItem("tasks");
  await assert.rejects(sync);
  assert.equal(await storage.getItem("tasks"), null);
});

test("D04 · concurrencia con check-in directo sin interbloqueo ni duplicación", { timeout: 3000 }, async () => {
  const { sync, check, v } = await pendingScenario();
  const [first, direct, last] = await Promise.all([sync(), syncVehicleMaintenanceTask(v.id, check.id), sync()]);
  assertOnlyStatus(direct, "pendiente");
  assert.deepEqual(first, last);
  assert.equal((await readTasks()).length, 1);
});

test("D04 · recuperar una escritura iniciada tras reingreso sin duplicar", { timeout: 3000 }, async t => {
  const workflow = require("../../src/services/inspectionWorkflow.service.ts");
  const auth = require("../../src/services/auth.service.ts");
  await seedReferences([fixtures.createWorkflowVehicle()], []);
  const check = fixtures.createWorkflowInspection(auth.getCurrentUser());
  await workflow.prepareInspectionWorkflow(check);
  const write = storage.setItem.bind(storage);
  let interrupted = false;
  t.mock.method(storage, "setItem", async (key, value) => {
    if (!interrupted && key === "tasks") {
      interrupted = true;
      await session("2");
    }
    return write(key, value);
  });
  await assert.rejects(workflow.executeInspectionWorkflow(check.id), /sesión cambió/);
  const [first] = await readTasks();
  assert.ok(first);
  assert.equal((await fixtures.readStoredWorkflow()).etapa, "kilometraje_procesado");
  const result = await workflow.recoverInspectionWorkflow();
  assert.equal(result.tareaPreventivaId, first.id);
  assert.deepEqual(fixtures.getPreventiveTasks(await readTasks()), [first]);
  assert.equal(await fixtures.readStoredWorkflow(), null);
});

test("D04 · la recuperación no reconstruye una inspección confirmada ausente", async () => {
  const { marker } = await pendingScenario();
  await storage.setItem("inspections", "[]");
  const workflow = require("../../src/services/inspectionWorkflow.service.ts");
  await assert.rejects(workflow.recoverInspectionWorkflow());
  assert.deepEqual(await fixtures.readStoredInspections(), []);
  assert.deepEqual(await readTasks(), []);
  assert.equal((await fixtures.readStoredWorkflow()).etapa, marker.etapa);
});

test("D04 · la retirada final conserva un marcador sustituido con el mismo ID", async () => {
  const { marker, save, check } = await pendingScenario();
  const { removePendingInspectionWorkflow } = require("../../src/services/inspectionWorkflowStorage.service.ts");
  marker.etapa = "correctiva_sincronizada";
  const expected = structuredClone(marker);
  marker.intentos++;
  await save();
  await assert.rejects(removePendingInspectionWorkflow(check.id, undefined, expected), /marcador cambió/);
  assert.equal((await fixtures.readStoredWorkflow()).intentos, marker.intentos);
});

test("D04 · una referencia a otra tarea no autoriza finalizar la recuperación", async () => {
  const { marker, save } = await pendingScenario();
  const other = fixtures.createManualTask();
  await storeTasks([other]);
  marker.etapa = "preventiva_sincronizada";
  marker.tareaPreventivaId = other.id;
  await save();
  const workflow = require("../../src/services/inspectionWorkflow.service.ts");
  await assert.rejects(workflow.recoverInspectionWorkflow());
  assert.equal((await fixtures.readStoredWorkflow()).tareaPreventivaId, other.id);
  assert.deepEqual(await readTasks(), [JSON.parse(JSON.stringify(other))]);
});

test("D04 · conservar la preventiva confirmada al reanudar tras cambio de meta", async () => {
  const { marker, sync, save, v, check } = await pendingScenario();
  const result = await sync();
  marker.etapa = "preventiva_sincronizada";
  marker.tareaPreventivaId = result.id;
  await save();
  await storage.setItem("vehicles", JSON.stringify([{ ...v, kilometrajeProximaMantencion: 99999,
    ultimaInspeccionKilometrajeId: check.id, fechaActualizacionKilometraje: check.fecha,
    kilometrajeActualizadoPorId: check.trabajadorId, kilometrajeActualizadoPorNombre: check.trabajadorNombre }]));
  const workflow = require("../../src/services/inspectionWorkflow.service.ts");
  const completed = await workflow.recoverInspectionWorkflow();
  assert.equal(completed.tareaPreventivaId, result.id);
  assert.equal(fixtures.getPreventiveTasks(await readTasks()).length, 1);
});

test("D04 · cambio de marcador durante la lectura del odómetro impide escribir", async t => {
  const { marker, check, v, save } = await pendingScenario();
  marker.etapa = "inspeccion_guardada";
  delete marker.resultadoKilometraje;
  await save();
  const vehicleData = JSON.stringify([{ ...v, kilometraje: fixtures.INITIAL_MILEAGE }]);
  await storage.setItem("vehicles", vehicleData);
  const read = storage.getItem.bind(storage);
  t.mock.method(storage, "getItem", async key => {
    const data = await read(key);
    if (key === "vehicles") await storage.removeItem(markerKey);
    return data;
  });
  await assert.rejects(vehicles.processInspectionMileage(check.id, marker));
  assert.equal(await read("vehicles"), vehicleData);
  assert.deepEqual(await readTasks(), []);
});
