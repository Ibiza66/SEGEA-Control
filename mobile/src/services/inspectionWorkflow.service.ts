import type { Inspection } from "../types/Inspection";

import type {
  PendingInspectionWorkflow,
} from "../types/InspectionWorkflow";

import { getCurrentUser } from "./auth.service";

import {
  loadVehicles,
  getVehicleById,
  processInspectionMileage,
} from "./vehicle.service";

import {
  loadInspections,
  getInspectionById,
  persistWorkflowInspection,
} from "./inspection.service";

import {
  readPendingInspectionWorkflow,
  writePendingInspectionWorkflow,
  removePendingInspectionWorkflow,
} from "./inspectionWorkflowStorage.service";

import {
  validateInspectionWorkflowInput,
} from "./inspectionWorkflowValidation.service";

import {
  syncVehicleMaintenanceTask,
  syncInspectionCorrectiveTasks,
} from "./task.service";

let workflowQueue: Promise<void> =
  Promise.resolve();

function runExclusive<T>(
  operation: () => Promise<T>
): Promise<T> {
  const result = workflowQueue.then(operation);

  workflowQueue = result.then(
    () => undefined,
    () => undefined
  );

  return result;
}

function requireWorker() {
  const user = getCurrentUser();

  if (
    !user ||
    !user.activo ||
    user.rol !== "trabajador"
  ) {
    throw new Error(
      "Solo un trabajador activo puede registrar una inspección."
    );
  }

  return user;
}

function requireWorkflowPermission(
  workflow: PendingInspectionWorkflow
) {
  const user = getCurrentUser();

  if (!user || !user.activo) {
    throw new Error(
      "Debes iniciar sesión para continuar la operación."
    );
  }

  if (user.rol === "administrador") {
    return user;
  }

  if (
    user.rol === "trabajador" &&
    user.id === workflow.iniciadoPorId &&
    user.id === workflow.inspection.trabajadorId
  ) {
    return user;
  }

  throw new Error(
    "No tienes permisos para continuar esta inspección."
  );
}

export async function getPendingInspectionWorkflow():
  Promise<PendingInspectionWorkflow | null> {
  const initialUser = getCurrentUser();

  if (!initialUser?.activo) {
    throw new Error(
      "Debes iniciar sesión para consultar la operación pendiente."
    );
  }

  return runExclusive(async () => {
    const pending =
      await readPendingInspectionWorkflow();

    const user = getCurrentUser();

    if (
      !user?.activo ||
      user.id !== initialUser.id ||
      user.rol !== initialUser.rol
    ) {
      throw new Error(
        "La sesión cambió durante la consulta de la inspección."
      );
    }

    if (!pending) {
      return null;
    }

    requireWorkflowPermission(pending);

    return pending;
  });
}

export async function prepareInspectionWorkflow(
  inspection: Inspection
): Promise<PendingInspectionWorkflow> {
  const initialUser = requireWorker();

  const snapshot: Inspection = JSON.parse(
    JSON.stringify(inspection)
  );

  return runExclusive(async () => {
    const user = requireWorker();

    if (user.id !== initialUser.id) {
      throw new Error(
        "La sesión cambió antes de registrar la inspección."
      );
    }

    validateInspectionWorkflowInput(snapshot);

    if (snapshot.trabajadorId !== user.id) {
      throw new Error(
        "No puedes registrar inspecciones de otro trabajador."
      );
    }

    const workerName =
      `${user.nombre} ${user.apellido}`.trim();

    if (
      snapshot.trabajadorNombre !== workerName
    ) {
      throw new Error(
        "El nombre del trabajador no coincide con la sesión activa."
      );
    }

    const pending =
      await readPendingInspectionWorkflow();

    if (pending) {
      requireWorkflowPermission(pending);

      throw new Error(
        "Existe una inspección pendiente de finalizar. Debes recuperarla antes de registrar otra."
      );
    }

    await loadVehicles();
    await loadInspections();

    const currentUser = requireWorker();

    if (currentUser.id !== initialUser.id) {
      throw new Error(
        "La sesión cambió durante la validación."
      );
    }

    const vehicle = getVehicleById(
      snapshot.vehicleId
    );

    if (!vehicle) {
      throw new Error(
        "El vehículo asociado a la inspección no existe."
      );
    }

    if (
      !Number.isSafeInteger(vehicle.kilometraje) ||
      vehicle.kilometraje < 0
    ) {
      throw new Error(
        "El kilometraje almacenado del vehículo no es válido."
      );
    }

    if (
      snapshot.kilometrajeActual === undefined ||
      snapshot.kilometrajeActual <
        vehicle.kilometraje
    ) {
      throw new Error(
        "El kilometraje ingresado es inferior al kilometraje registrado del vehículo."
      );
    }

    if (getInspectionById(snapshot.id)) {
      throw new Error(
        "Ya existe una inspección con este identificador."
      );
    }

    const now = new Date().toISOString();

    const workflow: PendingInspectionWorkflow = {
      version: 1,
      inspection: snapshot,
      etapa: "pendiente",
      fechaInicio: now,
      fechaActualizacion: now,
      intentos: 0,
      iniciadoPorId: currentUser.id,
      iniciadoPorNombre: workerName,
    };

    await writePendingInspectionWorkflow(
      workflow
    );

    return workflow;
  });
}
// ==========================================
// EJECUCIÓN INTERNA DEL COORDINADOR
// ==========================================

