
import AsyncStorage from "@react-native-async-storage/async-storage";

import { inspections } from "../data/inspections";

import {
  Inspection,
  ChecklistResult,
  InspectionResult,
  InspectionReviewStatus,
} from "../types/Inspection";

import { VehicleInspection } from "../types/VehicleInspections";

import {
  loadVehicleInspections,
  getVehicleInspections,
} from "./vehicleInspection.service";

const STORAGE_KEY = "inspections";
const MIGRATION_KEY = "inspections_migration_v1";
const BACKUP_KEY = "vehicleInspections_backup_v1";

const RULES_VERSION = "1.0-provisional";

interface EvaluationResult {
  resultado: InspectionResult;
  motivos: string[];
}

// Guardar inspecciones
async function saveInspections() {
  await AsyncStorage.setItem(
    STORAGE_KEY,
    JSON.stringify(inspections)
  );
}

// Evaluar automáticamente un checklist
export function evaluateChecklist(
  checklist: ChecklistResult[]
): EvaluationResult {
  const motivosRechazo: string[] = [];
  const motivosObservacion: string[] = [];
  const motivosEvaluacion: string[] = [];

  if (!checklist || checklist.length === 0) {
    return {
      resultado: "Por evaluar",
      motivos: ["El checklist no contiene respuestas."],
    };
  }

  for (const item of checklist) {
    const condicion = item.condicion;
    const criticidad = item.criticidad ?? "Por definir";

    if (!condicion) {
      motivosEvaluacion.push(
        `${item.item}: condición no registrada.`
      );
      continue;
    }

    if (condicion === "No aplica") {
      if (!item.motivoNoAplica?.trim()) {
        motivosEvaluacion.push(
          `${item.item}: falta justificar por qué no aplica.`
        );
      } else {
        motivosEvaluacion.push(
          `${item.item}: aplicabilidad pendiente de validar.`
        );
      }

      continue;
    }

    if (condicion === "Bueno") {
      continue;
    }

    if (!item.observacion?.trim()) {
      motivosEvaluacion.push(
        `${item.item}: falta registrar una observación.`
      );
    }

    if (condicion === "Malo") {
      if (criticidad === "Critico") {
        motivosRechazo.push(
          `${item.item}: falla crítica detectada.`
        );
      } else {
        motivosEvaluacion.push(
          `${item.item}: falla que requiere evaluación.`
        );
      }

      continue;
    }

    if (condicion === "Con observaciones") {
      if (criticidad === "No critico") {
        motivosObservacion.push(
          `${item.item}: ${item.observacion}`
        );
      } else {
        motivosEvaluacion.push(
          `${item.item}: observación que requiere evaluación.`
        );
      }
    }
  }

  // Las fallas críticas tienen prioridad
  if (motivosRechazo.length > 0) {
    return {
      resultado: "Rechazada",
      motivos: [
        ...motivosRechazo,
        ...motivosEvaluacion,
        ...motivosObservacion,
      ],
    };
  }

  // No aprobar si existen condiciones sin resolver
  if (motivosEvaluacion.length > 0) {
    return {
      resultado: "Por evaluar",
      motivos: [
        ...motivosEvaluacion,
        ...motivosObservacion,
      ],
    };
  }

  // Resultado con observaciones no críticas
  if (motivosObservacion.length > 0) {
    return {
      resultado: "Con observaciones",
      motivos: motivosObservacion,
    };
  }

  // Reglas definitivas todavía no validadas por SEGEA
  return {
    resultado: "Por evaluar",
    motivos: [
      "Checklist sin incidencias declaradas. Reglas de seguridad pendientes de validación.",
    ],
  };
}

// Obtener resultado automático registrado
export function getInspectionResult(
  inspection: Inspection
): InspectionResult {
  return inspection.resultadoAutomatico ?? "Por evaluar";
}

// Obtener estado de revisión
export function getReviewStatus(
  inspection: Inspection
): InspectionReviewStatus {
  if (inspection.estadoRevision) {
    return inspection.estadoRevision;
  }

  // Compatibilidad con revisiones anteriores identificadas
  if (
    inspection.fechaRevision &&
    inspection.inspectorId
  ) {
    return "Revisada";
  }

  return "Pendiente";
}

// Preparar una nueva inspección
function prepareNewInspection(
  inspection: Inspection
): Inspection {
  const evaluation = evaluateChecklist(
    inspection.checklist
  );

  return {
    ...inspection,

    resultadoAutomatico: evaluation.resultado,
    motivosResultado: evaluation.motivos,

    estadoRevision: "Pendiente",
    versionReglas: RULES_VERSION,

    // Mantener compatibilidad con las pantallas actuales
    estado: "Pendiente",
  };
}

// Convertir una inspección antigua
function convertLegacyInspection(
  legacy: VehicleInspection
): Inspection {
  return {
    id: `LEGACY-${legacy.id}`,
    vehicleId: legacy.vehicleId,

    inspector: legacy.inspector,
    fecha: legacy.fecha,
    estado: legacy.estado,

    // No asumir resultados automáticos históricos
    resultadoAutomatico: "Por evaluar",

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

  const existingBackup = await AsyncStorage.getItem(
    BACKUP_KEY
  );

  // Crear respaldo antes de migrar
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
  const data = await AsyncStorage.getItem(
    STORAGE_KEY
  );

  if (data !== null) {
    const parsed = JSON.parse(data);

    if (!Array.isArray(parsed)) {
      throw new Error(
        "El almacenamiento de inspecciones no es válido."
      );
    }

    inspections.length = 0;
    inspections.push(...parsed);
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

// Obtener inspecciones pendientes de revisión
export function getPendingInspections() {
  return inspections.filter(
    (inspection) =>
      getReviewStatus(inspection) === "Pendiente"
  );
}

// Obtener inspecciones según resultado automático
export function getInspectionsByResult(
  resultado: InspectionResult
) {
  return inspections.filter(
    (inspection) =>
      getInspectionResult(inspection) === resultado
  );
}

// Agregar inspección
export async function addInspection(
  inspection: Inspection
) {
  const alreadyExists = inspections.some(
    (item) => item.id === inspection.id
  );

  if (alreadyExists) {
    throw new Error(
      "Ya existe una inspección con este identificador."
    );
  }

  const newInspection = prepareNewInspection(
    inspection
  );

  inspections.push(newInspection);

  try {
    await saveInspections();
  } catch (error) {
    const index = inspections.indexOf(newInspection);

    if (index !== -1) {
      inspections.splice(index, 1);
    }

    throw error;
  }
}

// Actualizar inspección
export async function updateInspection(
  inspection: Inspection
) {
  const index = inspections.findIndex(
    (item) => item.id === inspection.id
  );

  if (index === -1) {
    throw new Error(
      "No se encontró la inspección."
    );
  }

  const previousInspection = inspections[index];

  inspections[index] = inspection;

  try {
    await saveInspections();
  } catch (error) {
    inspections[index] = previousInspection;
    throw error;
  }
}

// Eliminar inspección
export async function deleteInspection(id: string) {
  const index = inspections.findIndex(
    (item) => item.id === id
  );

  if (index === -1) {
    return;
  }

  const removedInspection = inspections[index];

  inspections.splice(index, 1);

  try {
    await saveInspections();
  } catch (error) {
    inspections.splice(
      index,
      0,
      removedInspection
    );

    throw error;
  }
}
