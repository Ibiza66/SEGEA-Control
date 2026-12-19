import { useEffect, useState } from "react";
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
  StyleSheet,
  Text,
  View,
} from "react-native";

import { loadVehicles } from "../src/services/vehicle.service";
import { loadMembers } from "../src/services/member.service";
import { loadTasks } from "../src/services/task.service";
import { loadInspections } from "../src/services/inspection.service";

import {
  loadSession,
  isAuthenticated,
} from "../src/services/auth.service";

import BottomNavigation from "../src/components/layout/BottomNavigation";
import GradientBackground from "../src/components/layout/GradientBackground";

export default function RootLayout() {
  const pathname = usePathname();
  const segments: readonly string[] = useSegments();
  const router = useRouter();
  const navigationState = useRootNavigationState();

  const [initialized, setInitialized] = useState(false);

  const isPublicRoute =
    (pathname === "/" && segments[0] !== "(tabs)") ||
    pathname === "/login";

  const authenticated = isAuthenticated();

  const showBottomNavigation =
    initialized &&
    authenticated &&
    !isPublicRoute;

  useEffect(() => {
    async function initializeData() {
      try {
        await loadSession();

        await Promise.all([
          loadVehicles(),
          loadMembers(),
          loadTasks(),
          loadInspections(),
        ]);
      } catch (error) {
        console.error(
          "Error al inicializar la aplicación:",
          error
        );
      } finally {
        setInitialized(true);
      }
    }

    initializeData();
  }, []);

  useEffect(() => {
    if (!initialized || !navigationState?.key) {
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
    navigationState?.key,
    authenticated,
    isPublicRoute,
    router,
  ]);

  const showLoading =
    !initialized ||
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
              <ActivityIndicator
                size="large"
                color="#005A9C"
              />

              <Text style={styles.loadingText}>
                Cargando SEGEA Control...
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
  },

  loadingText: {
    marginTop: 16,
    fontSize: 16,
    fontWeight: "500",
    color: "#005A9C",
  },
});