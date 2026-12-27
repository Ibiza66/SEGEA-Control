const { test, after } = require("node:test");
const assert = require("node:assert/strict");
const env = require("./setupTestEnvironment.cjs");
const { mockAsyncStorage: storage, failNextWrite } = require("./mockAsyncStorage.cjs");
const f = require("./inspectionWorkflowFixtures.cjs");
env.installTestEnvironment();
after(() => env.restoreTestEnvironment());
const auth = require("../../src/services/auth.service.ts");
const vehicles = require("../../src/services/vehicle.service.ts");
const inspections = require("../../src/services/inspection.service.ts");
const workflow = require("../../src/services/inspectionWorkflow.service.ts");
const { documentStatus, validateDocuments, santiagoDay } = require("../../src/services/vehicleDocuments.ts");
const { evaluateOperationalConditions: evaluate } = require("../../src/services/operationalEvaluation.service.ts");

const day = "2028-02-29";
const expired = "2028-02-28";
const at = day + "T12:00:00.000Z";
const documents = () => ({
  permisoVigenteHasta: day, soapVigenteHasta: day, completos: true,
  extintores: [
    { id: "01", ubicacion: "Cabina", vigenteHasta: day },
    { id: "1", ubicacion: "Pick-up", vigenteHasta: day },
  ],
});

function sample(registro = documents()) {
  const row = f.createWorkflowInspection({ id: "2" });
  row.evidenciaDocumental = { inspectionId: row.id, vehicleId: row.vehicleId, version: 1,
    diaEvaluacion: day, fechaEvaluacion: at, registro };
  return row;
}

async function session(userId) {
  await storage.setItem("segea_user_session", JSON.stringify({ userId }));
  return auth.loadSession();
}

async function setup(id = "2", overrides = {}) {
  const vehicle = f.createWorkflowVehicle({ documentos: documents(), ...overrides });
  await f.seedWorkflowStorage({ vehicles: [vehicle], inspections: [], tasks: [] });
  const user = await session(id);
  await vehicles.loadVehicles();
  return { vehicle, row: f.createWorkflowInspection(user), original: vehicles.getVehicleById(vehicle.id) };
}

const change = (original, documentos) => vehicles.updateVehicle({ ...original, documentos },
  undefined, { original, plan: false, fecha: false, documentos: true });

test("Santiago conserva el día civil en invierno y verano", () => {
  assert.equal(santiagoDay("2026-01-01T02:59:59Z"), "2025-12-31");
  assert.equal(santiagoDay("2026-07-01T03:59:59Z"), "2026-06-30");
  assert.equal(santiagoDay("2026-07-01T04:00:00Z"), "2026-07-01");
  assert.equal(documentStatus(undefined, day), "Sin registrar");
  assert.equal(documentStatus(day, day), "Vigente hasta hoy");
  assert.equal(documentStatus("2028-03-01", day), "Vigente");
  assert.equal(documentStatus(expired, day), "Vencido");
});

for (const [field, rule] of [["permisoVigenteHasta", "permisoCirculacion"], ["soapVigenteHasta", "soap"]]) {
  test(rule + " vence después del día indicado y no al fin del mes", () => {
    for (const [value, expected] of [[day, "cumple"], [expired, "critico"], [undefined, "pendiente"],
      ["2028-02", "pendiente"], ["2027-02-29", "pendiente"], [null, "pendiente"], [at, "pendiente"]]) {
      const row = sample({ ...documents(), [field]: value });
      assert.equal(evaluate(row).reglas[rule], expected);
    }
  });
}

test("Extintores sin cantidad implícita y con cobertura expresa", () => {
  const { extintores } = documents();
  for (const [units, completos, expected] of [
    [[], true, "pendiente"], [extintores, false, "pendiente"], [extintores.slice(0, 1), true, "cumple"],
    [extintores, true, "cumple"], [[{ ...extintores[0], vigenteHasta: undefined }], true, "pendiente"],
    [[{ ...extintores[0], vigenteHasta: "2028-02" }], true, "pendiente"],
  ]) assert.equal(evaluate(sample({ extintores: units, completos })).reglas.extintores, expected);
});

