export type InspectionStatus =
  | "Pendiente"
  | "Aprobada"
  | "Rechazada";

export interface ChecklistResult {
  item: string;
  cumple: boolean | null;
  observacion: string;
  foto?: string;

  // Compatibilidad con el checklist antiguo
  realizadoOriginal?: boolean;
}

export interface Inspection {
  id: string;
  vehicleId: string;

  // Trabajador que realiza el checklist
  trabajadorId?: string;
  trabajadorNombre?: string;

  // Inspector que revisa el checklist
  inspectorId?: string;
  inspectorNombre?: string;

  // Campo antiguo: compatibilidad temporal
  inspector: string;

  // Fechas
  fecha: string;
  fechaRevision?: string;

  // Estado de la inspección
  estado: InspectionStatus;

  // Información registrada por el trabajador
  observaciones: string;
  checklist: ChecklistResult[];
  fotos?: string[];

  // Información registrada por el inspector
  observacionesRevision?: string;
  motivoRechazo?: string;

  // Trazabilidad de registros antiguos
  origen?: "legacy" | "check-in";
  legacyId?: string;
}