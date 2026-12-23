import AsyncStorage from "@react-native-async-storage/async-storage";

import { inspections } from "../data/inspections";

import {
  Inspection,
  ChecklistResult,
  InspectionResult,
  InspectionReviewStatus,
} from "../types/Inspection";

import { VehicleInspection } from "../types/VehicleInspections";

import {
  loadVehicleInspections,
  getVehicleInspections,
} from "./vehicleInspection.service";

import { getCurrentUser } from "./auth.service";

import {
  validateInspectionWorkflowInput,
} from "./inspectionWorkflowValidation.service";
import {
  readPendingInspectionWorkflow,
} from "./inspectionWorkflowStorage.service";

const STORAGE_KEY = "inspections";
const MIGRATION_KEY = "inspections_migration_v1";
const BACKUP_KEY = "vehicleInspections_backup_v1";

const RULES_VERSION = "1.0-provisional";

interface EvaluationResult {
  resultado: InspectionResult;
  motivos: string[];
}

export interface InspectionPersistenceResult {
  inspection: Inspection;
  resultado: "creada" | "ya_registrada";
}

// ==========================================
// CONTROL DE CONCURRENCIA
// ==========================================

let operationQueue: Promise<void> =
  Promise.resolve();

function runExclusive<T>(
  operation: () => Promise<T>
): Promise<T> {
  const result = operationQueue.then(operation);

  operationQueue = result.then(
    () => undefined,
    () => undefined
  );

  return result;
}

// ==========================================
// FUNCIONES AUXILIARES
// ==========================================

function cloneInspection(
  inspection: Inspection
): Inspection {
  return JSON.parse(
    JSON.stringify(inspection)
  );
}

function normalizeForComparison(
  value: unknown
): unknown {
  if (Array.isArray(value)) {
    return value.map(normalizeForComparison);
  }

  if (value !== null && typeof value === "object") {
    const source =
      value as Record<string, unknown>;

    const normalized: Record<string, unknown> =
      {};

    for (const key of Object.keys(source).sort()) {
      if (source[key] !== undefined) {
        normalized[key] =
          normalizeForComparison(source[key]);
      }
    }

    return normalized;
  }

  return value;
}

function sameData(
  first: unknown,
  second: unknown
): boolean {
  return (
    JSON.stringify(normalizeForComparison(first)) ===
    JSON.stringify(normalizeForComparison(second))
  );
}

// Datos originales que no deben modificarse
// durante una revisión posterior.
function getOriginalInspectionData(
  inspection: Inspection
) {
  return {
    id: inspection.id,
    vehicleId: inspection.vehicleId,

    trabajadorId: inspection.trabajadorId,
    trabajadorNombre: inspection.trabajadorNombre,
    trabajadorRut: inspection.trabajadorRut,

    proyectoId: inspection.proyectoId,
    proyectoNombre: inspection.proyectoNombre,

    fecha: inspection.fecha,

    kilometrajeActual:
      inspection.kilometrajeActual,

    kilometrajeAnterior:
      inspection.kilometrajeAnterior,

    kilometrajeProximaMantencion:
      inspection.kilometrajeProximaMantencion,

    observaciones: inspection.observaciones,

    checklist: inspection.checklist,
    fotos: inspection.fotos,

    versionChecklist:
      inspection.versionChecklist,

    origen: inspection.origen,
    legacyId: inspection.legacyId,
  };
}

function sameOriginalInspection(
  first: Inspection,
  second: Inspection
): boolean {
  return sameData(
    getOriginalInspectionData(first),
    getOriginalInspectionData(second)
  );
}

function requireWorker() {
  const user = getCurrentUser();

  if (
    !user?.activo ||
    user.rol !== "trabajador"
  ) {
    throw new Error(
      "Solo un trabajador activo puede registrar una inspección."
    );
  }

  return user;
}

function requirePersistencePermission(
  inspection: Inspection
) {
  const user = getCurrentUser();

  if (!user?.activo) {
    throw new Error(
      "Debes iniciar sesión para guardar una inspección."
    );
  }

  if (user.rol === "administrador") {
    return user;
  }

  if (
    user.rol === "trabajador" &&
    user.id === inspection.trabajadorId
  ) {
    return user;
  }

  throw new Error(
    "No tienes permisos para guardar esta inspección."
  );
}

