import type {
  ChecklistCondition,
} from "../types/Inspection";

import type {
  TaskPriority,
} from "../types/Task";

// Reglas provisionales para desarrollo.
// Pendientes de validación oficial por SEGEA.

export const CORRECTIVE_RULES_VERSION =
  "1.0-provisional";

export interface CorrectiveMaintenanceRule {
  itemId: string;
  nombre: string;
  habilitada: boolean;
  condiciones: ChecklistCondition[];
  prioridad: TaskPriority;
}

export const CORRECTIVE_MAINTENANCE_RULES:
  readonly CorrectiveMaintenanceRule[] = [
    {
      itemId: "frenos",
      nombre: "Frenos",
      habilitada: true,
      condiciones: ["Malo"],
      prioridad: "alta",
    },
    {
      itemId: "neumaticos",
      nombre: "Neumáticos",
      habilitada: false,
      condiciones: ["Malo"],
      prioridad: "alta",
    },
    {
      itemId: "luces",
      nombre: "Luces",
      habilitada: false,
      condiciones: ["Malo"],
      prioridad: "alta",
    },
    {
      itemId: "espejos",
      nombre: "Espejos",
      habilitada: false,
      condiciones: ["Malo"],
      prioridad: "media",
    },
    {
      itemId: "bocina",
      nombre: "Bocina",
      habilitada: false,
      condiciones: ["Malo"],
      prioridad: "media",
    },
    {
      itemId: "cinturones",
      nombre: "Cinturones",
      habilitada: false,
      condiciones: ["Malo"],
      prioridad: "alta",
    },
    {
      itemId: "limpiaparabrisas",
      nombre: "Limpiaparabrisas",
      habilitada: false,
      condiciones: ["Malo"],
      prioridad: "media",
    },
  ];

export function getCorrectiveMaintenanceRule(
  itemId: string,
  condicion: ChecklistCondition
): CorrectiveMaintenanceRule | undefined {
  return CORRECTIVE_MAINTENANCE_RULES.find(
    (rule) =>
      rule.itemId === itemId &&
      rule.habilitada &&
      rule.condiciones.includes(condicion)
  );
}