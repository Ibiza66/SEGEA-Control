import type { Inspection } from "../types/Inspection";
import { formatInspectionDate, formatInstantDateTime } from "./dateFormatting";

type PendingRow = Pick<Inspection, "fecha" | "trabajadorNombre" | "vehicleId">;

// La pantalla entrega solo las inspecciones pendientes autorizadas.
// La instantánea no acredita el orden de las fechas locales heredadas.
export function formatReportDates(generatedAt: string, pending: readonly PendingRow[]) {
  return {
    updatedAt: formatInstantDateTime(generatedAt),
    pendingItems: pending.map(inspection => ({
      title: inspection.trabajadorNombre || "Trabajador sin identificar",
      subtitle: `${formatInspectionDate(inspection.fecha)} • Vehículo ${inspection.vehicleId}`,
    })),
  };
}