async function requireMatchingPendingWorkflow(
  inspection: Inspection
): Promise<void> {
  const pending =
    await readPendingInspectionWorkflow();

  if (!pending) {
    throw new Error(
      "No existe una operación pendiente para guardar esta inspección."
    );
  }

  if (
    pending.inspection.id !== inspection.id
  ) {
    throw new Error(
      "La inspección no coincide con la operación pendiente."
    );
  }

  if (
    pending.iniciadoPorId !==
      inspection.trabajadorId ||
    pending.iniciadoPorNombre !==
      inspection.trabajadorNombre
  ) {
    throw new Error(
      "La autoría no coincide con la operación pendiente."
    );
  }

  if (
    !sameOriginalInspection(
      pending.inspection,
      inspection
    )
  ) {
    throw new Error(
      "Los datos originales no coinciden con la inspección pendiente."
    );
  }

  if (pending.intentos < 1) {
    throw new Error(
      "La operación pendiente aún no ha iniciado su ejecución."
    );
  }
}

function requireReviewer() {
  const user = getCurrentUser();

  if (
    !user?.activo ||
    (
      user.rol !== "inspector" &&
      user.rol !== "administrador"
    )
  ) {
    throw new Error(
      "No tienes permisos para revisar inspecciones."
    );
  }

  return user;
}

// ==========================================
// ALMACENAMIENTO
// ==========================================

async function saveInspections() {
  await AsyncStorage.setItem(
    STORAGE_KEY,
    JSON.stringify(inspections)
  );
}

// ==========================================
// EVALUACIÓN AUTOMÁTICA
// ==========================================

export function evaluateChecklist(
  checklist: ChecklistResult[]
): EvaluationResult {
  const motivosRechazo: string[] = [];
  const motivosObservacion: string[] = [];
  const motivosEvaluacion: string[] = [];

  if (!checklist || checklist.length === 0) {
    return {
      resultado: "Por evaluar",
      motivos: [
        "El checklist no contiene respuestas.",
      ],
    };
  }

  for (const item of checklist) {
    const condicion = item.condicion;

    const criticidad =
      item.criticidad ?? "Por definir";

    if (!condicion) {
      motivosEvaluacion.push(
        `${item.item}: condición no registrada.`
      );

      continue;
    }

    if (condicion === "No aplica") {
      if (!item.motivoNoAplica?.trim()) {
        motivosEvaluacion.push(
          `${item.item}: falta justificar por qué no aplica.`
        );
      } else {
        motivosEvaluacion.push(
          `${item.item}: aplicabilidad pendiente de validar.`
        );
      }

      continue;
    }

    if (condicion === "Bueno") {
      continue;
    }

    if (!item.observacion?.trim()) {
      motivosEvaluacion.push(
        `${item.item}: falta registrar una observación.`
      );
    }

    if (condicion === "Malo") {
      if (criticidad === "Critico") {
        motivosRechazo.push(
          `${item.item}: falla crítica detectada.`
        );
      } else {
        motivosEvaluacion.push(
          `${item.item}: falla que requiere evaluación.`
        );
      }

      continue;
    }

    if (condicion === "Con observaciones") {
      if (criticidad === "No critico") {
        motivosObservacion.push(
          `${item.item}: ${item.observacion}`
        );
      } else {
        motivosEvaluacion.push(
          `${item.item}: observación que requiere evaluación.`
        );
      }
    }
  }

  if (motivosRechazo.length > 0) {
    return {
      resultado: "Rechazada",
      motivos: [
        ...motivosRechazo,
        ...motivosEvaluacion,
        ...motivosObservacion,
      ],
    };
  }

  if (motivosEvaluacion.length > 0) {
    return {
      resultado: "Por evaluar",
      motivos: [
        ...motivosEvaluacion,
        ...motivosObservacion,
      ],
    };
  }

  if (motivosObservacion.length > 0) {
    return {
      resultado: "Con observaciones",
      motivos: motivosObservacion,
    };
  }

  return {
    resultado: "Por evaluar",
    motivos: [
      "Checklist sin incidencias declaradas. Reglas de seguridad pendientes de validación.",
    ],
  };
}

export function getInspectionResult(
  inspection: Inspection
): InspectionResult {
  return (
    inspection.resultadoAutomatico ??
    "Por evaluar"
  );
}

export function getReviewStatus(
  inspection: Inspection
): InspectionReviewStatus {
  if (
    inspection.fechaRevision &&
    inspection.inspectorId
  ) {
    return "Revisada";
  }

  return (
    inspection.estadoRevision ??
    "Pendiente"
  );
}

