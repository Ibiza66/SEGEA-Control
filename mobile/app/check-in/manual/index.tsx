import ScreenScrollView from "@/src/components/layout/ScreenScrollView";

import { useCallback, useMemo, useState } from "react";
import { router, useFocusEffect } from "expo-router";
import { Alert, StyleSheet, Text } from "react-native";

import GradientBackground from "@/src/components/layout/GradientBackground";
import SearchBar from "@/src/components/common/SearchBar";
import VehicleCard from "@/src/components/cards/VehicleCard";

import { Theme } from "@/src/theme/theme";
import { getVehicles, loadVehicles } from "@/src/services/vehicle.service";
import type { Vehicle } from "@/src/types/Vehicle";

export default function ManualSearchScreen() {
  const [search, setSearch] = useState("");
  const [vehicleList, setVehicleList] = useState<Vehicle[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);

  useFocusEffect(
    useCallback(() => {
      let active = true;

      async function refreshVehicles() {
        setLoading(true);
        setLoadError(false);

        try {
          await loadVehicles();

          if (active) {
            setVehicleList(getVehicles());
          }
        } catch (error) {
          console.error("Error al cargar vehículos:", error);

          if (active) {
            setVehicleList([]);
            setLoadError(true);

            Alert.alert(
              "Error",
              "No se pudieron cargar los vehículos."
            );
          }
        } finally {
          if (active) {
            setLoading(false);
          }
        }
      }

      void refreshVehicles();

      return () => {
        active = false;
      };
    }, [])
  );

  const filteredVehicles = useMemo(() => {
    const text = search.trim().toUpperCase();

    if (!text) {
      return vehicleList;
    }

    return vehicleList.filter((vehicle) =>
      vehicle.patente.toUpperCase().includes(text)
    );
  }, [search, vehicleList]);

  return (
    <GradientBackground>
      <ScreenScrollView
        style={styles.container}
        contentContainerStyle={styles.content}
      >
        <Text style={styles.title}>
          Buscar vehículo
        </Text>

        <Text style={styles.subtitle}>
          Busca un vehículo por patente.
        </Text>

        <SearchBar
          value={search}
          onChangeText={setSearch}
          placeholder="Buscar por patente..."
        />

        {loading ? (
          <Text style={styles.empty}>
            Cargando vehículos...
          </Text>
        ) : loadError ? (
          <Text style={styles.empty}>
            No se pudieron cargar los vehículos.
          </Text>
        ) : (
          <>
            <Text style={styles.results}>
              {filteredVehicles.length} vehículo(s) encontrado(s)
            </Text>

            {filteredVehicles.length === 0 ? (
              <Text style={styles.empty}>
                No se encontró ningún vehículo.
              </Text>
            ) : (
              filteredVehicles.map((vehicle) => (
                <VehicleCard
                  key={vehicle.id}
                  checkInVehicleId={vehicle.id}
                  patente={vehicle.patente}
                  marca={vehicle.marca}
                  modelo={vehicle.modelo}
                  anio={vehicle.anio}
                  kilometraje={vehicle.kilometraje}
                  estado={vehicle.estado}
                  onPress={() => {
                    router.push(`/vehicles/${vehicle.id}`);
                  }}
                />
              ))
            )}
          </>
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
    padding: Theme.spacing.lg,
  },

  title: {
    fontSize: Theme.typography.screenTitle,
    fontWeight: "700",
    color: Theme.colors.text,
    marginBottom: Theme.spacing.sm,
  },

  subtitle: {
    fontSize: Theme.typography.body,
    color: Theme.colors.textSecondary,
    marginBottom: Theme.spacing.xl,
  },

  results: {
    marginVertical: Theme.spacing.md,
    fontSize: Theme.typography.caption,
    color: Theme.colors.textSecondary,
  },

  empty: {
    textAlign: "center",
    marginTop: Theme.spacing.xl,
    color: Theme.colors.textSecondary,
    fontSize: Theme.typography.body,
  },
});
