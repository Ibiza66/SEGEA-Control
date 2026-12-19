import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect } from "@react-navigation/native";
import { router } from "expo-router";
import { useCallback, useState } from "react";
import {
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
  loadVehicles,
} from "../../src/services/vehicle.service";

import { Vehicle } from "../../src/types/Vehicle";

export default function VehiclesScreen() {
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [search, setSearch] = useState("");
  const insets = useSafeAreaInsets();

  useFocusEffect(
    useCallback(() => {
      const cargarVehiculos = async () => {
        await loadVehicles();
        setVehicles([...getVehicles()]);
      };

      cargarVehiculos();
    }, [])
  );

  const filteredVehicles = vehicles.filter((vehicle) => {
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
          {filteredVehicles.map((vehicle) => (
            <VehicleCard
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
        </ScrollView>

        <Pressable
          style={styles.fab}
          accessibilityRole="button"
          accessibilityLabel="Agregar vehículo"
          onPress={() =>
            router.push("/vehicles/create" as any)
          }
        >
          <Ionicons
            name="add"
            size={34}
            color="white"
          />
        </Pressable>
      </View>
    </GradientBackground>
  );
}

const styles = StyleSheet.create({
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