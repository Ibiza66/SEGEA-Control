import { checklistCatalog } from "../config/checklistCatalog";
import { capturePhysicalValues, physicalKeys, type PhysicalObservation } from "../config/physicalEvidence";
import { createChecklistCatalog } from "../utils/checklistTemplate";
import type { Applicability, ChecklistAnswer, ChecklistSubmission, QuestionRule } from "../types/ChecklistTemplate";

// Este catálogo privado nunca se registra en el catálogo de inspecciones.
const source = checklistCatalog.resolve([{ codigo: "R-PREV-05", version: "7" }]);
const refs = [{ codigo: "demo-interaccion", version: "1" }];
export const options = source.opciones.map(o => o.condicion);
const [, bad, na, missing] = options;
const demo = createChecklistCatalog([{
  referencia: refs[0],
  opciones: options.map(condicion => ({ condicion, requiereObservacion: false, requiereMotivo: false })),
  secciones: source.secciones.map(section => ({
    ...section,
    preguntas: section.preguntas.map(q => ({
      ...q,
      requisitos: options.map((condicion): QuestionRule => ({
        condicion, estado: "permitida",
        observacion: condicion === bad, fotografia: condicion === bad,
        justificacion: condicion === na,
        campos: condicion === missing ? [{ id: "detalle", tipo: "texto" }] : [],
      })),
    })),
  })),
}]);
export const sections = demo.resolve(refs).secciones;
const items = sections.flatMap(section => section.preguntas.map(q => ({ ...q, section: section.id })));

type PhysicalKey = PhysicalObservation["id"];
export type DemoDetails = ReturnType<typeof capturePhysicalValues>;
const labels: Record<PhysicalKey, string> = {
  luzQuemada: "¿Hay alguna luz quemada?",
  alarmaSonoraMala: "¿Falla la alarma sonora de retroceso?",
  parabrisasQuebrado: "¿Está quebrado el parabrisas?",
  aireAcondicionadoMalo: "¿Falla el aire acondicionado?",
  calefaccionMala: "¿Falla la calefacción?",
};

export function physicalControls(answer: ChecklistAnswer, details?: DemoDetails) {
  if (answer.condicion === na) return [];
  const question = items.find(q => q.id === answer.itemId);
  if (!question) return [];
  return physicalKeys(source.referencia, question.section, question.id).map(key => ({
    key,
    label: key === "luzQuemada" && question.id === "general.06" ? "¿Está quemada la luz de retroceso?" : labels[key],
    value: details?.find(field => field.id === question.id + "." + key)?.valor,
  }));
}

export const applicabilityLabels = {
  pendiente: "Por decidir", aplica: "Aplica", no_aplica: "No aplica",
} as const;

function describe(draft: ChecklistSubmission) {
  const progress = demo.progress(refs, draft);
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

type State = ReturnType<typeof describe> & {
  details: ReadonlyMap<string, DemoDetails>;
  review: boolean;
  target: { id: string; automatic: boolean } | null;
};

export function startDemo(): State {
  return { ...describe(demo.start(refs)), details: new Map(), review: false, target: null };
}

export type DemoAction =
  | { type: "special"; value: Applicability }
  | { type: "answer"; id: string; option: string }
  | { type: "physical"; id: string; original: ChecklistAnswer; key: PhysicalKey; value: boolean | undefined }
  | { type: "edit"; id: string; field: "observacion" | "justificacion" | "detalle"; value: string }
  | { type: "photos"; id: string; original: ChecklistAnswer; values: readonly string[] }
  | { type: "next" | "go"; id: string }
  | { type: "review" };

function navigate(state: State, id: string, automatic = false): State {
  return { ...state, review: false, target: { id, automatic } };
}

function advance(state: State, id: string, automatic: boolean): State {
  if (state.gaps.has(id)) return state;
  const position = state.active.findIndex(q => q.id === id);
  const ordered = [...state.active.slice(position + 1), ...state.active.slice(0, position)];
  const pending = ordered.find(q => state.gaps.has(q.id));
  return navigate(state, pending?.id ?? (state.special === "pendiente" ? "especial" : "fin"), automatic);
}

// Solo navegación y edición local. No existe acción de envío, sellado ni evaluación.
export function interact(state: State, action: DemoAction): State {
  if (action.type === "review") return { ...state, review: true, target: null };
  if (action.type === "go") {
    if (!["inicio", "especial", "fin"].includes(action.id) && !state.active.some(q => q.id === action.id)) return state;
    return navigate(state, action.id);
  }
  if (state.review) return state;
  if (action.type === "special") {
    const draft = demo.changeApplicability(refs, state.draft, "especial", action.value);
    return { ...describe(draft), details: state.details, review: false, target: null };
  }
  const question = state.active.find(q => q.id === action.id);
  if (!question) return state;
  if (action.type === "next") return advance(state, question.id, false);
  const previous = state.answers.get(question.id);
  if (action.type === "physical") {
    if (!previous || previous !== action.original ||
        (action.value !== undefined && typeof action.value !== "boolean") ||
        (previous.condicion === options[0] && action.value === true)) return state;
    const controls = physicalControls(previous, state.details.get(question.id));
    if (!controls.some(control => control.key === action.key)) return state;
    const observations = controls.flatMap(control => {
      const valor = control.key === action.key ? action.value : control.value;
      return valor === undefined ? [] : [{ id: control.key, valor }];
    });
    const details = new Map(state.details);
    const values = capturePhysicalValues(source.referencia, question.section, previous, observations);
    if (values.length) details.set(question.id, values);
    else details.delete(question.id);
    return { ...state, details, target: null };
  }
  let answer: ChecklistAnswer;
  if (action.type === "answer") {
    if (previous?.condicion === action.option) return state;
    answer = { itemId: question.id, item: question.nombre, condicion: action.option, observacion: "" };
  } else if (action.type === "edit" && previous) {
    answer = action.field === "detalle"
      ? { ...previous, complementos: [{ id: "detalle", valor: action.value }] }
      : { ...previous, [action.field]: action.value };
  } else if (action.type === "photos" && previous && previous === action.original) {
    answer = { ...previous, fotos: action.values };
  } else return state;
  const next = describe(demo.replaceAnswer(refs, state.draft, question.section, question.id, answer));
  // El catálogo copia el borrador completo. Las tarjetas no editadas pueden
  // conservar sus respuestas inmutables para evitar repintarlas al escribir.
  for (const [id, unchanged] of state.answers) {
    if (id !== question.id) next.answers.set(id, unchanged);
  }
  const details = new Map(state.details);
  if (action.type === "answer") details.delete(question.id);
  const result = { ...next, details, review: false, target: null };
  return action.type === "answer" ? advance(result, question.id, true) : result;
}
