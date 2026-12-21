import type {
  ChecklistCondition,
  ChecklistResult,
} from "../types/Inspection";

export const VEHICLE_CHECKLIST_VERSION =
  "vehiculo-provisional-1";

export interface VehicleChecklistItem {
  readonly id: string;
  readonly nombre: string;
  readonly criticidad: NonNullable<
    ChecklistResult["criticidad"]
  >;
}

export const VEHICLE_CHECKLIST_ITEMS:
  readonly VehicleChecklistItem[] = [
    {
      id: "neumaticos",
      nombre: "Neumáticos",
      criticidad: "Por definir",
    },
    {
      id: "luces",
      nombre: "Luces",
      criticidad: "Por definir",
    },
    {
      id: "frenos",
      nombre: "Frenos",
      criticidad: "Critico",
    },
    {
      id: "espejos",
      nombre: "Espejos",
      criticidad: "Por definir",
    },
    {
      id: "bocina",
      nombre: "Bocina",
      criticidad: "Por definir",
    },
    {
      id: "cinturones",
      nombre: "Cinturones",
      criticidad: "Por definir",
    },
    {
      id: "extintor",
      nombre: "Extintor",
      criticidad: "Por definir",
    },
    {
      id: "botiquin",
      nombre: "Botiquín",
      criticidad: "Por definir",
    },
    {
      id: "documentacion",
      nombre: "Documentación",
      criticidad: "Por definir",
    },
    {
      id: "nivel_aceite",
      nombre: "Nivel de aceite",
      criticidad: "Por definir",
    },
    {
      id: "nivel_refrigerante",
      nombre: "Nivel de refrigerante",
      criticidad: "Por definir",
    },
    {
      id: "limpiaparabrisas",
      nombre: "Limpiaparabrisas",
      criticidad: "Por definir",
    },
    {
      id: "triangulos_seguridad",
      nombre: "Triángulos de seguridad",
      criticidad: "Por definir",
    },
  ];

export const VEHICLE_CHECKLIST_CONDITIONS:
  readonly ChecklistCondition[] = [
    "Bueno",
    "Malo",
    "Con observaciones",
    "No aplica",
  ];

export function getVehicleChecklistItem(
  itemId: string
): VehicleChecklistItem | undefined {
  return VEHICLE_CHECKLIST_ITEMS.find(
    (item) => item.id === itemId
  );
}

export function isVehicleChecklistCondition(
  value: unknown
): value is ChecklistCondition {
  return VEHICLE_CHECKLIST_CONDITIONS.some(
    (condition) => condition === value
  );
}