function prepareNewInspection(
  inspection: Inspection
): Inspection {
  const evaluation = evaluateChecklist(
    inspection.checklist
  );

  return {
    ...inspection,

    resultadoAutomatico:
      evaluation.resultado,

    motivosResultado:
      evaluation.motivos,

    estadoRevision: "Pendiente",

    versionReglas: RULES_VERSION,

    estado: "Pendiente",

    inspector: "",
    inspectorId: undefined,
    inspectorNombre: undefined,
    inspectorRut: undefined,

    fechaRevision: undefined,
    observacionesRevision: undefined,
    motivoRechazo: undefined,
  };
}

// ==========================================
// MIGRACIÓN DE INSPECCIONES ANTIGUAS
// ==========================================

function convertLegacyInspection(
  legacy: VehicleInspection
): Inspection {
  return {
    id: `LEGACY-${legacy.id}`,
    vehicleId: legacy.vehicleId,

    inspector: legacy.inspector,
    fecha: legacy.fecha,
    estado: legacy.estado,

    resultadoAutomatico: "Por evaluar",

    observaciones:
      legacy.observaciones ?? "",

    fotos: legacy.fotos ?? [],

    checklist: (legacy.checklist ?? []).map(
      (item) => ({
        item: item.descripcion,
        cumple: null,
        observacion: "",
        realizadoOriginal: item.realizado,
      })
    ),

    origen: "legacy",
    legacyId: legacy.id,
  };
}

async function migrateLegacyInspections() {
  const migrated = await AsyncStorage.getItem(
    MIGRATION_KEY
  );

  if (migrated === "true") {
    return;
  }

  await loadVehicleInspections();

  const legacyInspections =
    getVehicleInspections();

  const existingBackup =
    await AsyncStorage.getItem(BACKUP_KEY);

  if (existingBackup === null) {
    await AsyncStorage.setItem(
      BACKUP_KEY,
      JSON.stringify(legacyInspections)
    );
  }

  const previousInspections = [
    ...inspections,
  ];

  for (const legacy of legacyInspections) {
    const alreadyExists = inspections.some(
      (inspection) =>
        inspection.legacyId === legacy.id ||
        inspection.id === `LEGACY-${legacy.id}`
    );

    if (!alreadyExists) {
      inspections.push(
        convertLegacyInspection(legacy)
      );
    }
  }

  try {
    await saveInspections();
  } catch (error) {
    inspections.splice(
      0,
      inspections.length,
      ...previousInspections
    );

    throw error;
  }

  await AsyncStorage.setItem(
    MIGRATION_KEY,
    "true"
  );
}

// ==========================================
// CARGA DE INSPECCIONES
// ==========================================

// Función interna sin cola.
// Solo se invoca desde operaciones serializadas.
async function restoreInspections() {
  const data = await AsyncStorage.getItem(
    STORAGE_KEY
  );

  if (data !== null) {
    const parsed = JSON.parse(data);

    if (!Array.isArray(parsed)) {
      throw new Error(
        "El almacenamiento de inspecciones no es válido."
      );
    }

    inspections.splice(
      0,
      inspections.length,
      ...parsed
    );
  } else {
    await saveInspections();
  }

  await migrateLegacyInspections();
}

export async function loadInspections() {
  return runExclusive(async () => {
    await restoreInspections();
  });
}

// ==========================================
// CONSULTAS
// ==========================================

export function getInspections(): Inspection[] {
  return inspections.map(cloneInspection);
}

export function getInspectionById(
  id: string
): Inspection | undefined {
  const inspection = inspections.find(
    (item) => item.id === id
  );

  return inspection
    ? cloneInspection(inspection)
    : undefined;
}

export function getInspectionsByVehicleId(
  vehicleId: string
): Inspection[] {
  return inspections
    .filter(
      (inspection) =>
        String(inspection.vehicleId) ===
        String(vehicleId)
    )
    .map(cloneInspection);
}

export function getInspectionsByWorkerId(
  trabajadorId: string
): Inspection[] {
  return inspections
    .filter(
      (inspection) =>
        inspection.trabajadorId === trabajadorId
    )
    .map(cloneInspection);
}

