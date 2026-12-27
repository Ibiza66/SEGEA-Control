
import AsyncStorage from "@react-native-async-storage/async-storage";

import type { Maintenance, MaintenanceDocument } from "../types/Maintenance";
import { captureSessionCheck, getCurrentUser } from "./auth.service";
import { validateDocuments } from "./maintenanceDocument.service";
import { uniquePreventiveIndex } from "./preventiveMaintenance.service";

function admin() {
  const user = getCurrentUser();
  if (!user?.activo || user.rol !== "administrador") throw new Error("Sin permiso para consultar mantenciones.");
  return user;
}

function copy(record: Maintenance): Maintenance {
  return JSON.parse(JSON.stringify(record));
}

function unique(id: string, field: "id" | "taskId") {
  admin();
  const refs = maintenances.map(m => ({ id: m[field] }));
  const index = uniquePreventiveIndex(refs, id);
  if (index >= 0) return copy(maintenances[index]);
  if (refs.some(r => String(r.id).trim() === id)) throw new Error("Referencia de mantención ambigua.");
}

const STORAGE_KEY = "maintenances";
export const PENDING_MAINTENANCE_KEY = "pending_maintenance_workflow_v1";

export function sameRecord(a: Maintenance, b: Maintenance) {
  const normalize = (m: Maintenance) => JSON.stringify({
    ...m, taller: m.taller.trim(), trabajosRealizados: m.trabajosRealizados.trim(),
    observaciones: m.observaciones?.trim(),
    fallaDetectada: m.tipo === "correctiva" ? m.fallaDetectada?.trim() : undefined,
  });
  return normalize(a) === normalize(b);
}

// Verificación independiente en cada cola antes de escribir.
export async function assertPendingRecord(record: Maintenance) {
  const verify = captureSessionCheck();
  const user = admin();
  const raw = await AsyncStorage.getItem(PENDING_MAINTENANCE_KEY);
  verify();
  const pending = raw && JSON.parse(raw);
  if (!pending?.maintenance || record.registradoPorId !== user.id ||
      !sameRecord(pending.maintenance, record)) throw new Error("Registro pendiente incompatible.");
  validateDocuments(record);
}

const maintenances: Maintenance[] = [];

// Evita operaciones simultáneas sobre el almacenamiento.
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
// ALMACENAMIENTO
// ==========================================

async function restoreMaintenances() {
  const data = await AsyncStorage.getItem(STORAGE_KEY);

  if (data === null) {
    maintenances.length = 0;
    return;
  }

  const saved: Maintenance[] = JSON.parse(data);

  if (!Array.isArray(saved)) {
    throw new Error(
      "Almacenamiento de mantenciones inválido."
    );
  }

  maintenances.length = 0;
  maintenances.push(...saved);
}

export async function loadMaintenances() {
  return runExclusive(restoreMaintenances);
}

// ==========================================
// CONSULTAS
// ==========================================

export function getMaintenances(): Maintenance[] {
  admin();
  return maintenances.map(copy).sort((a, b) => {
    const dateDifference =
      Date.parse(b.fechaMantencion) -
      Date.parse(a.fechaMantencion);

    if (dateDifference !== 0) {
      return dateDifference;
    }

    return (
      Date.parse(b.fechaRegistro) -
      Date.parse(a.fechaRegistro)
    );
  });
}

export function getMaintenanceById(
  id: string
): Maintenance | undefined {
  return unique(id, "id");
}

export function getMaintenancesByVehicleId(
  vehicleId: string
): Maintenance[] {
  return getMaintenances().filter(
    maintenance =>
      maintenance.vehicleId === vehicleId
  );
}

export function getMaintenanceByTaskId(
  taskId: string
): Maintenance | undefined {
  return unique(taskId, "taskId");
}

export function getLastMaintenanceByVehicleId(
  vehicleId: string
): Maintenance | undefined {
  return getMaintenancesByVehicleId(vehicleId)[0];
}

// ==========================================
// VALIDACIONES
// ==========================================

