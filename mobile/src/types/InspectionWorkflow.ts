import type { Inspection } from "./Inspection";

export type InspectionWorkflowStage =
  | "pendiente"
  | "inspeccion_guardada"
  | "kilometraje_procesado"
  | "preventiva_sincronizada"
  | "correctiva_sincronizada";

export type InspectionMileageResult =
  | "actualizado"
  | "ya_registrado"
  | "historico_conservado";

export interface PendingInspectionWorkflow {
  version: 1;

  inspection: Inspection;
  objetivoTolerancia?: number;
  registroDocumentalOriginal?: string;

  etapa: InspectionWorkflowStage;

  fechaInicio: string;
  fechaActualizacion: string;

  intentos: number;

  iniciadoPorId: string;
  iniciadoPorNombre: string;

  resultadoKilometraje?: InspectionMileageResult;

  tareaPreventivaId?: string;

  resumenCorrectivo?: {
    incidencias: number;
    creadas: number;
    actualizadas: number;
    omitidas: number;
    taskIds: string[];
  };

  ultimoError?: string;
}
