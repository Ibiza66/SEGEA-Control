import { sameDocumentInstant, validDocumentLink } from "./vehicleDocuments";
import AsyncStorage from "@react-native-async-storage/async-storage";

import type {
  PendingInspectionWorkflow,
  InspectionWorkflowStage,
} from "../types/InspectionWorkflow";

import { validStoredIdentity } from "../utils/inspectionVehicleIdentity";
import { validateTolerance } from "./maintenanceTolerance";
import { captureSessionCheck, getCurrentUser } from "./auth.service";

export const WORKFLOW_STORAGE_KEY = "pending_inspection_workflow_v1";

const VALID_STAGES: readonly InspectionWorkflowStage[] = [
  "pendiente",
  "inspeccion_guardada",
  "kilometraje_procesado",
  "preventiva_sincronizada",
  "correctiva_sincronizada",
];

function isValidDate(value: unknown): boolean {
  return (
    typeof value === "string" &&
    Number.isFinite(Date.parse(value))
  );
}

function isNonEmptyString(
  value: unknown
): value is string {
  return (
    typeof value === "string" &&
    value.trim().length > 0
  );
}

export function validatePendingWorkflow(
  value: unknown
): asserts value is PendingInspectionWorkflow {
  if (!value || typeof value !== "object") {
    throw new Error(
      "La operación pendiente no tiene un formato válido."
    );
  }

  const workflow =
    value as Partial<PendingInspectionWorkflow>;

  if (workflow.version !== 1) {
    throw new Error(
      "La versión de la operación pendiente no es compatible."
    );
  }

  if (
    !workflow.inspection ||
    !isNonEmptyString(workflow.inspection.id) ||
    !isNonEmptyString(workflow.inspection.vehicleId) ||
    workflow.inspection.origen !== "check-in" ||
    !Array.isArray(workflow.inspection.checklist)
  ) {
    throw new Error(
      "La inspección pendiente no tiene un formato válido."
    );
  }

  // Detecta pérdida o sustitución parcial. No autentica el almacenamiento local.
  if (workflow.registroDocumentalOriginal !== JSON.stringify(workflow.inspection.evidenciaDocumental)) {
    throw new Error("Cambió la evidencia documental de la operación.");
  }
  if (workflow.inspection.evidenciaDocumental !== undefined &&
      (!validDocumentLink(workflow.inspection) ||
       !sameDocumentInstant(workflow.inspection.evidenciaDocumental.fechaEvaluacion, workflow.fechaInicio) ||
       !sameDocumentInstant(workflow.inspection.evidenciaRevisionTecnica?.fechaEvaluacion, workflow.fechaInicio))) {
    throw new Error("Evidencia documental incompatible con la operación.");
  }
  validateTolerance(workflow.inspection);
  if (workflow.objetivoTolerancia !== workflow.inspection.evidenciaTolerancia?.objetivo) {
    throw new Error("La evidencia no coincide con el objetivo de tolerancia del marcador.");
  }
  if (workflow.inspection.identidadVehicular !== undefined &&
      (!validStoredIdentity(workflow.inspection) ||
       workflow.inspection.identidadVehicular.capturedAt !== workflow.fechaInicio)) {
    throw new Error("La identidad vehicular del marcador es incompatible.");
  }

  if (
    !workflow.etapa ||
    !VALID_STAGES.includes(workflow.etapa)
  ) {
    throw new Error(
      "La etapa de la operación pendiente no es válida."
    );
  }

  if (
    !isValidDate(workflow.fechaInicio) ||
    !isValidDate(workflow.fechaActualizacion)
  ) {
    throw new Error(
      "Las fechas de la operación pendiente no son válidas."
    );
  }

  if (
    Date.parse(workflow.fechaActualizacion!) <
    Date.parse(workflow.fechaInicio!)
  ) {
    throw new Error(
      "La cronología de la operación pendiente no es válida."
    );
  }

  if (
    typeof workflow.intentos !== "number" ||
    !Number.isSafeInteger(workflow.intentos) ||
    workflow.intentos < 0
  ) {
    throw new Error(
      "El número de intentos no es válido."
    );
  }

  if (
    !isNonEmptyString(workflow.iniciadoPorId) ||
    !isNonEmptyString(workflow.iniciadoPorNombre)
  ) {
    throw new Error(
      "La operación pendiente no tiene un responsable válido."
    );
  }

  if (
  workflow.inspection.trabajadorId !==
  workflow.iniciadoPorId
) {
  throw new Error(
    "El responsable no coincide con el trabajador de la inspección."
  );
}

if (
  !isNonEmptyString(
    workflow.inspection.trabajadorNombre
  ) ||
  workflow.inspection.trabajadorNombre !==
    workflow.iniciadoPorNombre
) {
  throw new Error(
    "El nombre del responsable no coincide con el trabajador de la inspección."
  );
}
}

