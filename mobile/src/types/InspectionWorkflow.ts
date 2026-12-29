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

export type WorkflowClockAdjustment = {
  intento: number;
  etapa: InspectionWorkflowStage;
  anterior?: unknown;
  horaLocal: string;
  motivo: "ausente" | "invalida" | "anterior_al_inicio" | "retroceso";
  rol: "trabajador" | "administrador";
};

export interface PendingInspectionWorkflow {
  version: 1;
  // El contenedor conserva su versión. Los marcadores originales no versionaban las acreditaciones.
  versionAcreditacion?: 2;
  cantidadAjustes?: number;
  // Ausente en marcadores anteriores. Los datos se acreditan al confirmar cada etapa.
  acreditacion?: {
    etapa: InspectionWorkflowStage;
    kilometraje?: {
      resultado: InspectionMileageResult;
      lectura: number;
      fecha: string;
      inspeccionOrigenId?: string;
    };
    preventiva?: { id: string; objetivo: number } | null;
    correctivas?: { id: string; itemId: string }[];
    resumen?: string;
  };

  inspection: Inspection;
  objetivoTolerancia?: number;
  registroDocumentalOriginal?: string;
  registroLecturaConservada?: string;
  registroEnvioSellado?: string;

  etapa: InspectionWorkflowStage;

  fechaInicio: string;
  fechaActualizacion: string;
  ajustesReloj?: WorkflowClockAdjustment[];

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
