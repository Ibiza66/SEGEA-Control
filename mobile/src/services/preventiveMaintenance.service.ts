import type { Vehicle } from "../types/Vehicle";

export const PREVENTIVE_NOTICE_KM = 600;
export const CONDITIONAL_TOLERANCE_KM = 500;
export const REFERENCE_INTERVAL_KM = 10000;

// Solo una coincidencia textual exacta puede autorizar la sincronización.
// Los alias heredados se consideran únicamente para bloquear colisiones.
export function uniquePreventiveIndex(records: readonly { id: unknown }[], id: string): number {
  if (typeof id !== "string" || !id || id.trim() !== id) return -1;
  let index = -1;
  for (const [position, record] of records.entries()) {
    const key = record?.id;
    if (key === id) {
      if (index !== -1) return -1;
      index = position;
    } else if ((typeof key === "number" && key.toString() === id) ||
               (typeof key === "string" && key.trim() === id)) {
      return -1;
    }
  }
  return index;
}

export type PreventivePlan = Pick<Vehicle,
  "kilometrajeUltimaMantencion" | "kilometrajeProximaMantencion" | "intervaloMantencionKm">;

type Reading = PreventivePlan & { kilometraje?: number | null };

// Estado compatible con las tarjetas anteriores. La situación distingue los dos
// rangos de exceso y explica por qué puede faltar un cálculo.
export type MaintenanceStatus = "Al dia" | "Por vencer" | "Requerida" | "Vencida" | "Sin configurar";
export interface MaintenanceInfo {
  cobertura: "Válida" | "Ausente" | "Incompleta" | "Inconsistente";
  estado: MaintenanceStatus;
  situacion: "vigente" | "proxima" | "requerida" | "tolerancia_condicionada" | "limite_superado"
    | "sin_programacion" | "sin_lectura" | "datos_invalidos" | "datos_contradictorios";
  kilometrajeActual: number | null;
  kilometrajeProgramado: number | null;
  kilometrosRestantes: number | null;
  kilometrosExcedidos: number | null;
  mensaje: string;
}

function validKm(value: unknown, minimum = 0): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= minimum;
}

function upcoming(remaining: number, threshold: number) {
  const km = remaining.toLocaleString("es-CL");
  return remaining <= threshold
    ? { estado: "Por vencer", mensaje: `Mantención próxima en ${km} km.` } as const
    : { estado: "Al dia", mensaje: `Faltan ${km} km para la mantención.` } as const;
}

export function preventivePlan(vehicle: PreventivePlan): PreventivePlan {
  return {
    kilometrajeUltimaMantencion: vehicle.kilometrajeUltimaMantencion,
    kilometrajeProximaMantencion: vehicle.kilometrajeProximaMantencion,
    intervaloMantencionKm: vehicle.intervaloMantencionKm,
  };
}

// No se deduce el objetivo a partir del intervalo, de las fechas ni del historial.
export function getMaintenanceInfo(vehicle: Reading): MaintenanceInfo {
  const { kilometraje: actual, kilometrajeProximaMantencion: target,
    kilometrajeUltimaMantencion: last, intervaloMantencionKm: interval } = vehicle;
  const base = {
    cobertura: "Válida" as const,
    kilometrajeActual: validKm(actual) ? actual : null,
    kilometrajeProgramado: validKm(target, 1) ? target : null,
  };
  const unknown = (situacion: MaintenanceInfo["situacion"], mensaje: string): MaintenanceInfo => ({
    ...base, estado: "Sin configurar", situacion, mensaje,
    cobertura: situacion === "sin_lectura" ? "Incompleta"
      : situacion === "sin_programacion"
        ? last == null && interval == null ? "Ausente" : "Incompleta"
        : "Inconsistente",
    kilometrosRestantes: null, kilometrosExcedidos: null,
  });
  const issues: string[] = [];
  if (actual != null && !validKm(actual)) issues.push("Revise el kilometraje actual.");
  if (target != null && !validKm(target, 1)) issues.push("Ingrese un kilometraje positivo para la próxima mantención.");
  if (last != null && !validKm(last)) issues.push("Revise el kilometraje de la última mantención.");
  if (interval != null && !validKm(interval, 1)) issues.push("Ingrese un intervalo positivo o deje el campo vacío.");
  const invalid = issues.length > 0;
  if (validKm(last) && validKm(actual) && last > actual)
    issues.push("La última mantención supera el odómetro.");
  if (validKm(last) && validKm(target, 1) && last >= target)
    issues.push("La próxima mantención debe superar el kilometraje de la última.");
  const inconsistent = issues.length > 0;
  if (actual == null) issues.push("Falta registrar el kilometraje actual.");
  if (target == null) issues.push("Falta programar la próxima mantención por kilometraje.");
  if (invalid) return unknown("datos_invalidos", issues.join(" "));
  if (inconsistent) return unknown("datos_contradictorios", issues.join(" "));
  if (actual == null) return unknown("sin_lectura", issues.join(" "));
  if (target == null) return unknown("sin_programacion", issues.join(" "));

  const remaining = target - actual;
  const km = Math.abs(remaining).toLocaleString("es-CL");
  const distances = { ...base, kilometrosRestantes: Math.max(0, remaining), kilometrosExcedidos: Math.max(0, -remaining) };
  if (remaining > 0) {
    const notice = upcoming(remaining, PREVENTIVE_NOTICE_KM);
    return { ...distances, ...notice, situacion: notice.estado === "Por vencer" ? "proxima" : "vigente" };
  }
  if (remaining === 0) return {
    ...distances, estado: "Requerida", situacion: "requerida", mensaje: "Se alcanzó el kilometraje de mantención.",
  };
  if (-remaining <= CONDITIONAL_TOLERANCE_KM) return {
    ...distances, estado: "Vencida", situacion: "tolerancia_condicionada",
    mensaje: `Exceso de ${km} km. La tolerancia exige verificar aceite, refrigerante y estado general. No autoriza la salida.`,
  };
  return {
    ...distances, estado: "Vencida", situacion: "limite_superado",
    mensaje: `Exceso de ${km} km. Se superó el límite de ${CONDITIONAL_TOLERANCE_KM} km.`,
  };
}

export function validatePreventivePlan(vehicle: Reading) {
  const result = getMaintenanceInfo(vehicle);
  if (result.estado === "Sin configurar" && result.situacion !== "sin_programacion") {
    throw new Error(result.mensaje);
  }
}

// Un problema auxiliar no invalida por sí solo una lectura y una meta verificables.
// La ficha conserva el diagnóstico estricto y sigue pendiente de regularización.
export function getPreventiveNotice(vehicle: Reading): MaintenanceInfo {
  const plan = getMaintenanceInfo(vehicle);
  if (plan.cobertura !== "Inconsistente" || plan.kilometrajeActual === null ||
      plan.kilometrajeProgramado === null) return plan;
  const mileage = getMaintenanceInfo({
    kilometraje: plan.kilometrajeActual,
    kilometrajeProximaMantencion: plan.kilometrajeProgramado,
  });
  if (mileage.situacion === "vigente") return plan;
  return { ...mileage, cobertura: plan.cobertura,
    mensaje: mileage.mensaje + " Verificar programación. " + plan.mensaje };
}