export function validateMaintenance(
  maintenance: Maintenance
) {
  if (typeof maintenance.id !== "string" || !maintenance.id.trim() || maintenance.id !== maintenance.id.trim()) {
    throw new Error(
      "El identificador de la mantención es obligatorio."
    );
  }

  if (!maintenance.vehicleId?.trim()) {
    throw new Error(
      "Debes identificar el vehículo."
    );
  }

  if (
    maintenance.tipo !== "preventiva" &&
    maintenance.tipo !== "correctiva"
  ) {
    throw new Error(
      "El tipo de mantención no es válido."
    );
  }

  if (!maintenance.taller?.trim()) {
    throw new Error(
      "Debes ingresar el taller o proveedor."
    );
  }

  if (!maintenance.trabajosRealizados?.trim()) {
    throw new Error(
      "Debes describir los trabajos realizados."
    );
  }

  const maintenanceDate = Date.parse(
    maintenance.fechaMantencion
  );

  if (!Number.isFinite(maintenanceDate)) {
    throw new Error(
      "La fecha de mantención no es válida."
    );
  }

  if (maintenanceDate > Date.now()) {
    throw new Error(
      "No puedes registrar una mantención realizada en una fecha futura."
    );
  }

  if (
    !Number.isSafeInteger(
      maintenance.kilometrajeMantencion
    ) ||
    maintenance.kilometrajeMantencion < 0
  ) {
    throw new Error(
      "El kilometraje de mantención no es válido."
    );
  }

  if (maintenance.tipo === "preventiva") {
  const nextKm =
    maintenance.kilometrajeProximaMantencion;

  if (
    typeof nextKm !== "number" ||
    !Number.isSafeInteger(nextKm) ||
    nextKm <= 0
  ) {
    throw new Error(
      "El kilometraje de próxima mantención no es válido."
    );
  }

  if (
    nextKm <= maintenance.kilometrajeMantencion
  ) {
    throw new Error(
      "La próxima mantención debe tener un kilometraje superior al de la mantención realizada."
    );
  }
}

if (maintenance.tipo === "correctiva") {
  if (!maintenance.fallaDetectada?.trim()) {
    throw new Error(
      "Debes describir la falla que originó la mantención correctiva."
    );
  }

  if (
    maintenance.kilometrajeProximaMantencion !== undefined ||
    maintenance.intervaloMantencionKm !== undefined ||
    maintenance.fechaProximaMantencion !== undefined
  ) {
    throw new Error(
      "Una mantención correctiva no debe definir un nuevo ciclo preventivo."
    );
  }
}

  if (
  maintenance.tipo === "preventiva" &&
  maintenance.intervaloMantencionKm !== undefined &&
    (
      !Number.isSafeInteger(
        maintenance.intervaloMantencionKm
      ) ||
      maintenance.intervaloMantencionKm <= 0
    )
  ) {
    throw new Error(
      "El intervalo de mantención no es válido."
    );
  }

  if (
    maintenance.costo !== undefined &&
    (
      !Number.isFinite(maintenance.costo) ||
      maintenance.costo < 0
    )
  ) {
    throw new Error(
      "El costo de mantención no es válido."
    );
  }

  if (
    !maintenance.registradoPorId?.trim() ||
    !maintenance.registradoPorNombre?.trim()
  ) {
    throw new Error(
      "Faltan datos de trazabilidad del registro."
    );
  }

  if (
    !Number.isFinite(
      Date.parse(maintenance.fechaRegistro)
    )
  ) {
    throw new Error(
      "La fecha de registro no es válida."
    );
  }

  if (!Array.isArray(maintenance.documentos)) {
    throw new Error(
      "La documentación de mantención no es válida."
    );
  }

  for (const document of maintenance.documentos) {
    if (
      !document.id?.trim() ||
      !document.nombre?.trim() ||
      !document.uri?.trim()
    ) {
      throw new Error(
        "Existe un documento con información incompleta."
      );
    }
  }
}

