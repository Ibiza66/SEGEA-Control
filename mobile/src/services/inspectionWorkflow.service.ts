import AsyncStorage from "@react-native-async-storage/async-storage";
import type { Task } from "../types/Task";
import type { Vehicle } from "../types/Vehicle";
import { isStoredInstant } from "../utils/dateFormatting";
import { isLegacyInspection } from "../utils/inspectionPermissions";
import { validStoredIdentity } from "../utils/inspectionVehicleIdentity";
import { validDocumentLink } from "./vehicleDocuments";
import { assertChecklistContract, assertUniqueSeal } from "./inspectionChecklist";
import { uniquePreventiveIndex } from "./preventiveMaintenance.service";
import { evaluateCorrectiveIncidents } from "./correctiveMaintenance.service";
import type { Inspection, ToleranceInput } from "../types/Inspection";
import type { StoredChecklist } from "./checklistStorage.service";

import type {
  PendingInspectionWorkflow,
} from "../types/InspectionWorkflow";

import { captureSessionCheck, getCurrentUser } from "./auth.service";

import {
  processInspectionMileage,
} from "./vehicle.service";

import {
  persistInitialWorkflow,
  persistSealedWorkflow,
  type SealedSubmission,
  verifyInspectionAuthor,
  verifyPreventiveCheckIn,
  persistWorkflowInspection,
} from "./inspection.service";

import {
  adjustmentReason,
  retainedReadingRecord,
  assertCurrentWorkflow,
  readPendingInspectionWorkflow,
  writePendingInspectionWorkflow,
  removePendingInspectionWorkflow,
} from "./inspectionWorkflowStorage.service";

import {
  validateInspectionWorkflowInput,
  workflowTime,
} from "./inspectionWorkflowValidation.service";

import {
  syncPendingPreventiveTask,
  verifyPendingPreventiveLink,
  syncInspectionCorrectiveTasks,
} from "./task.service";

