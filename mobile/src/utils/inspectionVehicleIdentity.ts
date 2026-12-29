import type { Inspection, InspectionVehicleIdentity } from "../types/Inspection";

/** Valida la estructura. Cada contrato debe comprobar además el instante de captura. */
export function validIdentityFields(value: Inspection["identidadVehicular"], vehicleId: Inspection["vehicleId"]):
  value is InspectionVehicleIdentity {
  if (!value || typeof value !== "object" || Array.isArray(value) ||
      value.version !== 1 || value.vehicleId !== vehicleId ||
      typeof value.capturedAt !== "string") return false;

  const keys: (keyof InspectionVehicleIdentity)[] =
    ["version", "vehicleId", "capturedAt", "patente", "marca", "modelo"];
  return Object.keys(value).every(key => keys.some(allowed => allowed === key)) &&
    [value.patente, value.marca, value.modelo].every(field =>
      field === undefined || (typeof field === "string" && field.trim().length > 0));
}

/** F09 exige la representación canónica original en el historial persistido. */
export function validStoredIdentity(
  inspection: Pick<Inspection, "vehicleId" | "identidadVehicular" | "evidenciaRevisionTecnica">
): boolean {
  const value = inspection.identidadVehicular;
  return validIdentityFields(value, inspection.vehicleId) &&
    value.capturedAt === inspection.evidenciaRevisionTecnica?.fechaEvaluacion &&
    Number.isFinite(Date.parse(value.capturedAt)) &&
    new Date(value.capturedAt).toISOString() === value.capturedAt;
}
