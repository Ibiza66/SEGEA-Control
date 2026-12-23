
import type { Inspection } from "../types/Inspection";
import type { User } from "../types/User";

// ==========================================
// IDENTIFICACIÓN DE INSPECCIONES HISTÓRICAS
// ==========================================

export function isLegacyInspection(
  inspection: Inspection
): boolean {
  return (
    inspection.origen === "legacy" ||
    inspection.legacyId !== undefined ||
    inspection.id.startsWith("LEGACY-")
  );
}

// ==========================================
// PERMISOS DE CONSULTA HISTÓRICA
// ==========================================

export function canViewLegacyInspections(
  user: User | null | undefined
): boolean {
  return (
    !!user?.activo &&
    (
      user.rol === "administrador" ||
      user.rol === "inspector"
    )
  );
}

// ==========================================
// PERMISOS DE CONSULTA INDIVIDUAL
// ==========================================

export function canViewInspection(
  user: User | null | undefined,
  inspection: Inspection
): boolean {
  if (!user?.activo) {
    return false;
  }

  if (isLegacyInspection(inspection)) {
    return canViewLegacyInspections(user);
  }

  switch (user.rol) {
    case "administrador":
    case "inspector":
    case "supervisor":
      return true;

    case "trabajador":
      return (
        inspection.trabajadorId === user.id
      );

    default:
      return false;
  }
}

// ==========================================
// PERMISOS DE REVISIÓN
// ==========================================

export function canReviewInspection(
  user: User | null | undefined,
  inspection: Inspection
): boolean {
  if (!canViewInspection(user, inspection)) {
    return false;
  }

  if (isLegacyInspection(inspection)) {
    return false;
  }

  if (
    user?.rol !== "administrador" &&
    user?.rol !== "inspector"
  ) {
    return false;
  }

  if (
    inspection.estado !== "Pendiente" ||
    inspection.estadoRevision === "Revisada" ||
    (
      !!inspection.fechaRevision &&
      !!inspection.inspectorId
    )
  ) {
    return false;
  }

  return true;
}

// ==========================================
// FILTRADO DE INSPECCIONES VISIBLES
// ==========================================

export function filterVisibleInspections(
  user: User | null | undefined,
  inspections: readonly Inspection[]
): Inspection[] {
  return inspections.filter(
    (inspection) =>
      canViewInspection(user, inspection)
  );
}
