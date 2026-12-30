import { sameDocumentInstant, santiagoDay, storedDocumentEvidence, validDocumentLink } from "./vehicleDocuments";
import { checklistCatalog } from "../config/checklistCatalog";
import { assertPhysicalOrigin, physicalAnswers } from "../config/physicalEvidence";
import type { StoredChecklist } from "./checklistStorage.service";
import { historicalMapping, resolveMapping, rPrev05Mapping } from "../config/operationalMappings";
import type { ChecklistSubmission } from "../types/ChecklistTemplate";
import { assertChecklistContract } from "./inspectionChecklist";
import type { Inspection, TechnicalInspectionEvidence } from "../types/Inspection";
import { VEHICLE_CHECKLIST_ITEMS, VEHICLE_CHECKLIST_VERSION, isVehicleChecklistCondition } from "../config/vehicleChecklist";
import { isLegacyInspection } from "../utils/inspectionPermissions";
import { validIdentityFields, validStoredIdentity } from "../utils/inspectionVehicleIdentity";
import { formatCivilDate, formatInstantDate, isStoredInstant } from "../utils/dateFormatting";
import {
  getTechnicalInspectionValidity, isCivilDate, lastInspectionDay,
  MONTHLY_INSPECTION_VERSION, TECHNICAL_INSPECTION_VERSION,
} from "./technicalInspection.service";
import { getMaintenanceInfo } from "./preventiveMaintenance.service";
import { validateTolerance } from "./maintenanceTolerance";

// Las fechas externas solo se admiten en ausencia del nuevo registro histórico.
// Solo evidencia autorizada del mismo envío. Nunca completar con la ficha actual.
export type OperationalEvidence = Readonly<{
  inspectionId: string;
  vehicleId: string;
  diaEvaluacion: string;
  permisoVigenteHasta?: string;
  soapVigenteHasta?: string;
  extintores?: { readonly completos: boolean; readonly vigentesHasta: readonly string[] };
  parabrisasQuebrado?: boolean;
  aireAcondicionadoMalo?: boolean;
  lucesQuemadas?: boolean;
  objetivoPreventivo?: number;
}>;

type Finding = "cumple" | "critico" | "pendiente";

// Identificador técnico del diagnóstico. No sustituye a versionReglas del checklist.
export const R_PREV_05_DIAGNOSTIC_VERSION = "f07-rprev05-v7-diagnostico-1";

// Entrada de solo lectura. No es una Inspection definitiva ni una copia sellada.
export type OperationalDraft = Readonly<Pick<Inspection,
  "id" | "vehicleId" | "identidadVehicular" | "evidenciaRevisionTecnica" | "evidenciaDocumental" |
  "kilometrajeActual" | "kilometrajeAnterior" | "kilometrajeProximaMantencion" |
  "estadoProgramacionPreventiva" | "evidenciaTolerancia"> & {
    origen: "check-in";
    versionMotor: typeof R_PREV_05_DIAGNOSTIC_VERSION;
    versionChecklist: string;
    versionCorrespondencias: string;
    envio: ChecklistSubmission;
    // Copia autorizada de la revisión que aporta los detalles físicos.
    borrador?: StoredChecklist;
  }>;

function defect(value: unknown): Finding {
  return value === true ? "critico" : value === false ? "cumple" : "pendiente";
}

// Solo fechas civiles explícitas de último día vigente. El mes es exclusivo de F05.
function expiry(day: unknown, reference: unknown): Finding {
  if (!isCivilDate(day) || !isCivilDate(reference)) return "pendiente";
  return defect(day < reference);
}

function extinguishers(evidence?: OperationalEvidence): Finding {
  const group = evidence?.extintores;
  if (!group || !Array.isArray(group.vigentesHasta) || !group.vigentesHasta.length) return "pendiente";
  let complete = group.completos === true;
  for (const date of group.vigentesHasta) {
    const finding = expiry(date, evidence?.diaEvaluacion);
    if (finding === "critico") return finding;
    if (finding === "pendiente") complete = false;
  }
  return complete ? "cumple" : "pendiente";
}

function coherentDay(e?: TechnicalInspectionEvidence): boolean {
  // F08 proyecta el instante en Santiago. No derivar un día faltante ni usar la hora de revisión.
  return !!e && isCivilDate(e.diaEvaluacion) && isStoredInstant(e.fechaEvaluacion) &&
    formatInstantDate(e.fechaEvaluacion) === formatCivilDate(e.diaEvaluacion);
}

