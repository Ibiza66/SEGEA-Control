
const {
  mockAsyncStorage,
} = require("./mockAsyncStorage.cjs");

const {
  VEHICLE_ID,
  WORKER_ID,
  OTHER_WORKER_ID,

  createWorkflowInspection,
  createWorkflowVehicle,
  createWorkflowChecklist,
  createManualTask,

  seedWorkflowStorage,
} = require("./inspectionWorkflowFixtures.cjs");

// ==========================================
// USUARIOS DE PRUEBA
// ==========================================

const REPORT_WORKER = {
  id: WORKER_ID,
  nombre: "Trabajador",
  apellido: "Prueba",
  correo: "trabajador@segea.cl",
  rol: "trabajador",
  activo: true,
};

const REPORT_OTHER_WORKER = {
  id: OTHER_WORKER_ID,
  nombre: "Otro",
  apellido: "Trabajador",
  correo: "otro@example.test",
  rol: "trabajador",
  activo: true,
};

const REPORT_INSPECTOR = {
  id: "3",
  nombre: "Inspector",
  apellido: "Prueba",
  correo: "inspector@segea.cl",
  rol: "inspector",
  activo: true,
};

const REPORT_SUPERVISOR = {
  id: "4",
  nombre: "Supervisor",
  apellido: "Prueba",
  correo: "supervisor@segea.cl",
  rol: "supervisor",
  activo: true,
};

const REPORT_ADMIN = {
  id: "1",
  nombre: "Administrador",
  apellido: "SEGEA",
  correo: "admin@segea.cl",
  rol: "administrador",
  activo: true,
};

// ==========================================
// IDENTIFICADORES
// ==========================================

const REPORT_IDS = {
  ownPending: "REPORT-OWN-PENDING",
  ownApproved: "REPORT-OWN-APPROVED",

  otherPending: "REPORT-OTHER-PENDING",
  otherRejected: "REPORT-OTHER-REJECTED",

  legacyPending: "LEGACY-REPORT-PENDING",
  legacyApproved: "LEGACY-REPORT-APPROVED",
  legacyRejected: "LEGACY-REPORT-REJECTED",

  task: "REPORT-TASK-001",
  member: "REPORT-MEMBER-001",
};

// ==========================================
// INSPECCIONES ACTUALES
// ==========================================

function createReportCurrentInspections() {
  const reviewedAt =
    new Date(Date.now() - 30000).toISOString();

  const reviewer = {
    inspectorId: REPORT_INSPECTOR.id,

    inspectorNombre:
      "Inspector Prueba",

    inspector:
      "Inspector Prueba",

    estadoRevision: "Revisada",

    fechaRevision: reviewedAt,
  };

  return [
    createWorkflowInspection(
      REPORT_WORKER,
      {
        id: REPORT_IDS.ownPending,

        resultadoAutomatico:
          "Rechazada",

        observaciones:
          "REPORT-OWN-PENDING-DATA",
      }
    ),

    createWorkflowInspection(
      REPORT_WORKER,
      {
        id: REPORT_IDS.ownApproved,

        estado: "Aprobada",

        resultadoAutomatico:
          "Aprobada",

        checklist:
          createWorkflowChecklist({
            brakeFailure: false,
          }),

        observaciones:
          "REPORT-OWN-APPROVED-DATA",

        ...reviewer,
      }
    ),

    createWorkflowInspection(
      REPORT_OTHER_WORKER,
      {
        id: REPORT_IDS.otherPending,

        resultadoAutomatico:
          "Rechazada",

        observaciones:
          "REPORT-OTHER-PENDING-DATA",
      }
    ),

    createWorkflowInspection(
      REPORT_OTHER_WORKER,
      {
        id: REPORT_IDS.otherRejected,

        estado: "Rechazada",

        resultadoAutomatico:
          "Rechazada",

        motivoRechazo:
          "Falla crítica de frenos.",

        observaciones:
          "REPORT-OTHER-REJECTED-DATA",

        ...reviewer,
      }
    ),
  ];
}

// ==========================================
// INSPECCIONES HISTÓRICAS MIGRADAS
// ==========================================

function createReportLegacyInspection(
  id,
  estado
) {
  return {
    id,

    legacyId:
      id.replace(/^LEGACY-/, ""),

    vehicleId: VEHICLE_ID,

    inspector:
      "Inspector histórico de prueba",

    fecha: "15-10-2026",

    estado,

    resultadoAutomatico:
      "Por evaluar",

    observaciones:
      "REPORT-LEGACY-DATA",

    origen: "legacy",

    checklist: [
      {
        item: "Neumáticos",

        cumple: null,

        observacion: "",

        realizadoOriginal: true,
      },
    ],

    fotos: [],
  };
}

function createReportLegacyInspections() {
  return [
    createReportLegacyInspection(
      REPORT_IDS.legacyPending,
      "Pendiente"
    ),

    createReportLegacyInspection(
      REPORT_IDS.legacyApproved,
      "Aprobada"
    ),

    createReportLegacyInspection(
      REPORT_IDS.legacyRejected,
      "Rechazada"
    ),
  ];
}

// ==========================================
// INVENTARIO Y TAREAS
// ==========================================

function createReportVehicle() {
  return createWorkflowVehicle({
    marca: "REPORT-PRIVATE-BRAND",
    modelo: "REPORT-PRIVATE-MODEL",
  });
}

function createReportTask() {
  return createManualTask({
    id: REPORT_IDS.task,

    titulo:
      "REPORT-PRIVATE-TASK",

    descripcion:
      "Tarea administrativa de prueba.",
  });
}

// ==========================================
// PERSONAL DE PRUEBA
// ==========================================

function createReportMember() {
  return {
    id: REPORT_IDS.member,

    nombre: "REPORT-PRIVATE-MEMBER",

    cargo: "Conductor",

    telefono: "+56900000000",

    correo: "report-member@example.test",
  };
}

// ==========================================
// PREPARAR ALMACENAMIENTO
// ==========================================


async function seedReportStorage() {
  const vehicles = [
    // El inventario privado conserva centinelas distintos de la identidad autorizada.
    { ...createReportVehicle(), id: "INVENTORY-ONLY", patente: "ZZ-ZZ-99" },
    createWorkflowVehicle({ marca: "REPORT-CONTEXT", modelo: "Modelo autorizado" }),
  ];

  const tasks = [
    createReportTask(),
  ];

  const members = [
    createReportMember(),
  ];

  const currentInspections =
    createReportCurrentInspections();

  const legacyInspections =
    createReportLegacyInspections();

  const inspections = [
    ...currentInspections,
    ...legacyInspections,
  ];

  await seedWorkflowStorage({
    vehicles,
    tasks,
    inspections,
  });

  await mockAsyncStorage.setItem(
    "members",
    JSON.stringify(members)
  );

  // Los registros históricos del fixture
  // representan datos ya migrados.
  await mockAsyncStorage.setItem(
    "inspections_migration_v1",
    "true"
  );

  await mockAsyncStorage.setItem(
    "inspections_migration_v2",
    "true"
  );

  return {
    vehicles,
    tasks,
    members,
    inspections,
    currentInspections,
    legacyInspections,
  };
}


// ==========================================
// EXPORTACIONES
// ==========================================

module.exports = {
  REPORT_WORKER,
  REPORT_OTHER_WORKER,
  REPORT_INSPECTOR,
  REPORT_SUPERVISOR,
  REPORT_ADMIN,

  REPORT_IDS,

  createReportCurrentInspections,
  createReportLegacyInspection,
  createReportLegacyInspections,

  createReportVehicle,
  createReportTask,
  createReportMember,

  seedReportStorage,
};
