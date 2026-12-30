import type { Applicability, ChecklistAnswer, ChecklistProgress, ChecklistQuestion, ChecklistReference,
  ChecklistSubmission } from "../../types/ChecklistTemplate";
import { physicalKeys, type capturePhysicalValues, type PhysicalObservation } from "../../config/physicalEvidence";

type PhysicalKey = PhysicalObservation["id"];
export type PhysicalDetails = ReturnType<typeof capturePhysicalValues>;
const labels: Record<PhysicalKey, string> = {
  luzQuemada: "¿Hay alguna luz quemada?",
  alarmaSonoraMala: "¿Falla la alarma sonora de retroceso?",
  parabrisasQuebrado: "¿Está quebrado el parabrisas?",
  aireAcondicionadoMalo: "¿Falla el aire acondicionado?",
  calefaccionMala: "¿Falla la calefacción?",
};

export function presentPhysicalControls(reference: ChecklistReference, section: string,
  answer: ChecklistAnswer, details?: PhysicalDetails) {
  return physicalKeys(reference, section, answer.itemId).map(key => ({
    key,
    label: key === "luzQuemada" && answer.itemId === "general.06" ? "¿Está quemada la luz de retroceso?" : labels[key],
    value: details?.find(field => field.id === answer.itemId + "." + key)?.valor,
  }));
}

export const applicabilityLabels = {
  pendiente: "Por decidir", aplica: "Aplica", no_aplica: "No aplica",
} as const;

export function describeChecklist(draft: ChecklistSubmission, progress: ChecklistProgress,
  items: readonly (ChecklistQuestion & { section: string })[]) {
  const counts = {
    completas: progress.completas,
    incompletas: progress.respondidas - progress.completas,
    sinRespuesta: progress.aplicables - progress.respondidas,
  };
  const answers = new Map(draft.secciones.flatMap(group => group.respuestas.map(a => [a.itemId, a] as const)));
  const gaps = new Map(progress.faltantes.map(f => [f.itemId, f.motivos]));
  const special = draft.secciones.find(s => s.seccionId === "especial")!.aplicabilidad;
  const active = items.filter(q => q.section === "general" || special === "aplica");
  return { draft, progress, answers, gaps, special, active, counts };
}

export type ChecklistViewState = ReturnType<typeof describeChecklist> & {
  details: ReadonlyMap<string, PhysicalDetails>;
  review: boolean;
  target: { id: string; automatic: boolean } | null;
};

export type ChecklistAction =
  | { type: "special"; value: Applicability }
  | { type: "answer"; id: string; option: string }
  | { type: "physical"; id: string; original: ChecklistAnswer; key: PhysicalKey; value: boolean | undefined }
  | { type: "edit"; id: string; field: "observacion" | "justificacion" | "detalle"; value: string }
  | { type: "photos"; id: string; original: ChecklistAnswer; values: readonly string[] }
  | { type: "next" | "go"; id: string }
  | { type: "review" }
  | { type: "reset"; expected: ChecklistViewState };

export function navigate(state: ChecklistViewState, id: string, automatic = false): ChecklistViewState {
  return { ...state, review: false, target: { id, automatic } };
}

// Una definición pendiente no es un campo que el trabajador pueda completar.
// Solo se excluye de la navegación, nunca del progreso ni de la validación.
export function needsInput(state: ChecklistViewState, id: string) {
  return state.gaps.get(id)?.some(reason => reason !== "regla") ?? false;
}

export function advance(state: ChecklistViewState, id: string, automatic: boolean): ChecklistViewState {
  if (needsInput(state, id)) return state;
  const position = state.active.findIndex(q => q.id === id);
  const ordered = [...state.active.slice(position + 1), ...state.active.slice(0, position)];
  const pending = ordered.find(q => needsInput(state, q.id));
  return navigate(state, pending?.id ?? (state.special === "pendiente" ? "especial" : "fin"), automatic);
}