function technical(e?: TechnicalInspectionEvidence): Finding {
  if (!e || !coherentDay(e) || !isCivilDate(e.fechaDocumental) || e.motivo !== undefined) return "pendiente";
  if (e.versionCalculo === MONTHLY_INSPECTION_VERSION) {
    if (e.precision !== "mensual" || lastInspectionDay(e.mesDocumental) !== e.fechaDocumental) return "pendiente";
  } else if (e.versionCalculo !== TECHNICAL_INSPECTION_VERSION || e.mesDocumental !== undefined ||
      (e.precision !== undefined && e.precision !== "diaria")) return "pendiente";
  const calculated = getTechnicalInspectionValidity(e.fechaDocumental, e.diaEvaluacion);
  if (calculated.estado !== e.estado ||
      (e.diasRestantes !== undefined && calculated.diasRestantes !== e.diasRestantes)) return "pendiente";
  return defect(e.estado === "Vencida");
}

function originalItem(row: Inspection, id: string) {
  if (!Array.isArray(row.checklist) || row.versionChecklist !== VEHICLE_CHECKLIST_VERSION) return;
  const items = row.checklist.filter(item => item?.itemId === id);
  const item = items[0];
  if (items.length !== 1 || item.item !== VEHICLE_CHECKLIST_ITEMS.find(config => config.id === id)?.nombre ||
      !isVehicleChecklistCondition(item.condicion) ||
      item.cumple !== (item.condicion === "Bueno" ? true : item.condicion === "Malo" ? false : null)) return;
  return item;
}

function answer(row: Inspection, id: string): Finding {
  const item = originalItem(row, id);
  if (item?.condicion === "Malo") return "critico";
  if (item?.condicion === "Bueno") return "cumple";
  return "pendiente";
}

function preventive(row: Inspection | OperationalDraft, objective?: number): Finding {
  const km = row.kilometrajeActual;
  const previous = row.kilometrajeAnterior;
  const stored = row.kilometrajeProximaMantencion;
  const plan = row.estadoProgramacionPreventiva;
  const conflict = objective !== undefined && stored !== undefined && objective !== stored;
  if (km === undefined || (previous !== undefined &&
      (!Number.isSafeInteger(previous) || previous < 0 || previous > km))) return "pendiente";
  if (plan === undefined) {
    // Las inspecciones anteriores no distinguían la procedencia del objetivo.
    if ("envio" in row || conflict) return "pendiente";
  } else {
    // La captura preventiva comparte la referencia vehicular, no las fechas de F05.
    if (row.identidadVehicular?.version !== 1 || row.identidadVehicular.vehicleId !== row.vehicleId ||
        stored === undefined || (plan !== "registrada" && plan !== "datos_invalidos" &&
        plan !== "datos_contradictorios")) return "pendiente";
  }
  const info = getMaintenanceInfo({
    kilometraje: km, kilometrajeProximaMantencion: stored === undefined ? objective : stored,
  });
  // Una tolerancia original de 1 a 500 km es incompatible con una lectura de más de 500.
  if (info.situacion === "limite_superado") {
    return plan !== undefined && row.evidenciaTolerancia !== undefined ? "pendiente" : "critico";
  }
  // Una discrepancia externa impide acreditar cumplimiento, sin borrar un exceso histórico.
  if (conflict || (plan !== undefined && plan !== "registrada")) return "pendiente";
  if (info.situacion === "tolerancia_condicionada") {
    // G47 no acredita refrigerante y G45 no acredita el estado general.
    if ("envio" in row) return "pendiente";
    try {
      validateTolerance(row);
    } catch {
      return "pendiente";
    }
    // Las verificaciones desfavorables no constituyen por sí solas una undécima causa.
    return row.evidenciaTolerancia?.resultado === "Favorable" &&
      answer(row, "nivel_aceite") === "cumple" && answer(row, "nivel_refrigerante") === "cumple"
      ? "cumple" : "pendiente";
  }
  if (row.evidenciaTolerancia !== undefined || info.kilometrosExcedidos === null) return "pendiente";
  return "cumple";
}

const validId = (id: unknown) => typeof id === "string" && !!id && id.trim() === id;

