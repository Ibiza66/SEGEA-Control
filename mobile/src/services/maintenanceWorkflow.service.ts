
import AsyncStorage from "@react-native-async-storage/async-storage";

import { Maintenance } from "../types/Maintenance";

import { captureSessionCheck, getCurrentUser } from "./auth.service";

import {
  addMaintenance,
  PENDING_MAINTENANCE_KEY as STORAGE_KEY, sameRecord,
  loadMaintenances,
  getMaintenanceById,
  getMaintenanceByTaskId,
  validateMaintenance,
} from "./maintenance.service";

import {
  getVehicles, loadPreventiveVehicle,
  getVehicleById,
  applyVehicleMaintenance,
} from "./vehicle.service";

import {
  loadTasks, getTasks,
  getTaskById,
  completeMaintenanceTask,
  syncVehicleMaintenanceTask,
} from "./task.service";

import {
  validateDocuments,
} from "./maintenanceDocument.service";

import { uniquePreventiveIndex } from "./preventiveMaintenance.service";


interface PendingMaintenance {
  maintenance: Maintenance;
  fechaInicio: string;
  cicloAnteriorId?: string | null;
}

// Evitar guardados simultáneos.
let operationQueue: Promise<void> = Promise.resolve();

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
// PERMISOS
// ==========================================

function requireAdministrator() {
  const user = getCurrentUser();

  if (!user?.activo || user.rol !== "administrador") {
    throw new Error(
      "Solo un administrador activo puede registrar mantenciones."
    );
  }

  return user;
}

// ==========================================
// OPERACIÓN PENDIENTE
// ==========================================

async function readPendingMaintenance():
  Promise<PendingMaintenance | null> {
  const data = await AsyncStorage.getItem(STORAGE_KEY);

  if (data === null) return null;

  const pending: PendingMaintenance = JSON.parse(data);

  if (!pending?.maintenance?.id || !Number.isFinite(Date.parse(pending.fechaInicio))) {
    throw new Error(
      "El registro de mantención pendiente no es válido."
    );
  }

  return pending;
}

export async function getPendingMaintenance() {
  const verify = captureSessionCheck();
  const user = requireAdministrator();
  const pending = await readPendingMaintenance();
  verify();
  if (pending && pending.maintenance.registradoPorId !== user.id) throw new Error("Existe otro registro pendiente.");

  return pending?.maintenance ?? null;
}

// ==========================================
// CARGAR DATOS ACTUALIZADOS
// ==========================================

async function refreshData(id: string) {
  await Promise.all([
    loadPreventiveVehicle(id),
    loadTasks(false),
    loadMaintenances(),
  ]);
}

// ==========================================
// VALIDACIÓN PREVIA
// ==========================================

