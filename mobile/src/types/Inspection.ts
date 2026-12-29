
/**
 * Estado anterior de la inspección.
 * Se conserva temporalmente por compatibilidad.
 */
export type InspectionStatus =
  | "Pendiente"
  | "Aprobada"
  | "Rechazada";

/**
 * Condición individual de cada punto del checklist.
 */
export type ChecklistCondition =
  | "Bueno"
  | "Con observaciones"
  | "Malo"
  | "No aplica";

/**
 * Resultado de la evaluación automática.
 */
export type InspectionResult =
  | "Aprobada"
  | "Con observaciones"
  | "Rechazada"
  | "Por evaluar";

/**
 * Estado independiente de la revisión del inspector.
 */
export type InspectionReviewStatus =
  | "Pendiente"
  | "Revisada";

/**
 * Clasificación de seguridad del ítem.
 */
export type ChecklistCriticality =
  | "Critico"
  | "No critico"
  | "Condicional"
  | "Por definir";

export type ToleranceAnswer = "Favorable" | "Desfavorable" | "No verificado";

export interface ToleranceInput {
  vehicleId: string;
  kilometraje: number;
  objetivo: number;
  estadoGeneral: ToleranceAnswer;
}

export interface ToleranceEvidence extends ToleranceInput {
  exceso: number;
  aceite: ChecklistCondition;
  refrigerante: ChecklistCondition;
  resultado: ToleranceAnswer;
}

export interface ChecklistResult {
  item: string;

  // Identificador del punto del checklist
  itemId?: string;

  // Nueva condición del ítem
  condicion?: ChecklistCondition;

  // Clasificación de seguridad
  criticidad?: ChecklistCriticality;

  // Compatibilidad con el sistema anterior
  cumple: boolean | null;
  realizadoOriginal?: boolean;

  // Observaciones y evidencia
  observacion: string;
  foto?: string;
  fotos?: string[];

  // Justificación cuando el ítem no aplica
  motivoNoAplica?: string;
}

export type TechnicalInspectionEvidence = Readonly<{
  fechaDocumental: string | null;
  precision?: "diaria" | "mensual";
  mesDocumental?: string;
  diasRestantes?: number;
  estado: "Vigente" | "Vence hoy" | "Vencida" | "Sin información" | "Fecha inválida";
  fechaEvaluacion: string;
  diaEvaluacion: string;
  procedencia?: "selector" | "semilla-utc";
  motivo?: "ausente" | "calendario desconocido";
  versionCalculo: string;
}>;

export type InspectionVehicleIdentity = Readonly<{
  version: 1;
  vehicleId: string;
  capturedAt: string;
  patente?: string;
  marca?: string;
  modelo?: string;
}>;

export interface Inspection {
  id: string;
  vehicleId: string;
  identidadVehicular?: InspectionVehicleIdentity;

  // Trabajador que realiza el checklist
  trabajadorId?: string;
  trabajadorNombre?: string;
  trabajadorRut?: string;

  // Inspector que revisa el checklist
  inspectorId?: string;
  inspectorNombre?: string;
  // Rol de la sesión al decidir. No se deduce en registros anteriores.
  inspectorRol?: "inspector" | "administrador";
  inspectorRut?: string;

  // Compatibilidad con registros anteriores
  inspector: string;

  // Proyecto asociado
  proyectoId?: string;
  proyectoNombre?: string;

  // Fechas
  fecha: string;
  fechaRevision?: string;
  evidenciaDocumental?: import("../services/vehicleDocuments").DocumentSnapshot;
  evidenciaRevisionTecnica?: TechnicalInspectionEvidence;
  evidenciaTolerancia?: Readonly<ToleranceEvidence>;

  // Estado anterior: compatibilidad temporal
  estado: InspectionStatus;

  // Resultado automático del checklist
  resultadoAutomatico?: InspectionResult;
  motivosResultado?: string[];

  // Estado independiente de revisión
  estadoRevision?: InspectionReviewStatus;

  // Versión del formato y reglas de evaluación
  versionChecklist?: string;
  vinculoChecklist?: Readonly<{
    id: string;
    revision: number;
    referencia: import("./ChecklistTemplate").ChecklistReference;
    capturaVehiculo: string;
  }>;
  versionReglas?: string;
  // Referencia del catálogo de evidencias. No expresa evaluación ni autorización.
  versionCorrespondencias?: string;

  // Kilometraje registrado durante el checklist
  kilometrajeActual?: number;
  kilometrajeAnterior?: number;
  kilometrajeProximaMantencion?: number;
  // Ausente en registros anteriores. Una anomalía auxiliar puede coexistir con un objetivo verificable.
  estadoProgramacionPreventiva?: "registrada" | "sin_programacion" | "datos_invalidos" | "datos_contradictorios";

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
