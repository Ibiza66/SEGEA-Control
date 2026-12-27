
import { useEffect, useRef, useState } from "react";
import {
  Stack,
  usePathname,
  useSegments,
  useRouter,
  useRootNavigationState,
} from "expo-router";
import { StatusBar } from "expo-status-bar";
import {
  ActivityIndicator,
  Alert,
  StyleSheet,
  Text,
  View,
} from "react-native";

import { loadVehicles } from "../src/services/vehicle.service";
import { loadMembers } from "../src/services/member.service";
import { loadTasks } from "../src/services/task.service";
import { loadInspections } from "../src/services/inspection.service";
import { loadMaintenances } from "../src/services/maintenance.service";

import {
  getPendingMaintenance,
  recoverPendingMaintenance,
} from "../src/services/maintenanceWorkflow.service";

import {
  loadSession,
  isAuthenticated,
  captureSessionCheck, getCurrentUser,
} from "../src/services/auth.service";

import BottomNavigation from "../src/components/layout/BottomNavigation";
import GradientBackground from "../src/components/layout/GradientBackground";

export default function RootLayout() {
  const pathname = usePathname();
  const segments: readonly string[] = useSegments();
  const router = useRouter();
  const navigationState = useRootNavigationState();

  const [initialized, setInitialized] = useState(false);

  const [recovering, setRecovering] = useState(false);

  const [initializationError, setInitializationError] =
    useState(false);

  const recoveryRef = useRef(false);

  const recoveredUserRef = useRef<string | null>(null);

  const isPublicRoute =
    (pathname === "/" && segments[0] !== "(tabs)") ||
    pathname === "/login";

  const authenticated = isAuthenticated();

  const currentUser = getCurrentUser();

  const administratorId =
    authenticated &&
    currentUser?.activo &&
    currentUser.rol === "administrador"
      ? currentUser.id
      : null;

  const showBottomNavigation =
    initialized &&
    authenticated &&
    !isPublicRoute &&
    !recovering &&
    !initializationError;

  // ==========================================
  // CARGA INICIAL
  // ==========================================

  useEffect(() => {
    async function initializeData() {
      try {
        await loadSession();

        await Promise.all([
          loadVehicles(),
          loadMembers(),
          loadTasks(),
          loadInspections(),
          loadMaintenances(),
        ]);
      } catch (error) {
        console.error(
          "Error al inicializar la aplicación:",
          error
        );

        setInitializationError(true);

        Alert.alert(
          "Error de inicialización",
          "No se pudieron cargar todos los datos. Cierra y vuelve a abrir la aplicación."
        );
      } finally {
        setInitialized(true);
      }
    }

    initializeData();
  }, []);

  // ==========================================
  // RECUPERACIÓN DE MANTENCIONES
  // ==========================================

  useEffect(() => {
    if (!initialized || initializationError) {
      return;
    }

    if (!administratorId) {
      recoveredUserRef.current = null;
      return;
    }

    if (
      recoveryRef.current ||
      recoveredUserRef.current === administratorId
    ) {
      return;
    }

    async function recoverMaintenance() {
      const verify = captureSessionCheck();
      recoveryRef.current = true;
      recoveredUserRef.current = administratorId;

      setRecovering(true);

      try {
        const pending = await getPendingMaintenance();
        verify();

        if (!pending) {
          return;
        }

        const user = getCurrentUser();

        if (
          !user?.activo ||
          user.rol !== "administrador" ||
          user.id !== administratorId
        ) {
          return;
        }

        const recovered =
          await recoverPendingMaintenance();
        verify();

        if (recovered) {
          Alert.alert(
            "Mantención recuperada",
            `Se completó correctamente el registro pendiente del vehículo ${recovered.patente}.\n\n` +
              "La mantención fue registrada y su tarea asociada quedó completada."
          );
        }
      } catch (error) {
        try { verify(); } catch { return; }

        Alert.alert(
          "Mantención pendiente",
          "No se pudo finalizar el registro pendiente.\n\n" +
            (
              error instanceof Error
                ? error.message
                : "Ocurrió un error durante la recuperación."
            ) +
            "\n\nNo registres otra mantención hasta resolver este problema."
        );
      } finally {
        recoveryRef.current = false;
        setRecovering(false);
      }
    }

    recoverMaintenance();
  }, [
    initialized,
    initializationError,
    administratorId,
  ]);

  // ==========================================
  // PROTECCIÓN DE RUTAS
  // ==========================================

  useEffect(() => {
    if (
      !initialized ||
      initializationError ||
      recovering ||
      recoveryRef.current ||
      !navigationState?.key
    ) {
      return;
    }

    if (!authenticated && !isPublicRoute) {
      router.replace("/login");
      return;
    }

    if (authenticated && isPublicRoute) {
      router.replace("/(tabs)");
    }
  }, [
    initialized,
    initializationError,
    recovering,
    navigationState?.key,
    authenticated,
    isPublicRoute,
    router,
  ]);

  const showLoading =
    !initialized ||
    initializationError ||
    recovering ||
    (!authenticated && !isPublicRoute) ||
    (authenticated && isPublicRoute);

  return (
    <View style={styles.container}>
      <Stack
        screenOptions={{
          headerShown: false,
        }}
      />

      {showBottomNavigation && (
        <BottomNavigation />
      )}

      {showLoading && (
        <View style={styles.loadingOverlay}>
          <GradientBackground>
            <View style={styles.loadingContainer}>
              {!initializationError && (
                <ActivityIndicator
                  size="large"
                  color="#005A9C"
                />
              )}

              <Text style={styles.loadingText}>
                {initializationError
                  ? "Error al cargar los datos. Reinicia la aplicación."
                  : recovering
                  ? "Verificando registros pendientes..."
                  : "Cargando SEGEA Control..."}
              </Text>
            </View>
          </GradientBackground>
        </View>
      )}

      <StatusBar style="dark" />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },

  loadingOverlay: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 100,
    elevation: 100,
  },

  loadingContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 24,
  },

  loadingText: {
    marginTop: 16,
    fontSize: 16,
    fontWeight: "500",
    color: "#005A9C",
    textAlign: "center",
  },
});