function validateWorkflow(maintenance: Maintenance) {
  requireAdministrator();

  validateMaintenance(maintenance);

  const vehicle = getVehicleById(maintenance.vehicleId);

  if (!vehicle || uniquePreventiveIndex(getVehicles(), maintenance.vehicleId) < 0 ||
      vehicle.id !== maintenance.vehicleId) {
    throw new Error("Vehículo no encontrado.");
  }

  if (!maintenance.taskId) {
    throw new Error(
      "La mantención debe estar asociada a una tarea."
    );
  }

  const task = getTaskById(maintenance.taskId);

  if (!task || uniquePreventiveIndex(getTasks(), maintenance.taskId) < 0) {
    throw new Error("Tarea de mantención no encontrada.");
  }

  if (task.vehicleId !== vehicle.id) {
    throw new Error(
      "La tarea no corresponde al vehículo seleccionado."
    );
  }

  const expectedCategory =
    maintenance.tipo === "preventiva"
      ? "mantencion_preventiva"
      : "mantencion_correctiva";

  if (task.categoria !== expectedCategory) {
    throw new Error("El tipo de mantención no coincide con la tarea.");
  }
  if (maintenance.inspectionId !== task.inspectionId) {
    throw new Error("La inspección asociada a la mantención no coincide con la tarea.");
  }

  const existing = getMaintenanceByTaskId(task.id);

  if (existing && existing.id !== maintenance.id) {
    throw new Error(
      "Esta tarea ya tiene otra mantención registrada."
    );
  }

  const existingById = getMaintenanceById(maintenance.id);
  if (existingById && !sameRecord(existingById, maintenance)) {
    throw new Error("El registro guardado no coincide con la intervención.");
  }
  if (task.estado === "completada") {
    if (task.mantencionId !== maintenance.id || existing?.id !== maintenance.id) {
      throw new Error("La tarea ya está completada con otro registro.");
    }
  } else if (task.estado !== "en_proceso" || task.mantencionId) {
    throw new Error("La tarea debe estar en proceso.");
  }

  if (!task.responsableId) {
    throw new Error(
      "La tarea debe tener un responsable asignado."
    );
  }

  if (task.responsableId !== maintenance.responsableId) {
    throw new Error(
      "El responsable cambió. Actualiza el formulario."
    );
  }

  validateDocuments(maintenance);
  if (maintenance.tipo === "preventiva") {
    if ((task.kilometrajeObjetivo !== undefined &&
         task.kilometrajeObjetivo !== maintenance.kilometrajeProximaMantencionAnterior) ||
        (task.claveAutomatica && task.claveAutomatica !==
          `mantencion-preventiva-${vehicle.id}-${task.kilometrajeObjetivo}`)) {
      throw new Error("La tarea pertenece a otro ciclo preventivo.");
    }
    if (vehicle.ultimaMantencionId === maintenance.id &&
        (!existingById || vehicle.kilometrajeUltimaMantencion !== maintenance.kilometrajeMantencion ||
         vehicle.kilometrajeProximaMantencion !== maintenance.kilometrajeProximaMantencion)) {
      throw new Error("El ciclo ya aplicado no coincide con el registro.");
    }
  }

// Validar kilometraje de mantenciones correctivas
// antes de guardar una operación pendiente.
if (maintenance.tipo === "correctiva") {
  if (
    !Number.isSafeInteger(vehicle.kilometraje) ||
    vehicle.kilometraje < 0
  ) {
    throw new Error(
      "El kilometraje actual del vehículo no es válido."
    );
  }

  const maintenanceDate = Date.parse(
    maintenance.fechaMantencion
  );

  const previousMileageDate = Date.parse(
    vehicle.fechaActualizacionKilometraje ?? ""
  );

  if (
    maintenance.kilometrajeMantencion >
      vehicle.kilometraje &&
    Number.isFinite(previousMileageDate)
  ) {
    const previousDay = new Date(
      previousMileageDate
    );

    previousDay.setHours(0, 0, 0, 0);

    const maintenanceDay = new Date(
      maintenanceDate
    );

    maintenanceDay.setHours(0, 0, 0, 0);

    if (
      maintenanceDay.getTime() <
      previousDay.getTime()
    ) {
      throw new Error(
        "El kilometraje informado no coincide con la cronología de los registros."
      );
    }
  }
}

  if (
    maintenance.tipo === "preventiva" &&
    vehicle.ultimaMantencionId !== maintenance.id
  ) {
    if (
      !Number.isSafeInteger(vehicle.kilometraje) ||
      vehicle.kilometraje < 0
    ) {
      throw new Error(
        "El kilometraje actual del vehículo no es válido."
      );
    }

    if (
      vehicle.kilometrajeUltimaMantencion !==
        maintenance.kilometrajeUltimaMantencionAnterior ||
      vehicle.kilometrajeProximaMantencion !==
        maintenance.kilometrajeProximaMantencionAnterior
    ) {
      throw new Error(
        "El ciclo de mantención cambió. Actualiza el formulario."
      );
    }

    if (
      task.origen === "automatica" &&
      task.kilometrajeObjetivo !==
        vehicle.kilometrajeProximaMantencion
    ) {
      throw new Error(
        "La tarea corresponde a otro ciclo de mantención."
      );
    }

    if (
      typeof vehicle.kilometrajeUltimaMantencion === "number" &&
      maintenance.kilometrajeMantencion <
        vehicle.kilometrajeUltimaMantencion
    ) {
      throw new Error(
        "El kilometraje es inferior al de la última mantención."
      );
    }

    const maintenanceDate = Date.parse(
      maintenance.fechaMantencion
    );

    const previousDate = Date.parse(
      vehicle.fechaUltimaMantencion ?? ""
    );

    if (
      Number.isFinite(previousDate) &&
      maintenanceDate < previousDate
    ) {
      throw new Error(
        "Existe una mantención con una fecha posterior."
      );
    }

    const previousMileageDate = Date.parse(
      vehicle.fechaActualizacionKilometraje ?? ""
    );

    if (
      maintenance.kilometrajeMantencion >
        vehicle.kilometraje &&
      Number.isFinite(previousMileageDate) &&
      maintenanceDate < previousMileageDate
    ) {
      throw new Error(
        "El kilometraje no coincide con la cronología de los registros."
      );
    }

    if (maintenance.fechaProximaMantencion) {
      const nextDate = Date.parse(
        maintenance.fechaProximaMantencion
      );

      if (
        !Number.isFinite(nextDate) ||
        nextDate <= maintenanceDate
      ) {
        throw new Error(
          "La fecha de próxima mantención no es válida."
        );
      }
    }
  }
}

// ==========================================
// EJECUTAR OPERACIÓN
// ==========================================

