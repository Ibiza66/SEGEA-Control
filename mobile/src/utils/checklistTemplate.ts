import { isCivilDate } from "../services/technicalInspection.service";
import type {
  Applicability, ChecklistAnswer, ChecklistOption, ChecklistQuestion, ChecklistReference,
  ChecklistSnapshot, ChecklistSubmission, ChecklistTemplate,
} from "../types/ChecklistTemplate";

function requireValid(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

// Solo registros de datos. Rechazar propiedades desconocidas evita descartar
// silenciosamente evidencia al preparar una copia para otra versión.
function record(value: unknown, fields: string[]) {
  requireValid(value && typeof value === "object" &&
    [Object.prototype, null].includes(Object.getPrototypeOf(value)) &&
    Reflect.ownKeys(value).every(key => {
      const descriptor = Object.getOwnPropertyDescriptor(value, key);
      return typeof key === "string" && fields.includes(key) &&
        descriptor?.enumerable && "value" in descriptor;
    }), "Registro del checklist incompatible.");
}

function list(value: unknown, allowEmpty = false) {
  requireValid(Array.isArray(value) && (allowEmpty || value.length > 0) &&
    Object.getPrototypeOf(value) === Array.prototype &&
    Reflect.ownKeys(value).length === value.length + 1, "Lista del checklist inválida.");
  for (let i = 0; i < value.length; i++) {
    const field = Object.getOwnPropertyDescriptor(value, i);
    requireValid(field?.enumerable && "value" in field, "Elemento ausente o dinámico.");
  }
}

export function isApplicability(value: unknown): value is Applicability {
  return value === "aplica" || value === "no_aplica" || value === "pendiente";
}

function identifier(value: unknown) {
  requireValid(typeof value === "string" && value.length && value.trim() === value,
    "Referencia vacía o inválida.");
}

function reference(ref: ChecklistReference) {
  record(ref, ["codigo", "version"]);
  identifier(ref.codigo);
  identifier(ref.version);
  return Object.freeze({ codigo: ref.codigo, version: ref.version });
}

function unique<T>(seen: Set<T>, value: T) {
  requireValid(!seen.has(value), "Referencia duplicada en el checklist.");
  seen.add(value);
}

function copyTemplate(template: ChecklistTemplate): ChecklistTemplate {
  record(template, ["referencia", "fuente", "opciones", "secciones"]);
  const referencia = reference(template.referencia);
  const source = template.fuente;
  if (source !== undefined) {
    record(source, ["archivo", "hoja", "fecha", "sha256"]);
    identifier(source.archivo);
    identifier(source.hoja);
    requireValid(isCivilDate(source.fecha) && typeof source.sha256 === "string" &&
      /^[a-f0-9]{64}$/.test(source.sha256), "Procedencia de plantilla inválida.");
  }
  list(template.opciones);
  list(template.secciones);
  const conditions = new Set<string>();
  const opciones = template.opciones.map(option => {
    record(option, ["condicion", "cumple", "requiereObservacion", "requiereMotivo"]);
    identifier(option.condicion);
    unique(conditions, option.condicion);
    requireValid((typeof option.requiereObservacion === "boolean" || option.requiereObservacion === "pendiente") &&
      (typeof option.requiereMotivo === "boolean" || option.requiereMotivo === "pendiente") &&
      (option.cumple === undefined || option.cumple === null || typeof option.cumple === "boolean"),
      "Opción de respuesta inválida.");
    return Object.freeze({ ...option });
  });
  const sections = new Set<string>();
  const questions = new Set<string>();
  const secciones = template.secciones.map(section => {
    record(section, ["id", "nombre", "aplicabilidad", "preguntas"]);
    identifier(section.id);
    identifier(section.nombre);
    unique(sections, section.id);
    requireValid(section.aplicabilidad === "fija" || section.aplicabilidad === "condicional",
      "Modalidad de sección desconocida.");
    list(section.preguntas);
    const numbers = new Set<number>();
    const preguntas = section.preguntas.map(question => {
      record(question, ["id", "numero", "nombre", "criticidad"]);
      identifier(question.id);
      identifier(question.nombre);
      unique(questions, question.id);
      requireValid(Number.isSafeInteger(question.numero) && question.numero > 0,
        "Número de pregunta inválido.");
      unique(numbers, question.numero);
      requireValid(question.criticidad === undefined ||
        ["Critico", "No critico", "Condicional", "Por definir"].includes(question.criticidad),
        "Criticidad desconocida.");
      return Object.freeze({ ...question });
    });
    return Object.freeze({ ...section, preguntas: Object.freeze(preguntas) });
  });
  return Object.freeze({
    referencia,
    ...(source && { fuente: Object.freeze({ ...source }) }),
    opciones: Object.freeze(opciones), secciones: Object.freeze(secciones),
  });
}

// El catálogo no determina permisos, asignaciones ni precedencia entre faenas.
export function createChecklistCatalog(templates: readonly ChecklistTemplate[]) {
  list(templates, true);
  const entries = templates.map(copyTemplate);
  const versions = new Set<string>();
  for (const entry of entries) unique(versions, JSON.stringify(entry.referencia));

  function resolve(candidates: readonly ChecklistReference[]) {
    list(candidates);
    requireValid(candidates.length === 1, "Asignación de plantilla ambigua.");
    const ref = reference(candidates[0]);
    const template = entries.find(({ referencia }) =>
      referencia.codigo === ref.codigo && referencia.version === ref.version);
    requireValid(template, "Versión de plantilla desconocida.");
    return template;
  }

  function snapshot(candidates: readonly ChecklistReference[], submission: ChecklistSubmission): ChecklistSnapshot {
    const template = resolve(candidates);
    record(submission, ["referencia", "secciones"]);
    const ref = reference(submission.referencia);
    requireValid(resolve([ref]) === template, "La versión del envío no coincide con la asignada.");
    // Consultar el catálogo no habilita finalizar envíos con reglas sin definir.
    requireValid(!template.opciones.some(option => option.requiereObservacion === "pendiente" ||
      option.requiereMotivo === "pendiente"), "Requisitos de respuesta pendientes de definición.");
    list(submission.secciones);
    const remaining = new Map(template.secciones.map(section => [section.id, section]));
    const secciones = submission.secciones.map(group => {
      record(group, ["seccionId", "aplicabilidad", "respuestas"]);
      const section = remaining.get(group.seccionId);
      requireValid(section, "Sección desconocida o duplicada.");
      remaining.delete(group.seccionId);
      list(group.respuestas, true);
      requireValid(isApplicability(group.aplicabilidad), "Aplicabilidad desconocida.");
      requireValid(group.aplicabilidad !== "pendiente", "Aplicabilidad pendiente de confirmar.");
      const applies = group.aplicabilidad === "aplica";
      requireValid(applies || (section.aplicabilidad === "condicional" && !group.respuestas.length),
        "Aplicabilidad incompatible con la sección o sus respuestas.");
      const pending = new Map(section.preguntas.map(q => [q.id, q]));
      const respuestas = group.respuestas.map(answer => {
        record(answer, ["itemId", "item", "condicion", "criticidad", "cumple",
          "observacion", "motivoNoAplica", "foto", "fotos"]);
        const question = pending.get(answer.itemId);
        requireValid(question, "Pregunta duplicada o ajena a la sección.");
        pending.delete(answer.itemId);
        return copyAnswer(answer, question, template.opciones);
      });
      requireValid(!applies || !pending.size, "Faltan preguntas por responder.");
      return Object.freeze({ ...group, respuestas: Object.freeze(respuestas) });
    });
    requireValid(!remaining.size, "Falta una sección del checklist.");
    return Object.freeze({
      plantilla: copyTemplate(template),
      envio: Object.freeze({ referencia: ref, secciones: Object.freeze(secciones) }),
    });
  }

  return Object.freeze({ resolve, snapshot });
}

function copyAnswer(answer: ChecklistAnswer, question: ChecklistQuestion, options: readonly ChecklistOption[]) {
  const option = options.find(o => o.condicion === answer.condicion);
  requireValid(option && answer.item === question.nombre && answer.criticidad === question.criticidad &&
    answer.cumple === option.cumple, "Respuesta incompatible con la pregunta o versión.");
  requireValid(typeof answer.observacion === "string" &&
    (!option.requiereObservacion || answer.observacion.trim()) &&
    (answer.motivoNoAplica === undefined || typeof answer.motivoNoAplica === "string") &&
    (!option.requiereMotivo || answer.motivoNoAplica?.trim()), "Observación o justificación inválida.");
  requireValid(answer.foto === undefined || typeof answer.foto === "string", "Fotografía inválida.");
  if (answer.fotos !== undefined) {
    list(answer.fotos, true);
    answer.fotos.forEach(identifier);
    return Object.freeze({ ...answer, fotos: Object.freeze([...answer.fotos]) });
  }
  return Object.freeze({ ...answer });
}