// ==========================================
// REGISTRO DE MANTENCIONES
// ==========================================

export async function addMaintenance(
  maintenance: Maintenance, checkPending: () => Promise<void>
): Promise<Maintenance> {
  const verify = captureSessionCheck();
  maintenance = copy(maintenance);
  return runExclusive(async () => {
    verify();
    if (admin().id !== maintenance.registradoPorId) throw new Error("Responsable de registro incorrecto.");
    await restoreMaintenances();
    verify();

    validateMaintenance(maintenance);

    if (getMaintenanceById(maintenance.id)) {
      throw new Error(
        "Ya existe una mantención con este identificador."
      );
    }

    if (
      maintenance.taskId &&
      getMaintenanceByTaskId(maintenance.taskId)
    ) {
      throw new Error(
        "Esta tarea ya tiene una mantención registrada."
      );
    }

    const newMaintenance: Maintenance = {
      ...maintenance,

      taller: maintenance.taller.trim(),
      fallaDetectada:
  maintenance.tipo === "correctiva"
    ? maintenance.fallaDetectada?.trim()
    : undefined,

      trabajosRealizados:
        maintenance.trabajosRealizados.trim(),

      observaciones:
        maintenance.observaciones?.trim(),

      documentos: maintenance.documentos.map(
        document => ({ ...document })
      ),
    };

    await assertPendingRecord(newMaintenance);
    verify();
    await checkPending();
    verify();
    validateDocuments(newMaintenance);
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify([...maintenances, newMaintenance]));
    maintenances.push(newMaintenance);
    return copy(newMaintenance);
  }).then(result => { verify(); return result; });
}

// Solo se amplía la documentación. No se repite el cierre ni se toca el vehículo.
export async function appendCertificate(original: Maintenance, document: MaintenanceDocument) {
  const verify = captureSessionCheck();
  const expected = copy(original);
  const doc = { ...document };
  const user = admin();
  if (doc.tipo !== "certificado" || doc.cargadoPorId !== user.id) throw new Error("Certificado no autorizado.");
  return runExclusive(async () => {
    verify();
    await restoreMaintenances();
    verify();
    const record = getMaintenanceById(expected.id);
    if (!record || !record.taskId || getMaintenanceByTaskId(record.taskId)?.id !== record.id) {
      throw new Error("No se pudo confirmar la intervención.");
    }
    const pending = await AsyncStorage.getItem(PENDING_MAINTENANCE_KEY);
    verify();
    if (pending && JSON.parse(pending).maintenance.id === record.id) throw new Error("Recupera el cierre pendiente antes de adjuntar.");
    const vehicles = JSON.parse(await AsyncStorage.getItem("vehicles") ?? "[]");
    verify();
    if (uniquePreventiveIndex(vehicles, record.vehicleId) < 0) throw new Error("Referencia vehicular ambigua.");
    const raw = await AsyncStorage.getItem("tasks");
    verify();
    const tasks = JSON.parse(raw ?? "[]");
    const task = tasks[uniquePreventiveIndex(tasks, record.taskId)];
    if (task?.estado !== "completada" || task.mantencionId !== record.id || task.vehicleId !== record.vehicleId ||
        task.categoria !== "mantencion_" + record.tipo || task.inspectionId !== record.inspectionId) {
      throw new Error("No se pudo confirmar la tarea de esta intervención.");
    }
    validateDocuments({ ...record, documentos: [doc] });
    if (record.documentos.some(d => JSON.stringify(d) === JSON.stringify(doc))) return record;
    if (JSON.stringify(expected) !== JSON.stringify(record) || record.documentos.some(d => d.id === doc.id || d.uri === doc.uri)) {
      throw new Error("El historial cambió. Vuelve a abrir la mantención.");
    }
    record.documentos.push(doc);
    const index = uniquePreventiveIndex(maintenances, record.id);
    const next = [...maintenances];
    next[index] = record;
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    maintenances[index] = record;
    verify();
    return copy(record);
  });
}
