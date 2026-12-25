// Una fecha civil no tiene hora. Para un instante se requiere conocer
// cómo se registró el día (semillas UTC o selector local del dispositivo).
export type DocumentaryDate =
  | string
  | Date
  | null
  | undefined
  | { instante: Date | string; calendario: "UTC" | "local" };

export type TechnicalInspectionValidity =
  | { estado: "Vigente" | "Vence hoy" | "Vencida"; diasRestantes: number }
  | { estado: "Sin información"; diasRestantes: null; motivo: "ausente" | "calendario desconocido" }
  | { estado: "Fecha inválida"; diasRestantes: null };

const DAY_MS = 86_400_000;
const CIVIL = /^(\d{4})-(\d{2})-(\d{2})$/;
// Formato que genera JSON.stringify para las fechas de vehículos.
const SERIALIZED = /^(\d{4}-\d{2}-\d{2})T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{3})?Z$/;

function civilDay(value: string): number {
  const parts = CIVIL.exec(value);
  if (!parts || parts[1] === "0000") return NaN;

  // Comprobar los componentes evita normalizar, por ejemplo, el 31 de abril.
  const date = new Date(value + "T00:00:00.000Z");
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    return NaN;
  }
  return date.getTime() / DAY_MS;
}

function readDay(value: DocumentaryDate): number | "ausente" | "calendario desconocido" {
  if (value == null || (typeof value === "string" && !value.trim())) return "ausente";
  if (typeof value === "string" && CIVIL.test(value)) return civilDay(value);

  const explicit = typeof value === "object" && !(value instanceof Date);
  const instant = explicit ? value.instante : value;
  let date: Date;
  if (instant instanceof Date) {
    date = instant;
  } else if (typeof instant === "string") {
    const parts = SERIALIZED.exec(instant);
    if (!parts || !Number.isFinite(civilDay(parts[1]))) return NaN;
    date = new Date(instant);
  } else {
    return NaN;
  }

  if (!Number.isFinite(date.getTime())) return NaN;
  if (!explicit) return "calendario desconocido";
  if (value.calendario === "UTC") return civilDay(date.toISOString().slice(0, 10));
  if (value.calendario !== "local") return NaN;

  // El ordinal civil no depende de que el día local dure 23, 24 o 25 horas.
  const year = String(date.getFullYear()).padStart(4, "0");
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return civilDay(`${year}-${month}-${day}`);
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
