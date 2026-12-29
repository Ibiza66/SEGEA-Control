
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
        <View style={styles.header}>
          <Text accessibilityRole="header" style={styles.title}>Vehículos</Text>
          {canManageVehicles && !loading && !loadError && (
            <Pressable
              style={({ pressed }) => [styles.addButton, pressed && styles.addPressed]}
              accessibilityRole="button"
              accessibilityLabel="Agregar vehículo"
              onPress={agregarVehiculo}
            >
              <Ionicons name="add" size={26} color={Theme.colors.primary} accessible={false} />
            </Pressable>
          )}
        </View>

        <AppInput
          label="Buscar"
          placeholder="Patente, marca o modelo..."
          value={search}
          onChangeText={setSearch}
        />

        <ScrollView
          style={[styles.scroll, canManageVehicles && styles.filteredScroll]}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={[styles.list, !canManageVehicles && styles.unfilteredList]}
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
                  accessibilityLabel={`Solo pendientes de regularización preventiva (${pending.length} de ${fleet.length})`}
                  accessibilityState={{ checked: pendingOnly }}
                  onPress={() => setPendingOnly(value => !value)}
                  style={({ pressed }) => [
                    styles.filter,
                    pendingOnly && styles.filterActive,
                    pressed && styles.filterPressed,
                  ]}
                >
                  <Ionicons
                    name={pendingOnly ? "checkmark-circle" : "filter-outline"}
                    size={20}
                    color={Theme.colors.primary}
                    accessible={false}
                  />
                  <Text style={styles.filterText}>Pendientes de regularización</Text>
                  <Text style={[styles.count, pendingOnly && styles.countActive]}>
                    {pending.length} de {fleet.length}
                  </Text>
                </Pressable>
              )}
              {filteredVehicles.map(({ vehicle, plan }) => (
                <VehicleCard
                  variant="fleet"
                  plan={plan}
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

      </View>
    </GradientBackground>
  );
}

const styles = StyleSheet.create({
  filter: {
    alignSelf: "flex-start",
    maxWidth: "100%",
    flexDirection: "row",
    alignItems: "center",
    gap: Theme.spacing.sm,
    minHeight: 48,
    paddingHorizontal: 12,
    paddingVertical: Theme.spacing.sm,
    marginBottom: 12,
    borderRadius: Theme.radius.md,
    backgroundColor: Theme.colors.surface,
    borderWidth: 1,
    borderColor: "#91BFDF",
  },
  filterActive: { backgroundColor: "#C6E1F3", borderColor: Theme.colors.primary },
  filterPressed: { opacity: 0.8 },
  filterText: {
    flexShrink: 1,
    color: Theme.colors.primary,
    fontSize: Theme.typography.bodySmall,
    fontWeight: "600",
  },
  count: {
    backgroundColor: "#DCECF8",
    color: Theme.colors.primary,
    borderRadius: Theme.radius.full,
    overflow: "hidden",
    paddingHorizontal: Theme.spacing.sm,
    paddingVertical: 3,
    fontWeight: "700",
    fontSize: Theme.typography.caption,
  },
  countActive: { backgroundColor: Theme.colors.surface },
  container: {
    flex: 1,
    backgroundColor: "transparent",
    paddingHorizontal: Theme.spacing.lg,
  },

  header: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: Theme.spacing.sm,
    marginBottom: Theme.spacing.md,
  },

  title: {
    fontSize: Theme.typography.screenTitle,
    fontWeight: "700",
    color: Theme.colors.text,
  },

  scroll: {
    flex: 1,
  },

  // AppInput ya aporta 20 unidades bajo el buscador. Dejar 12 antes del filtro.
  filteredScroll: { marginTop: -Theme.spacing.sm },
  unfilteredList: { paddingTop: Theme.spacing.md },
  list: {
    paddingBottom: Theme.spacing.md,
    paddingHorizontal: Theme.spacing.xs,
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

  addButton: {
    width: 48,
    height: 48,
    borderRadius: Theme.radius.md,
    borderWidth: 1,
    borderColor: "#91BFDF",
    backgroundColor: "#C6E1F3",
    justifyContent: "center",
    alignItems: "center",
  },
  addPressed: {
    opacity: 0.75,
  },
});
