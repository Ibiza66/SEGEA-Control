import ScreenScrollView from "@/src/components/layout/ScreenScrollView";
import { useCallback, useRef, useState } from "react";
import {
  Alert,
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect } from "@react-navigation/native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { router } from "expo-router";

import GradientBackground from "../../src/components/layout/GradientBackground";
import { Theme } from "../../src/theme/theme";

import {
  getCurrentUser,
  logout,
} from "../../src/services/auth.service";

import { User, UserRole } from "../../src/types/User";

import { getVehicles } from "../../src/services/vehicle.service";
import { getTasks } from "../../src/services/task.service";
import { getEquipments } from "../../src/services/equipment.service";
import {
  getVisibleInspections,
  loadInspections,
} from "../../src/services/inspection.service";
import type { Inspection } from "../../src/types/Inspection";

const roleNames: Record<UserRole, string> = {
  trabajador: "Trabajador",
  inspector: "Inspector",
  supervisor: "Supervisor",
  administrador: "Administrador",
};

export default function ProfileTab() {
  const insets = useSafeAreaInsets();

  const [sessionUser, setUser] = useState<User | null>(getCurrentUser());
  const [storedInspections, setInspections] = useState<Inspection[]>([]);
  const [loadingStats, setLoadingStats] = useState(true);
  const [statsError, setStatsError] = useState("");
  const [closingSession, setClosingSession] = useState(false);
  const logoutInProgress = useRef(false);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      setUser(null);
      setInspections([]);
      setLoadingStats(true);
      setStatsError("");

      async function loadProfile() {
        try {
          const initialUser = getCurrentUser();
          if (!initialUser?.activo) {
            router.replace("/login");
            return;
          }

          setUser(initialUser);
          await loadInspections();
          if (!active || logoutInProgress.current) return;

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
              setStatsError("La sesión cambió durante la carga.");
            }
            return;
          }

          setUser(currentUser);
          setInspections(getVisibleInspections());
        } catch (error) {
          console.error("Error al cargar el perfil:", error);
          if (active) {
            setInspections([]);
            setStatsError("No se pudieron cargar las estadísticas.");
          }
        } finally {
          if (active) setLoadingStats(false);
        }
      }

      void loadProfile();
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

  const user = hasValidSession ? currentUser : null;
  const isWorker = user?.rol === "trabajador";
  const vehicles = user && !isWorker ? getVehicles() : [];
  const tasks = user && !isWorker ? getTasks() : [];
  const equipments = user && !isWorker ? getEquipments() : [];
  const inspections = hasValidSession ? storedInspections : [];
  const ownInspections = inspections.filter(
    (inspection) => inspection.trabajadorId === user?.id
  );

  async function cerrarSesion() {
    if (logoutInProgress.current) return;

    logoutInProgress.current = true;
    setClosingSession(true);

    try {
      await logout();

      setInspections([]);
      setUser(null);

      router.replace("/login");
    } catch (error) {
      console.error("Error al cerrar sesión:", error);

      Alert.alert(
        "Error",
        "No se pudo cerrar sesión. Inténtalo nuevamente."
      );
    } finally {
      logoutInProgress.current = false;
      setClosingSession(false);
    }
  }

  function confirmarCierreSesion() {
    Alert.alert(
      "Cerrar sesión",
      "¿Estás seguro de que deseas cerrar sesión?",
      [
        {
          text: "Cancelar",
          style: "cancel",
        },
        {
          text: "Cerrar sesión",
          style: "destructive",
          onPress: cerrarSesion,
        },
      ]
    );
  }

  if (!user) {
    return (
      <GradientBackground>
        <View style={styles.emptyContainer}>
          <Text style={styles.emptyText}>
            No hay una sesión activa.
          </Text>

          <TouchableOpacity
            style={styles.loginButton}
            onPress={() => router.replace("/login")}
          >
            <Text style={styles.loginButtonText}>
              Iniciar sesión
            </Text>
          </TouchableOpacity>
        </View>
      </GradientBackground>
    );
  }

  return (
    <GradientBackground>
      <ScreenScrollView
        androidContentStyle={{ paddingTop: 20, paddingBottom: Theme.spacing.lg }}
        style={styles.container}
        contentContainerStyle={[
          styles.content,
          {
            paddingTop: insets.top + 20,
          },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <Text style={styles.screenTitle}>
          Mi perfil
        </Text>

        <View style={styles.avatar}>
          <Ionicons
            name="person"
            size={60}
            color="#FFFFFF"
          />
        </View>

        <Text style={styles.name}>
          {user.nombre} {user.apellido}
        </Text>

        <View style={styles.roleBadge}>
          <Text style={styles.roleText}>
            {roleNames[user.rol]}
          </Text>
        </View>

        <View style={styles.card}>
          <InfoRow
            icon="mail-outline"
            label="Correo electrónico"
            text={user.correo}
          />

          <View style={styles.divider} />

          <InfoRow
            icon="briefcase-outline"
            label="Rol"
            text={roleNames[user.rol]}
          />

          <View style={styles.divider} />

          <InfoRow
            icon="checkmark-circle-outline"
            label="Estado de la cuenta"
            text={user.activo ? "Activo" : "Inactivo"}
          />
        </View>

        <Text style={styles.section}>
          {isWorker
            ? "Mis estadísticas"
            : "Estadísticas generales"}
        </Text>

        {loadingStats ? (
          <Text style={styles.emptyText}>Cargando estadísticas...</Text>
        ) : statsError ? (
          <Text style={styles.emptyText}>{statsError}</Text>
        ) : (
          <View style={styles.statsContainer}>
            {isWorker ? (
              <>
                <StatCard
                  icon="clipboard-outline"
                  title="Mis inspecciones"
                  value={ownInspections.length}
                />

                <StatCard
                  icon="time-outline"
                  title="Pendientes"
                  value={
                    ownInspections.filter(
                      (item) =>
                        item.estado === "Pendiente"
                    ).length
                  }
                />

                <StatCard
                  icon="checkmark-circle-outline"
                  title="Aprobadas"
                  value={
                    ownInspections.filter(
                      (item) =>
                        item.estado === "Aprobada"
                    ).length
                  }
                />

                <StatCard
                  icon="close-circle-outline"
                  title="Rechazadas"
                  value={
                    ownInspections.filter(
                      (item) =>
                        item.estado === "Rechazada"
                    ).length
                  }
                />
              </>
            ) : (
              <>
                <StatCard
                  icon="car-sport"
                  title="Vehículos"
                  value={vehicles.length}
                />

                <StatCard
                  icon="clipboard"
                  title="Tareas"
                  value={tasks.length}
                />

                <StatCard
                  icon="construct"
                  title="Equipos"
                  value={equipments.length}
                />

                <StatCard
                  icon="search"
                  title="Inspecciones"
                  value={inspections.length}
                />
              </>
            )}
          </View>
        )}

        <TouchableOpacity
          style={[
            styles.logoutButton,
            closingSession && { opacity: 0.5 },
          ]}
          onPress={confirmarCierreSesion}
          disabled={closingSession}
          activeOpacity={0.7}
        >
          <Ionicons
            name="log-out-outline"
            size={23}
            color="#DC2626"
          />

          <Text style={styles.logoutText}>
            {closingSession
              ? "Cerrando sesión..."
              : "Cerrar sesión"}
          </Text>
        </TouchableOpacity>

        <Text style={styles.footer}>
          SEGEA Control
        </Text>
      </ScreenScrollView>
    </GradientBackground>
  );
}

function InfoRow({
  icon,
  label,
  text,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  text: string;
}) {
  return (
    <View style={styles.infoRow}>
      <View style={styles.infoIcon}>
        <Ionicons
          name={icon}
          size={23}
          color="#005A9C"
        />
      </View>

      <View style={styles.infoContent}>
        <Text style={styles.infoLabel}>
          {label}
        </Text>

        <Text style={styles.infoText}>
          {text}
        </Text>
      </View>
    </View>
  );
}

function StatCard({
  icon,
  title,
  value,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  value: number;
}) {
  return (
    <View style={styles.statCard}>
      <Ionicons
        name={icon}
        size={28}
        color="#005A9C"
      />

      <Text style={styles.statNumber}>
        {value}
      </Text>

      <Text style={styles.statTitle}>
        {title}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "transparent",
  },

  content: {
    paddingHorizontal: Theme.spacing.lg,
    paddingBottom: 120,
    alignItems: "center",
  },

  screenTitle: {
    alignSelf: "flex-start",
    fontSize: 30,
    fontWeight: "700",
    color: "#1E293B",
    marginBottom: 24,
  },

  avatar: {
    width: 110,
    height: 110,
    borderRadius: 55,
    backgroundColor: "#005A9C",
    justifyContent: "center",
    alignItems: "center",
    marginTop: 8,
  },

  name: {
    fontSize: 26,
    fontWeight: "700",
    marginTop: 16,
    color: "#1E293B",
    textAlign: "center",
  },

  roleBadge: {
    backgroundColor: "#DCECF9",
    paddingHorizontal: 16,
    paddingVertical: 7,
    borderRadius: 20,
    marginTop: 10,
    marginBottom: 26,
  },

  roleText: {
    color: "#005A9C",
    fontSize: 14,
    fontWeight: "600",
  },

  card: {
    width: "100%",
    backgroundColor: "#FFFFFF",
    borderRadius: 18,
    padding: 18,
    marginBottom: 25,
    elevation: 2,
  },

  infoRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 10,
  },

  infoIcon: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: "#EAF3FA",
    alignItems: "center",
    justifyContent: "center",
  },

  infoContent: {
    flex: 1,
    marginLeft: 12,
  },

  infoLabel: {
    fontSize: 12,
    color: "#64748B",
    marginBottom: 4,
  },

  infoText: {
    fontSize: 15,
    fontWeight: "500",
    color: "#334155",
  },

  divider: {
    height: 1,
    backgroundColor: "#F1F5F9",
    marginVertical: 4,
  },

  section: {
    alignSelf: "flex-start",
    fontSize: 21,
    fontWeight: "700",
    marginBottom: 15,
    color: "#1E293B",
  },

  statsContainer: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    width: "100%",
  },

  statCard: {
    width: "48%",
    backgroundColor: "#FFFFFF",
    borderRadius: 18,
    padding: 18,
    alignItems: "center",
    marginBottom: 15,
    elevation: 2,
  },

  statNumber: {
    fontSize: 28,
    fontWeight: "700",
    marginTop: 10,
    color: "#005A9C",
  },

  statTitle: {
    marginTop: 6,
    color: "#64748B",
    fontWeight: "600",
    textAlign: "center",
    fontSize: 13,
  },

  logoutButton: {
    width: "100%",
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#FECACA",
    borderRadius: 14,
    padding: 17,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    marginTop: 16,
  },

  logoutText: {
    fontSize: 16,
    fontWeight: "600",
    color: "#DC2626",
  },

  footer: {
    fontSize: 13,
    color: "#94A3B8",
    marginTop: 24,
  },

  emptyContainer: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
  },

  emptyText: {
    color: "#64748B",
    fontSize: 16,
    marginBottom: 20,
  },

  loginButton: {
    backgroundColor: "#005A9C",
    borderRadius: 12,
    paddingHorizontal: 24,
    paddingVertical: 14,
  },

  loginButtonText: {
    color: "#FFFFFF",
    fontSize: 16,
    fontWeight: "600",
  },
});