const {
  mockAsyncStorage,
  resetStorage,
} = require("./mockAsyncStorage.cjs");

const VEHICLE_ID = "VEH-INTEGRATION-001";

const WORKER_ID = "2";

const OTHER_WORKER_ID = "WORKER-OTHER-001";

function createVehicle(overrides = {}) {
  return {
    id: VEHICLE_ID,
    nfcId: "NFC-INTEGRATION-001",
    patente: "ZZ-YY-99",
    marca: "Ford",
    modelo: "Ranger",
    anio: 2022,
    color: "Blanco",

    kilometraje: 98500,
    kilometrajeUltimaMantencion: 90000,
    kilometrajeProximaMantencion: 100000,
    intervaloMantencionKm: 10000,
    umbralAlertaMantencionKm: 5000,

    estado: "Activo",

    revisionTecnica: "2027-12-31T00:00:00.000Z",
    mantencion: "2027-12-31T00:00:00.000Z",

    proyectoId: "PROY-INTEGRATION-001",
    proyectoNombre: "Proyecto de pruebas",

    observaciones: "",

    ...overrides,
  };
}

function createChecklistItem(overrides = {}) {
  return {
    item: "Frenos",
    itemId: "frenos",

    condicion: "Malo",
    criticidad: "Critico",
    cumple: false,

    observacion: "Pérdida de eficiencia de frenado.",

    foto: "file:///test/frenos.jpg",

    ...overrides,
  };
}

function createInspection(overrides = {}) {
  return {
    id: "INSP-INTEGRATION-001",

    vehicleId: VEHICLE_ID,

    trabajadorId: WORKER_ID,
    trabajadorNombre: "Trabajador Prueba",

    inspector: "",

    proyectoId: "PROY-INTEGRATION-001",
    proyectoNombre: "Proyecto de pruebas",

    fecha: new Date(
      Date.now() - 60000
    ).toISOString(),

    estado: "Pendiente",
    estadoRevision: "Pendiente",

    resultadoAutomatico: "Rechazada",

    motivosResultado: [
      "Falla crítica detectada en frenos.",
    ],

    kilometrajeActual: 98500,
    kilometrajeAnterior: 98400,

    observaciones: "",

    origen: "check-in",

    versionChecklist: "vehiculo-provisional-1",
    versionReglas: "1.0-provisional",

    checklist: [
      createChecklistItem(),
    ],

    ...overrides,
  };
}

function createManualTask(overrides = {}) {
  const now = new Date().toISOString();

  return {
    id: "TASK-MANUAL-INTEGRATION-001",

    titulo: "Revisión administrativa",

    descripcion: "Tarea manual de prueba.",

    asignadoA: "Por asignar",

    fechaCreacion: now,
    fechaLimite: now,

    prioridad: "media",
    estado: "pendiente",

    origen: "manual",
    categoria: "general",

    historial: [],

    ...overrides,
  };
}

function createPreventiveTask(overrides = {}) {
  const now = new Date().toISOString();

  return {
    id: "TASK-PREVENTIVE-INTEGRATION-001",

    titulo: "Mantención preventiva - ZZ-YY-99",

    descripcion: "Mantención preventiva de prueba.",

    asignadoA: "Por asignar",

    fechaCreacion: now,
    fechaLimite: now,

    prioridad: "media",
    estado: "pendiente",

    origen: "automatica",
    categoria: "mantencion_preventiva",

    vehicleId: VEHICLE_ID,

    claveAutomatica:
      `mantencion-preventiva-${VEHICLE_ID}-100000`,

    kilometrajeActual: 98500,
    kilometrajeObjetivo: 100000,
    kilometrosRestantes: 1500,

    historial: [],

    ...overrides,
  };
}

async function seedTestStorage(options = {}) {
  resetStorage();

  const vehicles = options.vehicles ?? [
    createVehicle(),
  ];

  const inspections = options.inspections ?? [
    createInspection(),
  ];

  const tasks = options.tasks ?? [
    createManualTask(),
    createPreventiveTask(),
  ];

  await mockAsyncStorage.setItem(
    "vehicles",
    JSON.stringify(vehicles)
  );

  await mockAsyncStorage.setItem(
    "inspections",
    JSON.stringify(inspections)
  );

  await mockAsyncStorage.setItem(
    "tasks",
    JSON.stringify(tasks)
  );

  await mockAsyncStorage.setItem(
    "maintenances",
    JSON.stringify([])
  );

  // Evitar la migración de inspecciones antiguas
  // dentro del entorno ficticio.
  await mockAsyncStorage.setItem(
    "inspections_migration_v1",
    "true"
  );

  return {
    vehicles,
    inspections,
    tasks,
  };
}

module.exports = {
  VEHICLE_ID,
  WORKER_ID,
  OTHER_WORKER_ID,

  createVehicle,
  createChecklistItem,
  createInspection,

  createManualTask,
  createPreventiveTask,

  seedTestStorage,
};