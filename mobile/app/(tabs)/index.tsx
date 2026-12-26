import ScreenScrollView from "@/src/components/layout/ScreenScrollView";

import { StyleSheet, Text } from "react-native";
import { useCallback, useState } from "react";
import { useFocusEffect } from "@react-navigation/native";
import { router } from "expo-router";

import PrimaryActionCard from "@/src/components/common/home/PrimaryActionCard";
import HomeHeader from "@/src/components/common/home/HomeHeader";
import SummaryCard from "@/src/components/common/home/SummaryCard";
import QuickActions from "@/src/components/common/home/QuickActions";

import GradientBackground from "@/src/components/layout/GradientBackground";
import { Theme } from "@/src/theme/theme";

import { getCurrentUser } from "@/src/services/auth.service";
import {
  getVisibleInspections,
  loadInspections,
} from "@/src/services/inspection.service";

import { User, UserRole } from "@/src/types/User";
import { Inspection } from "@/src/types/Inspection";

const roleNames: Record<UserRole, string> = {
  trabajador: "Trabajador",
  inspector: "Inspector",
  supervisor: "Supervisor",
  administrador: "Administrador",
};

export default function HomeScreen() {
  const [sessionUser, setUser] =
    useState<User | null>(getCurrentUser());

  const [inspections, setInspections] =
    useState<Inspection[]>([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useFocusEffect(
    useCallback(() => {
      let active = true;

      setInspections([]);
      setUser(null);
      setLoading(true);
      setError("");

      async function loadDashboard() {
        try {
          const initialUser = getCurrentUser();

          if (!initialUser?.activo) {
            router.replace("/login");
            return;
          }

          setUser(initialUser);

          await loadInspections();

          if (!active) return;

          const currentUser = getCurrentUser();

          if (
            !currentUser?.activo ||
            currentUser.id !== initialUser.id ||
            currentUser.rol !== initialUser.rol
          ) {
            setUser(null);
            setInspections([]);

            if (!currentUser?.activo) {
              router.replace("/login");
            } else {
              setError(
                "La sesión cambió durante la carga."
              );
            }

            return;
          }

          setUser(currentUser);
          setInspections(getVisibleInspections());
        } catch (error) {
          console.error(
            "Error al cargar el inicio:",
            error
          );

          if (active) {
            setInspections([]);
            setError(
              "No se pudieron cargar las estadísticas."
            );
          }
        } finally {
          if (active) {
            setLoading(false);
          }
        }
      }

      void loadDashboard();

      return () => {
        active = false;
      };
    }, [])
  );

  const currentUser = getCurrentUser();

  const hasValidSession =
    !!currentUser?.activo &&
    !!sessionUser?.activo &&
    currentUser.id === sessionUser.id &&
    currentUser.rol === sessionUser.rol;

  const user =
    hasValidSession ? currentUser : null;

  const visibleInspections =
    hasValidSession ? inspections : [];

  const hour = new Date().getHours();

  const greeting =
    hour < 12
      ? "Buenos días"
      : hour < 19
        ? "Buenas tardes"
        : "Buenas noches";

  const today = new Date().toLocaleDateString(
    "es-CL",
    {
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric",
    }
  );

  const dashboardSummary = {
    pendingInspections: visibleInspections.filter(
      (inspection) =>
        inspection.estado === "Pendiente"
    ).length,

    approvedInspections: visibleInspections.filter(
      (inspection) =>
        inspection.estado === "Aprobada"
    ).length,
  };

  return (
    <GradientBackground>
      <ScreenScrollView
        androidContentStyle={{ paddingTop: Theme.spacing.md, paddingBottom: Theme.spacing.md }}
        style={styles.container}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <HomeHeader
          greeting={greeting}
          name={user?.nombre ?? "Usuario"}
          position={
            user ? roleNames[user.rol] : ""
          }
          today={today}
        />

        {user && (
          <PrimaryActionCard role={user.rol} />
        )}

        {loading ? (
          <Text style={styles.statusMessage}>
            Cargando estadísticas...
          </Text>
        ) : error ? (
          <Text style={styles.statusMessage}>
            {error}
          </Text>
        ) : user ? (
          <SummaryCard
            inspections={
              dashboardSummary.pendingInspections
            }
            expiring={0}
            approved={
              dashboardSummary.approvedInspections
            }
          />
        ) : (
          <Text style={styles.statusMessage}>
            No hay una sesión activa.
          </Text>
        )}

        {user && (
          <QuickActions role={user.rol} />
        )}
      </ScreenScrollView>
    </GradientBackground>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "transparent",
  },

  content: {
    flexGrow: 1,
    paddingTop: Theme.spacing.xxl,
    paddingHorizontal: Theme.spacing.lg,
    paddingBottom:
      Theme.layout.bottomBarHeight +
      Theme.spacing.md,
  },

  statusMessage: {
    color: Theme.colors.textSecondary,
    fontSize: 14,
    textAlign: "center",
    marginVertical: Theme.spacing.md,
  },
});
