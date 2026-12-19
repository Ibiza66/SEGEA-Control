import AsyncStorage from "@react-native-async-storage/async-storage";

import { inspections } from "../data/inspections";
import { Inspection } from "../types/Inspection";
import { VehicleInspection } from "../types/VehicleInspections";
import {
  loadVehicleInspections,
  getVehicleInspections,
} from "./vehicleInspection.service";

const STORAGE_KEY = "inspections";
const MIGRATION_KEY = "inspections_migration_v1";
const BACKUP_KEY = "vehicleInspections_backup_v1";

// Guardar inspecciones
async function saveInspections() {
  await AsyncStorage.setItem(
    STORAGE_KEY,
    JSON.stringify(inspections)
  );
}

// Convertir una inspección antigua al modelo nuevo
function convertLegacyInspection(
  legacy: VehicleInspection
): Inspection {
  return {
    id: `LEGACY-${legacy.id}`,
    vehicleId: legacy.vehicleId,

    inspector: legacy.inspector,
    fecha: legacy.fecha,
    estado: legacy.estado,

    observaciones: legacy.observaciones ?? "",
    fotos: legacy.fotos ?? [],

    checklist: (legacy.checklist ?? []).map((item) => ({
      item: item.descripcion,
      cumple: null,
      observacion: "",
      realizadoOriginal: item.realizado,
    })),

    origen: "legacy",
    legacyId: legacy.id,
  };
}

// Migrar inspecciones antiguas
async function migrateLegacyInspections() {
  const migrated = await AsyncStorage.getItem(
    MIGRATION_KEY
  );

  if (migrated === "true") {
    return;
  }

  await loadVehicleInspections();

  const legacyInspections = getVehicleInspections();

  // Crear respaldo antes de migrar
  const existingBackup = await AsyncStorage.getItem(
    BACKUP_KEY
  );

  if (existingBackup === null) {
    await AsyncStorage.setItem(
      BACKUP_KEY,
      JSON.stringify(legacyInspections)
    );
  }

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

  await saveInspections();

  await AsyncStorage.setItem(
    MIGRATION_KEY,
    "true"
  );
}

// Cargar inspecciones
export async function loadInspections() {
  const data = await AsyncStorage.getItem(STORAGE_KEY);

  if (data) {
    inspections.length = 0;
    inspections.push(...JSON.parse(data));
  } else {
    await saveInspections();
  }

  await migrateLegacyInspections();
}

// Obtener todas las inspecciones
export function getInspections() {
  return inspections;
}

// Buscar inspección por ID
export function getInspectionById(id: string) {
  return inspections.find(
    (inspection) => inspection.id === id
  );
}

// Obtener inspecciones de un vehículo
export function getInspectionsByVehicleId(
  vehicleId: string
) {
  return inspections.filter(
    (inspection) =>
      String(inspection.vehicleId) === String(vehicleId)
  );
}

// Obtener inspecciones de un trabajador
export function getInspectionsByWorkerId(
  trabajadorId: string
) {
  return inspections.filter(
    (inspection) =>
      inspection.trabajadorId === trabajadorId
  );
}

// Obtener inspecciones pendientes
export function getPendingInspections() {
  return inspections.filter(
    (inspection) =>
      inspection.estado === "Pendiente"
  );
}

// Agregar inspección
export async function addInspection(
  inspection: Inspection
) {
  inspections.push(inspection);
  await saveInspections();
}

// Actualizar inspección
export async function updateInspection(
  inspection: Inspection
) {
  const index = inspections.findIndex(
    (i) => i.id === inspection.id
  );

  if (index !== -1) {
    inspections[index] = inspection;
    await saveInspections();
  }
}

// Eliminar inspección
export async function deleteInspection(id: string) {
  const index = inspections.findIndex(
    (i) => i.id === id
  );

  if (index !== -1) {
    inspections.splice(index, 1);
    await saveInspections();
  }
}