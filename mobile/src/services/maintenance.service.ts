
import AsyncStorage from "@react-native-async-storage/async-storage";

import { Maintenance } from "../types/Maintenance";

const STORAGE_KEY = "maintenances";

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

async function saveMaintenances() {
  await AsyncStorage.setItem(
    STORAGE_KEY,
    JSON.stringify(maintenances)
  );
}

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
  return [...maintenances].sort((a, b) => {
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
  return maintenances.find(
    maintenance => maintenance.id === id
  );
}

export function getMaintenancesByVehicleId(
  vehicleId: string
): Maintenance[] {
  return getMaintenances().filter(
    maintenance =>
      String(maintenance.vehicleId) === String(vehicleId)
  );
}

export function getMaintenanceByTaskId(
  taskId: string
): Maintenance | undefined {
  return maintenances.find(
    maintenance => maintenance.taskId === taskId
  );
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
  if (!maintenance.id?.trim()) {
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
  maintenance: Maintenance
): Promise<Maintenance> {
  return runExclusive(async () => {
    await restoreMaintenances();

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

    maintenances.push(newMaintenance);

    try {
      await saveMaintenances();

      return newMaintenance;
    } catch (error) {
      const index = maintenances.findIndex(
        item => item.id === newMaintenance.id
      );

      if (index !== -1) {
        maintenances.splice(index, 1);
      }

      throw error;
    }
  });
}