// Consultar sin volver a ejecutar el procesamiento ni corregir una ficha incompleta.
async function verifyProcessedMileage(workflow: PendingInspectionWorkflow, confirming: boolean) {
  const verify = captureSessionCheck();
  const { inspection, resultadoKilometraje: resultado, acreditacion } = workflow;
  const saved = acreditacion?.kilometraje;
  const invalid = () => new Error("No se pudo acreditar el kilometraje de la inspección.");
  // Sin constancia de la lectura conservada no podemos atribuir al intento
  // anterior el odómetro que encontremos hoy en la ficha.
  if (resultado === "historico_conservado" && !confirming && !saved) throw invalid();
  if (!resultado || !["actualizado", "ya_registrado", "historico_conservado"].includes(resultado)) throw invalid();
  verify();
  const raw = await AsyncStorage.getItem("vehicles");
  verify();
  const rows: Vehicle[] = JSON.parse(raw ?? "null");
  if (!Array.isArray(rows)) throw invalid();
  const vehicle = rows[uniquePreventiveIndex(rows, inspection.vehicleId)];
  if (!vehicle) throw new Error("Vehículo ausente o duplicado al acreditar el kilometraje.");
  const current = {
    resultado, lectura: vehicle.kilometraje, fecha: vehicle.fechaActualizacionKilometraje ?? "",
    trabajadorId: vehicle.kilometrajeActualizadoPorId ?? "",
    trabajadorNombre: vehicle.kilometrajeActualizadoPorNombre ?? "",
    inspeccionId: vehicle.ultimaInspeccionKilometrajeId,
  };
  const original = saved ?? {
    resultado, lectura: current.lectura, fecha: current.fecha,
    ...(resultado === "historico_conservado" && current.inspeccionId
      ? { inspeccionOrigenId: current.inspeccionId } : {}),
  };
  const reference = workflowTime(workflow);
  function validReading(row: typeof original) {
    return Number.isSafeInteger(row.lectura) && row.lectura >= 0 &&
      typeof row.fecha === "string" && isStoredInstant(row.fecha) &&
      Number.isFinite(Date.parse(row.fecha));
  }
  const later = (row: typeof original) =>
    Date.parse(row.fecha) > Date.parse(inspection.fecha) && row.lectura >= inspection.kilometrajeActual!;
  if (!validReading(original) || !validReading(current) || original.resultado !== resultado ||
      !current.trabajadorId.trim() || !current.trabajadorNombre.trim()) throw invalid();
  if (resultado === "historico_conservado") {
    if (!later(original)) throw invalid();
    const origin = original.inspeccionOrigenId;
    if (origin !== undefined &&
        (typeof origin !== "string" || !origin.trim() || origin !== origin.trim() ||
         origin === inspection.id ||
         (origin === current.inspeccionId) !== (original.fecha === current.fecha))) throw invalid();
  } else if (original.inspeccionOrigenId !== undefined || original.lectura !== inspection.kilometrajeActual ||
      original.fecha !== inspection.fecha) {
    throw invalid();
  }
  if (current.inspeccionId === inspection.id) {
    if (current.lectura !== inspection.kilometrajeActual || current.fecha !== inspection.fecha ||
        current.trabajadorId !== inspection.trabajadorId || current.trabajadorNombre !== inspection.trabajadorNombre ||
        resultado === "historico_conservado") throw invalid();
  } else if (!later(current) || current.lectura < original.lectura ||
      Date.parse(current.fecha) < Date.parse(original.fecha) ||
      (Date.parse(current.fecha) === Date.parse(original.fecha) && current.lectura !== original.lectura)) throw invalid();
  // Un retroceso no invalida una operación confirmada. Nunca ampliar el
  // horizonte de una lectura nueva ni usar la hora del marcador como prueba.
  const future = Date.parse(original.fecha) > reference || Date.parse(current.fecha) > reference;
  if (future && !saved) throw invalid();
  // La inspección del propio marcador ya se cotejó en verifyPreventiveCheckIn.
  // Toda otra referencia se comprueba incluso con el reloj en hora.
  if (current.inspeccionId !== inspection.id) {
    if (!current.inspeccionId) throw invalid();
    const rawInspections = await AsyncStorage.getItem("inspections");
    verify();
    const records: Inspection[] = JSON.parse(rawInspections ?? "null");
    if (!Array.isArray(records)) throw invalid();
    const corroborate = (id: string | undefined, reading: typeof original) => {
      const source = id && records[uniquePreventiveIndex(records, id)];
      if (!source || source.origen !== "check-in" || isLegacyInspection(source) ||
          source.vehicleId !== inspection.vehicleId || source.fecha !== reading.fecha ||
          source.kilometrajeActual !== reading.lectura || !source.trabajadorId?.trim() ||
          !source.trabajadorNombre?.trim() ||
          (source.identidadVehicular !== undefined && !validStoredIdentity(source)) ||
          (source.evidenciaDocumental !== undefined && !validDocumentLink(source))) {
        throw invalid();
      }
      assertChecklistContract(source);
      assertUniqueSeal(records, source);
      return source;
    };
    const source = corroborate(current.inspeccionId, current);
    if (source.trabajadorId !== current.trabajadorId || source.trabajadorNombre !== current.trabajadorNombre) {
      throw invalid();
    }
    if (resultado === "historico_conservado") {
      const same = current.fecha === original.fecha && current.lectura === original.lectura;
      // Los marcadores antiguos sin referencia solo permiten cotejo directo.
      const id = original.inspeccionOrigenId ?? (same ? current.inspeccionId : undefined);
      corroborate(id, original);
    }
  }
  return original;
}