// Solo para el diagnóstico v.7. Contrastar capturas vinculadas antes de evaluar
// vencimientos. Si dos discrepan sin corroboración, no elegir una por orden.
function temporalContext(row: OperationalDraft) {
  const documents = { ...row, identidadVehicular: undefined, evidenciaRevisionTecnica: undefined };
  const f07 = validDocumentLink(documents) ? row.evidenciaDocumental?.fechaEvaluacion : undefined;
  const f05 = coherentDay(row.evidenciaRevisionTecnica) ? row.evidenciaRevisionTecnica?.fechaEvaluacion : undefined;
  const f09 = row.identidadVehicular?.version === 1 && row.identidadVehicular.vehicleId === row.vehicleId
    ? row.identidadVehicular.capturedAt : undefined;
  const times = [f05, f07, f09].filter((at): at is string => !!at && isStoredInstant(at));
  const corroborated = times.find((at, i) => times.some((other, j) => i !== j && sameDocumentInstant(at, other)));
  const reference = times.length === 1 ? times[0] : corroborated;
  return {
    ...row,
    evidenciaRevisionTecnica: sameDocumentInstant(reference, f05) ? row.evidenciaRevisionTecnica : undefined,
    evidenciaDocumental: sameDocumentInstant(reference, f07) ? row.evidenciaDocumental : undefined,
    identidadVehicular: sameDocumentInstant(reference, f09) ? row.identidadVehicular : undefined,
    diasCaptura: reference ? [santiagoDay(reference)] : times.map(at => santiagoDay(at)),
  };
}

function documentRules(row: Inspection | OperationalDraft, context: boolean, docs?: OperationalEvidence) {
  const f05 = row.evidenciaRevisionTecnica;
  const dated = docs && isCivilDate(docs.diaEvaluacion) &&
    (!coherentDay(f05) || docs.diaEvaluacion === f05?.diaEvaluacion) ? docs : undefined;
  return {
    permisoCirculacion: expiry(dated?.permisoVigenteHasta, dated?.diaEvaluacion),
    soap: expiry(dated?.soapVigenteHasta, dated?.diaEvaluacion),
    revisionTecnica: context ? technical(f05) : "pendiente",
    extintores: extinguishers(dated),
  } as const;
}

function requireCompatible(ok: unknown): asserts ok {
  if (!ok) throw new Error("Referencias incompatibles para la evaluación operacional.");
}

function inspectDraft(row: OperationalDraft) {
  requireCompatible(row.versionMotor === R_PREV_05_DIAGNOSTIC_VERSION &&
    row.versionChecklist === rPrev05Mapping.plantilla.version &&
    row.versionCorrespondencias === rPrev05Mapping.versionCorrespondencias &&
    row.origen === "check-in" && validId(row.id) && !row.id.startsWith("LEGACY-") &&
    validId(row.vehicleId) && row.envio && !("checklist" in row) && !("vinculoChecklist" in row) &&
    !("versionReglas" in row) && !("legacyId" in row));
  const mapping = resolveMapping({
    plantilla: row.envio.referencia, versionCorrespondencias: row.versionCorrespondencias,
  });
  // Valida secciones, aplicabilidad y respuestas originales sin finalizar ni convertir el envío.
  const progress = checklistCatalog.progress([mapping.plantilla], row.envio);
  requireCompatible(mapping.estado === "pendiente" && progress.reglasPendientes);
  return mapping;
}

