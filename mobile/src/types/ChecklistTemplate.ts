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

export type ChecklistQuestion = Readonly<{
  id: string;
  numero: number;
  nombre: string;
  criticidad?: ChecklistCriticality;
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