test("Una unidad vencida verificable prevalece incluso con referencias duplicadas o faltantes", () => {
  const [a, b] = documents().extintores;
  const duplicate = { ...a, vigenteHasta: expired };
  for (const list of [[a, duplicate], [duplicate, a]]) {
    assert.equal(evaluate(sample({ completos: true, extintores: list })).reglas.extintores, "pendiente");
    for (const units of [[...list, { ...b, vigenteHasta: expired }], [{ ...b, vigenteHasta: expired }, ...list]]) {
      assert.equal(evaluate(sample({ completos: false, extintores: units })).reglas.extintores, "critico");
    }
  }
});

test("Fechas imposibles, unidades sin ubicación y referencias duplicadas no se guardan", () => {
  const [a] = documents().extintores;
  for (const partial of [{ soapVigenteHasta: "2027-02-29" }, { permisoVigenteHasta: "2029-10" },
    { extintores: [a, a] }, { extintores: [{ ...a, ubicacion: "" }] }, { extintores: [] }]) {
    assert.throws(() => validateDocuments({ ...documents(), ...partial }));
  }
});

test("Una evidencia incompatible no admite sustitución externa", () => {
  for (const invalid of [{ inspectionId: "otra" }, { vehicleId: "otro" }, { version: 2 }, { diaEvaluacion: expired }]) {
    const row = sample();
    const extra = structuredClone({ ...row.evidenciaDocumental, ...documents() });
    Object.assign(row.evidenciaDocumental, invalid);
    assert.equal(evaluate(row, extra).reglas.soap, "pendiente");
  }
});

test("Datos heredados de texto se conservan sin atribuirles fechas", async () => {
  const { row } = await setup("2", { documentos: undefined, soap: day, permisoCirculacion: day });
  await inspections.addInspection(row);
  const [stored] = await f.readStoredInspections();
  assert.equal(evaluate(stored).reglas.soap, "pendiente");
  assert.equal(evaluate(stored).reglas.permisoCirculacion, "pendiente");
  assert.equal((await f.readStoredVehicles())[0].soap, day);
});

test("Ediciones concurrentes y copias privadas de inventario", async () => {
  const { original } = await setup("1");
  const fresh = { ...documents(), soapVigenteHasta: "2030-01-01" };
  const first = change(original, fresh);
  fresh.extintores[0].id = "otro";
  const second = change(original, documents());
  await first;
  await assert.rejects(second, /modificados/);
  await vehicles.updateVehicle(original);
  await vehicles.loadVehicles();
  const copy = vehicles.getVehicleById(original.id);
  assert.equal(copy.documentos.soapVigenteHasta, "2030-01-01");
  copy.documentos.extintores[0].id = "ajeno";
  assert.equal(vehicles.getVehicleById(original.id).documentos.extintores[0].id, "01");
});

test("Fallo de escritura restaura la ficha previa", async () => {
  const { original } = await setup("1");
  failNextWrite("vehicles");
  await assert.rejects(change(original, { ...documents(), soapVigenteHasta: expired }));
  assert.deepEqual(vehicles.getVehicleById(original.id).documentos, documents());
});

test("Edición documental exclusivamente administrativa", async () => {
  const { original } = await setup();
  for (const id of ["2", "3", "4"]) {
    await session(id);
    await assert.rejects(change(original, documents()));
  }
});

test("Reingreso durante la lectura administrativa impide la escritura", async t => {
  const { original } = await setup("1");
  const read = storage.getItem.bind(storage);
  t.mock.method(storage, "getItem", async key => {
    const value = await read(key);
    if (key === "vehicles") await session("1");
    return value;
  });
  await assert.rejects(change(original, { ...documents(), soapVigenteHasta: expired }), /sesión/);
  assert.deepEqual((await f.readStoredVehicles())[0].documentos, documents());
});

test("Referencias vehiculares duplicadas no atribuyen documentos ni admiten edición", async () => {
  const { vehicle, original, row } = await setup();
  await storage.setItem("vehicles", JSON.stringify([vehicle, vehicle]));
  await inspections.addInspection(row);
  assert.equal((await f.readStoredInspections())[0].evidenciaDocumental, undefined);
  await session("1");
  await assert.rejects(change(original, documents()), /ambigua/);
});

