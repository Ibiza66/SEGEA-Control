import { checklistCatalog, PROVISIONAL_REFERENCE } from "./checklistCatalog";
import { isLegacyInspection } from "../utils/inspectionPermissions";
import type { ChecklistReference } from "../types/ChecklistTemplate";
import type { Inspection } from "../types/Inspection";
import type { evaluateOperationalConditions, OperationalEvidence } from "../services/operationalEvaluation.service";
import type { VehicleDocuments } from "../services/vehicleDocuments";

// El motor solo aporta los nombres de las causas en compilación. Este catálogo
// describe fuentes, nunca interpreta respuestas ni decide la salida a terreno.
type Cause = keyof ReturnType<typeof evaluateOperationalConditions>["reglas"];
type Status = "confirmada" | "pendiente";
type Requirement = "luz_quemada" | "separar_alarma" | "rotura" | "separar_calefaccion"
  | "alcance_neumaticos" | "alcance_baliza" | "alcance_frenos"
  | "aceite" | "refrigerante" | "estado_general";
type Source = `evidenciaDocumental.registro.${keyof VehicleDocuments}`
  | keyof Pick<Inspection, "evidenciaRevisionTecnica" | "kilometrajeActual" |
    "kilometrajeProximaMantencion" | "evidenciaTolerancia" | "checklist">
  | keyof Pick<OperationalEvidence, "parabrisasQuebrado" | "aireAcondicionadoMalo" | "lucesQuemadas">;

export type MappingReference = Readonly<{
  plantilla: ChecklistReference;
  versionCorrespondencias: string;
}>;

export type QuestionReference = MappingReference & Readonly<{
  seccionId: string;
  preguntaId: string;
}>;

type Link = Readonly<{
  causa: Cause;
  estado: Status;
  complementos: readonly Requirement[];
}>;
type QuestionMapping = QuestionReference & Readonly<{
  aplicabilidad: "fija" | "condicional";
  operacional: Link | null;
}>;
type Evidence = Readonly<{
  fuentes: readonly Source[];
  // Solo dentro de la tolerancia determinada por F06.
  controlesTolerancia?: readonly Requirement[];
}>;

const evidence = {
  permisoCirculacion: { fuentes: ["evidenciaDocumental.registro.permisoVigenteHasta"] },
  soap: { fuentes: ["evidenciaDocumental.registro.soapVigenteHasta"] },
  revisionTecnica: { fuentes: ["evidenciaRevisionTecnica"] },
  extintores: { fuentes: ["evidenciaDocumental.registro.extintores", "evidenciaDocumental.registro.completos"] },
  neumaticos: { fuentes: ["checklist"] },
  parabrisas: { fuentes: ["parabrisasQuebrado"] },
  aireAcondicionado: { fuentes: ["aireAcondicionadoMalo"] },
  luces: { fuentes: ["checklist", "lucesQuemadas"] },
  frenos: { fuentes: ["checklist"] },
  mantencionPreventiva: {
    fuentes: ["kilometrajeActual", "kilometrajeProximaMantencion", "evidenciaTolerancia"],
    controlesTolerancia: ["aceite", "refrigerante", "estado_general"],
  },
} as const satisfies Record<Cause, Evidence>;

// Las versiones publicadas se conservan. Una revisión requiere otra entrada.
export const provisionalMapping = Object.freeze({
  plantilla: PROVISIONAL_REFERENCE, versionCorrespondencias: "f07-provisional-1",
});
export const rPrev05Mapping = Object.freeze({
  plantilla: Object.freeze({ codigo: "R-PREV-05", version: "7" }),
  versionCorrespondencias: "f07-rprev05-v7-1",
});

function link(causa: Cause, estado: Status, ...complementos: Requirement[]): Link {
  return Object.freeze({ causa, estado, complementos: Object.freeze(complementos) });
}

// La confirmación describe la relación documental, no una equivalencia
// automática de Bueno/Malo/No Aplica/Falta Colocar con el resultado de F07.
type Entry = readonly [seccion: string, pregunta: string, relacion: Link];
const provisional: Entry[] = [
  ["general", "neumaticos", link("neumaticos", "confirmada")],
  ["general", "luces", link("luces", "confirmada", "luz_quemada")],
  ["general", "frenos", link("frenos", "confirmada")],
  ["general", "nivel_aceite", link("mantencionPreventiva", "confirmada", "aceite")],
  ["general", "nivel_refrigerante", link("mantencionPreventiva", "confirmada", "refrigerante")],
];

