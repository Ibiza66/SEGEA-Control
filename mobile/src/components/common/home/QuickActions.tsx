import { router, type Href } from "expo-router";
import * as Haptics from "expo-haptics";

import DashboardCard from "@/src/components/cards/DashboardCard";
import { Theme } from "@/src/theme/theme";
import { UserRole } from "@/src/types/User";

interface QuickActionsProps {
  role?: UserRole;
}

export default function QuickActions({
  role,
}: QuickActionsProps) {
  if (!role) {
    return null;
  }

  const isWorker = role === "trabajador";
  const isInspector = role === "inspector";
  const isSupervisor = role === "supervisor";
  const isAdmin = role === "administrador";

  const canAccessManagement =
    isInspector || isSupervisor || isAdmin;

  async function navigate(route: Href) {
    try {
      await Haptics.selectionAsync();
    } catch (error) {
      console.warn(
        "No se pudo activar la vibración:",
        error
      );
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

      {canAccessManagement && (
        <DashboardCard
          title="Reportes"
          description="Consulta y exporta reportes"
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