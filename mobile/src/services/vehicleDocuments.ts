import { uniquePreventiveIndex } from "./preventiveMaintenance.service";
import type { Inspection } from "../types/Inspection";
import { formatInstantDate, isStoredInstant } from "../utils/dateFormatting";
import { isCivilDate } from "./technicalInspection.service";

export type Extinguisher = Readonly<{ id: string; ubicacion: string; vigenteHasta?: string }>;
export type VehicleDocuments = Readonly<{
  permisoVigenteHasta?: string;
  soapVigenteHasta?: string;
  extintores: readonly Extinguisher[];
  completos: boolean;
}>;

export type DocumentSnapshot = Readonly<{
  version: 1;
  inspectionId: string;
  vehicleId: string;
  fechaEvaluacion: string;
  diaEvaluacion: string;
  registro: VehicleDocuments;
}>;

export function santiagoDay(at: string) {
  return formatInstantDate(at).split("-").reverse().join("-");
}

export function documentStatus(value: unknown, day: string) {
  if (value === undefined) return "Sin registrar";
  if (!isCivilDate(value)) return "Fecha inválida";
  if (!isCivilDate(day)) return "Sin verificar";
  return value < day ? "Vencido" : value === day ? "Vigente hasta hoy" : "Vigente";
}

const text = (value: unknown): value is string =>
  typeof value === "string" && !!value && value.trim() === value;

export function uniqueUnit(unit: Extinguisher, units: readonly Extinguisher[]) {
  return text(unit?.id) && text(unit.ubicacion) && uniquePreventiveIndex(units, unit.id) >= 0;
}

export function validateDocuments(data: VehicleDocuments) {
  if (!data || !Array.isArray(data.extintores) || typeof data.completos !== "boolean" ||
      (data.completos && !data.extintores.length) ||
      !data.extintores.every(unit => uniqueUnit(unit, data.extintores))) {
    throw new Error("Revise el listado de extintores, sus identificadores únicos y ubicaciones.");
  }
  const dates = [data.permisoVigenteHasta, data.soapVigenteHasta, ...data.extintores.map(u => u.vigenteHasta)];
  if (dates.some(day => day !== undefined && !isCivilDate(day))) {
    throw new Error("Ingrese fechas completas y válidas o deje el vencimiento sin registrar.");
  }
}

// Proyectar solo campos documentales. Un dato de tipo incompatible jamás acredita vigencia.
export function documentFields(data?: VehicleDocuments): VehicleDocuments {
  const date = (value: unknown) => value === undefined || typeof value === "string" ? value : "";
  const units: readonly Extinguisher[] = Array.isArray(data?.extintores) ? data.extintores : [];
  return {
    permisoVigenteHasta: date(data?.permisoVigenteHasta),
    soapVigenteHasta: date(data?.soapVigenteHasta),
    completos: data?.completos === true && units.length > 0,
    extintores: units.map(unit => ({
      // Los identificadores numéricos dañados solo bloquean colisiones, nunca acreditan una unidad.
      id: typeof unit?.id === "string" && !units.some(other =>
        typeof other?.id === "number" && String(other.id) === unit.id) ? unit.id : "",
      ubicacion: typeof unit?.ubicacion === "string" ? unit.ubicacion : "",
      vigenteHasta: date(unit?.vigenteHasta),
    })),
  };
}

// F08 valida el calendario, la hora y la zona. Date.parse solo compara segundos
// completos en formato estándar. Conservar aparte la precisión submilisegundo.
function instantKey(value: unknown) {
  if (typeof value !== "string" || !isStoredInstant(value)) return;
  const normalized = value.replace(/([+-]\d{2})(\d{2})$/, "$1:$2")
    .replace(/([+-]\d{2})$/, "$1:00");
  const fraction = normalized.match(/\.(\d+)/)?.[1].replace(/0+$/, "") ?? "";
  const wholeSecond = normalized.replace(/\.\d+/, "").replace(/(T\d{2}:\d{2})(?=Z|[+-])/, "$1:00");
  const milliseconds = Date.parse(wholeSecond);
  return Number.isFinite(milliseconds) ? milliseconds + "/" + fraction : undefined;
}

export function sameDocumentInstant(first: unknown, second: unknown) {
  const key = instantKey(first);
  return key !== undefined && key === instantKey(second);
}

// Una evidencia ajena incompleta no constituye un reloj de referencia.
// Dos instantes verificables del mismo envío sí deben coincidir.
function compatibleInstant(reference: unknown, captured: string) {
  return !isStoredInstant(reference) || sameDocumentInstant(reference, captured);
}

type DocumentContext = Pick<Inspection, "id" | "vehicleId" | "evidenciaDocumental" |
  "identidadVehicular" | "evidenciaRevisionTecnica">;

export function validDocumentLink(row: DocumentContext) {
  const e = row.evidenciaDocumental;
  return !!e && e.version === 1 && text(e.inspectionId) && e.inspectionId === row.id &&
    text(e.vehicleId) && e.vehicleId === row.vehicleId && instantKey(e.fechaEvaluacion) !== undefined &&
    e.diaEvaluacion === santiagoDay(e.fechaEvaluacion) &&
    (!row.identidadVehicular || (compatibleInstant(row.identidadVehicular.capturedAt, e.fechaEvaluacion) &&
      (row.identidadVehicular.vehicleId === undefined || row.identidadVehicular.vehicleId === row.vehicleId))) &&
    compatibleInstant(row.evidenciaRevisionTecnica?.fechaEvaluacion, e.fechaEvaluacion) &&
    !!e.registro && typeof e.registro === "object" && !Array.isArray(e.registro);
}

export function storedDocumentEvidence(row: DocumentContext) {
  const e = row.evidenciaDocumental;
  if (!e || !validDocumentLink(row)) return;
  const data = e.registro;
  const list = Array.isArray(data.extintores) ? data.extintores : [];
  const units = list.filter(unit => uniqueUnit(unit, list));
  return {
    inspectionId: e.inspectionId, vehicleId: e.vehicleId, diaEvaluacion: e.diaEvaluacion,
    permisoVigenteHasta: data.permisoVigenteHasta, soapVigenteHasta: data.soapVigenteHasta,
    extintores: {
      completos: data.completos === true && units.length === list.length,
      vigentesHasta: units.map(unit => unit.vigenteHasta ?? ""),
    },
  };
}
