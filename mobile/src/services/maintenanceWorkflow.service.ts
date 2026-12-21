
import AsyncStorage from "@react-native-async-storage/async-storage";

import { Maintenance } from "../types/Maintenance";

import { getCurrentUser } from "./auth.service";

import {
  addMaintenance,
  loadMaintenances,
  getMaintenanceById,
  getMaintenanceByTaskId,
  validateMaintenance,
} from "./maintenance.service";

import {
  loadVehicles,
  getVehicleById,
  applyVehicleMaintenance,
} from "./vehicle.service";

import {
  loadTasks,
  getTaskById,
  completeMaintenanceTask,
  syncVehicleMaintenanceTask,
} from "./task.service";

import {
  maintenanceDocumentExists,
} from "./maintenanceDocument.service";

const STORAGE_KEY = "pending_maintenance_workflow_v1";

interface PendingMaintenance {
  maintenance: Maintenance;
  fechaInicio: string;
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

  if (!pending?.maintenance?.id) {
    throw new Error(
      "El registro de mantención pendiente no es válido."
    );
  }

  return pending;
}

export async function getPendingMaintenance() {
  const pending = await readPendingMaintenance();

  return pending?.maintenance ?? null;
}

// ==========================================
// CARGAR DATOS ACTUALIZADOS
// ==========================================

async function refreshData() {
  await Promise.all([
    loadVehicles(),
    loadTasks(),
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

  if (!vehicle) {
    throw new Error("Vehículo no encontrado.");
  }

  if (!maintenance.taskId) {
    throw new Error(
      "La mantención debe estar asociada a una tarea."
    );
  }

  const task = getTaskById(maintenance.taskId);

  if (!task) {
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
  throw new Error(
    "El tipo de mantención no coincide con la tarea."
  );
}

if (maintenance.inspectionId !== task.inspectionId) {
  throw new Error(
    "La inspección asociada a la mantención no coincide con la tarea."
  );
}

  const existing = getMaintenanceByTaskId(task.id);

  if (existing && existing.id !== maintenance.id) {
    throw new Error(
      "Esta tarea ya tiene otra mantención registrada."
    );
  }

  const existingById = getMaintenanceById(maintenance.id);

  if (
    existingById &&
    (
      existingById.taskId !== maintenance.taskId ||
existingById.vehicleId !== maintenance.vehicleId ||
existingById.inspectionId !== maintenance.inspectionId ||
existingById.tipo !== maintenance.tipo
    )
  ) {
    throw new Error(
      "El identificador de mantención ya está ocupado."
    );
  }

  // Permitir reintentos de una operación ya completada.
  if (task.estado === "completada") {
    if (
      task.mantencionId === maintenance.id &&
      existing?.id === maintenance.id
    ) {
      return;
    }

    throw new Error("La tarea ya está completada.");
  }

  if (task.estado !== "en_proceso") {
    throw new Error(
      "La tarea debe estar en proceso."
    );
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

  for (const document of maintenance.documentos) {
    if (!maintenanceDocumentExists(document)) {
      throw new Error(
        `No se encuentra el documento: ${document.nombre}`
      );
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

async function executeWorkflow(
  pending: PendingMaintenance
): Promise<Maintenance> {
  requireAdministrator();

  await refreshData();

  const maintenance = pending.maintenance;

  validateWorkflow(maintenance);

  const taskId = maintenance.taskId;

  if (!taskId) {
    throw new Error("Falta la tarea de mantención.");
  }

  // 1. Guardar la mantención si todavía no existe.
  let savedMaintenance = getMaintenanceById(
    maintenance.id
  );

  if (savedMaintenance) {
    if (
      savedMaintenance.taskId !== taskId ||
      savedMaintenance.vehicleId !== maintenance.vehicleId
    ) {
      throw new Error(
        "El identificador de mantención ya está ocupado."
      );
    }
  } else {
    savedMaintenance = await addMaintenance(maintenance);
  }

  // 2. Actualizar el ciclo del vehículo.
  const task = getTaskById(taskId);

  if (
    task?.estado !== "completada" ||
    task.mantencionId !== savedMaintenance.id
  ) {
    await applyVehicleMaintenance(savedMaintenance);
  }

  // 3. Completar la tarea.
  await completeMaintenanceTask(
    taskId,
    savedMaintenance.id
  );

 // 4. Reevaluar las tareas preventivas después
// de cualquier mantención del vehículo.
const updatedVehicle = getVehicleById(
  savedMaintenance.vehicleId
);

if (!updatedVehicle) {
  throw new Error(
    "No se encontró el vehículo actualizado."
  );
}

await syncVehicleMaintenanceTask(updatedVehicle);

  // 5. Eliminar el marcador únicamente al finalizar.
  await AsyncStorage.removeItem(STORAGE_KEY);

  return savedMaintenance;
}

// ==========================================
// REGISTRAR MANTENCIÓN
// ==========================================

export async function registerMaintenance(
  maintenance: Maintenance
): Promise<Maintenance> {
  return runExclusive(async () => {
    const user = requireAdministrator();

    const pending = await readPendingMaintenance();

    if (pending) {
      if (
        pending.maintenance.id !== maintenance.id
      ) {
        throw new Error(
          "Existe una mantención pendiente de finalizar. Debes recuperarla antes de registrar otra."
        );
      }

      return executeWorkflow(pending);
    }

    await refreshData();

    if (maintenance.registradoPorId !== user.id) {
      throw new Error(
        "El usuario del registro no coincide con la sesión actual."
      );
    }

    validateWorkflow(maintenance);

    const newPending: PendingMaintenance = {
      maintenance: JSON.parse(
        JSON.stringify(maintenance)
      ),
      fechaInicio: new Date().toISOString(),
    };

    // Guardar antes de modificar los otros servicios.
    await AsyncStorage.setItem(
      STORAGE_KEY,
      JSON.stringify(newPending)
    );

    return executeWorkflow(newPending);
  });
}

// ==========================================
// RECUPERAR OPERACIÓN INTERRUMPIDA
// ==========================================

export async function recoverPendingMaintenance():
  Promise<Maintenance | null> {
  return runExclusive(async () => {
    requireAdministrator();

    const pending = await readPendingMaintenance();

    if (!pending) return null;

    return executeWorkflow(pending);
  });
}
