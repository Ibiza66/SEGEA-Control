import { storedDocumentEvidence } from "./vehicleDocuments";
import type { Inspection, TechnicalInspectionEvidence } from "../types/Inspection";
import { VEHICLE_CHECKLIST_ITEMS, VEHICLE_CHECKLIST_VERSION, isVehicleChecklistCondition } from "../config/vehicleChecklist";
import { isLegacyInspection } from "../utils/inspectionPermissions";
import { validStoredIdentity } from "../utils/inspectionVehicleIdentity";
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

function preventive(row: Inspection, objective?: number): Finding {
  const km = row.kilometrajeActual;
  const previous = row.kilometrajeAnterior;
  const stored = row.kilometrajeProximaMantencion;
  const plan = row.estadoProgramacionPreventiva;
  const conflict = objective !== undefined && stored !== undefined && objective !== stored;
  if (km === undefined || (previous !== undefined &&
      (!Number.isSafeInteger(previous) || previous < 0 || previous > km))) return "pendiente";
  if (plan === undefined) {
    // Las inspecciones anteriores no distinguían la procedencia del objetivo.
    if (conflict) return "pendiente";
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

/** Diagnóstico de las diez condiciones. Sin lectura de sesión, reloj, inventario ni revisión humana. */
export function evaluateOperationalConditions(row: Inspection, evidence?: OperationalEvidence) {
  const identity = row.identidadVehicular;
  const identidad = identity === undefined ? "sin_captura" :
    validStoredIdentity(row) ? "verificada" : "inconsistente";
  // Una referencia explícita a otra ficha impide atribuir el envío al vehículo.
  // Otros errores de F09 impiden el resultado favorable sin borrar causas independientes.
  const context = validId(row.id) && validId(row.vehicleId) && row.origen === "check-in" &&
    !isLegacyInspection(row) && (identity?.vehicleId === undefined || identity.vehicleId === row.vehicleId);
  const extra = context && evidence?.inspectionId === row.id && evidence.vehicleId === row.vehicleId
    ? evidence : undefined;
  // Las fechas complementarias tienen su propio día explícito. Solo un día F05
  // verificable permite detectar discrepancias. Ninguna fecha se rellena desde otra fuente.
  const f05 = row.evidenciaRevisionTecnica;
  const docs = row.evidenciaDocumental === undefined ? extra :
    context ? storedDocumentEvidence(row) : undefined;
  const dated = docs && isCivilDate(docs.diaEvaluacion) &&
    (!coherentDay(f05) || docs.diaEvaluacion === f05?.diaEvaluacion) ? docs : undefined;
  const lights = answer(row, "luces");
  const reglas = {
    permisoCirculacion: expiry(dated?.permisoVigenteHasta, dated?.diaEvaluacion),
    soap: expiry(dated?.soapVigenteHasta, dated?.diaEvaluacion),
    revisionTecnica: context ? technical(f05) : "pendiente",
    extintores: extinguishers(dated),
    neumaticos: context ? answer(row, "neumaticos") : "pendiente",
    parabrisas: defect(extra?.parabrisasQuebrado),
    aireAcondicionado: defect(extra?.aireAcondicionadoMalo),
    // Una falla genérica de luces no identifica una ampolleta quemada.
    luces: extra?.lucesQuemadas === false && lights !== "cumple" ? "pendiente" : defect(extra?.lucesQuemadas),
    frenos: context ? answer(row, "frenos") : "pendiente",
    mantencionPreventiva: context ? preventive(row, extra?.objetivoPreventivo) : "pendiente",
  } as const;
  const keys = Object.keys(reglas) as (keyof typeof reglas)[];
  const criticas = keys.filter(key => reglas[key] === "critico");
  const pendientes = keys.filter(key => reglas[key] === "pendiente");
  const checklistCompleto = context && Array.isArray(row.checklist) &&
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