async function executePendingWorkflow(
  pending: PendingInspectionWorkflow
): Promise<PendingInspectionWorkflow> {
  const initialUser =
    requireWorkflowPermission(pending);

  const initialUserId = initialUser.id;
  const initialUserRole = initialUser.rol;

  let workflow: PendingInspectionWorkflow = {
    ...pending,
    intentos: pending.intentos + 1,
    fechaActualizacion:
      new Date().toISOString(),
    ultimoError: undefined,
  };

  function verifySession() {
    const user = getCurrentUser();

    if (
      !user?.activo ||
      user.id !== initialUserId ||
      user.rol !== initialUserRole
    ) {
      throw new Error(
        "La sesión cambió durante la ejecución de la inspección."
      );
    }

    requireWorkflowPermission(workflow);
  }

  // Guardar cada avance antes de continuar.
  async function saveCheckpoint(
    changes: Partial<PendingInspectionWorkflow>
  ) {
    const updated: PendingInspectionWorkflow = {
      ...workflow,
      ...changes,
      fechaActualizacion:
        new Date().toISOString(),
    };

    await writePendingInspectionWorkflow(
      updated
    );

    workflow = updated;
  }

  verifySession();

  await writePendingInspectionWorkflow(
    workflow
  );

  try {
    // ==========================================
    // ETAPA 1: PERSISTIR INSPECCIÓN
    // ==========================================

    verifySession();

    const persistence =
      await persistWorkflowInspection(
        workflow.inspection
      );

    const inspection =
      persistence.inspection;

    verifySession();

    if (workflow.etapa === "pendiente") {
      await saveCheckpoint({
        etapa: "inspeccion_guardada",
      });
    }

    // ==========================================
    // ETAPA 2: PROCESAR KILOMETRAJE
    // ==========================================

    verifySession();

    await loadVehicles();

    verifySession();

    const mileage =
      await processInspectionMileage(
        inspection.id
      );

    verifySession();

    if (
      workflow.etapa ===
      "inspeccion_guardada"
    ) {
      await saveCheckpoint({
        etapa: "kilometraje_procesado",
        resultadoKilometraje:
          mileage.resultado,
      });
    }

    // ==========================================
    // ETAPA 3: SINCRONIZAR PREVENTIVA
    // ==========================================

    verifySession();

    const preventiveTask =
      await syncVehicleMaintenanceTask(
        inspection.vehicleId
      );

    verifySession();

    if (
      workflow.etapa ===
      "kilometraje_procesado"
    ) {
      await saveCheckpoint({
        etapa: "preventiva_sincronizada",
        tareaPreventivaId:
          preventiveTask?.id,
      });
    }

    // ==========================================
    // ETAPA 4: SINCRONIZAR CORRECTIVAS
    // ==========================================

    verifySession();

    const correctiveSummary =
      await syncInspectionCorrectiveTasks(
        inspection.id
      );

    verifySession();

    if (
      workflow.etapa ===
      "preventiva_sincronizada"
    ) {
      await saveCheckpoint({
        etapa: "correctiva_sincronizada",

        resumenCorrectivo: {
          incidencias:
            correctiveSummary.incidencias,

          creadas:
            correctiveSummary.creadas,

          actualizadas:
            correctiveSummary.actualizadas,

          omitidas:
            correctiveSummary.omitidas,

          taskIds:
            correctiveSummary.taskIds,
        },
      });
    }

   verifySession();

return workflow;

} catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Error desconocido durante la inspección.";

    // Conservar la última etapa persistida.
    try {
      await saveCheckpoint({
        ultimoError: message,
      });
    } catch (storageError) {
      console.error(
        "No se pudo guardar el error del flujo de inspección.",
        storageError
      );
    }

    throw error;
  }
}
// ==========================================
// EJECUTAR INSPECCIÓN PENDIENTE
// ==========================================

// ==========================================
// EJECUTAR Y FINALIZAR INSPECCIÓN PENDIENTE
// ==========================================