// Solo lectura. Las asignaciones y cierres posteriores pueden cambiar la tarea,
// pero no la detección original ni el objetivo del ciclo ya confirmado.
async function verifyWorkflowTasks(workflow: PendingInspectionWorkflow) {
  const verify = captureSessionCheck();
  const { inspection, tareaPreventivaId, resumenCorrectivo } = workflow;
  const invalid = () => new Error("No se pudieron acreditar las tareas de la inspección.");
  const user = getCurrentUser();
  if (!user?.activo || (user.rol !== "administrador" &&
      (user.rol !== "trabajador" || user.id !== inspection.trabajadorId))) throw invalid();
  verify();
  const raw = await AsyncStorage.getItem("tasks");
  verify();
  const records: Task[] = JSON.parse(raw ?? "[]");
  if (!Array.isArray(records)) throw invalid();
  let preventiva = null;
  if (tareaPreventivaId !== undefined) {
    const task = records[uniquePreventiveIndex(records, tareaPreventivaId)];
    const objetivo = task?.kilometrajeObjetivo;
    if (!task || task.vehicleId !== inspection.vehicleId || task.origen !== "automatica" ||
        task.categoria !== "mantencion_preventiva" || !objetivo || !Number.isSafeInteger(objetivo) ||
        objetivo < 1 || (task.claveAutomatica !== undefined &&
          task.claveAutomatica !== `mantencion-preventiva-${inspection.vehicleId}-${objetivo}`)) throw invalid();
    preventiva = { id: task.id, objetivo };
  }
  if (workflow.etapa !== "correctiva_sincronizada") return { preventiva };
  if (!resumenCorrectivo) throw invalid();
  const incidents = evaluateCorrectiveIncidents(inspection);
  const { incidencias, creadas, actualizadas, omitidas, taskIds } = resumenCorrectivo;
  if (![creadas, actualizadas, omitidas].every(n => Number.isSafeInteger(n) && n >= 0) ||
      incidencias !== incidents.length || incidencias !== creadas + actualizadas + omitidas ||
      !Array.isArray(taskIds) || taskIds.length !== creadas + actualizadas ||
      new Set(taskIds).size !== taskIds.length) throw invalid();
  const correctivas = incidents.map(incident => {
    const matches = records.filter(task => task.origen === "automatica" &&
      task.categoria === "mantencion_correctiva" && task.vehicleId === inspection.vehicleId &&
      task.checklistItemId === incident.itemId && (task.inspectionId === inspection.id ||
        task.deteccionesCorrectivas?.some(d => d.inspectionId === inspection.id)));
    const task = matches[0];
    if (matches.length !== 1 || uniquePreventiveIndex(records, task.id) < 0) throw invalid();
    const detections = task.deteccionesCorrectivas?.filter(d => d.inspectionId === inspection.id);
    const detection = detections?.[0];
    if (!detection || detections?.length !== 1 || detection.itemId !== incident.itemId ||
        detection.itemNombre !== incident.itemNombre || detection.proyectoId !== incident.proyectoId ||
        detection.fechaDeteccion !== incident.fechaDeteccion ||
        detection.trabajadorId !== incident.trabajadorId || detection.trabajadorNombre !== incident.trabajadorNombre ||
        detection.kilometrajeActual !== incident.kilometrajeActual || detection.descripcion !== incident.descripcion ||
        detection.versionReglas !== incident.versionReglas || detection.prioridad !== incident.prioridad ||
        JSON.stringify(detection.evidencias) !== JSON.stringify(incident.evidencias)) throw invalid();
    return { id: task.id, itemId: incident.itemId };
  });
  for (const task of records) {
    if (task.categoria !== "mantencion_correctiva") continue;
    const linked = task.deteccionesCorrectivas?.filter(d => d.inspectionId === inspection.id) ?? [];
    if (task.inspectionId !== inspection.id && !linked.length) continue;
    if (!correctivas.some(item => item.id === task.id && item.itemId === task.checklistItemId)) throw invalid();
  }
  if (taskIds.some(id => !correctivas.some(item => item.id === id)) ||
      taskIds.filter(id => records.find(t => t.id === id)?.inspectionId === inspection.id).length !== creadas) {
    throw invalid();
  }
  return { preventiva, correctivas, resumen: JSON.stringify(resumenCorrectivo) };
}

// Solo se entregan referencias privadas de un uso después de constatar los efectos.
// Ningún consumidor recibe estas referencias antes de que almacenamiento las consuma.
const advances = new WeakSet<PendingInspectionWorkflow>();
const removals = new WeakSet<PendingInspectionWorkflow>();
export function consumeWorkflowAuthorization(record: PendingInspectionWorkflow, removal: boolean) {
  return (removal ? removals : advances).delete(record);
}

async function verifyEffects(row: PendingInspectionWorkflow, advancing = false) {
  const verify = captureSessionCheck();
  requireWorkflowPermission(row);
  const { etapa, inspection, acreditacion: previous } = row;
  validateInspectionWorkflowInput(inspection, row);
  const invalid = () => new Error("La etapa no coincide con las acreditaciones de la operación.");
  const mileage = etapa !== "pendiente" && etapa !== "inspeccion_guardada";
  const preventive = etapa === "preventiva_sincronizada" || etapa === "correctiva_sincronizada";
  if (mileage !== (row.resultadoKilometraje !== undefined) ||
      (!preventive && row.tareaPreventivaId !== undefined) ||
      (etapa === "correctiva_sincronizada") !== (row.resumenCorrectivo !== undefined)) throw invalid();
  if (etapa !== "pendiente") {
    await verifyPreventiveCheckIn(inspection.id, inspection.vehicleId, inspection);
    verify();
  }
  const proof: NonNullable<PendingInspectionWorkflow["acreditacion"]> = { etapa };
  if (mileage) {
    proof.kilometraje = await verifyProcessedMileage(row, advancing && etapa === "kilometraje_procesado");
    verify();
  }
  if (preventive) {
    // Solo una ejecución observada puede acreditar el resultado sin tarea.
    if (row.tareaPreventivaId === undefined && previous?.preventiva !== null &&
        !(advancing && etapa === "preventiva_sincronizada")) throw invalid();
    Object.assign(proof, await verifyWorkflowTasks(row));
    verify();
    if (advancing && etapa === "correctiva_sincronizada" && previous &&
        JSON.stringify(previous.preventiva) !== JSON.stringify(proof.preventiva)) throw invalid();
  }
  if (!advancing && previous && JSON.stringify(previous) !== JSON.stringify(proof)) throw invalid();
  return proof;
}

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

