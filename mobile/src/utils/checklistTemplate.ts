import { isCivilDate } from "../services/technicalInspection.service";
import { physicalFields, validatePhysicalFields } from "../config/physicalEvidence";
import type {
  Applicability, ChecklistAnswer, ChecklistOption, ChecklistQuestion, ChecklistReference,
  ChecklistSnapshot, ChecklistSubmission, ChecklistTemplate, ChecklistProgress, QuestionRule,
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

function copyRules(rules: readonly QuestionRule[], conditions: Set<string>) {
  list(rules);
  const remaining = new Set(conditions);
  const result = rules.map(rule => {
    record(rule, ["condicion", "estado", "observacion", "fotografia", "justificacion", "campos"]);
    requireValid(remaining.delete(rule.condicion), "Regla duplicada o de otra opción.");
    if (rule.estado !== "permitida") {
      record(rule, ["condicion", "estado"]);
      requireValid(rule.estado === "pendiente" || rule.estado === "prohibida", "Estado de regla inválido.");
      return Object.freeze({ ...rule });
    }
    requireValid(typeof rule.observacion === "boolean" && typeof rule.fotografia === "boolean" &&
      typeof rule.justificacion === "boolean", "Requisitos sin confirmar.");
    list(rule.campos, true);
    const ids = new Set<string>();
    const campos = rule.campos.map(field => {
      record(field, ["id", "tipo"]);
      identifier(field.id);
      unique(ids, field.id);
      requireValid(["texto", "booleano", "numero"].includes(field.tipo), "Tipo de campo desconocido.");
      return Object.freeze({ ...field });
    });
    return Object.freeze({ ...rule, campos: Object.freeze(campos) });
  });
  requireValid(!remaining.size && result.some(rule => rule.estado !== "prohibida"),
    "Configuración de respuestas incompleta o sin opciones disponibles.");
  return Object.freeze(result);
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
      record(question, ["id", "numero", "nombre", "criticidad", "requisitos"]);
      identifier(question.id);
      identifier(question.nombre);
      unique(questions, question.id);
      requireValid(Number.isSafeInteger(question.numero) && question.numero > 0,
        "Número de pregunta inválido.");
      unique(numbers, question.numero);
      requireValid(question.criticidad === undefined ||
        ["Critico", "No critico", "Condicional", "Por definir"].includes(question.criticidad),
        "Criticidad desconocida.");
      if (question.requisitos === undefined) return Object.freeze({ ...question });
      return Object.freeze({ ...question, requisitos: copyRules(question.requisitos, conditions) });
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

  function start(candidates: readonly ChecklistReference[]): ChecklistSubmission {
    const template = resolve(candidates);
    return Object.freeze({
      referencia: template.referencia,
      secciones: Object.freeze(template.secciones.map(section => Object.freeze({
        seccionId: section.id,
        aplicabilidad: section.aplicabilidad === "fija" ? "aplica" as const : "pendiente" as const,
        respuestas: Object.freeze([]),
      }))),
    });
  }

  // Una sola validación para borrador, progreso y copia final. Los datos
  // incompatibles se rechazan. La información aún no ingresada se enumera.
  function inspect(candidates: readonly ChecklistReference[], submission: ChecklistSubmission) {
    const template = resolve(candidates);
    record(submission, ["referencia", "secciones"]);
    const ref = reference(submission.referencia);
    requireValid(resolve([ref]) === template, "La versión del envío no coincide con la asignada.");
    list(submission.secciones);
    const remaining = new Map(template.secciones.map(section => [section.id, section]));
    const seccionesPendientes: string[] = [];
    const faltantes: { itemId: string; motivos: readonly string[] }[] = [];
    let aplicables = 0;
    let respondidas = 0;
    const reglasPendientes = template.opciones.some(option =>
      option.requiereObservacion === "pendiente" || option.requiereMotivo === "pendiente") ||
      template.secciones.some(s => s.preguntas.some(q => q.requisitos?.some(r => r.estado === "pendiente")));

    const secciones = submission.secciones.map(group => {
      record(group, ["seccionId", "aplicabilidad", "respuestas"]);
      const section = remaining.get(group.seccionId);
      requireValid(section, "Sección desconocida o duplicada.");
      remaining.delete(group.seccionId);
      list(group.respuestas, true);
      requireValid(isApplicability(group.aplicabilidad), "Aplicabilidad desconocida.");
      const applies = group.aplicabilidad === "aplica";
      requireValid(applies || (section.aplicabilidad === "condicional" && !group.respuestas.length),
        "Aplicabilidad incompatible con la sección o sus respuestas.");
      if (group.aplicabilidad === "pendiente") seccionesPendientes.push(section.id);
      if (applies) aplicables += section.preguntas.length;
      const pending = new Map(section.preguntas.map(q => [q.id, q]));
      const respuestas = group.respuestas.map(answer => {
        record(answer, ["itemId", "item", "condicion", "criticidad", "cumple",
          "observacion", "motivoNoAplica", "foto", "fotos", "justificacion", "complementos"]);
        const question = pending.get(answer.itemId);
        requireValid(question, "Pregunta duplicada o ajena a la sección.");
        pending.delete(answer.itemId);
        const motivos: string[] = [];
        const optional = answer.complementos === undefined ? [] : physicalFields(ref, section.id, question.id);
        const copy = copyAnswer(answer, question, template.opciones, motivos, optional);
        respondidas++;
        if (motivos.length) faltantes.push(Object.freeze({ itemId: question.id, motivos: Object.freeze(motivos) }));
        return copy;
      });
      if (applies) {
        for (const itemId of pending.keys()) {
          faltantes.push(Object.freeze({ itemId, motivos: Object.freeze(["respuesta"]) }));
        }
      }
      return Object.freeze({ ...group, respuestas: Object.freeze(respuestas) });
    });
    requireValid(!remaining.size, "Falta una sección del checklist.");
    const completas = aplicables - faltantes.length;
    const total = seccionesPendientes.length ? null : aplicables;
    const progreso: ChecklistProgress = Object.freeze({
      aplicables, respondidas, completas, total,
      porcentajeRespondido: total ? Math.floor(100 * respondidas / total) : null,
      porcentaje: total ? Math.floor(100 * completas / total) : null,
      seccionesPendientes: Object.freeze(seccionesPendientes), reglasPendientes,
      faltantes: Object.freeze(faltantes),
      finalizable: !reglasPendientes && total !== null && total > 0 && !faltantes.length,
    });
    return { template, progreso, envio: Object.freeze({ referencia: ref, secciones: Object.freeze(secciones) }) };
  }

  function progress(candidates: readonly ChecklistReference[], draft: ChecklistSubmission) {
    return inspect(candidates, draft).progreso;
  }

  function changeApplicability(candidates: readonly ChecklistReference[], draft: ChecklistSubmission,
    sectionId: string, state: Applicability) {
    const { envio } = inspect(candidates, draft);
    requireValid(envio.secciones.some(s => s.seccionId === sectionId), "Sección desconocida.");
    const secciones = envio.secciones.map(group =>
      group.seccionId !== sectionId || group.aplicabilidad === state ? group :
        { ...group, aplicabilidad: state, respuestas: [] });
    return inspect(candidates, { ...envio, secciones }).envio;
  }

  // Reemplazo íntegro. Nunca fusionar adjuntos o justificaciones de una opción anterior.
  function replaceAnswer(candidates: readonly ChecklistReference[], draft: ChecklistSubmission,
    sectionId: string, itemId: string, answer: ChecklistAnswer | null) {
    const { template, envio } = inspect(candidates, draft);
    const section = template.secciones.find(s => s.id === sectionId);
    requireValid(section?.preguntas.some(q => q.id === itemId), "Referencia de pregunta incompatible.");
    const secciones = envio.secciones.map(group => {
      if (group.seccionId !== sectionId) return group;
      requireValid(group.aplicabilidad === "aplica", "La sección no está activa.");
      const respuestas = [...group.respuestas];
      const index = respuestas.findIndex(a => a.itemId === itemId);
      if (answer === null) {
        if (index >= 0) respuestas.splice(index, 1);
      } else {
        requireValid(Object.getOwnPropertyDescriptor(answer, "itemId")?.value === itemId,
          "La respuesta pertenece a otra pregunta.");
        respuestas[index < 0 ? respuestas.length : index] = answer;
      }
      return { ...group, respuestas };
    });
    return inspect(candidates, { ...envio, secciones }).envio;
  }

  function snapshot(candidates: readonly ChecklistReference[], submission: ChecklistSubmission): ChecklistSnapshot {
    const { template, envio, progreso } = inspect(candidates, submission);
    requireValid(!progreso.reglasPendientes, "Requisitos de respuesta pendientes de definición.");
    requireValid(!progreso.seccionesPendientes.length, "Aplicabilidad pendiente de confirmar.");
    requireValid(progreso.finalizable, "Faltan respuestas o datos obligatorios.");
    return Object.freeze({ plantilla: copyTemplate(template), envio });
  }

  function copyDraft(candidates: readonly ChecklistReference[], draft: ChecklistSubmission): ChecklistSnapshot {
    const { template, envio } = inspect(candidates, draft);
    return Object.freeze({ plantilla: copyTemplate(template), envio });
  }

  return Object.freeze({ resolve, start, progress, changeApplicability, replaceAnswer, copyDraft, snapshot });
}

function copyAnswer(answer: ChecklistAnswer, question: ChecklistQuestion, options: readonly ChecklistOption[],
  missing: string[], optional: ReturnType<typeof physicalFields>): ChecklistAnswer {
  const option = options.find(o => o.condicion === answer.condicion);
  requireValid(option && answer.item === question.nombre && answer.criticidad === question.criticidad &&
    answer.cumple === option.cumple, "Respuesta incompatible con la pregunta o versión.");
  const rule = question.requisitos?.find(r => r.condicion === answer.condicion);
  requireValid(rule || !("justificacion" in answer || "complementos" in answer),
    "Campos ajenos a la versión de la pregunta.");
  requireValid(!rule || option.requiereMotivo === true || answer.motivoNoAplica === undefined,
    "Motivo no configurado para la respuesta.");
  requireValid(rule?.estado !== "prohibida", "Respuesta no admitida para esta pregunta.");
  const confirmed = rule?.estado === "permitida" ? rule : undefined;
  if (rule?.estado === "pendiente" || option.requiereObservacion === "pendiente" ||
      option.requiereMotivo === "pendiente") missing.push("regla");

  requireValid(typeof answer.observacion === "string" &&
    (answer.motivoNoAplica === undefined || typeof answer.motivoNoAplica === "string") &&
    (answer.justificacion === undefined || (confirmed && typeof answer.justificacion === "string")),
    "Observación o justificación inválida.");
  if ((option.requiereObservacion === true || confirmed?.observacion) &&
      !answer.observacion.trim()) missing.push("observacion");
  if (option.requiereMotivo === true && !answer.motivoNoAplica?.trim()) missing.push("motivoNoAplica");
  if (confirmed?.justificacion && !answer.justificacion?.trim()) missing.push("justificacion");

  requireValid(answer.foto === undefined || typeof answer.foto === "string", "Fotografía inválida.");
  if (answer.fotos !== undefined) {
    list(answer.fotos, true);
    answer.fotos.forEach(identifier);
  }
  if (confirmed?.fotografia && !answer.foto?.trim() && !answer.fotos?.length) missing.push("fotografia");

  const physical = rule?.estado === "pendiente" && optional.length > 0;
  const fields = new Map((physical ? optional : confirmed?.campos)?.map(field => [field.id, field.tipo]));
  if (answer.complementos !== undefined) {
    requireValid(confirmed || physical, "Campos complementarios sin configuración.");
    list(answer.complementos, true);
  }
  const values = answer.complementos?.map(field => {
    record(field, ["id", "valor"]);
    const type = fields.get(field.id);
    requireValid(type, "Campo complementario desconocido o duplicado.");
    fields.delete(field.id);
    const value = field.valor;
    requireValid(type === "texto" ? typeof value === "string" :
      type === "numero" ? Number.isFinite(value) : typeof value === "boolean",
      "Valor complementario incompatible.");
    if (typeof value === "string" && !value.trim()) missing.push("campo:" + field.id);
    return Object.freeze({ ...field });
  });
  if (physical) validatePhysicalFields(answer);
  else for (const id of fields.keys()) missing.push("campo:" + id);
  return Object.freeze({
    ...answer,
    ...(answer.fotos && { fotos: Object.freeze([...answer.fotos]) }),
    ...(values && { complementos: Object.freeze(values) }),
  });
}
