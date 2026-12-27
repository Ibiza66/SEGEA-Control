import type { TechnicalInspectionEvidence } from "../types/Inspection";

export const TECHNICAL_INSPECTION_VERSION = "1.0";
export const MONTHLY_INSPECTION_VERSION = "2.0";
// Aproximación provisional al mes de anticipación solicitado por SEGEA.
export const INSPECTION_NOTICE_DAYS = 30;
export function inspectionNotice(days?: number | null) {
  if (days == null || days < 0 || days > INSPECTION_NOTICE_DAYS) return;
  return days === 0 ? "Informe hoy a jefatura del vencimiento."
    : "Informe a jefatura del próximo vencimiento.";
}

export function lastInspectionDay(month: unknown): string | undefined {
  if (typeof month !== "string" || !/^\d{4}-\d{2}$/.test(month)) return;
  return [31, 30, 29, 28].map(day => `${month}-${day}`).find(isCivilDate);
}

// Vacío conserva el registro actual. Una selección parcial o inválida impide guardar.
export function inspectionMonthInput(month: string, year: string): string | undefined | null {
  if (!month && !year) return;
  const value = `${year}-${month.padStart(2, "0")}`;
  if (!/^\d{1,2}$/.test(month) || !lastInspectionDay(value)) {
    return null;
  }
  return value;
}

// Una fecha civil no tiene hora. Para un instante se requiere conocer
// cómo se registró el día (semillas UTC o selector local del dispositivo).
export type DocumentaryDate =
  | string
  | Date
  | null
  | undefined
  | { instante: Date | string; calendario: "UTC" | "local" };

export type TechnicalInspectionValidity =
  | { estado: Exclude<TechnicalInspectionEvidence["estado"], "Sin información" | "Fecha inválida">; diasRestantes: number }
  | { estado: "Sin información"; diasRestantes: null; motivo: "ausente" | "calendario desconocido" }
  | { estado: "Fecha inválida"; diasRestantes: null };

const DAY_MS = 86_400_000;
const CIVIL = /^(\d{4})-(\d{2})-(\d{2})$/;
// Formato que genera JSON.stringify para las fechas de vehículos.
const SERIALIZED = /^(\d{4}-\d{2}-\d{2})T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{3})?Z$/;

export function isCivilDate(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const parts = CIVIL.exec(value);
  if (!parts) return false;
  const [, year, month, day] = parts.map(Number);
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return year > 0 && month >= 1 && month <= 12 && day >= 1 && day <= days[month - 1];
}

function civilDay(value: string): number {
  return isCivilDate(value) ? Date.parse(value + "T00:00:00.000Z") / DAY_MS : NaN;
}

export function localCalendarDate(date: Date): string {
  const year = String(date.getFullYear()).padStart(4, "0");
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function isSerializedInstant(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const parts = SERIALIZED.exec(value);
  return !!parts && isCivilDate(parts[1]);
}

function readDay(value: DocumentaryDate): number | "ausente" | "calendario desconocido" {
  if (value == null || (typeof value === "string" && !value.trim())) return "ausente";
  if (typeof value === "string" && CIVIL.test(value)) return civilDay(value);

  const explicit = typeof value === "object" && !(value instanceof Date);
  const instant = explicit ? value.instante : value;
  let date: Date;
  if (instant instanceof Date) {
    date = instant;
  } else if (isSerializedInstant(instant)) {
    date = new Date(instant);
  } else {
    return NaN;
  }

  if (!Number.isFinite(date.getTime())) return NaN;
  if (!explicit) return "calendario desconocido";
  if (value.calendario === "UTC") return civilDay(date.toISOString().slice(0, 10));
  if (value.calendario !== "local") return NaN;

  // El ordinal civil no depende de que el día local dure 23, 24 o 25 horas.
  return civilDay(localCalendarDate(date));
}

/** Compara días de calendario. No determina aptitud ni autorización de salida. */
export function getTechnicalInspectionValidity(
  vencimiento: DocumentaryDate,
  referencia: DocumentaryDate
): TechnicalInspectionValidity {
  const today = readDay(referencia);
  if (typeof today !== "number" || !Number.isFinite(today)) {
    throw new RangeError("Se requiere una fecha de referencia válida con calendario conocido.");
  }

  const expiry = readDay(vencimiento);
  if (typeof expiry !== "number") {
    return { estado: "Sin información", diasRestantes: null, motivo: expiry };
  }
  if (!Number.isFinite(expiry)) {
    return { estado: "Fecha inválida", diasRestantes: null };
  }
  const diasRestantes = expiry - today;
  return {
    estado: diasRestantes < 0 ? "Vencida" : diasRestantes === 0 ? "Vence hoy" : "Vigente",
    diasRestantes,
  };
}
