import { assertChecklistContract } from "./inspectionChecklist";
import type {
  Inspection,
  ChecklistCondition,
} from "../types/Inspection";

import type {
  TaskPriority,
} from "../types/Task";

import {
  CORRECTIVE_RULES_VERSION,
  getCorrectiveMaintenanceRule,
} from "../config/correctiveMaintenanceRules";

export interface CorrectiveIncident {
  inspectionId: string;
  vehicleId: string;
  proyectoId?: string;

  itemId: string;
  itemNombre: string;
  condicion: ChecklistCondition;

  descripcion: string;
  prioridad: TaskPriority;

  kilometrajeActual?: number;

  fechaDeteccion: string;
  trabajadorId?: string;
  trabajadorNombre?: string;

  evidencias: string[];

  versionReglas: string;
}

export function evaluateCorrectiveIncidents(
  inspection: Inspection
): CorrectiveIncident[] {
  // No generar incidencias desde registros antiguos.
  if (inspection.origen !== "check-in") {
    return [];
  }
  assertChecklistContract(inspection);

  if (
    !inspection.id?.trim() ||
    !inspection.vehicleId?.trim()
  ) {
    throw new Error(
      "La inspección no tiene identificadores válidos."
    );
  }

  if (!Array.isArray(inspection.checklist)) {
    throw new Error(
      "El checklist de la inspección no es válido."
    );
  }

  const incidents: CorrectiveIncident[] = [];
  const processedItems = new Set<string>();

  for (const item of inspection.checklist) {
    const itemId = item.itemId?.trim();

    if (!itemId || !item.condicion) {
      continue;
    }

    const rule = getCorrectiveMaintenanceRule(
      itemId,
      item.condicion
    );

    if (!rule) {
      continue;
    }

    if (processedItems.has(itemId)) {
      throw new Error(
        `El checklist contiene un punto correctivo duplicado: ${itemId}.`
      );
    }

    const description = item.observacion?.trim();

    if (!description) {
      throw new Error(
        `Falta describir la falla detectada en ${rule.nombre}.`
      );
    }

    const evidences = Array.from(
      new Set(
        [
          item.foto,
          ...(item.fotos ?? []),
        ].filter(
          (uri): uri is string =>
            typeof uri === "string" &&
            uri.trim().length > 0
        )
      )
    );

    incidents.push({
      inspectionId: inspection.id,
      vehicleId: inspection.vehicleId,
      proyectoId: inspection.proyectoId,

      itemId,
      itemNombre: rule.nombre,
      condicion: item.condicion,

      descripcion: description,
      prioridad: rule.prioridad,

      kilometrajeActual:
        inspection.kilometrajeActual,

      fechaDeteccion: inspection.fecha,
      trabajadorId: inspection.trabajadorId,
      trabajadorNombre: inspection.trabajadorNombre,

      evidencias: evidences,

      versionReglas: CORRECTIVE_RULES_VERSION,
    });

    processedItems.add(itemId);
  }

  return incidents;
}
