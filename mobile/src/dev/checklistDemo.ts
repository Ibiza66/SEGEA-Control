import { describeChecklist, presentPhysicalControls, type ChecklistViewState,
  type PhysicalDetails } from "../components/checklist/checklistPresentation";
import { checklistCatalog } from "../config/checklistCatalog";
import { editor } from "./checklistEditor";
import { createChecklistCatalog } from "../utils/checklistTemplate";
import type { ChecklistAnswer, ChecklistSubmission, QuestionRule } from "../types/ChecklistTemplate";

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

export function physicalControls(answer: ChecklistAnswer, details?: PhysicalDetails) {
  if (answer.condicion === na) return [];
  const question = items.find(q => q.id === answer.itemId);
  if (!question) return [];
  return presentPhysicalControls(source.referencia, question.section, answer, details);
}

function describe(draft: ChecklistSubmission) {
  return describeChecklist(draft, demo.progress(refs, draft), items);
}

export function startDemo(): ChecklistViewState {
  return { ...describe(demo.start(refs)), details: new Map(), review: false, target: null };
}

export const interact = editor(demo, refs, source.referencia, options, physicalControls, describe);