test("Reintento ante renovación, manipulación de interfaz y revisión humana", async () => {
  const { row, original } = await setup();
  const prepared = await inspections.prepareInspectionSubmission({ ...row, evidenciaDocumental: { version: 99 } });
  const snapshot = structuredClone(prepared.inspection.evidenciaDocumental);
  assert.deepEqual(snapshot.registro, documents());
  prepared.inspection.evidenciaDocumental.registro.extintores.length = 0;
  failNextWrite("inspections");
  await assert.rejects(prepared.save());
  await session("1");
  await change(original, { ...documents(), soapVigenteHasta: expired });
  await session("2");
  await prepared.save();
  const [stored] = await f.readStoredInspections();
  await session("3");
  const review = { ...stored, estado: "Rechazada", motivoRechazo: "Prueba" };
  await assert.rejects(inspections.updateInspection({ ...review, evidenciaDocumental: undefined }));
  await inspections.updateInspection(review);
  assert.deepEqual((await f.readStoredInspections())[0].evidenciaDocumental, snapshot);
});

test("Recuperación rechaza pérdida o sustitución y conserva la copia original", async () => {
  const { row, vehicle } = await setup();
  const marker = await workflow.prepareInspectionWorkflow(row);
  const original = marker.inspection.evidenciaDocumental;
  for (const evidence of [undefined, { ...original, registro: { ...documents(), soapVigenteHasta: expired } }]) {
    const changed = structuredClone(marker);
    changed.inspection.evidenciaDocumental = evidence;
    await storage.setItem(f.WORKFLOW_STORAGE_KEY, JSON.stringify(changed));
    await assert.rejects(workflow.recoverInspectionWorkflow());
  }
  await storage.setItem(f.WORKFLOW_STORAGE_KEY, JSON.stringify(marker));
  await storage.setItem("vehicles", JSON.stringify([{ ...vehicle, documentos: undefined }]));
  await workflow.recoverInspectionWorkflow();
  assert.deepEqual((await f.readStoredInspections())[0].evidenciaDocumental, original);
});

test("Alta, restauración y cambio de sesión una vez iniciada la escritura", async t => {
  await f.seedWorkflowStorage({ vehicles: [] });
  await session("1");
  await vehicles.loadVehicles();
  const input = f.createWorkflowVehicle({ documentos: documents(), mantencion: undefined });
  await vehicles.addVehicle(input);
  input.documentos.extintores.length = 0;
  await vehicles.loadVehicles();
  const original = vehicles.getVehicleById(input.id);
  assert.deepEqual(original.documentos, documents());
  const write = storage.setItem.bind(storage);
  t.mock.method(storage, "setItem", async (key, value) => {
    await write(key, value);
    if (key === "vehicles") await session("2");
  });
  await assert.rejects(change(original, { ...documents(), soapVigenteHasta: expired }), /sesión/);
  assert.equal((await f.readStoredVehicles())[0].documentos.soapVigenteHasta, expired);
});

test("Un SOAP inválido y una colección dañada no ocultan un permiso vencido", () => {
  const row = sample({ permisoVigenteHasta: expired, soapVigenteHasta: false, extintores: null });
  const { reglas } = evaluate(row);
  assert.deepEqual([reglas.permisoCirculacion, reglas.soap, reglas.extintores], ["critico", "pendiente", "pendiente"]);
});

test("La captura recarga el inventario y compara el identificador de inspección sin coerción", async () => {
  const { vehicle, row } = await setup();
  const fresh = { ...documents(), permisoVigenteHasta: expired };
  await storage.setItem("vehicles", JSON.stringify([{ ...vehicle, documentos: fresh }]));
  await inspections.addInspection(row);
  const [stored] = await f.readStoredInspections();
  assert.deepEqual(stored.evidenciaDocumental.registro, fresh);
  await assert.rejects(inspections.addInspection({ ...row, id: " " + row.id }));
  assert.equal((await f.readStoredInspections()).length, 1);
});

