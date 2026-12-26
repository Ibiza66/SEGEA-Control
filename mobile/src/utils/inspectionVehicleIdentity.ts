import type { Inspection, InspectionVehicleIdentity } from "../types/Inspection";

/** Solo para evidencia presente. Una ausencia histórica se trata en el consumidor. */
export function validStoredIdentity(inspection: Inspection): boolean {
  const value = inspection.identidadVehicular;
  if (!value || typeof value !== "object" || Array.isArray(value) ||
      value.version !== 1 || value.vehicleId !== inspection.vehicleId ||
      typeof value.capturedAt !== "string" ||
      value.capturedAt !== inspection.evidenciaRevisionTecnica?.fechaEvaluacion ||
      !Number.isFinite(Date.parse(value.capturedAt)) ||
      new Date(value.capturedAt).toISOString() !== value.capturedAt) return false;

  const keys: (keyof InspectionVehicleIdentity)[] =
    ["version", "vehicleId", "capturedAt", "patente", "marca", "modelo"];
  return Object.keys(value).every(key => keys.some(allowed => allowed === key)) &&
    [value.patente, value.marca, value.modelo].every(field =>
      field === undefined || (typeof field === "string" && field.trim().length > 0));
}
