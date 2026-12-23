
import { useCallback, useState } from "react";
import {
  Redirect,
  useLocalSearchParams,
  useFocusEffect,
} from "expo-router";

import {
  ActivityIndicator,
  Text,
  View,
  StyleSheet,
} from "react-native";

import VehicleForm from "../../src/components/vehicles/VehicleForm";
import GradientBackground from "../../src/components/layout/GradientBackground";

import {
  getVehicleById,
  loadVehicles,
} from "../../src/services/vehicle.service";

import { getCurrentUser } from "../../src/services/auth.service";
import { Theme } from "../../src/theme/theme";

import type { Vehicle } from "../../src/types/Vehicle";

export default function EditVehicleScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();

  const [vehicle, setVehicle] =
    useState<Vehicle | undefined>();

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);

  const [authorized, setAuthorized] =
    useState<boolean | null>(null);

  useFocusEffect(
    useCallback(() => {
      let active = true;

      setLoading(true);
      setLoadError(false);
      setAuthorized(null);
      setVehicle(undefined);

      async function cargarVehiculo() {
        const initialUser = getCurrentUser();

        if (
          !initialUser?.activo ||
          initialUser.rol !== "administrador"
        ) {
          if (active) {
            setAuthorized(false);
            setLoading(false);
          }

          return;
        }

        try {
          await loadVehicles();

          if (!active) return;

          const currentUser = getCurrentUser();

          if (
            !currentUser?.activo ||
            currentUser.rol !== "administrador" ||
            currentUser.id !== initialUser.id
          ) {
            setAuthorized(false);
            return;
          }

          setVehicle(getVehicleById(String(id)));
          setAuthorized(true);
        } catch (error) {
          console.error(
            "Error al cargar vehículo para edición:",
            error
          );

          if (active) {
            setVehicle(undefined);
            setLoadError(true);
          }
        } finally {
          if (active) {
            setLoading(false);
          }
        }
      }

      void cargarVehiculo();

      return () => {
        active = false;
      };
    }, [id])
  );

  if (authorized === false) {
    return <Redirect href="/vehicles" />;
  }

  if (loading || loadError || !vehicle) {
    return (
      <GradientBackground>
        <View style={styles.container}>
          {loading && (
            <ActivityIndicator
              size="large"
              color={Theme.colors.primary}
            />
          )}

          <Text style={styles.message}>
            {loading
              ? "Cargando vehículo..."
              : loadError
                ? "No se pudo cargar el vehículo."
                : "Vehículo no encontrado."}
          </Text>
        </View>
      </GradientBackground>
    );
  }

  const currentUser = getCurrentUser();

  if (
    !authorized ||
    !currentUser?.activo ||
    currentUser.rol !== "administrador"
  ) {
    return <Redirect href="/vehicles" />;
  }

  return (
    <VehicleForm
      key={vehicle.id}
      mode="edit"
      vehicle={vehicle}
    />
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    padding: Theme.spacing.lg,
    gap: Theme.spacing.md,
  },

  message: {
    textAlign: "center",
    fontSize: Theme.typography.body,
    color: Theme.colors.textSecondary,
  },
});