test("El formulario registra fechas civiles sin preseleccionar cobertura", () => {
  const ts = require("typescript");
  const fileName = require.resolve("../../src/components/vehicles/VehicleDocuments.tsx");
  const { outputText } = ts.transpileModule(require("node:fs").readFileSync(fileName, "utf8"), {
    fileName, compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const mocks = {
    "react/jsx-runtime": require("react/jsx-runtime"),
    "react-native": { Text: "Text", View: "View", Pressable: "Pressable", Switch: "Switch" },
    "../../theme/theme": { Theme: { colors: {} } },
    "../../services/vehicleDocuments": require("../../src/services/vehicleDocuments.ts"),
    "../ui/AppInput": { default: "Input" },
  };
  const exports = {};
  require("node:vm").compileFunction(outputText, ["require", "exports"])(name => mocks[name], exports);
  let data = { completos: false, extintores: [] };
  function render() {
    const nodes = [];
    function visit(el) {
      if (Array.isArray(el)) return el.forEach(visit);
      if (!el?.props) return;
      if (typeof el.type === "function") return visit(el.type(el.props));
      nodes.push(el);
      visit(el.props.children);
    }
    visit(exports.DocumentEditor({ data, change: value => { data = value; } }));
    return nodes;
  }
  function enter(label, value) {
    render().find(el => el.props.label === label).props.onChangeText(value);
  }
  enter("SOAP", "29-02-2028");
  render().find(el => el.type === "Pressable").props.onPress();
  enter("Identificador del extintor 1", "001");
  enter("Ubicación", "Cabina");
  enter("Vencimiento", "30-02-2028");
  assert.throws(() => validateDocuments(data));
  enter("Vencimiento", "29-02-2028");
  validateDocuments(data);
  assert.equal(data.soapVigenteHasta, day);
  assert.equal(data.permisoVigenteHasta, undefined);
  assert.equal(data.extintores[0].vigenteHasta, day);
  assert.equal(data.completos, false);
  render().find(el => el.type === "Switch").props.onValueChange(true);
  enter("Ubicación", "Pick-up");
  assert.equal(data.completos, false);
});

test("Recuperación no inserta una segunda inspección sobre una referencia ambigua", async () => {
  const { row } = await setup();
  await workflow.prepareInspectionWorkflow(row);
  const conflict = { ...row, id: row.id + " " };
  await storage.setItem("inspections", JSON.stringify([conflict]));
  await assert.rejects(workflow.recoverInspectionWorkflow());
  assert.deepEqual(await f.readStoredInspections(), [JSON.parse(JSON.stringify(conflict))]);
  assert.ok(await f.readStoredWorkflow());
});

const { validDocumentLink } = require("../../src/services/vehicleDocuments.ts");

function linked(instant = at) {
  const row = sample();
  row.checklist = f.createWorkflowChecklist({ brakeFailure: false });
  row.identidadVehicular = { version: 1, vehicleId: row.vehicleId, capturedAt: at };
  row.evidenciaRevisionTecnica = { fechaEvaluacion: instant, diaEvaluacion: day,
    fechaDocumental: day, estado: "Vence hoy", versionCalculo: "1.0" };
  return row;
}

function physical(row) {
  return { inspectionId: row.id, vehicleId: row.vehicleId, diaEvaluacion: day,
    parabrisasQuebrado: false, aireAcondicionadoMalo: false, lucesQuemadas: false };
}

for (const [scenario, instant] of [["UTC", at], ["ausente", undefined], ["inválido", "error"],
  ["desplazamiento equivalente", "2028-02-29T09:00:00-03:00"]]) {
  for (const rules of [["permisoCirculacion"], ["soap"], ["extintores"], ["permisoCirculacion", "soap", "extintores"]]) {
    test("D01 · F05 " + scenario + " conserva " + rules.join(", "), () => {
      const row = linked();
      row.evidenciaRevisionTecnica.fechaEvaluacion = instant;
      const data = row.evidenciaDocumental.registro;
      if (rules.includes("permisoCirculacion")) data.permisoVigenteHasta = expired;
      if (rules.includes("soap")) data.soapVigenteHasta = expired;
      if (rules.includes("extintores")) {
        data.extintores[0].vigenteHasta = expired;
        delete data.extintores[1].vigenteHasta;
        data.completos = false;
      }
      const before = structuredClone(row);
      const result = evaluate(row, physical(row));
      assert.deepEqual(result.criticas, rules);
      assert.equal(result.resultado, "incumplimiento_critico");
      assert.equal(validDocumentLink(row), true);
      assert.deepEqual(row, before);
    });
  }
}

test("D01 · F05 sin instante verificable impide cumplimiento global", () => {
  const row = linked();
  assert.equal(evaluate(row, physical(row)).resultado, "condiciones_evaluadas_cumplidas");
  for (const value of [undefined, null, "", "inválido", "2028-02-29T12:00"]) {
    row.evidenciaRevisionTecnica.fechaEvaluacion = value;
    const result = evaluate(row, physical(row));
    assert.equal(result.reglas.soap, "cumple");
    assert.equal(result.reglas.revisionTecnica, "pendiente");
    assert.equal(result.resultado, "informacion_insuficiente");
  }
});

test("D01 · equivalencia documental con zonas, segundos omitidos y fracciones", () => {
  for (const value of ["2028-02-29T12:00Z", "2028-02-29T09:00-03", "2028-02-29T13:00:00+0100",
    "2028-02-29T12:00:00.000000Z", "2028-03-01T01:00:00+13:00"]) {
    const row = linked();
    row.evidenciaDocumental.fechaEvaluacion = value;
    assert.equal(validDocumentLink(row), true, value);
    assert.equal(evaluate(row, physical(row)).resultado, "condiciones_evaluadas_cumplidas");
  }
});

test("D01 · discrepancias reales incluso inferiores a un milisegundo, ausencia de zona y referencias ajenas", () => {
  for (const patch of [{ fechaEvaluacion: "2028-02-29T12:00:00.0001Z" },
    { fechaEvaluacion: "2028-02-29T12:00:01Z" }, { fechaEvaluacion: "2028-02-29T12:00" },
    { diaEvaluacion: expired }, { vehicleId: "otro" }, { inspectionId: "otra" }, { version: 2 }]) {
    const row = linked();
    Object.assign(row.evidenciaDocumental, patch);
    assert.equal(validDocumentLink(row), false);
    assert.equal(evaluate(row, physical(row)).resultado, "informacion_insuficiente");
  }
  const row = linked("2028-02-29T09:00:01-03:00");
  assert.equal(validDocumentLink(row), false);
  row.identidadVehicular.vehicleId = "otro";
  row.evidenciaRevisionTecnica.fechaEvaluacion = at;
  assert.equal(validDocumentLink(row), false);
});

test("D01 · F09 incompleta no oculta vencimientos ni acredita la identidad", () => {
  const row = linked();
  row.identidadVehicular.capturedAt = "inválido";
  row.evidenciaDocumental.registro.soapVigenteHasta = expired;
  const result = evaluate(row, physical(row));
  assert.deepEqual(result.criticas, ["soap"]);
  assert.equal(result.identidad, "inconsistente");
});

test("D01 · una identidad parcial sin referencia no sustituye el vínculo documental propio", () => {
  const row = linked();
  delete row.identidadVehicular.vehicleId;
  row.evidenciaDocumental.registro.permisoVigenteHasta = expired;
  assert.deepEqual(evaluate(row).criticas, ["permisoCirculacion"]);
  row.evidenciaDocumental.registro.permisoVigenteHasta = day;
  assert.equal(evaluate(row, physical(row)).resultado, "informacion_insuficiente");
});

test("D01 · recuperación distingue equivalencia temporal y sustitución del original", async () => {
  const { validatePendingWorkflow } = require("../../src/services/inspectionWorkflowStorage.service.ts");
  const { row } = await setup();
  const marker = await workflow.prepareInspectionWorkflow(row);
  const docs = marker.inspection.evidenciaDocumental;
  docs.fechaEvaluacion = marker.fechaInicio.replace("Z", "+00:00");
  assert.throws(() => validatePendingWorkflow(marker));
  marker.registroDocumentalOriginal = JSON.stringify(docs);
  validatePendingWorkflow(marker);
  docs.fechaEvaluacion = new Date(Date.parse(marker.fechaInicio) + 1).toISOString();
  marker.registroDocumentalOriginal = JSON.stringify(docs);
  assert.throws(() => validatePendingWorkflow(marker));
});

test("D01 · evidencias inválidas no ocultan otras causas independientes", () => {
  const row = linked();
  row.evidenciaDocumental.fechaEvaluacion = "error";
  row.evidenciaRevisionTecnica.fechaDocumental = expired;
  row.evidenciaRevisionTecnica.estado = "Vencida";
  row.kilometrajeActual = row.kilometrajeProximaMantencion + 501;
  const result = evaluate(row, { ...physical(row), parabrisasQuebrado: true });
  assert.deepEqual(result.criticas, ["revisionTecnica", "parabrisas", "mantencionPreventiva"]);
  assert.equal(result.reglas.soap, "pendiente");
});
