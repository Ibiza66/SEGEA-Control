import type { ChecklistCriticality } from "./Inspection";

export type ChecklistReference = Readonly<{ codigo: string; version: string }>;
export type ChecklistSource = Readonly<{
  archivo: string;
  hoja: string;
  fecha: string;
  sha256: string;
}>;
export type Applicability = "aplica" | "no_aplica" | "pendiente";

export type ChecklistOption = Readonly<{
  condicion: string;
  // Solo cuando la versión define expresamente esta correspondencia.
  cumple?: boolean | null;
  requiereObservacion: boolean | "pendiente";
  requiereMotivo: boolean | "pendiente";
}>;

export type ChecklistField = Readonly<{
  id: string;
  tipo: "texto" | "numero" | "booleano";
}>;

// Las reglas de pregunta se suman a las exigencias de la opción de plantilla.
export type QuestionRule =
  | Readonly<{ condicion: string; estado: "pendiente" | "prohibida" }>
  | Readonly<{
      condicion: string;
      estado: "permitida";
      observacion: boolean;
      fotografia: boolean;
      justificacion: boolean;
      campos: readonly ChecklistField[];
    }>;

export type ChecklistQuestion = Readonly<{
  id: string;
  numero: number;
  nombre: string;
  criticidad?: ChecklistCriticality;
  requisitos?: readonly QuestionRule[];
}>;

export type ChecklistSection = Readonly<{
  id: string;
  nombre: string;
  aplicabilidad: "fija" | "condicional";
  preguntas: readonly ChecklistQuestion[];
}>;

export type ChecklistTemplate = Readonly<{
  referencia: ChecklistReference;
  fuente?: ChecklistSource;
  opciones: readonly ChecklistOption[];
  secciones: readonly ChecklistSection[];
}>;

// Un identificador de pregunta es único dentro de la plantilla.
// El número impreso solo es único dentro de su sección.
export type ChecklistAnswer = Readonly<{
  itemId: string;
  item: string;
  condicion: string;
  criticidad?: ChecklistCriticality;
  cumple?: boolean | null;
  observacion: string;
  motivoNoAplica?: string;
  justificacion?: string;
  complementos?: readonly Readonly<{ id: string; valor: string | number | boolean }>[];
  foto?: string;
  fotos?: readonly string[];
}>;

export type SectionAnswers = Readonly<{
  seccionId: string;
  aplicabilidad: Applicability;
  respuestas: readonly ChecklistAnswer[];
}>;

export type ChecklistSubmission = Readonly<{
  referencia: ChecklistReference;
  secciones: readonly SectionAnswers[];
}>;

export type ChecklistSnapshot = Readonly<{
  plantilla: ChecklistTemplate;
  envio: ChecklistSubmission;
}>;

export type ChecklistProgress = Readonly<{
  aplicables: number;
  respondidas: number;
  completas: number;
  total: number | null;
  porcentajeRespondido: number | null;
  porcentaje: number | null;
  seccionesPendientes: readonly string[];
  reglasPendientes: boolean;
  faltantes: readonly Readonly<{ itemId: string; motivos: readonly string[] }>[];
  finalizable: boolean;
}>;
