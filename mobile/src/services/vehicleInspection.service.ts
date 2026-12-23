
import AsyncStorage from "@react-native-async-storage/async-storage";

import { VehicleInspection } from "../types/VehicleInspections";

const STORAGE_KEY = "vehicleInspections";

// Almacenamiento histórico privado.
let vehicleInspections: VehicleInspection[] = [];

// Crear una copia independiente del registro histórico.
function cloneVehicleInspection(
  inspection: VehicleInspection
): VehicleInspection {
  return JSON.parse(JSON.stringify(inspection));
}

// Cargar registros históricos sin modificar el almacenamiento.
export async function loadVehicleInspections() {
  const data = await AsyncStorage.getItem(STORAGE_KEY);

  if (data === null) {
    vehicleInspections = [];
    return;
  }

  const parsed = JSON.parse(data);

  if (!Array.isArray(parsed)) {
    throw new Error(
      "El almacenamiento de inspecciones históricas no es válido."
    );
  }

  vehicleInspections = parsed.map(
    cloneVehicleInspection
  );
}

// Obtener copias independientes de las inspecciones.
export function getVehicleInspections() {
  return vehicleInspections.map(
    cloneVehicleInspection
  );
}

// Obtener una inspección histórica por identificador.
export function getVehicleInspectionById(id: string) {
  const inspection = vehicleInspections.find(
    (item) => item.id === id
  );

  return inspection
    ? cloneVehicleInspection(inspection)
    : undefined;
}

// Obtener las inspecciones históricas de un vehículo.
export function getVehicleInspectionsByVehicleId(
  vehicleId: string
) {
  return vehicleInspections
    .filter(
      (inspection) =>
        inspection.vehicleId === vehicleId
    )
    .map(cloneVehicleInspection);
}

// Operación antigua deshabilitada.
export async function addVehicleInspection(
  _inspection: VehicleInspection
) {
  throw new Error(
    "La creación de inspecciones antiguas está deshabilitada. Utiliza el flujo oficial de check-in."
  );
}

// Operación antigua deshabilitada.
export async function updateVehicleInspection(
  _inspection: VehicleInspection
) {
  throw new Error(
    "No se permite modificar inspecciones históricas mediante el servicio antiguo."
  );
}

// Operación antigua deshabilitada.
export async function deleteVehicleInspection(
  _id: string
) {
  throw new Error(
    "No se permite eliminar inspecciones históricas."
  );
}
