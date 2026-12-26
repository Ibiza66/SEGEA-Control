import type { Inspection } from "../types/Inspection";
import { isStoredInstant } from "./dateFormatting";
import { isLegacyInspection } from "./inspectionPermissions";

function text(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

export function unconfirmedName(value: unknown): string {
  const name = text(value);
  return name ? `Nombre registrado (rol no confirmado): ${name}` : "Inspector no registrado";
}

// Solo presentación de una inspección ya autorizada. El estado original se conserva.
export function inspectorPresentation(row: Inspection) {
  const original = text(row.inspector);
  if (isLegacyInspection(row)) {
    return {
      display: unconfirmedName(original),
      summary: original || "No registrado",
    };
  }

  const name = text(row.inspectorNombre);
  const role = row.inspectorRol === "administrador" ? "Administrador"
    : row.inspectorRol === "inspector" ? "Inspector" : undefined;
  const decided = row.estado === "Aprobada" || row.estado === "Rechazada";
  const recorded = decided &&
    (row.inspectorRol === undefined || role !== undefined) &&
    (row.estadoRevision === "Revisada" || row.estadoRevision === undefined) &&
    text(row.inspectorId).length > 0 && isStoredInstant(row.fechaRevision);
  if (recorded && name) {
    return {
      display: `Responsable de revisión: ${name}${role ? " · " + role : ""}`,
      summary: name,
      role,
    };
  }

  const pending = row.estado === "Pendiente" && row.estadoRevision !== "Revisada" &&
    !(row.inspectorId && row.fechaRevision);
  const status = pending ? "Pendiente de revisión"
    : recorded ? "Inspector no registrado" : "Revisión sin trazabilidad";

  // En pantalla se conserva el antecedente. El PDF no amplía los datos exportados.
  const previous = original || name;
  return {
    display: previous ? `${status}\n${unconfirmedName(previous)}` : status,
    summary: status,
  };
}
