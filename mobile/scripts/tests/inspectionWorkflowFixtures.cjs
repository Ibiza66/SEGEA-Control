const {
  mockAsyncStorage,
} = require("./mockAsyncStorage.cjs");

const {
  VEHICLE_ID,
  WORKER_ID,
  OTHER_WORKER_ID,

  createVehicle,
  createInspection,
  createManualTask,
  createPreventiveTask,

  seedTestStorage,
} = require("./correctiveTaskFixtures.cjs");

// ==========================================
// CONSTANTES
// ==========================================

const WORKFLOW_STORAGE_KEY =
  "pending_inspection_workflow_v1";

const INSPECTION_ID =
  "INSP-WORKFLOW-001";

const INITIAL_MILEAGE = 98500;

// Dentro de la ventana de 600 km, antes de la lectura posterior de 99.500 km.
const INSPECTION_MILEAGE = 99400;

const TARGET_MILEAGE = 100000;

// ==========================================
// CHECKLIST COMPLETO
// ==========================================

function createWorkflowChecklist(
  options = {}
) {
  const {
    VEHICLE_CHECKLIST_ITEMS,
  } = require(
    "../../src/config/vehicleChecklist.ts"
  );

  const brakeFailure =
    options.brakeFailure ?? true;

  return VEHICLE_CHECKLIST_ITEMS.map(
    (item) => {
      const hasFailure =
        item.id === "frenos" &&
        brakeFailure;

      return {
        itemId: item.id,

        item: item.nombre,

        criticidad: item.criticidad,

        condicion: hasFailure
          ? "Malo"
          : "Bueno",

        cumple: !hasFailure,

        observacion: hasFailure
          ? "Pérdida de eficiencia de frenado."
          : "",

        ...(hasFailure
          ? {
              foto: "file:///test/frenos.jpg",
            }
          : {}),
      };
    }
  );
}

// ==========================================
// INSPECCIÓN VÁLIDA
// ==========================================

function createWorkflowInspection(
  user,
  overrides = {}
) {
  const {
    VEHICLE_CHECKLIST_VERSION,
  } = require(
    "../../src/config/vehicleChecklist.ts"
  );

  if (!user?.id) {
    throw new Error(
      "Se requiere un usuario de prueba válido."
    );
  }

  const workerName =
    `${user.nombre} ${user.apellido}`.trim();

  return createInspection({
    id: INSPECTION_ID,

    vehicleId: VEHICLE_ID,

    trabajadorId: user.id,

    trabajadorNombre: workerName,

    inspector: "",

    fecha: new Date(
      Date.now() - 60000
    ).toISOString(),

    estado: "Pendiente",

    estadoRevision: "Pendiente",

    resultadoAutomatico: undefined,

    motivosResultado: undefined,

    versionReglas: undefined,

    kilometrajeActual:
      INSPECTION_MILEAGE,

    kilometrajeAnterior:
      INITIAL_MILEAGE,

    kilometrajeProximaMantencion:
      TARGET_MILEAGE,

    versionChecklist:
      VEHICLE_CHECKLIST_VERSION,

    origen: "check-in",

    observaciones:
      "Inspección de integración del coordinador.",

    checklist:
      createWorkflowChecklist(),

    fotos: [],

    ...overrides,
  });
}

// ==========================================
// VEHÍCULO DE PRUEBA
// ==========================================

function createWorkflowVehicle(
  overrides = {}
) {
  return createVehicle({
    kilometraje: INITIAL_MILEAGE,

    kilometrajeUltimaMantencion:
      90000,

    kilometrajeProximaMantencion:
      TARGET_MILEAGE,

    intervaloMantencionKm: 10000,

    umbralAlertaMantencionKm: 5000,

    ...overrides,
  });
}

// ==========================================
// OPERACIÓN PENDIENTE
// ==========================================

function createPendingWorkflow(
  inspection,
  overrides = {}
) {
  const now = new Date().toISOString();

  return {
    version: 1,

    inspection: JSON.parse(
      JSON.stringify(inspection)
    ),

    etapa: "pendiente",

    fechaInicio: now,

    fechaActualizacion: now,

    intentos: 0,

    iniciadoPorId:
      inspection.trabajadorId,

    iniciadoPorNombre:
      inspection.trabajadorNombre,

    ...overrides,
  };
}

// ==========================================
// PREPARAR ALMACENAMIENTO
// ==========================================

async function seedWorkflowStorage(
  options = {}
) {
  return seedTestStorage({
    vehicles: options.vehicles ?? [
      createWorkflowVehicle(),
    ],

    inspections:
      options.inspections ?? [],

    tasks: options.tasks ?? [
      createManualTask(),
    ],
  });
}

// ==========================================
// CONSULTAR DATOS PERSISTIDOS
// ==========================================

async function readStoredArray(key) {
  const raw =
    await mockAsyncStorage.getItem(key);

  if (raw === null) {
    return [];
  }

  const parsed = JSON.parse(raw);

  if (!Array.isArray(parsed)) {
    throw new Error(
      `El almacenamiento ${key} no contiene un arreglo.`
    );
  }

  return parsed;
}

async function readStoredWorkflow() {
  const raw =
    await mockAsyncStorage.getItem(
      WORKFLOW_STORAGE_KEY
    );

  return raw === null
    ? null
    : JSON.parse(raw);
}

async function readStoredInspections() {
  return readStoredArray("inspections");
}

async function readStoredVehicles() {
  return readStoredArray("vehicles");
}

async function readStoredTasks() {
  return readStoredArray("tasks");
}

// ==========================================
// FILTRAR TAREAS
// ==========================================

function getPreventiveTasks(tasks) {
  return tasks.filter(
    (task) =>
      task.origen === "automatica" &&
      task.categoria ===
        "mantencion_preventiva"
  );
}

function getCorrectiveTasks(tasks) {
  return tasks.filter(
    (task) =>
      task.origen === "automatica" &&
      task.categoria ===
        "mantencion_correctiva"
  );
}

// ==========================================
// EXPORTACIONES
// ==========================================

module.exports = {
  WORKFLOW_STORAGE_KEY,

  VEHICLE_ID,
  WORKER_ID,
  OTHER_WORKER_ID,

  INSPECTION_ID,
  INITIAL_MILEAGE,
  INSPECTION_MILEAGE,
  TARGET_MILEAGE,

  createWorkflowChecklist,
  createWorkflowInspection,
  createWorkflowVehicle,
  createPendingWorkflow,

  createManualTask,
  createPreventiveTask,

  seedWorkflowStorage,

  readStoredWorkflow,
  readStoredInspections,
  readStoredVehicles,
  readStoredTasks,

  getPreventiveTasks,
  getCorrectiveTasks,
};