const enterprise: Entry[] = [
  ...["general.01", "general.02", "general.03", "general.04", "general.05"].map(
    (id): Entry => ["general", id, link("luces", "confirmada", "luz_quemada")]),
  ["general", "general.06", link("luces", "confirmada", "luz_quemada", "separar_alarma")],
  ["general", "general.07", link("luces", "pendiente", "alcance_baliza")],
  ["general", "general.09", link("neumaticos", "confirmada")],
  ["general", "general.11", link("neumaticos", "pendiente", "alcance_neumaticos")],
  ["general", "general.12", link("neumaticos", "pendiente", "alcance_neumaticos")],
  ["general", "general.26", link("parabrisas", "confirmada", "rotura")],
  ["general", "general.27", link("aireAcondicionado", "confirmada", "separar_calefaccion")],
  ["general", "general.32", link("frenos", "pendiente", "alcance_frenos")],
  ["general", "general.33", link("frenos", "pendiente", "alcance_frenos")],
  ["general", "general.46", link("mantencionPreventiva", "confirmada", "aceite")],
  ["general", "general.47", link("mantencionPreventiva", "pendiente", "refrigerante")],
  ["general", "general.48", link("frenos", "pendiente", "alcance_frenos")],
  ["especial", "especial.07", link("neumaticos", "pendiente", "alcance_neumaticos")],
];

function check(ok: unknown): asserts ok {
  if (!ok) throw new Error("Correspondencia operacional inexistente, ambigua o incompatible.");
}

function build(ref: MappingReference, entries: readonly Entry[], estado: "provisional" | "pendiente",
  correctivas: "provisionales" | "pendientes") {
  const template = checklistCatalog.resolve([ref.plantilla]);
  const links = new Map<string, Link>();
  for (const [section, id, relation] of entries) {
    check(!links.has(id) && template.secciones.some(s =>
      s.id === section && s.preguntas.some(q => q.id === id)));
    links.set(id, relation);
  }
  const preguntas: QuestionMapping[] = template.secciones.flatMap(s =>
    s.preguntas.map(q => Object.freeze({
      ...ref, seccionId: s.id, preguntaId: q.id, aplicabilidad: s.aplicabilidad,
      operacional: links.get(q.id) ?? null,
    })));
  return Object.freeze({
    ...ref, preguntas: Object.freeze(preguntas), causas: evidence,
    completitud: template.referencia, correctivas, estado,
  });
}

for (const item of Object.values(evidence)) {
  Object.freeze(item.fuentes);
  if ("controlesTolerancia" in item) Object.freeze(item.controlesTolerancia);
  Object.freeze(item);
}
Object.freeze(evidence);

const catalog = [
  build(provisionalMapping, provisional, "provisional", "provisionales"),
  build(rPrev05Mapping, enterprise, "pendiente", "pendientes"),
];

// Solo se aceptan referencias, nunca reglas suministradas por la interfaz.
function exactRecord(value: object, keys: string[]) {
  check(value && [Object.prototype, null].includes(Object.getPrototypeOf(value)) &&
    Reflect.ownKeys(value).length === keys.length && keys.every(key => {
      const field = Object.getOwnPropertyDescriptor(value, key);
      return field?.enumerable && "value" in field;
    }));
}

export function resolveMapping(ref: MappingReference) {
  exactRecord(ref, ["plantilla", "versionCorrespondencias"]);
  exactRecord(ref.plantilla, ["codigo", "version"]);
  const template = checklistCatalog.resolve([ref.plantilla]);
  const matches = catalog.filter(entry => entry.versionCorrespondencias === ref.versionCorrespondencias);
  check(matches.length === 1 && matches[0].plantilla.codigo === template.referencia.codigo &&
    matches[0].plantilla.version === template.referencia.version);
  return matches[0];
}

export function resolveQuestions(ref: MappingReference, requests: readonly QuestionReference[]) {
  const mapping = resolveMapping(ref);
  check(Array.isArray(requests) && requests.length > 0 && requests.length <= mapping.preguntas.length &&
    Object.getPrototypeOf(requests) === Array.prototype && Reflect.ownKeys(requests).length === requests.length + 1);
  const selected = new Set<QuestionMapping>();
  for (let index = 0; index < requests.length; index++) {
    const field = Object.getOwnPropertyDescriptor(requests, index);
    check(field?.enumerable && "value" in field);
    const request = requests[index];
    exactRecord(request, ["plantilla", "versionCorrespondencias", "seccionId", "preguntaId"]);
    const { plantilla, versionCorrespondencias, seccionId, preguntaId } = request;
    check(resolveMapping({ plantilla, versionCorrespondencias }) === mapping);
    const item = mapping.preguntas.find(q => q.seccionId === seccionId && q.preguntaId === preguntaId);
    check(item && !selected.has(item));
    selected.add(item);
  }
  return Object.freeze([...selected]);
}

export function historicalMapping(row: Inspection) {
  if (row.versionCorrespondencias === undefined) return undefined;
  check(row.origen === "check-in" && !isLegacyInspection(row) &&
    row.versionChecklist === PROVISIONAL_REFERENCE.version);
  const plantilla = row.vinculoChecklist === undefined ? PROVISIONAL_REFERENCE : row.vinculoChecklist.referencia;
  const mapping = resolveMapping({ plantilla, versionCorrespondencias: row.versionCorrespondencias });
  check(mapping.estado === "provisional" && plantilla.version === row.versionChecklist);
  return mapping;
}
