
import { router, type Href } from "expo-router";
import * as Haptics from "expo-haptics";

import DashboardCard from "@/src/components/cards/DashboardCard";
import { Theme } from "@/src/theme/theme";
import type { UserRole } from "@/src/types/User";

import {
  getCurrentUser,
} from "@/src/services/auth.service";

import {
  canAccessReports,
} from "@/src/utils/reportPermissions";

interface QuickActionsProps {
  role?: UserRole;
}

export default function QuickActions({
  role,
}: QuickActionsProps) {
  const user = getCurrentUser();

  if (
    !role ||
    !user?.activo ||
    user.rol !== role
  ) {
    return null;
  }

  const isWorker = role === "trabajador";
  const isInspector = role === "inspector";
  const isSupervisor = role === "supervisor";
  const isAdmin = role === "administrador";

  const canAccessManagement =
    isInspector || isSupervisor || isAdmin;

  const canShowReports =
    canAccessReports(user);

  const reportTitle = isWorker
    ? "Mis reportes"
    : isSupervisor
      ? "Reportes operacionales"
      : isAdmin
        ? "Reportes generales"
        : "Reportes";

  const reportDescription = isWorker
    ? "Consulta y exporta tus inspecciones"
    : isInspector
      ? "Consulta inspecciones actuales e históricas"
      : isSupervisor
        ? "Consulta inspecciones operacionales"
        : "Consulta y exporta información general";

  const initialUserId = user.id;
  const initialUserRole = user.rol;

  async function navigate(route: Href) {
    try {
      await Haptics.selectionAsync();
    } catch (error) {
      console.warn(
        "No se pudo activar la vibración:",
        error
      );
    }

    const currentUser = getCurrentUser();

    if (
      !currentUser?.activo ||
      currentUser.id !== initialUserId ||
      currentUser.rol !== initialUserRole
    ) {
      return;
    }

    if (
      route === "/reports" &&
      !canAccessReports(currentUser)
    ) {
      return;
    }

    router.push(route);
  }

  return (
    <>
      {canAccessManagement && (
        <>
          <DashboardCard
            title="Vehículos"
            description="Gestiona vehículos"
            icon="car-sport"
            iconColor={Theme.colors.secondary}
            iconBackground="#E1F1DD"
            onPress={() => navigate("/vehicles")}
          />

          <DashboardCard
            title="Equipos"
            description="Gestiona equipos y calibraciones"
            icon="construct"
            iconColor={Theme.colors.success}
            iconBackground="#E8F8F0"
            onPress={() => navigate("/equipment")}
          />

          <DashboardCard
            title="Mantenimientos"
            description="Programa tareas y mantenciones"
            icon="clipboard"
            iconColor={Theme.colors.warning}
            iconBackground="#FFF3E8"
            onPress={() => navigate("/(tabs)/tasks")}
          />
        </>
      )}

      <DashboardCard
        title={
          isWorker
            ? "Mis inspecciones"
            : "Inspecciones"
        }
        description={
          isWorker
            ? "Consulta tus checklists y resultados"
            : isInspector
              ? "Revisa checklists enviados"
              : "Consulta el historial de inspecciones"
        }
        icon="search"
        iconColor={Theme.colors.primary}
        iconBackground="#F3E8FF"
        onPress={() => navigate("/inspections")}
      />

      {isWorker && (
        <DashboardCard
          title="Mis tareas"
          description="Consulta tus tareas asignadas"
          icon="clipboard"
          iconColor={Theme.colors.warning}
          iconBackground="#FFF3E8"
          onPress={() => navigate("/(tabs)/tasks")}
        />
      )}

      {canShowReports && (
        <DashboardCard
          title={reportTitle}
          description={reportDescription}
          icon="bar-chart"
          iconColor={Theme.colors.info}
          iconBackground="#E6F7FF"
          onPress={() => navigate("/reports")}
        />
      )}

      {isAdmin && (
        <DashboardCard
          title="Configuración"
          description="Usuarios y preferencias"
          icon="settings"
          iconColor={Theme.colors.textSecondary}
          iconBackground="#F3F4F6"
          onPress={() => navigate("/settings")}
        />
      )}
    </>
  );
}