export function getPendingInspections(): Inspection[] {
  return inspections
    .filter(
      (inspection) =>
        getReviewStatus(inspection) ===
        "Pendiente"
    )
    .map(cloneInspection);
}

export function getInspectionsByResult(
  resultado: InspectionResult
): Inspection[] {
  return inspections
    .filter(
      (inspection) =>
        getInspectionResult(inspection) ===
        resultado
    )
    .map(cloneInspection);
}
// ==========================================
// PERSISTENCIA INTERNA
// ==========================================

async function insertInspection(
  inspection: Inspection
): Promise<Inspection> {
  const newInspection =
    prepareNewInspection(
      cloneInspection(inspection)
    );

  inspections.push(newInspection);

  try {
    await saveInspections();

    return cloneInspection(newInspection);
  } catch (error) {
    const index =
      inspections.indexOf(newInspection);

    if (index !== -1) {
      inspections.splice(index, 1);
    }

    throw error;
  }
}

// ==========================================
// REGISTRO COMPATIBLE CON CHECK-IN ACTUAL
// ==========================================

export async function addInspection(
  inspection: Inspection
) {
  const initialUser = requireWorker();

  const snapshot =
    cloneInspection(inspection);

  return runExclusive(async () => {
    await restoreInspections();

    const user = requireWorker();

    if (user.id !== initialUser.id) {
      throw new Error(
        "La sesión cambió durante el registro."
      );
    }

    validateInspectionWorkflowInput(
      snapshot
    );

    if (
      snapshot.trabajadorId !== user.id
    ) {
      throw new Error(
        "No puedes registrar inspecciones de otro trabajador."
      );
    }

    const workerName =
      `${user.nombre} ${user.apellido}`.trim();

    if (
      snapshot.trabajadorNombre !==
      workerName
    ) {
      throw new Error(
        "El nombre del trabajador no coincide con la sesión."
      );
    }

    if (getInspectionById(snapshot.id)) {
      throw new Error(
        "Ya existe una inspección con este identificador."
      );
    }

    await insertInspection(snapshot);
  });
}

// ==========================================
// PERSISTENCIA IDEMPOTENTE DEL COORDINADOR
// ==========================================

export async function persistWorkflowInspection(
  inspection: Inspection
): Promise<InspectionPersistenceResult> {
  const snapshot =
    cloneInspection(inspection);

  const initialUser =
    requirePersistencePermission(snapshot);

  const initialUserId =
    initialUser.id;

  const initialUserRole =
    initialUser.rol;

  return runExclusive(async () => {

    // ========================================
    // 1. VERIFICAR SESIÓN Y PERMISOS
    // ========================================

    function verifyPersistenceSession() {
      const user = getCurrentUser();

      if (
        !user?.activo ||
        user.id !== initialUserId ||
        user.rol !== initialUserRole
      ) {
        throw new Error(
          "La sesión cambió durante la persistencia."
        );
      }

      return requirePersistencePermission(
        snapshot
      );
    }

    verifyPersistenceSession();

    // ========================================
    // 2. VALIDAR DATOS DE LA INSPECCIÓN
    // ========================================

    validateInspectionWorkflowInput(
      snapshot
    );

    // ========================================
    // 3. VALIDAR OPERACIÓN PENDIENTE
    // ========================================

    await requireMatchingPendingWorkflow(
      snapshot
    );

    verifyPersistenceSession();

    // ========================================
    // 4. RESTAURAR INSPECCIONES
    // ========================================

    await restoreInspections();

    verifyPersistenceSession();

    // Confirmar nuevamente el marcador
    // después de cargar el almacenamiento.

    await requireMatchingPendingWorkflow(
      snapshot
    );

    const user =
      verifyPersistenceSession();

    // ========================================
    // 5. COMPROBAR REGISTRO EXISTENTE
    // ========================================

    const existing =
      getInspectionById(snapshot.id);

    if (existing) {
      if (
        existing.origen !== "check-in" ||
        !sameOriginalInspection(
          existing,
          snapshot
        )
      ) {
        throw new Error(
          "Existe una inspección con el mismo identificador y datos diferentes."
        );
      }

      // Conservar el registro original,
      // incluyendo su resultado automático
      // y cualquier revisión posterior.

      return {
        inspection:
          cloneInspection(existing),

        resultado: "ya_registrada",
      };
    }

    // ========================================
    // 6. VALIDAR AUTORÍA DEL TRABAJADOR
    // ========================================

    if (user.rol === "trabajador") {
      const workerName =
        `${user.nombre} ${user.apellido}`.trim();

      if (
        snapshot.trabajadorNombre !==
        workerName
      ) {
        throw new Error(
          "El nombre del trabajador no coincide con la sesión."
        );
      }
    }

    // ========================================
    // 7. PERSISTIR INSPECCIÓN
    // ========================================

    verifyPersistenceSession();

    const savedInspection =
      await insertInspection(snapshot);

    return {
      inspection: savedInspection,
      resultado: "creada",
    };
  });
}

