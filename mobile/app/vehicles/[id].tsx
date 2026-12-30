import ScreenScrollView from "@/src/components/layout/ScreenScrollView";

import { useCallback, useState } from "react";
import {
  router,
  useLocalSearchParams,
  useFocusEffect,
} from "expo-router";

import {
  Alert,
  Text,
  View,
  StyleSheet,
} from "react-native";

import GradientBackground from "@/src/components/layout/GradientBackground";
import PrimaryButton from "@/src/components/ui/PrimaryButton";
import { Theme } from "@/src/theme/theme";
import TechnicalInspectionStatus from "@/src/components/vehicles/TechnicalInspectionStatus";

import {
  loadVehicles,
  getVehicleById,
} from "@/src/services/vehicle.service";

import { getCurrentUser } from "@/src/services/auth.service";

import type { Vehicle } from "@/src/types/Vehicle";

const TrialEntry = __DEV__
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  ? (require("@/src/dev/TrialEntry") as typeof import("@/src/dev/TrialEntry")).default
  : null;

export default function VehicleDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();

  const [vehicle, setVehicle] =
    useState<Vehicle | undefined>();

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);

  const [canInspect, setCanInspect] = useState(false);

  useFocusEffect(
    useCallback(() => {
      let active = true;

      setLoading(true);
      setLoadError(false);
      setCanInspect(false);

      async function refreshVehicle() {
        try {
          await loadVehicles();

          if (!active) return;

          const user = getCurrentUser();

          setCanInspect(
            !!user?.activo &&
              user.rol === "trabajador"
          );

          setVehicle(getVehicleById(String(id)));
        } catch (error) {
          console.error(
            "Error al cargar vehículo:",
            error
          );

          if (active) {
            setVehicle(undefined);
            setLoadError(true);
            setCanInspect(false);
          }
        } finally {
          if (active) {
            setLoading(false);
          }
        }
      }

      void refreshVehicle();

      return () => {
        active = false;
      };
    }, [id])
  );

  const iniciarCheckIn = () => {
    const user = getCurrentUser();

    if (
      !user?.activo ||
      user.rol !== "trabajador"
    ) {
      setCanInspect(false);

      Alert.alert(
        "Acceso restringido",
        "Solo un trabajador activo puede realizar un check-in."
      );

      return;
    }

    if (!vehicle) return;

    const currentVehicle = getVehicleById(vehicle.id);

    if (!currentVehicle) {
      Alert.alert(
        "Vehículo no disponible",
        "No se encontró el vehículo seleccionado."
      );

      return;
    }

    router.push({
      pathname: "/check-in/checklist/vehicle",
      params: {
        id: currentVehicle.id,
      },
    } as any);
  };

  if (loading || loadError || !vehicle) {
    return (
      <GradientBackground>
        <View style={styles.container}>
          <Text style={styles.item}>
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

  return (
    <GradientBackground>
      <ScreenScrollView
        androidContentStyle={{ paddingTop: Theme.spacing.lg }}
        contentContainerStyle={styles.content}
      >
        <View style={styles.card}>
          <Text style={styles.title}>
            {vehicle.marca} {vehicle.modelo}
          </Text>

          <Text style={styles.item}>
            Patente: {vehicle.patente}
          </Text>

          <Text style={styles.item}>
            Estado: {vehicle.estado}
          </Text>

          <Text style={styles.item}>
            Año: {vehicle.anio}
          </Text>

          <Text style={styles.item}>
            Kilometraje:{" "}
            {vehicle.kilometraje.toLocaleString("es-CL")} km
          </Text>

          <TechnicalInspectionStatus vehicleId={vehicle.id} />

          <Text style={styles.item}>
            Fecha de referencia de mantención:{" "}
            {vehicle.mantencion?.toLocaleDateString("es-CL") ?? "Sin registrar"}
          </Text>

          {canInspect && (
            <PrimaryButton
              title="Iniciar Check-in"
              onPress={iniciarCheckIn}
            />
          )}
          {canInspect && TrialEntry && <TrialEntry key={vehicle.id} vehicle={vehicle} />}
        </View>
      </ScreenScrollView>
    </GradientBackground>
  );
}

const styles = StyleSheet.create({
  content: {
    padding: Theme.spacing.lg,
    paddingTop: Theme.spacing.xxxl,
    paddingBottom: Theme.spacing.xxxl,
  },
  container: {
    flex: 1,
    padding: Theme.spacing.lg,
    paddingTop: Theme.spacing.xxxl,
  },

  title: {
    fontSize: Theme.typography.screenTitle,
    fontWeight: "700",
    color: Theme.colors.text,
    marginBottom: Theme.spacing.lg,
  },

  item: {
    fontSize: Theme.typography.body,
    color: Theme.colors.text,
    marginBottom: Theme.spacing.md,
  },

  card: {
    backgroundColor: Theme.colors.surface,
    borderRadius: Theme.radius.lg,
    padding: Theme.spacing.lg,
    ...Theme.shadows.md,
  },
});