/** Diagnóstico de las diez condiciones. Sin lectura de sesión, reloj, inventario ni revisión humana. */
export function evaluateOperationalConditions(row: Inspection | OperationalDraft, evidence?: OperationalEvidence) {
  const draft = "envio" in row;
  const mapping = draft ? inspectDraft(row) : historicalMapping(row);
  if (!draft) {
    requireCompatible(!("versionMotor" in row) && !("borrador" in row) &&
      (row.versionChecklist === undefined || row.versionChecklist === VEHICLE_CHECKLIST_VERSION) &&
      (row.versionReglas === undefined || row.versionReglas === "1.0-provisional"));
    if (mapping || row.vinculoChecklist !== undefined) assertChecklistContract(row);
  }
  const identity = row.identidadVehicular;
  const observations = draft ? physicalAnswers(row.envio) : [];
  let referenceTime = row.evidenciaRevisionTecnica?.fechaEvaluacion;
  // Un envío sin complementos también puede estar omitiendo detalles guardados.
  // Solo los diagnósticos sin borrador ni detalles admiten el contrato anterior.
  if (draft && ("borrador" in row || observations.length > 0)) {
    const original = row.borrador;
    requireCompatible(original && original.estado === "borrador" &&
      validId(original.id) && validId(original.trabajadorId) && validId(original.trabajadorNombre) &&
      Number.isSafeInteger(original.revision) && original.revision > 0 &&
      validIdentityFields(original.vehiculo, row.vehicleId) && isStoredInstant(original.vehiculo.capturedAt) &&
      original.copia &&
      JSON.stringify(original.copia.plantilla) === JSON.stringify(checklistCatalog.resolve([row.envio.referencia])) &&
      JSON.stringify(original.copia.envio) === JSON.stringify(row.envio));
    assertPhysicalOrigin(observations, original);
    // La identidad del borrador se captura al crearlo, independientemente de F05.
    referenceTime = original.vehiculo.capturedAt;
  }
  const verified = draft
    ? validIdentityFields(identity, row.vehicleId) && sameDocumentInstant(identity.capturedAt, referenceTime)
    : validStoredIdentity(row);
  const identidad = identity === undefined ? "sin_captura" : verified ? "verificada" : "inconsistente";
  // Una referencia explícita a otra ficha impide atribuir el envío al vehículo.
  // Otros errores de F09 impiden el resultado favorable sin borrar causas independientes.
  const context = validId(row.id) && validId(row.vehicleId) && row.origen === "check-in" &&
    (draft || !isLegacyInspection(row)) && (identity?.vehicleId === undefined || identity.vehicleId === row.vehicleId);
  const extra = context && evidence?.inspectionId === row.id && evidence.vehicleId === row.vehicleId
    ? evidence : undefined;
  const temporal = draft ? temporalContext(row) : undefined;
  const docs = !draft && row.evidenciaDocumental === undefined ? extra :
    context ? storedDocumentEvidence(temporal ?? row) : undefined;
  const physicalDayMatches = !draft || (!!extra && isCivilDate(extra.diaEvaluacion) &&
    temporal?.diasCaptura.every(day => day === extra.diaEvaluacion));
  // En v.7 solo los defectos específicos acreditados de forma independiente
  // permiten afirmar una falla. No inferir cumplimiento de una respuesta genérica.
  function physical(cause: "luces" | "parabrisas" | "aireAcondicionado",
    source: "lucesQuemadas" | "parabrisasQuebrado" | "aireAcondicionadoMalo"): Finding {
    const value = extra?.[source];
    if (!draft) return defect(value);
    if (!mapping || !context) return "pendiente";
    const sources: readonly string[] = mapping.causas[cause].fuentes;
    const field = cause === "luces" ? "luzQuemada" : source;
    const linked = mapping.preguntas.filter(q => q.seccionId === "general" && q.aplicabilidad === "fija" &&
      q.operacional?.estado === "confirmada" && q.operacional.causa === cause);
    if (!sources.includes(source) || !linked.length) return "pendiente";
    // Una observación parcial no descarta una falla independiente ya acreditada.
    if (physicalDayMatches && value === true) return "critico";
    const failure = observations.some(answer => linked.some(q => q.preguntaId === answer.itemId) &&
      answer.complementos?.some(entry => entry.id === answer.itemId + "." + field && entry.valor === true));
    return failure && verified ? "critico" : "pendiente";
  }
  const reglas = {
    ...documentRules(temporal ?? row, context, docs),
    neumaticos: context && !draft ? answer(row, "neumaticos") : "pendiente",
    parabrisas: physical("parabrisas", "parabrisasQuebrado"),
    aireAcondicionado: physical("aireAcondicionado", "aireAcondicionadoMalo"),
    // Una falla genérica de luces no identifica una ampolleta quemada.
    luces: !draft && extra?.lucesQuemadas === false && answer(row, "luces") !== "cumple"
      ? "pendiente" : physical("luces", "lucesQuemadas"),
    frenos: context && !draft ? answer(row, "frenos") : "pendiente",
    mantencionPreventiva: context ? preventive(row, extra?.objetivoPreventivo) : "pendiente",
  } as const;
  const keys = Object.keys(reglas) as (keyof typeof reglas)[];
  const criticas = keys.filter(key => reglas[key] === "critico");
  const pendientes = keys.filter(key => reglas[key] === "pendiente");
  const checklistCompleto = !draft && context && Array.isArray(row.checklist) &&
    row.checklist.length === VEHICLE_CHECKLIST_ITEMS.length &&
    VEHICLE_CHECKLIST_ITEMS.every(({ id }) => {
      const item = originalItem(row, id);
      return !!item && (item.condicion === "Bueno" ||
        (typeof item.observacion === "string" && !!item.observacion.trim() &&
         (item.condicion !== "No aplica" || (typeof item.motivoNoAplica === "string" && !!item.motivoNoAplica.trim()))));
    });
  const resultado = criticas.length ? "incumplimiento_critico" :
    pendientes.length || !checklistCompleto || identidad === "inconsistente"
      ? "informacion_insuficiente" : "condiciones_evaluadas_cumplidas";
  return { resultado, reglas, criticas, pendientes, checklistCompleto, identidad } as const;
}