async function executeWorkflow(pending: PendingMaintenance, verify: () => void) {
  const m = pending.maintenance;
  const baseline = JSON.stringify(pending);
  async function checkPending() {
    verify();
    const vehicles = JSON.parse(await AsyncStorage.getItem("vehicles") ?? "[]");
    verify();
    const vehicle = vehicles[uniquePreventiveIndex(vehicles, m.vehicleId)];
    if (!vehicle) throw new Error("Referencia vehicular ausente o ambigua.");
    if (m.tipo === "preventiva") {
      const applied = vehicle.ultimaMantencionId === m.id;
      if (vehicle.kilometrajeUltimaMantencion !== (applied ? m.kilometrajeMantencion : m.kilometrajeUltimaMantencionAnterior) ||
          vehicle.kilometrajeProximaMantencion !== (applied ? m.kilometrajeProximaMantencion : m.kilometrajeProximaMantencionAnterior) ||
          (!applied && pending.cicloAnteriorId !== undefined && pending.cicloAnteriorId !== (vehicle.ultimaMantencionId ?? null))) {
        throw new Error("El ciclo preventivo cambió durante el cierre.");
      }
    }
    const current = await readPendingMaintenance();
    verify();
    if (JSON.stringify(current) !== baseline || requireAdministrator().id !== m.registradoPorId) {
      throw new Error("Cambió la operación de mantención pendiente.");
    }
    validateDocuments(m);
  }

  await checkPending();
  await refreshData(m.vehicleId);
  verify();
  validateWorkflow(m);
  const existing = getMaintenanceById(m.id);
  const saved = existing ?? await addMaintenance(m, checkPending);
  verify();

  // La tarea se guarda antes de avanzar el ciclo. Si falla el vehículo,
  // el marcador permite reanudar sin volver a agregar el cierre al historial.
  await checkPending();
  verify();
  await completeMaintenanceTask(saved, checkPending);
  verify();

  async function checkClosure() {
    verify();
    const tasks = JSON.parse(await AsyncStorage.getItem("tasks") ?? "[]");
    verify();
    const task = tasks[uniquePreventiveIndex(tasks, m.taskId!)];
    if (task?.estado !== "completada" || task.mantencionId !== m.id ||
        task.vehicleId !== m.vehicleId || task.categoria !== "mantencion_" + m.tipo ||
        task.responsableId !== m.responsableId || task.inspectionId !== m.inspectionId ||
        (m.tipo === "preventiva" && task.kilometrajeObjetivo !== undefined &&
         task.kilometrajeObjetivo !== m.kilometrajeProximaMantencionAnterior)) {
      throw new Error("No se pudo verificar la tarea cerrada.");
    }
    await loadMaintenances();
    verify();
    const record = getMaintenanceById(m.id);
    if (!record || !sameRecord(record, saved) || getMaintenanceByTaskId(m.taskId!)?.id !== m.id) {
      throw new Error("No se pudo verificar la intervención.");
    }
    await checkPending();
    verify();
  }

  await applyVehicleMaintenance(saved, checkClosure);
  verify();
  await checkClosure();
  verify();
  // Solo reevaluar el nuevo objetivo preventivo. Una correctiva no cambia el ciclo.
  if (m.tipo === "preventiva") {
    await syncVehicleMaintenanceTask(m.vehicleId);
    verify();
    await checkClosure();
    verify();
  }
  await AsyncStorage.removeItem(STORAGE_KEY);
  verify();
  return saved;
}

export async function registerMaintenance(input: Maintenance): Promise<Maintenance> {
  const verify = captureSessionCheck();
  const user = requireAdministrator();
  const m: Maintenance = JSON.parse(JSON.stringify(input));
  if (m.registradoPorId !== user.id) throw new Error("El registro no corresponde a la sesión.");
  m.registradoPorNombre = `${user.nombre} ${user.apellido}`.trim();
  return runExclusive(async () => {
    verify();
    const pending = await readPendingMaintenance();
    verify();
    if (pending) {
      if (!sameRecord(pending.maintenance, m)) throw new Error("Recupera primero la mantención pendiente.");
      return executeWorkflow(pending, verify);
    }
    validateMaintenance(m);
    await refreshData(m.vehicleId);
    verify();
    validateWorkflow(m);
    const task = getTaskById(m.taskId!);
    const existing = getMaintenanceById(m.id);
    const vehicle = getVehicleById(m.vehicleId);
    if (existing) {
      if (task?.estado === "completada" && task.mantencionId === m.id && vehicle &&
          vehicle.kilometraje >= m.kilometrajeMantencion &&
          (m.tipo === "correctiva" || vehicle.ultimaMantencionId === m.id)) return existing;
      throw new Error("La intervención ya existe sin un cierre confirmado.");
    }
    if (vehicle?.ultimaMantencionId === m.id) throw new Error("Identificador de intervención ya utilizado.");
    if (m.documentos.some(doc => doc.cargadoPorId !== user.id)) throw new Error("Adjunto de otra sesión.");
    if (task?.responsableNombre && m.responsableNombre !== task.responsableNombre) {
      throw new Error("Cambió el responsable. Actualiza el formulario.");
    }
    if (!vehicle || m.patente !== vehicle.patente || m.marca !== vehicle.marca || m.modelo !== vehicle.modelo) {
      throw new Error("La ficha cambió. Actualiza el formulario.");
    }
    const next = {
      maintenance: m, fechaInicio: new Date().toISOString(),
      ...(m.tipo === "preventiva" && { cicloAnteriorId: vehicle.ultimaMantencionId ?? null }),
    };
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    verify();
    return executeWorkflow(next, verify);
  });
}

export async function recoverPendingMaintenance(): Promise<Maintenance | null> {
  const verify = captureSessionCheck();
  requireAdministrator();
  return runExclusive(async () => {
    verify();
    const pending = await readPendingMaintenance();
    verify();
    return pending ? executeWorkflow(pending, verify) : null;
  });
}
