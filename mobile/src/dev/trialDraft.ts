import { checklistCatalog as catalog } from "../config/checklistCatalog";
import { rPrev05Mapping } from "../config/physicalEvidence";
import { describeChecklist, presentPhysicalControls, type ChecklistAction, type PhysicalDetails,
  type ChecklistViewState } from "../components/checklist/checklistPresentation";
import { captureSessionCheck } from "../services/auth.service";
import { openTrialDraft, recordPhysicalEvidence, updateChecklistDraft } from "../services/checklistStorage.service";
import type { ChecklistAnswer, ChecklistSubmission } from "../types/ChecklistTemplate";
import { editor } from "./checklistEditor";
import { checkPhotos, copyPhoto } from "./trialPhotos";

const refs = [rPrev05Mapping.plantilla];
const template = catalog.resolve(refs);
export const sections = template.secciones;
export const options = template.opciones.map(o => o.condicion);
const items = sections.flatMap(s => s.preguntas.map(q => ({ ...q, section: s.id })));

export function physicalControls(answer: ChecklistAnswer, details?: PhysicalDetails) {
  if (answer.condicion === "No Aplica") return [];
  return presentPhysicalControls(refs[0], "general", answer, details);
}
function describe(draft: ChecklistSubmission) {
  return describeChecklist(draft, catalog.progress(refs, draft), items);
}
const interact = editor(catalog, refs, refs[0], options, physicalControls, describe);

export async function openTrial(vehicleId: string, notify: () => void) {
  const verify = captureSessionCheck();
  if (!openTrialDraft) throw new Error("Ensayo deshabilitado.");
  let row = await openTrialDraft(vehicleId);
  verify();
  checkPhotos(row);
  // Solo el servicio conserva y genera metadatos de procedencia. El editor
  // mantiene los valores visibles separados de la edición general.
  const details = new Map<string, PhysicalDetails>();
  const envio = row.copia.envio;
  const secciones = envio.secciones.map(s => ({
    ...s,
    respuestas: s.respuestas.map(({ complementos, ...answer }) => {
      if (complementos) {
        const values = complementos.flatMap(f => typeof f.valor === "boolean" &&
          f.id.startsWith(answer.itemId + ".") ? [{ id: f.id, valor: f.valor }] : []);
        if (values.length) details.set(answer.itemId, values);
      }
      return answer;
    }),
  }));
  let state: ChecklistViewState = { ...describe(catalog.copyDraft(refs, { ...envio, secciones }).envio),
    details, review: false, target: null };
  type Write = { note?: string; reset?: ChecklistViewState; save: () => Promise<typeof row> };
  const pending: Write[] = [];
  let writing = false;
  let failed = false;
  let closed = false;
  let attachment: { answer: ChecklistAnswer; uri: string } | undefined;

  function check() {
    verify();
    if (closed) throw new Error("Ensayo cerrado.");
  }

  async function flush() {
    if (writing || closed) return;
    writing = true;
    failed = false;
    notify();
    try {
      while (pending.length) {
        check();
        const operation = pending[0];
        const saved = await operation.save();
        check();
        row = saved;
        if (operation.reset) {
          state = operation.reset;
          attachment = undefined;
        }
        pending.shift();
      }
    } catch {
      // Una confirmación perdida puede haber dejado la escritura persistida.
      // El control de revisión impide sobrescribirla hasta volver a leer.
      failed = true;
    } finally {
      writing = false;
      if (!closed) notify();
    }
  }

  function send(action: ChecklistAction) {
    check();
    if (failed || pending[0]?.reset) return;
    if (action.type === "reset") {
      if (writing || pending.length) return;
      const reset = interact(state, action);
      if (reset === state) return;
      // Mantener visible la revisión original hasta confirmar la nueva revisión persistida.
      pending.push({ reset, save: () => updateChecklistDraft(row, reset.draft) });
      void flush();
      return;
    }
    if (action.type === "edit" && action.field !== "observacion") throw new Error("Campo no habilitado.");
    if (action.type === "photos") {
      if (new Set(action.values).size !== action.values.length) throw new Error("Fotografía repetida.");
      const old = action.original.fotos ?? [];
      const added = action.values.filter(uri => !old.includes(uri));
      if (added.length && (added.length !== 1 || attachment?.answer !== action.original ||
          attachment.uri !== added[0])) throw new Error("Fotografía sin procedencia.");
      attachment = undefined;
    }
    const next = interact(state, action);
    if (next === state) return;
    if (action.type === "physical") {
      const id = action.id;
      const observations = physicalControls(action.original, next.details.get(id)).flatMap(c =>
        c.value === undefined ? [] : [{ id: c.key, valor: c.value }]);
      pending.push({ save: () => recordPhysicalEvidence(row, id, observations) });
    } else if (next.draft !== state.draft) {
      // Solo combinar pulsaciones contiguas aún no iniciadas en la misma nota.
      const note = action.type === "edit" ? action.id : undefined;
      if (note && pending.length > 1 && pending[pending.length - 1].note === note) pending.pop();
      const draft = next.draft;
      pending.push({ note, save: () => updateChecklistDraft(row, draft) });
    }
    state = next;
    notify();
    if (pending.length) void flush();
  }

  return {
    check, send, retry: flush,
    close() { closed = true; },
    get state() { return state; },
    get status() { return failed ? "error" : pending.length ? "saving" : "saved"; },
    storePhoto(answer: ChecklistAnswer, source: string) {
      check();
      if (failed || state.answers.get(answer.itemId) !== answer) throw new Error("Respuesta desactualizada.");
      const uri = copyPhoto(row, answer.itemId, source);
      check();
      attachment = { answer, uri };
      return uri;
    },
  };
}
