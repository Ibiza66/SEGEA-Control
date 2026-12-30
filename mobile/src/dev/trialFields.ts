import { isCivilDate } from "../services/technicalInspection.service";

// Valores declarados de prueba, nunca acreditaciones ni firmas. El texto en edición
// puede estar incompleto. No se convierte a una fecha o lectura confirmada.
export const labels = {
  fecha: "Fecha de inspección declarada",
  hora: "Hora de inspección declarada (HH:mm)",
  kilometraje: "Kilometraje observado (km)",
  gases: "Emisión de gases · vencimiento",
  faena1: "Acreditación 1 · faena",
  vence1: "Acreditación 1 · vencimiento",
  faena2: "Acreditación 2 · faena",
  vence2: "Acreditación 2 · vencimiento",
  nombre: "Nombre del conductor",
  licencia: "Nº de licencia municipal",
  municipal: "Vencimiento de licencia municipal",
  interna: "Vencimiento de licencia interna",
  abolladura: "Abolladura / hundido · ubicación",
  rotura: "Trizadura / rotura · ubicación",
  rayon: "Rayón / raspón · ubicación",
  combustible: "Lectura anterior de combustible",
  nivelCombustible: "Combustible · escala experimental",
  observaciones: "Observaciones generales",
};
export type Field = keyof typeof labels;
export type Driver = "pendiente" | "trabajador" | "otro";
export type Fields = Readonly<{ conductor: Driver } & Partial<Record<Field, string>>>;
export type TrialForm = Readonly<{ version: 1; borrador: string; trabajador: string; vehiculo: string; datos: Fields }>;
export const emptyFields: Fields = Object.freeze({ conductor: "pendiente" });
export const dates = new Set<Field>(["fecha", "gases", "vence1", "vence2", "municipal", "interna"]);
const licenses: Field[] = ["licencia", "municipal", "interna"];
export const fuelLevels = ["E", "1/4", "1/2", "3/4", "F"] as const;

// Solo para edición. No reformatear valores al recuperar un borrador.
export function formatEntry(key: Field, previous: string, input: string) {
  if (!dates.has(key) && key !== "hora") return input;
  const time = key === "hora";
  const separator = time ? ":" : "-";
  // Al borrar dentro de un grupo, no mover dígitos del grupo siguiente.
  if (input.length < previous.length && previous.startsWith(input)) {
    return input.endsWith(separator) ? input.slice(0, -1) : input;
  }
  if (input.length === previous.length - 1 && previous.replace(separator, "") === input) return input;
  if (!(time ? /^[0-9:]*$/ : /^[0-9-]*$/).test(input)) return input;
  const parts = input.split(separator);
  if (parts.length > (time ? 2 : 3) || parts.slice(0, -1).some(p => p.length !== 2)) return input;
  const digits = parts.join("");
  if (digits.length > (time ? 4 : 8)) return input;
  return [digits.slice(0, 2), digits.slice(2, 4), digits.slice(4)].filter(Boolean).join(separator);
}

export function warning(field: Field, value?: string) {
  if (!value) return;
  if (field === "hora" && !/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) return "Hora sin verificar · HH:mm";
  if (dates.has(field)) {
    const match = /^(\d{2})-(\d{2})-(\d{4})$/.exec(value);
    if (!match || !isCivilDate(match[3] + "-" + match[2] + "-" + match[1])) return "Fecha sin verificar · DD-MM-AAAA";
  }
  if (field === "kilometraje" && (!/^\d+$/.test(value) || !Number.isSafeInteger(Number(value)))) {
    return "Lectura sin verificar · utiliza kilómetros enteros";
  }
}

function validate(data: Fields): Fields {
  if (!data || typeof data !== "object" || Array.isArray(data) ||
      !Object.prototype.hasOwnProperty.call(data, "conductor") ||
      !["pendiente", "trabajador", "otro"].includes(data.conductor)) throw new Error("Conductor incompatible.");
  for (const [key, value] of Object.entries(data)) {
    if (key === "conductor") continue;
    if (!Object.prototype.hasOwnProperty.call(labels, key) || typeof value !== "string" ||
        (key === "nivelCombustible" && !fuelLevels.some(level => level === value)) ||
        (key === "nombre" && data.conductor !== "otro") ||
        (licenses.includes(key as Field) && data.conductor === "pendiente")) throw new Error("Dato de ensayo incompatible.");
  }
  return Object.freeze({ ...data });
}

export function changeField(previous: Fields, key: Field | "conductor", value: string): Fields {
  if (typeof key !== "string" || typeof value !== "string") throw new Error("Campo incompatible.");
  const next = { ...previous, [key]: value };
  if (key === "nivelCombustible" && value === "") delete next.nivelCombustible;
  if (key === "conductor" && value !== previous.conductor) delete next.nombre;
  if ((key === "nombre" || key === "conductor") && previous[key] !== value) {
    for (const field of licenses) delete next[field];
  }
  if (key === "faena1" && previous.faena1 !== value) delete next.vence1;
  if (key === "faena2" && previous.faena2 !== value) delete next.vence2;
  return validate(next);
}

export function trialForm(id: string, owner: string, vehicle: string, fields: Fields): TrialForm {
  return Object.freeze({ version: 1, borrador: id, trabajador: owner, vehiculo: vehicle, datos: validate(fields) });
}
