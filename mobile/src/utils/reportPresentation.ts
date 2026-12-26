import type { Inspection } from "../types/Inspection";
import type { ReportSnapshot } from "../services/report.service";
import { formatInspectionDate, formatInstantDateTime } from "./dateFormatting";
import { formatReportVehicleIdentity } from "./reportVehicleIdentity";

type PendingRow = Pick<Inspection, "id" | "fecha" | "trabajadorNombre" | "vehicleId">;
type Identities = ReportSnapshot["vehicleIdentities"];

function isDataRecord(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return (prototype === null || prototype === Object.prototype) &&
    Object.values(Object.getOwnPropertyDescriptors(value)).every(field => "value" in field);
}

export function vehicleLabel(
  { id, vehicleId }: Pick<Inspection, "id" | "vehicleId">,
  identities: Identities
) {
  // Solo la entrada propia de esta inspección. No invocar accesores ni buscar por vehículo.
  const row = identities && !Array.isArray(identities) && typeof id === "string" &&
    id.length > 0 && id.trim() === id
    ? Object.getOwnPropertyDescriptor(identities, id)?.value as Identities[string]
    : undefined;
  if (!row || !isDataRecord(row) || !Object.prototype.hasOwnProperty.call(row, "status")) {
    return formatReportVehicleIdentity({ status: "restricted", vehicleId });
  }
  if (row.status === "unidentified") return formatReportVehicleIdentity(row);
  if (row.vehicleId !== vehicleId || !Object.prototype.hasOwnProperty.call(row, "vehicleId") ||
      (row.status === "resolved" && (!Object.prototype.hasOwnProperty.call(row, "identity") ||
        !isDataRecord(row.identity)))) {
    return formatReportVehicleIdentity({ status: "inconsistent", vehicleId });
  }
  return formatReportVehicleIdentity(row);
}

// La pantalla entrega solo las inspecciones pendientes autorizadas.
// La instantánea no acredita el orden de las fechas locales heredadas.
export function formatReportDates(
  generatedAt: string,
  pending: readonly PendingRow[],
  identities: Identities
) {
  return {
    updatedAt: formatInstantDateTime(generatedAt),
    pendingItems: pending.map(inspection => ({
      inspectionId: inspection.id,
      title: inspection.trabajadorNombre || "Trabajador sin identificar",
      vehicleLabel: vehicleLabel(inspection, identities),
      subtitle: formatInspectionDate(inspection.fecha),
    })),
  };
}
