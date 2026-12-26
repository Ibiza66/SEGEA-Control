import AsyncStorage from "@react-native-async-storage/async-storage";

import type {
  PendingInspectionWorkflow,
  InspectionWorkflowStage,
} from "../types/InspectionWorkflow";

const STORAGE_KEY = "pending_inspection_workflow_v1";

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

function validatePendingWorkflow(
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
  const raw = await AsyncStorage.getItem(STORAGE_KEY);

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
export async function writePendingInspectionWorkflow(
  workflow: PendingInspectionWorkflow,
  verifySession?: () => void
): Promise<void> {

  // Crear una copia independiente antes
  // de realizar operaciones asíncronas.

  const snapshot: PendingInspectionWorkflow =
    JSON.parse(JSON.stringify(workflow));

  validatePendingWorkflow(snapshot);

  const previous =
    await readPendingInspectionWorkflow();

  if (previous) {

    // Validar cualquier modificación
    // de una operación existente.

    validateWorkflowTransition(
      previous,
      snapshot
    );

  } else {

    // Una operación nueva debe comenzar
    // desde su estado inicial.

    if (
      snapshot.etapa !== "pendiente" ||
      snapshot.intentos !== 0
    ) {
      throw new Error(
        "Una nueva operación debe comenzar pendiente y sin intentos de ejecución."
      );
    }

    if (
      snapshot.resultadoKilometraje !== undefined ||
      snapshot.tareaPreventivaId !== undefined ||
      snapshot.resumenCorrectivo !== undefined ||
      snapshot.ultimoError !== undefined
    ) {
      throw new Error(
        "Una nueva operación no puede contener resultados de ejecución."
      );
    }
  }

  verifySession?.();
  await AsyncStorage.setItem(
    STORAGE_KEY,
    JSON.stringify(snapshot)
  );
}

export async function removePendingInspectionWorkflow(
  inspectionId: string
): Promise<void> {
  if (!isNonEmptyString(inspectionId)) {
    throw new Error(
      "El identificador de la inspección no es válido."
    );
  }

  const pending =
    await readPendingInspectionWorkflow();

  if (!pending) {
    return;
  }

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

  await AsyncStorage.removeItem(STORAGE_KEY);
}