export async function readPendingInspectionWorkflow():
  Promise<PendingInspectionWorkflow | null> {
  const raw = await AsyncStorage.getItem(WORKFLOW_STORAGE_KEY);

  if (raw === null) {
    return null;
  }

  let parsed: unknown;

  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error(
      "No se pudo interpretar la operación pendiente de inspección."
    );
  }

  validatePendingWorkflow(parsed);

  return parsed;
}
// ==========================================
// PROTECCIÓN DE OPERACIONES PENDIENTES
// ==========================================

function normalizeForComparison(
  value: unknown
): unknown {
  if (Array.isArray(value)) {
    return value.map(normalizeForComparison);
  }

  if (
    value !== null &&
    typeof value === "object"
  ) {
    const source =
      value as Record<string, unknown>;

    const normalized:
      Record<string, unknown> = {};

    for (
      const key of Object.keys(source).sort()
    ) {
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
    JSON.stringify(
      normalizeForComparison(first)
    ) ===
    JSON.stringify(
      normalizeForComparison(second)
    )
  );
}

function validateWorkflowTransition(
  previous: PendingInspectionWorkflow,
  next: PendingInspectionWorkflow
): void {

  // No sustituir una operación pendiente
  // por otra inspección.

  if (
    previous.inspection.id !==
    next.inspection.id
  ) {
    throw new Error(
      "No se puede sobrescribir una inspección pendiente con otra diferente."
    );
  }

  // Proteger la identidad original.

  if (
    previous.iniciadoPorId !==
      next.iniciadoPorId ||
    previous.iniciadoPorNombre !==
      next.iniciadoPorNombre
  ) {
    throw new Error(
      "No se puede modificar el responsable de una operación pendiente."
    );
  }

  // Proteger los datos originales.

  if (
    !sameData(
      previous.inspection,
      next.inspection
    )
  ) {
    throw new Error(
      "No se pueden modificar los datos de una inspección pendiente."
    );
  }

  // Conservar la fecha original.

  if (
    previous.fechaInicio !==
    next.fechaInicio
  ) {
    throw new Error(
      "No se puede modificar la fecha de inicio de la operación."
    );
  }

  // Impedir retrocesos cronológicos.

  if (
    Date.parse(next.fechaActualizacion) <
    Date.parse(previous.fechaActualizacion)
  ) {
    throw new Error(
      "La fecha de actualización no puede retroceder."
    );
  }

  // Proteger el contador de intentos.

  if (
    next.intentos < previous.intentos ||
    next.intentos > previous.intentos + 1
  ) {
    throw new Error(
      "La transición del número de intentos no es válida."
    );
  }

  // Validar la progresión de etapas.

  const previousStage =
    VALID_STAGES.indexOf(previous.etapa);

  const nextStage =
    VALID_STAGES.indexOf(next.etapa);

  if (nextStage < previousStage) {
    throw new Error(
      "No se puede retroceder a una etapa anterior."
    );
  }

  if (nextStage > previousStage + 1) {
    throw new Error(
      "No se pueden omitir etapas de la operación."
    );
  }
}
// Serializa la comparación y la escritura de avances, diagnósticos y retiros.
let mutations = Promise.resolve();
function serialize<T>(operation: () => Promise<T>): Promise<T> {
  const result = mutations.then(operation);
  mutations = result.then(() => undefined, () => undefined);
  return result;
}

function requireOwner(workflow: PendingInspectionWorkflow) {
  const user = getCurrentUser();
  if (!user?.activo || (user.rol !== "administrador" &&
      !(user.rol === "trabajador" && user.id === workflow.iniciadoPorId &&
        user.id === workflow.inspection.trabajadorId))) {
    throw new Error("No tienes permisos para modificar esta operación.");
  }
}

// Compara el intento completo con el confirmado, incluidas etapa, fecha y evidencias.
// Solo ocupa la cola del marcador durante la lectura, sin esperar otras colas.
export function assertCurrentWorkflow(expected: PendingInspectionWorkflow): Promise<void> {
  const verify = captureSessionCheck();
  const baseline = JSON.stringify(expected);
  return serialize(async () => {
    verify();
    const current = await readPendingInspectionWorkflow();
    verify();
    if (!current || JSON.stringify(current) !== baseline) {
      throw new Error("El marcador de la operación cambió o dejó de existir.");
    }
    requireOwner(current);
  });
}

// Una única anotación, ligada al contenido exacto que se acaba de confirmar.
// No acepta datos del consumidor ni propaga errores de una sesión posterior.
function diagnosticFor(confirmed: string) {
  let used = false;
  return async () => {
    if (used) return;
    used = true;
    await serialize(async () => {
      const raw = await AsyncStorage.getItem(WORKFLOW_STORAGE_KEY);
      if (raw !== confirmed) return;
      await AsyncStorage.setItem(WORKFLOW_STORAGE_KEY, JSON.stringify({
        ...JSON.parse(confirmed),
        ultimoError: "Ejecución interrumpida. Se conserva la última etapa confirmada.",
      }));
    });
  };
}

export async function writePendingInspectionWorkflow(
  workflow: PendingInspectionWorkflow,
  verifySession?: () => void,
  expected?: PendingInspectionWorkflow
) {
  const check = captureSessionCheck();
  const baseline = JSON.stringify(expected);

  // Crear una copia independiente antes
  // de realizar operaciones asíncronas.

  const snapshot: PendingInspectionWorkflow =
    JSON.parse(JSON.stringify(workflow));

  return serialize(async () => {
    check();
    const previous = await readPendingInspectionWorkflow();
    check();
    if (!previous) throw new Error("No existe una operación pendiente para actualizar.");
    requireOwner(previous);
    validatePendingWorkflow(snapshot);
    validateWorkflowTransition(previous, snapshot);
    if (snapshot.ultimoError !== undefined || baseline !== JSON.stringify(previous)) {
      throw new Error("El avance no corresponde al marcador confirmado.");
    }
    verifySession?.();
    check();
    const confirmed = JSON.stringify(snapshot);
    await AsyncStorage.setItem(WORKFLOW_STORAGE_KEY, confirmed);
    return diagnosticFor(confirmed);
  });
}

export async function removePendingInspectionWorkflow(
  inspectionId: string,
  verifySession?: () => void,
  expected?: PendingInspectionWorkflow
): Promise<void> {
  const check = captureSessionCheck();
  const baseline = JSON.stringify(expected);
  return serialize(async () => {
    check();
    await removeConfirmed(inspectionId, () => {
      verifySession?.();
      check();
    }, baseline);
    check();
  });
}

async function removeConfirmed(inspectionId: string, verifySession: () => void, baseline?: string) {
  if (!isNonEmptyString(inspectionId)) {
    throw new Error(
      "El identificador de la inspección no es válido."
    );
  }

  const pending =
    await readPendingInspectionWorkflow();

  verifySession();
  if (baseline !== undefined && JSON.stringify(pending) !== baseline) {
    throw new Error("El marcador cambió antes de finalizar la operación.");
  }
  if (!pending) {
    return;
  }

  requireOwner(pending);
  if (pending.inspection.id !== inspectionId) {
    throw new Error(
      "La operación pendiente corresponde a otra inspección."
    );
  }

  if (
    pending.etapa !== "correctiva_sincronizada"
  ) {
    throw new Error(
      "No se puede eliminar una operación que aún no ha finalizado."
    );
  }

  verifySession();
  await AsyncStorage.removeItem(WORKFLOW_STORAGE_KEY);
}
