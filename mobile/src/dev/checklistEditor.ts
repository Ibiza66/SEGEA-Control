import { advance, navigate, type ChecklistAction, type ChecklistViewState, type PhysicalDetails,
  type presentPhysicalControls } from "../components/checklist/checklistPresentation";
import type { checklistCatalog } from "../config/checklistCatalog";
import { capturePhysicalValues } from "../config/physicalEvidence";
import type { ChecklistAnswer, ChecklistReference, ChecklistSubmission } from "../types/ChecklistTemplate";

export function editor(catalog: typeof checklistCatalog, refs: ChecklistReference[], reference: ChecklistReference,
  options: string[], physicalControls: (a: ChecklistAnswer, details?: PhysicalDetails) => ReturnType<typeof presentPhysicalControls>,
  describe: (draft: ChecklistSubmission) => Omit<ChecklistViewState, "details" | "review" | "target">) {
  // Solo navegación y edición local. No existe acción de envío, sellado ni evaluación.
  return function interact(state: ChecklistViewState, action: ChecklistAction): ChecklistViewState {
    if (action.type === "reset") {
      if (!state.review || action.expected !== state) return state;
      return { ...describe(catalog.start(refs)), details: new Map(), review: false, target: null };
    }
    if (action.type === "review") return { ...state, review: true, target: null };
    if (action.type === "go") {
      if (!["inicio", "especial", "fin"].includes(action.id) && !state.active.some(q => q.id === action.id)) return state;
      return navigate(state, action.id);
    }
    if (state.review) return state;
    if (action.type === "special") {
      const draft = catalog.changeApplicability(refs, state.draft, "especial", action.value);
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
      const values = capturePhysicalValues(reference, question.section, previous, observations);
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
    const next = describe(catalog.replaceAnswer(refs, state.draft, question.section, question.id, answer));
    // El catálogo copia el borrador completo. Las tarjetas no editadas pueden
    // conservar sus respuestas inmutables para evitar repintarlas al escribir.
    for (const [id, unchanged] of state.answers) {
      if (id !== question.id) next.answers.set(id, unchanged);
    }
    const details = new Map(state.details);
    if (action.type === "answer") details.delete(question.id);
    const result = { ...next, details, review: false, target: null };
    // Las demás opciones esperan Continuar aunque no tengan campos obligatorios.
    return action.type === "answer" && action.option === "Bueno"
      ? advance(result, question.id, true) : result;
  };
}
