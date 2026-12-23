
import { useCallback, useState } from "react";
import {
  router,
  useLocalSearchParams,
  useFocusEffect,
} from "expo-router";
import { Text, View, StyleSheet } from "react-native";

import GradientBackground from "@/src/components/layout/GradientBackground";
import PrimaryButton from "@/src/components/ui/PrimaryButton";
import { Theme } from "@/src/theme/theme";

import {
  loadVehicles,
  getVehicleById,
} from "@/src/services/vehicle.service";

import type { Vehicle } from "@/src/types/Vehicle";

export default function VehicleDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();

  const [vehicle, setVehicle] = useState<Vehicle | undefined>();
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);

  useFocusEffect(
    useCallback(() => {
      let active = true;

      setLoading(true);
      setLoadError(false);

      async function refreshVehicle() {
        try {
          await loadVehicles();

          if (active) {
            setVehicle(getVehicleById(String(id)));
          }
        } catch (error) {
          console.error("Error al cargar vehículo:", error);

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

      void refreshVehicle();

      return () => {
        active = false;
      };
    }, [id])
  );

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
      <View style={styles.container}>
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

          <Text style={styles.item}>
            Revisión técnica:{" "}
            {vehicle.revisionTecnica.toLocaleDateString("es-CL")}
          </Text>

          <Text style={styles.item}>
            Mantención:{" "}
            {vehicle.mantencion.toLocaleDateString("es-CL")}
          </Text>

          <PrimaryButton
            title="Iniciar Check-In"
            onPress={() => {
              router.push({
                pathname: "/check-in/checklist/vehicle",
                params: {
                  id: vehicle.id,
                },
              } as any);
            }}
          />
        </View>
      </View>
    </GradientBackground>
  );
}

const styles = StyleSheet.create({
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