// Entrada exclusiva de servicios. El flujo visible sigue usando prepareInspectionWorkflow.
export async function prepareSealedInspectionWorkflow(
  seal: StoredChecklist, details: SealedSubmission, answers?: ToleranceInput
) {
  const verify = captureSessionCheck();
  const input = { ...details };
  const controls = answers && { ...answers };
  return runExclusive(async () => {
    verify();
    const marker = await persistSealedWorkflow(seal, input, controls);
    verify();
    return marker;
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

// Se registra la hora observada, incluso si el reloj volvió atrás. Solo los
// objetos privados del coordinador pueden modificar esta fecha o el historial.
function timestamp(previous: PendingInspectionWorkflow, next: PendingInspectionWorkflow) {
  const { rol } = requireWorkflowPermission(previous);
  if (rol !== "administrador" && rol !== "trabajador") throw new Error("Sesión no autorizada.");
  const horaLocal = new Date(Date.now()).toISOString();
  const anterior = previous.fechaActualizacion;
  const motivo = adjustmentReason(anterior, horaLocal, previous.fechaInicio);
  next.fechaActualizacion = horaLocal;
  if (motivo && !(motivo === "anterior_al_inicio" && previous.ajustesReloj?.length)) {
    next.ajustesReloj = [...(previous.ajustesReloj ?? []), {
      intento: next.intentos, etapa: next.etapa, anterior, horaLocal, motivo, rol,
    }];
  }
  if (next.versionAcreditacion === 2) next.cantidadAjustes = next.ajustesReloj?.length ?? 0;
  advances.add(next);
}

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
  await verifyEffects(pending);
  verifySession();
  timestamp(pending, workflow);
  let recordInterruption = await writePendingInspectionWorkflow(workflow, verifySession, pending);

  // Guardar cada avance antes de continuar.
  async function saveCheckpoint(
    changes: Partial<PendingInspectionWorkflow>
  ) {
    const updated: PendingInspectionWorkflow = {
      ...workflow,
      ...changes,
    };

    updated.acreditacion = await verifyEffects(updated, true);
    verifySession();
    if (updated.etapa === "kilometraje_procesado" && updated.resultadoKilometraje === "historico_conservado") {
      updated.versionAcreditacion = 2;
      updated.registroLecturaConservada = retainedReadingRecord(updated);
    }
    timestamp(workflow, updated);
    recordInterruption = await writePendingInspectionWorkflow(updated, verifySession, workflow);

    workflow = updated;
    verifySession();
  }

  try {
    // ==========================================
    // ETAPA 1: PERSISTIR INSPECCIÓN
    // ==========================================

    verifySession();

    const { inspection } = workflow;
    if (workflow.etapa === "pendiente") {
      await assertCurrentWorkflow(workflow);
      verifySession();
      await persistWorkflowInspection(inspection, workflow);
      verifySession();
      await saveCheckpoint({ etapa: "inspeccion_guardada" });
    }

    if (workflow.etapa === "inspeccion_guardada") {
      await assertCurrentWorkflow(workflow);
      verifySession();
      const mileage = await processInspectionMileage(inspection.id, workflow);
      verifySession();
      await saveCheckpoint({ etapa: "kilometraje_procesado", resultadoKilometraje: mileage.resultado });
    }

    if (workflow.etapa === "kilometraje_procesado") {
      const task = await syncPendingPreventiveTask(inspection.vehicleId, inspection.id, workflow);
      verifySession();
      await saveCheckpoint({ etapa: "preventiva_sincronizada", tareaPreventivaId: task?.id });
    }

    if (workflow.etapa === "preventiva_sincronizada") {
      await assertCurrentWorkflow(workflow);
      verifySession();
      const { incidencias, creadas, actualizadas, omitidas, taskIds } =
        await syncInspectionCorrectiveTasks(inspection.id, workflow);
      verifySession();
      await saveCheckpoint({
        etapa: "correctiva_sincronizada",
        resumenCorrectivo: { incidencias, creadas, actualizadas, omitidas, taskIds },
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
  await verifyEffects(workflow);
  checkSession();
  removals.add(workflow);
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
