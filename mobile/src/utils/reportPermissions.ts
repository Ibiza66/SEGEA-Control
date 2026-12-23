
import type { User } from "../types/User";

export type ReportScope =
  | "personal"
  | "inspections"
  | "operational"
  | "general";

export function getReportScope(
  user: User | null | undefined
): ReportScope | null {
  if (!user?.activo) {
    return null;
  }

  switch (user.rol) {
    case "trabajador":
      return "personal";

    case "inspector":
      return "inspections";

    case "supervisor":
      return "operational";

    case "administrador":
      return "general";

    default:
      return null;
  }
}

export function canAccessReports(
  user: User | null | undefined
): boolean {
  return getReportScope(user) !== null;
}

export function canExportReports(
  user: User | null | undefined
): boolean {
  return getReportScope(user) !== null;
}

export function canExportGeneralReport(
  user: User | null | undefined
): boolean {
  return getReportScope(user) === "general";
}

export function canIncludeVehicleInventory(
  user: User | null | undefined
): boolean {
  return canExportGeneralReport(user);
}

export function canIncludeTasks(
  user: User | null | undefined
): boolean {
  return canExportGeneralReport(user);
}

export function canIncludeMembers(
  user: User | null | undefined
): boolean {
  return canExportGeneralReport(user);
}

export function getReportTitle(
  user: User | null | undefined
): string {
  switch (getReportScope(user)) {
    case "personal":
      return "Reporte personal de inspecciones";

    case "inspections":
      return "Reporte de inspecciones";

    case "operational":
      return "Reporte operacional de inspecciones";

    case "general":
      return "Reporte general";

    default:
      return "Reporte no autorizado";
  }
}
