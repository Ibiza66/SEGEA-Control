import { ScrollView, StyleSheet } from "react-native";
import { useCallback, useState } from "react";
import { useFocusEffect } from "@react-navigation/native";

import PrimaryActionCard from "@/src/components/common/home/PrimaryActionCard";
import HomeHeader from "@/src/components/common/home/HomeHeader";
import SummaryCard from "@/src/components/common/home/SummaryCard";
import QuickActions from "@/src/components/common/home/QuickActions";

import GradientBackground from "@/src/components/layout/GradientBackground";
import { Theme } from "@/src/theme/theme";

import { getCurrentUser } from "@/src/services/auth.service";
import {
  getInspections,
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
  const [user, setUser] = useState<User | null>(
    getCurrentUser()
  );

  const [inspections, setInspections] = useState<
    Inspection[]
  >([...getInspections()]);

  useFocusEffect(
    useCallback(() => {
      let active = true;

      setUser(getCurrentUser());

      async function loadDashboard() {
        try {
          await loadInspections();

          if (active) {
            setInspections([...getInspections()]);
          }
        } catch (error) {
          console.error(
            "Error al cargar el inicio:",
            error
          );
        }
      }

      loadDashboard();

      return () => {
        active = false;
      };
    }, [])
  );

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

  const visibleInspections = !user
    ? []
    : user.rol === "trabajador"
      ? inspections.filter(
          (inspection) =>
            inspection.trabajadorId === user.id
        )
      : inspections;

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
      <ScrollView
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

        <PrimaryActionCard role={user?.rol} />

        <SummaryCard
          inspections={
            dashboardSummary.pendingInspections
          }
          expiring={0}
          approved={
            dashboardSummary.approvedInspections
          }
        />

        <QuickActions role={user?.rol} />
      </ScrollView>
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
});