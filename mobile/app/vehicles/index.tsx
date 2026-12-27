
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect } from "@react-navigation/native";
import { router } from "expo-router";
import { useCallback, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import VehicleCard from "../../src/components/cards/VehicleCard";
import AppInput from "../../src/components/ui/AppInput";
import GradientBackground from "../../src/components/layout/GradientBackground";
import { Theme } from "../../src/theme/theme";

import {
  getVehicles,
  getMaintenanceInfo,
  loadVehicles,
} from "../../src/services/vehicle.service";

import {
  getCurrentUser,
} from "../../src/services/auth.service";

import { Vehicle } from "../../src/types/Vehicle";

export default function VehiclesScreen() {
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [search, setSearch] = useState("");
  const [pendingOnly, setPendingOnly] = useState(false);

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);

  const [canManageVehicles, setCanManageVehicles] =
    useState(false);

  const insets = useSafeAreaInsets();

  useFocusEffect(
    useCallback(() => {
      let active = true;

      setLoading(true);
      setLoadError(false);
      setCanManageVehicles(false);

      const cargarVehiculos = async () => {
        try {
          await loadVehicles();

          if (!active) return;

          const user = getCurrentUser();

          setCanManageVehicles(
            !!user?.activo &&
              user.rol === "administrador"
          );

          setVehicles(getVehicles());
        } catch (error) {
          console.error(
            "Error al cargar vehículos:",
            error
          );

          if (active) {
            setVehicles([]);
            setLoadError(true);
            setCanManageVehicles(false);
          }
        } finally {
          if (active) {
            setLoading(false);
          }
        }
      };

      void cargarVehiculos();

      return () => {
        active = false;
      };
    }, [])
  );

  const agregarVehiculo = () => {
    const user = getCurrentUser();

    if (
      !user?.activo ||
      user.rol !== "administrador"
    ) {
      setCanManageVehicles(false);

      Alert.alert(
        "Acceso restringido",
        "Solo un administrador puede agregar vehículos."
      );

      return;
    }

    router.push("/vehicles/create" as any);
  };

  const fleet = vehicles.map(vehicle => ({
    vehicle,
    plan: canManageVehicles ? getMaintenanceInfo(vehicle) : undefined,
  }));
  const pending = fleet.filter(({ plan }) => plan?.estado === "Sin configurar");
  const filteredVehicles = (canManageVehicles && pendingOnly ? pending : fleet).filter(({ vehicle }) => {
    const text = search.toLowerCase().trim();

    return (
      vehicle.patente.toLowerCase().includes(text) ||
      vehicle.marca.toLowerCase().includes(text) ||
      vehicle.modelo.toLowerCase().includes(text)
    );
  });

  return (
    <GradientBackground>
      <View
        style={[
          styles.container,
          {
            paddingTop: Math.max(
              Theme.spacing.xxl,
              insets.top + Theme.spacing.md
            ),
          },
        ]}
      >
        <Text style={styles.title}>Vehículos</Text>

        <AppInput
          label="Buscar"
          placeholder="Patente, marca o modelo..."
          value={search}
          onChangeText={setSearch}
        />

        <ScrollView
          style={styles.scroll}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.list}
          keyboardShouldPersistTaps="handled"
        >
          {loading ? (
            <View style={styles.loadingContainer}>
              <ActivityIndicator
                size="large"
                color={Theme.colors.primary}
              />

              <Text style={styles.statusText}>
                Cargando vehículos...
              </Text>
            </View>
          ) : loadError ? (
            <Text style={styles.empty}>
              No fue posible cargar los vehículos.
              Vuelve a ingresar a esta pantalla para reintentar.
            </Text>
          ) : (
            <>
              {canManageVehicles && (
                <Pressable
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: pendingOnly }}
                  onPress={() => setPendingOnly(value => !value)}
                  style={styles.filter}
                >
                  <Ionicons name={pendingOnly ? "checkbox" : "square-outline"} size={22} color={Theme.colors.primary} />
                  <Text style={styles.filterText}>Solo pendientes de regularización preventiva ({pending.length} de {fleet.length})</Text>
                </Pressable>
              )}
              {filteredVehicles.map(({ vehicle, plan }) => (
                <VehicleCard
                  preventiveSummary={plan && (plan.estado === "Sin configurar"
                    ? `Programación ${plan.cobertura.toLowerCase()} · ${plan.mensaje}`
                    : `Programación válida · ${plan.mensaje}`)}
                  key={vehicle.id}
                  patente={vehicle.patente}
                  marca={vehicle.marca}
                  modelo={vehicle.modelo}
                  anio={vehicle.anio}
                  kilometraje={vehicle.kilometraje}
                  estado={vehicle.estado}
                  foto={vehicle.foto}
                  onPress={() =>
                    router.push({
                      pathname: "/vehicles/details",
                      params: {
                        id: vehicle.id,
                      },
                    })
                  }
                />
              ))}

              {filteredVehicles.length === 0 && (
                <Text style={styles.empty}>
                  No se encontraron vehículos.
                </Text>
              )}
            </>
          )}
        </ScrollView>

        {canManageVehicles && !loading && !loadError && (
          <Pressable
            style={styles.fab}
            accessibilityRole="button"
            accessibilityLabel="Agregar vehículo"
            onPress={agregarVehiculo}
          >
            <Ionicons
              name="add"
              size={34}
              color="white"
            />
          </Pressable>
        )}
      </View>
    </GradientBackground>
  );
}

const styles = StyleSheet.create({
  filter: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 12 },
  filterText: { flex: 1, color: Theme.colors.text, fontWeight: "600" },
  container: {
    flex: 1,
    backgroundColor: "transparent",
    paddingHorizontal: Theme.spacing.lg,
  },

  title: {
    fontSize: 30,
    fontWeight: "700",
    color: Theme.colors.text,
    marginBottom: Theme.spacing.lg,
  },

  scroll: {
    flex: 1,
  },

  list: {
    paddingTop: Theme.spacing.md,
    paddingBottom: 105,
  },

  loadingContainer: {
    alignItems: "center",
    justifyContent: "center",
    marginTop: Theme.spacing.xxl,
    gap: Theme.spacing.md,
  },

  statusText: {
    textAlign: "center",
    color: Theme.colors.textSecondary,
    fontSize: Theme.typography.body,
  },

  empty: {
    textAlign: "center",
    color: Theme.colors.textSecondary,
    fontSize: Theme.typography.body,
    marginTop: Theme.spacing.xxl,
  },

  fab: {
    position: "absolute",
    bottom: 24,
    right: Theme.spacing.lg,
    width: 65,
    height: 65,
    borderRadius: 35,
    backgroundColor: Theme.colors.primary,
    justifyContent: "center",
    alignItems: "center",
    elevation: 6,
  },
});
