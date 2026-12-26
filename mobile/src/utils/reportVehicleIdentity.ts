import type { ReportVehicleIdentity } from "../types/ReportVehicleIdentity";

const unidentified = "Vehículo no identificado";

/** Texto plano para una sola inspección autorizada. Nunca busca ni selecciona vehículos. */
export function formatReportVehicleIdentity(result: ReportVehicleIdentity): string {
  if (!result || typeof result !== "object" || Array.isArray(result)) return unidentified;

  const { status, vehicleId } = result;
  if (typeof vehicleId !== "string" || !vehicleId.trim() || vehicleId !== vehicleId.trim()) {
    return unidentified;
  }

  const reference = `Ref. ${vehicleId}`;
  const inconsistent = `Referencia vehicular inconsistente · ${reference}`;
  switch (status) {
    case "restricted":
      return `Vehículo · ${reference}`;
    case "unavailable":
      return `Vehículo no disponible · ${reference}`;
    case "historical_incomplete":
      return `Información histórica incompleta · ${reference}`;
    case "inconsistent":
      return inconsistent;
    case "resolved":
      break;
    default:
      return unidentified;
  }

  const { identity } = result;
  if (!identity || Array.isArray(identity) || identity.vehicleId !== vehicleId) return inconsistent;
  const { source, patente, marca, modelo } = identity;
  if (source !== "inspection_snapshot" && source !== "current_vehicle") return inconsistent;
  if ([patente, marca, modelo].some(value => value !== undefined && typeof value !== "string")) {
    return inconsistent;
  }

  const plate = patente?.trim();
  const description = [marca?.trim(), modelo?.trim()].filter(Boolean).join(" ");
  const label = [plate, description].filter(Boolean).join(" · ");
  if (!label) return inconsistent;
  if (source === "current_vehicle") return `${label} — Ficha actual · ${reference}`;
  return plate ? label : `${label} · ${reference}`;
}
