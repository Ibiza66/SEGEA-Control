import { Ionicons } from "@expo/vector-icons";
import {
  router,
  useLocalSearchParams,
  useFocusEffect,
} from "expo-router";
import { useCallback, useState } from "react";
import {
  Alert,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import GradientBackground from "../../src/components/layout/GradientBackground";
import { Theme } from "../../src/theme/theme";

import {
  deleteVehicle,
  getVehicleById,
} from "../../src/services/vehicle.service";

import {
  getInspectionsByVehicleId,
  loadInspections,
} from "../../src/services/inspection.service";

function formatDate(value?: Date | string | null) {
  if (!value) return "Sin registrar";

  const date =
    value instanceof Date ? value : new Date(value);

  return Number.isNaN(date.getTime())
    ? String(value)
    : date.toLocaleDateString("es-CL");
}

export default function VehicleDetailsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();

  const vehicle = getVehicleById(id);

  const [inspections, setInspections] = useState(
  vehicle
    ? getInspectionsByVehicleId(vehicle.id)
    : []
);

const [loadingInspections, setLoadingInspections] =
  useState(true);

const [inspectionError, setInspectionError] =
  useState(false);

  useFocusEffect(
  useCallback(() => {
    let active = true;

    async function cargar() {
      setLoadingInspections(true);
      setInspectionError(false);

      try {
        await loadInspections();

        if (active) {
          setInspections(
            vehicle
              ? [...getInspectionsByVehicleId(vehicle.id)]
              : []
          );
        }
      } catch (error) {
        console.error(
          "Error al cargar inspecciones:",
          error
        );

        if (active) {
          setInspectionError(true);
        }
      } finally {
        if (active) {
          setLoadingInspections(false);
        }
      }
    }

    cargar();

    return () => {
      active = false;
    };
  }, [vehicle])
);

  const estadoColor =
    vehicle?.estado === "Activo"
      ? Theme.colors.success
      : vehicle?.estado === "Mantenimiento"
        ? Theme.colors.warning
        : Theme.colors.danger;

  const eliminarVehiculo = () => {
    Alert.alert(
      "Eliminar vehículo",
      `¿Desea eliminar el vehículo ${vehicle?.patente}?`,
      [
        {
          text: "Cancelar",
          style: "cancel",
        },
        {
          text: "Eliminar",
          style: "destructive",
          onPress: async () => {
            if (vehicle) {
              await deleteVehicle(vehicle.id);

              Alert.alert(
                "Éxito",
                "Vehículo eliminado correctamente",
                [
                  {
                    text: "OK",
                    onPress: () =>
                      router.replace("/vehicles"),
                  },
                ]
              );
            }
          },
        },
      ]
    );
  };

  if (!vehicle) {
    return (
      <GradientBackground>
        <View style={styles.center}>
          <Text style={styles.observation}>
            Vehículo no encontrado.
          </Text>
        </View>
      </GradientBackground>
    );
  }

  return (
    <GradientBackground>
      <ScrollView
        style={[styles.container, { marginTop: insets.top }]}
        contentContainerStyle={[
          styles.content,
          { paddingTop: Theme.spacing.md },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.headerCard}>
          {vehicle.foto ? (
            <Image
              source={{ uri: vehicle.foto }}
              style={styles.headerImage}
            />
          ) : (
            <Ionicons
              name="car-sport"
              size={70}
              color={Theme.colors.primary}
            />
          )}

          <Text style={styles.title}>
            {vehicle.marca} {vehicle.modelo}
          </Text>

          <Text style={styles.plate}>
            {vehicle.patente}
          </Text>

          <View
            style={[
              styles.badge,
              { backgroundColor: estadoColor },
            ]}
          >
            <Text style={styles.badgeText}>
              {vehicle.estado}
            </Text>
          </View>
        </View>

        <Text style={styles.sectionTitle}>
          Información del vehículo
        </Text>

        <View style={styles.infoCard}>
          <Item
            icon="pricetag"
            label="ID del vehículo"
            value={String(vehicle.id)}
          />

          <Item
            icon="scan"
            label="NFC asociado"
            value={vehicle.nfcId || "No asociado"}
          />

          <Item
            icon="calendar"
            label="Año"
            value={String(vehicle.anio ?? "Sin registrar")}
          />

          <Item
            icon="color-palette"
            label="Color"
            value={vehicle.color || "Sin registrar"}
          />

          <Item
            icon="speedometer"
            label="Kilometraje"
            value={
              typeof vehicle.kilometraje === "number" &&
              Number.isFinite(vehicle.kilometraje)
                ? `${vehicle.kilometraje.toLocaleString("es-CL")} km`
                : "Sin registrar"
            }
          />

          <Item
            icon="construct"
            label="Mantención"
            value={formatDate(vehicle.mantencion)}
          />

          <Item
            icon="document-text"
            label="Revisión Técnica"
            value={formatDate(vehicle.revisionTecnica)}
          />
        </View>

        <Text style={styles.sectionTitle}>
          Historial de inspecciones
        </Text>

        <View style={styles.infoCard}>
          {loadingInspections ? (
            <Text style={styles.observation}>
              Cargando inspecciones...
            </Text>
          ) : inspectionError ? (
            <Text style={styles.observation}>
              No se pudo cargar el historial.
            </Text>
          ) : inspections.length === 0 ? (
            <Text style={styles.observation}>
              Este vehículo aún no tiene inspecciones.
            </Text>
          ) : (
            inspections.map((inspection) => {
              const inspectionColor =
                inspection.estado === "Aprobada"
                  ? Theme.colors.success
                  : inspection.estado === "Rechazada"
                    ? Theme.colors.danger
                    : Theme.colors.warning;

              return (
                <Pressable
                  key={inspection.id}
                  style={styles.inspectionItem}
                  onPress={() =>
                    router.push({
                      pathname: "/inspections/[id]",
                      params: {
                        id: inspection.id,
                      },
                    })
                  }
                >
                  <View style={styles.inspectionHeader}>
                    <Text style={styles.inspectionDate}>
                      {formatDate(inspection.fecha)}
                    </Text>

                    <Ionicons
                      name="chevron-forward"
                      size={20}
                      color={Theme.colors.textSecondary}
                    />
                  </View>

                  <Text style={styles.observation}>
                    Trabajador:{" "}
                    {inspection.trabajadorNombre ||
                      "Sin identificar"}
                  </Text>

                  <Text style={styles.observation}>
                    Inspector:{" "}
                    {inspection.inspectorNombre ||
                      (inspection.estado === "Pendiente"
                        ? "Pendiente de revisión"
                        : "Sin identificar")}
                  </Text>

                  {!inspection.inspectorNombre && inspection.inspector && (
                    <Text style={styles.observation}>
                      Nombre registrado anteriormente: {inspection.inspector}
                    </Text>
                  )}

                  <View
                    style={[
                      styles.inspectionBadge,
                      {
                        backgroundColor: inspectionColor,
                      },
                    ]}
                  >
                    <Text style={styles.badgeText}>
                      {inspection.estado}
                    </Text>
                  </View>
                </Pressable>
              );
            })
          )}
        </View>

        <Text style={styles.sectionTitle}>
          Observaciones
        </Text>

        <View style={styles.infoCard}>
          <Text style={styles.observation}>
            {vehicle.observaciones || "Sin observaciones."}
          </Text>
        </View>

        <Pressable
          style={[styles.button, styles.inspectButton]}
          onPress={() =>
  router.push({
    pathname: "/check-in/checklist/vehicle",
    params: {
      id: String(vehicle.id),
    },
  })
}
        >
          <Ionicons
            name="clipboard-outline"
            size={22}
            color="white"
          />

          <Text style={styles.buttonText}>
            Realizar inspección
          </Text>
        </Pressable>

        <Pressable
          style={[styles.button, styles.editButton]}
          onPress={() =>
            router.push({
              pathname: "/vehicles/edit",
              params: {
                id: vehicle.id,
              },
            })
          }
        >
          <Ionicons
            name="create-outline"
            size={22}
            color="white"
          />

          <Text style={styles.buttonText}>
            Editar vehículo
          </Text>
        </Pressable>

        <Pressable
          style={[styles.button, styles.deleteButton]}
          onPress={eliminarVehiculo}
        >
          <Ionicons
            name="trash-outline"
            size={22}
            color="white"
          />

          <Text style={styles.buttonText}>
            Eliminar vehículo
          </Text>
        </Pressable>
      </ScrollView>
    </GradientBackground>
  );
}

type ItemProps = {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  value: string;
};

function Item({ icon, label, value }: ItemProps) {
  return (
    <View style={styles.item}>
      <Ionicons
        name={icon}
        size={22}
        color={Theme.colors.primary}
      />

      <View style={styles.itemInfo}>
        <Text style={styles.itemLabel}>
          {label}
        </Text>

        <Text style={styles.itemValue}>
          {value}
        </Text>
      </View>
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
    paddingBottom: Theme.spacing.lg,
  },

  center: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    padding: Theme.spacing.lg,
  },

  headerCard: {
    backgroundColor: Theme.colors.surface,
    borderRadius: 20,
    padding: 25,
    alignItems: "center",
    marginBottom: 25,
    ...Theme.shadows.md,
  },

  title: {
    marginTop: 15,
    fontSize: 28,
    fontWeight: "700",
    color: Theme.colors.text,
    textAlign: "center",
  },

  plate: {
    marginTop: 6,
    fontSize: 18,
    color: Theme.colors.textSecondary,
  },

  badge: {
    marginTop: 18,
    paddingHorizontal: 18,
    paddingVertical: 8,
    borderRadius: 30,
  },

  badgeText: {
    color: "#FFFFFF",
    fontWeight: "600",
  },

  sectionTitle: {
    fontSize: 20,
    fontWeight: "700",
    color: Theme.colors.text,
    marginBottom: 12,
    marginTop: 10,
  },

  infoCard: {
    backgroundColor: Theme.colors.surface,
    borderRadius: 18,
    padding: 20,
    marginBottom: 20,
    ...Theme.shadows.md,
  },

  item: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 18,
  },

  itemInfo: {
    flex: 1,
    minWidth: 0,
    marginLeft: 15,
  },

  itemLabel: {
    fontSize: Theme.typography.bodySmall,
    color: Theme.colors.textSecondary,
  },

  itemValue: {
    fontSize: 17,
    fontWeight: "600",
    color: Theme.colors.text,
  },

  observation: {
    fontSize: Theme.typography.body,
    lineHeight: 24,
    color: Theme.colors.textSecondary,
  },

  button: {
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    padding: 16,
    borderRadius: 15,
    marginBottom: 15,
  },

  editButton: {
    backgroundColor: Theme.colors.primary,
  },

  inspectButton: {
    backgroundColor: "#16A34A",
  },

  deleteButton: {
    backgroundColor: "#DC2626",
  },

  buttonText: {
    flexShrink: 1,
    color: "#FFFFFF",
    fontWeight: "600",
    fontSize: 17,
    marginLeft: 10,
    textAlign: "center",
  },

  headerImage: {
    width: 120,
    height: 120,
    borderRadius: 20,
    marginBottom: 15,
    resizeMode: "cover",
  },

  inspectionItem: {
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: "#E5E7EB",
  },

  inspectionDate: {
    fontWeight: "700",
    fontSize: 16,
    color: Theme.colors.text,
    marginBottom: 5,
  },
  inspectionHeader: {
  flexDirection: "row",
  justifyContent: "space-between",
  alignItems: "center",
},

inspectionBadge: {
  alignSelf: "flex-start",
  marginTop: 8,
  paddingHorizontal: 12,
  paddingVertical: 6,
  borderRadius: 20,
},
});