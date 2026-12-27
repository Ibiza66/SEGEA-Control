import type { Inspection, ToleranceInput } from "../types/Inspection";

import type {
  PendingInspectionWorkflow,
} from "../types/InspectionWorkflow";

import { captureSessionCheck, getCurrentUser } from "./auth.service";

import {
  processInspectionMileage,
} from "./vehicle.service";

import {
  persistInitialWorkflow,
  verifyInspectionAuthor,
  verifyPreventiveCheckIn,
  persistWorkflowInspection,
} from "./inspection.service";

import {
  assertCurrentWorkflow,
  readPendingInspectionWorkflow,
  writePendingInspectionWorkflow,
  removePendingInspectionWorkflow,
} from "./inspectionWorkflowStorage.service";

import {
  validateInspectionWorkflowInput,
} from "./inspectionWorkflowValidation.service";

import {
  syncPendingPreventiveTask,
  verifyPendingPreventiveLink,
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
  const verify = captureSessionCheck();
  const initialUser = getCurrentUser();

  if (!initialUser?.activo) {
    throw new Error(
      "Debes iniciar sesión para consultar la operación pendiente."
    );
  }

  return runExclusive(async () => {
    verify();
    const pending =
      await readPendingInspectionWorkflow();
    verify();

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

    await verifyPendingPreventiveLink(pending);
    verify();
    return pending;
  });
}

export async function prepareInspectionWorkflow(
  inspection: Inspection, answers?: ToleranceInput
): Promise<PendingInspectionWorkflow> {
  const controls = answers === undefined ? undefined : { ...answers };
  const verify = captureSessionCheck();
  const snapshot: Inspection = JSON.parse(
    JSON.stringify({ ...inspection, evidenciaDocumental: undefined, evidenciaRevisionTecnica: undefined, identidadVehicular: undefined, evidenciaTolerancia: undefined })
  );
  verifyInspectionAuthor(snapshot);

  return runExclusive(async () => {
    verify();
    validateInspectionWorkflowInput(snapshot);
    const pending = await readPendingInspectionWorkflow();
    verify();
    if (pending) {
      requireWorkflowPermission(pending);
      throw new Error(
        "Existe una inspección pendiente de finalizar. Debes recuperarla antes de registrar otra."
      );
    }
    return persistInitialWorkflow(snapshot, controls);
  });
}

// ==========================================
// EJECUCIÓN INTERNA DEL COORDINADOR
// ==========================================

async function executePendingWorkflow(
  pending: PendingInspectionWorkflow
): Promise<PendingInspectionWorkflow> {
  const checkSession = captureSessionCheck();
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
    checkSession();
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

  verifySession();
  await verifyPendingPreventiveLink(pending);
  verifySession();
  let recordInterruption = await writePendingInspectionWorkflow(workflow, verifySession, pending);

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

    recordInterruption = await writePendingInspectionWorkflow(updated, verifySession, workflow);

    workflow = updated;
    verifySession();
  }

  try {
    // ==========================================
    // ETAPA 1: PERSISTIR INSPECCIÓN
    // ==========================================

    verifySession();

    if (workflow.etapa !== "pendiente") {
      // Un avance confirmado no permite reconstruir una inspección desaparecida.
      await verifyPreventiveCheckIn(workflow.inspection.id, workflow.inspection.vehicleId, workflow.inspection);
      verifySession();
    }
    await assertCurrentWorkflow(workflow);
    verifySession();
    const persistence =
      await persistWorkflowInspection(
        workflow.inspection, workflow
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

    await assertCurrentWorkflow(workflow);
    verifySession();

    const mileage =
      await processInspectionMileage(
        inspection.id, workflow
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

    if (
      workflow.etapa ===
      "kilometraje_procesado"
    ) {
      const preventiveTask = await syncPendingPreventiveTask(inspection.vehicleId, inspection.id, workflow);
      verifySession();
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

    // No repetir la preventiva ya confirmada ni continuar con un marcador sustituido.
    await assertCurrentWorkflow(workflow);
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
    try {
      await recordInterruption();
    } catch {
      console.error("No se pudo registrar la interrupción de la inspección.");
    }
    checkSession();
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

  const checkSession = captureSessionCheck();
  return runExclusive(async () => {
    function verifyExecutionSession() {
      checkSession();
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
  const checkSession = captureSessionCheck();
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

  checkSession();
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

  await verifyPendingPreventiveLink(workflow);
  checkSession();
  await removePendingInspectionWorkflow(
    pending.inspection.id, checkSession, workflow
  );

  checkSession();
  return pending;
}
// ==========================================
// RECUPERACIÓN DE INSPECCIONES INTERRUMPIDAS
// ==========================================

export async function recoverInspectionWorkflow():
  Promise<PendingInspectionWorkflow | null> {

  const checkSession = captureSessionCheck();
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
      checkSession();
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
