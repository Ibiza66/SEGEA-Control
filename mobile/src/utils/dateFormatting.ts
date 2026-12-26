import { isCivilDate, isSerializedInstant } from "../services/technicalInspection.service";

const MISSING = "Sin registrar";
const INVALID = "Fecha inválida";
const UNCONFIRMED = "Fecha sin confirmar";

type CivilOptions = {
  /** Indicar solo si el origen confirma el orden día, mes y año. */
  historicalOrder?: "DMY";
};

const historicalDate = /^(\d{2})([-/])(\d{2})\2(\d{4})$/;
const timestamp = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})(?::(\d{2})(?:\.(\d+))?)?(Z|[+-]\d{2}(?::?\d{2})?)?$/;

const santiago = new Intl.DateTimeFormat("es-CL", {
  timeZone: "America/Santiago",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

function absent(value: unknown): boolean {
  return value == null || (typeof value === "string" && !value.trim());
}

/** Día civil sin hora ni conversión de zona. */
export function formatCivilDate(value: unknown, options?: CivilOptions): string {
  if (absent(value)) return MISSING;
  if (typeof value !== "string") return INVALID;
  const local = historicalDate.exec(value);
  if (local) {
    const [, day, , month, year] = local;
    const valid = isCivilDate(`${year}-${month}-${day}`);
    if (options?.historicalOrder !== "DMY") {
      // Si algún orden es posible, no elegirlo sin conocer la procedencia.
      return valid || isCivilDate(`${year}-${day}-${month}`) ? UNCONFIRMED : INVALID;
    }
    return valid ? [day, month, year].join("-") : INVALID;
  }
  return isCivilDate(value) ? value.split("-").reverse().join("-") : INVALID;
}

function parseInstant(value: unknown): number | string {
  if (absent(value)) return MISSING;
  if (value instanceof Date) {
    try {
      const ms = Date.prototype.getTime.call(value);
      return Number.isFinite(ms) ? ms : INVALID;
    } catch {
      // Un objeto con el prototipo de Date puede carecer de instante interno.
      return INVALID;
    }
  }
  if (typeof value !== "string") return INVALID;
  const match = timestamp.exec(value);
  if (!match) return INVALID;
  const [, day, clock, seconds = "00", fraction = "", zone] = match;
  // Validar antes de convertir para impedir que Date normalice un día imposible.
  // La copia para presentación solo necesita precisión de milisegundos.
  const millis = fraction.slice(0, 3).padEnd(3, "0");
  const utc = `${day}T${clock}:${seconds}.${millis}Z`;
  if (!isSerializedInstant(utc)) return INVALID;
  if (!zone) return UNCONFIRMED;
  if (zone === "Z") return Date.parse(utc);

  const offset = zone.slice(1).replace(":", "").padEnd(4, "0");
  const hours = Number(offset.slice(0, 2));
  const minutes = Number(offset.slice(2));
  if (hours > 23 || minutes > 59) return INVALID;
  const sign = zone[0] === "+" ? 1 : -1;
  return Date.parse(utc) - sign * (hours * 60 + minutes) * 60_000;
}

/** Valida un instante persistido sin interpretar una fecha civil como hora de revisión. */
export function isStoredInstant(value: unknown): boolean {
  return typeof value === "string" && typeof parseInstant(value) === "number";
}

function presentInstant(value: unknown, includeTime: boolean): string {
  const ms = parseInstant(value);
  if (typeof ms === "string") return ms;
  const parts = santiago.formatToParts(ms);
  const part = (type: string) => parts.find(p => p.type === type)?.value ?? "";
  const date = [part("day"), part("month"), part("year").padStart(4, "0")].join("-");
  if (!includeTime) return date;
  const hour = part("hour") === "24" ? "00" : part("hour").padStart(2, "0");
  return `${date} · ${hour}:${part("minute")} h`;
}

/** Día de un instante en Chile continental. */
export function formatInstantDate(value: unknown): string {
  return presentInstant(value, false);
}

/** Instante en Chile continental, sin redondear al minuto siguiente. */
export function formatInstantDateTime(value: unknown): string {
  return presentInstant(value, true);
}

/** Las inspecciones históricas pueden conservar únicamente un día civil. */
export function formatInspectionDate(value: unknown, options?: CivilOptions): string {
  if (typeof value === "string" && !value.includes("T")) {
    return formatCivilDate(value, options);
  }
  return formatInstantDateTime(value);
}