export async function executeInspectionWorkflow(
  inspectionId: string
): Promise<PendingInspectionWorkflow> {
  const initialUser = getCurrentUser();

  if (!initialUser?.activo) {
    throw new Error(
      "Debes iniciar sesión para ejecutar una inspección."
    );
  }

  if (!inspectionId?.trim()) {
    throw new Error(
      "El identificador de la inspección no es válido."
    );
  }

  return runExclusive(async () => {
    function verifyExecutionSession() {
      const user = getCurrentUser();

      if (
        !user?.activo ||
        user.id !== initialUser?.id ||
        user.rol !== initialUser?.rol
      ) {
        throw new Error(
          "La sesión cambió durante la ejecución."
        );
      }

      return user;
    }

    verifyExecutionSession();

    const pending =
      await readPendingInspectionWorkflow();

    verifyExecutionSession();

    if (!pending) {
      throw new Error(
        "No existe una inspección pendiente de ejecución."
      );
    }

    if (
      pending.inspection.id !== inspectionId
    ) {
      throw new Error(
        "La inspección solicitada no coincide con la operación pendiente."
      );
    }

    requireWorkflowPermission(pending);

    const completedWorkflow =
      await executePendingWorkflow(pending);

    verifyExecutionSession();

    return finalizePendingWorkflow(
      completedWorkflow
    );
  });
}
// ==========================================
// FINALIZACIÓN INTERNA DEL FLUJO
// ==========================================

async function finalizePendingWorkflow(
  workflow: PendingInspectionWorkflow
): Promise<PendingInspectionWorkflow> {
  const initialUser =
    requireWorkflowPermission(workflow);

  if (
    workflow.etapa !==
    "correctiva_sincronizada"
  ) {
    throw new Error(
      "No se puede finalizar una inspección con etapas pendientes."
    );
  }

  const pending =
    await readPendingInspectionWorkflow();

  if (!pending) {
    throw new Error(
      "No existe una operación pendiente para finalizar."
    );
  }

  const user =
    requireWorkflowPermission(pending);

  if (
    user.id !== initialUser.id ||
    user.rol !== initialUser.rol
  ) {
    throw new Error(
      "La sesión cambió durante la finalización."
    );
  }

  if (
    pending.inspection.id !==
    workflow.inspection.id
  ) {
    throw new Error(
      "La operación almacenada no coincide con la inspección ejecutada."
    );
  }

  if (
    pending.etapa !==
    "correctiva_sincronizada"
  ) {
    throw new Error(
      "La última etapa no está confirmada en el almacenamiento."
    );
  }

  if (
    !pending.resultadoKilometraje ||
    !pending.resumenCorrectivo
  ) {
    throw new Error(
      "La operación no contiene todos los resultados necesarios."
    );
  }

  if (pending.ultimoError) {
    throw new Error(
      "La operación contiene un error pendiente de resolver."
    );
  }

  await removePendingInspectionWorkflow(
    pending.inspection.id
  );

  return pending;
}
// ==========================================
// RECUPERACIÓN DE INSPECCIONES INTERRUMPIDAS
// ==========================================

export async function recoverInspectionWorkflow():
  Promise<PendingInspectionWorkflow | null> {

  const initialUser = getCurrentUser();

  if (
    !initialUser?.activo ||
    (
      initialUser.rol !== "trabajador" &&
      initialUser.rol !== "administrador"
    )
  ) {
    throw new Error(
      "No tienes permisos para recuperar inspecciones."
    );
  }

  const initialUserId = initialUser.id;
  const initialUserRole = initialUser.rol;

  return runExclusive(async () => {

    function verifyRecoverySession() {
      const user = getCurrentUser();

      if (
        !user?.activo ||
        user.id !== initialUserId ||
        user.rol !== initialUserRole
      ) {
        throw new Error(
          "La sesión cambió durante la recuperación."
        );
      }

      return user;
    }

    // ==========================================
    // VERIFICAR SESIÓN
    // ==========================================

    verifyRecoverySession();

    // ==========================================
    // RECUPERAR OPERACIÓN PERSISTIDA
    // ==========================================

    const pending =
      await readPendingInspectionWorkflow();

    verifyRecoverySession();

    if (!pending) {
      return null;
    }

    // ==========================================
    // VALIDAR PERMISOS
    // ==========================================

    requireWorkflowPermission(pending);

    // ==========================================
    // RECUPERAR EJECUCIÓN
    // ==========================================

    const completedWorkflow =
      await executePendingWorkflow(pending);

    verifyRecoverySession();

    // ==========================================
    // FINALIZAR OPERACIÓN
    // ==========================================

    return finalizePendingWorkflow(
      completedWorkflow
    );
  });
}