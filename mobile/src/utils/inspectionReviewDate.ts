import type { Inspection } from "../types/Inspection";
import { formatInspectionDate } from "./dateFormatting";
import { isLegacyInspection } from "./inspectionPermissions";

// null omite el campo durante la espera. La migración no acredita una revisión.
export function formatReviewDate(row: Inspection): string | null {
  if (isLegacyInspection(row)) return "Sin registrar";
  if (row.estado !== "Aprobada" && row.estado !== "Rechazada") return null;

  const date = formatInspectionDate(row.fechaRevision);
  if (date === "Sin registrar") return date;
  if (row.estadoRevision !== undefined && row.estadoRevision !== "Revisada") {
    return "Fecha sin confirmar";
  }
  return date;
}