// ==========================================
// REVISIÓN AUTORIZADA
// ==========================================

export async function updateInspection(
  inspection: Inspection
) {
  const initialUser = requireReviewer();

  const snapshot =
    cloneInspection(inspection);

  return runExclusive(async () => {
    await restoreInspections();

    const user = requireReviewer();

    if (
      user.id !== initialUser.id ||
      user.rol !== initialUser.rol
    ) {
      throw new Error(
        "La sesión cambió durante la revisión."
      );
    }

    const index = inspections.findIndex(
      (item) => item.id === snapshot.id
    );

    if (index === -1) {
      throw new Error(
        "No se encontró la inspección."
      );
    }

    const previousInspection =
      inspections[index];

    if (
      previousInspection.estado !==
        "Pendiente" ||
      getReviewStatus(previousInspection) ===
        "Revisada"
    ) {
      throw new Error(
        "La inspección ya fue revisada."
      );
    }

    if (
      !sameOriginalInspection(
        previousInspection,
        snapshot
      )
    ) {
      throw new Error(
        "No se pueden modificar los datos originales de la inspección."
      );
    }

    if (
      snapshot.estado !== "Aprobada" &&
      snapshot.estado !== "Rechazada"
    ) {
      throw new Error(
        "El estado de revisión no es válido."
      );
    }

    if (snapshot.estado === "Aprobada") {
      const allCompliant =
        previousInspection.checklist.length > 0 &&
        previousInspection.checklist.every(
          (item) => item.cumple === true
        );

      if (!allCompliant) {
        throw new Error(
          "No se puede aprobar una inspección con puntos sin cumplimiento."
        );
      }

      if (
        getInspectionResult(
          previousInspection
        ) === "Rechazada"
      ) {
        throw new Error(
          "La inspección contiene un resultado automático de rechazo."
        );
      }
    }

    const rejectionReason =
      snapshot.motivoRechazo?.trim();

    if (
      snapshot.estado === "Rechazada" &&
      !rejectionReason
    ) {
      throw new Error(
        "Debes registrar el motivo del rechazo."
      );
    }

    const reviewerName =
      `${user.nombre} ${user.apellido}`.trim();

    // Construir la revisión a partir del
    // registro persistido, no del formulario.
    const updatedInspection: Inspection = {
      ...previousInspection,

      estado: snapshot.estado,

      estadoRevision: "Revisada",

      inspector: reviewerName,
      inspectorId: user.id,
      inspectorNombre: reviewerName,

      fechaRevision:
        new Date().toISOString(),

      observacionesRevision:
        snapshot.observacionesRevision?.trim() ??
        "",

      motivoRechazo:
        snapshot.estado === "Rechazada"
          ? rejectionReason
          : undefined,
    };

    inspections[index] =
      updatedInspection;

    try {
      await saveInspections();
    } catch (error) {
      inspections[index] =
        previousInspection;

      throw error;
    }
  });
}

// ==========================================
// ELIMINACIÓN RESTRINGIDA
// ==========================================

export async function deleteInspection(
  id: string
) {
  const initialUser = getCurrentUser();

  if (
    !initialUser?.activo ||
    initialUser.rol !== "administrador"
  ) {
    throw new Error(
      "Solo un administrador puede eliminar inspecciones."
    );
  }

  return runExclusive(async () => {
    await restoreInspections();

    const user = getCurrentUser();

    if (
      !user?.activo ||
      user.rol !== "administrador" ||
      user.id !== initialUser.id
    ) {
      throw new Error(
        "La sesión cambió durante la operación."
      );
    }

    const index = inspections.findIndex(
      (item) => item.id === id
    );

    if (index === -1) {
      return;
    }

    // Preservar el historial operativo.
    // Una futura anulación deberá quedar auditada.
    throw new Error(
      "No se permite eliminar físicamente una inspección registrada."
    );
  });
}