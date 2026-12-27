import { DocumentSummary } from "@/src/components/vehicles/VehicleDocuments";
import { Ionicons } from "@expo/vector-icons";
import { formatInspectionDate } from "../../src/utils/dateFormatting";
import { formatReviewDate } from "../../src/utils/inspectionReviewDate";
import { inspectorPresentation } from "../../src/utils/inspectionInspector";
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
import TechnicalInspectionStatus from "../../src/components/vehicles/TechnicalInspectionStatus";

import {
  getVehicleById,
  getMaintenanceInfo,
  PREVENTIVE_NOTICE_KM,
  loadVehicles,
} from "../../src/services/vehicle.service";

import {
  getVisibleInspectionsByVehicleId,
  getVisibleInspectionById,
  loadInspections,
} from "../../src/services/inspection.service";

import type { Inspection } from "../../src/types/Inspection";
import type { User } from "../../src/types/User";

import {
  getMaintenancesByVehicleId,
  loadMaintenances,
} from "../../src/services/maintenance.service";
import { getCurrentUser } from "../../src/services/auth.service";
import type { Maintenance } from "../../src/types/Maintenance";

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

  const [vehicle, setVehicle] = useState(() => getVehicleById(id));


  const [storedInspections, setInspections] =
    useState<Inspection[]>([]);

  const [inspectionSession, setInspectionSession] =
    useState<User | null>(null);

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
        setInspections([]);
        setInspectionSession(null);

        try {
          const initialUser = getCurrentUser();

          if (!initialUser?.activo) {
            router.replace("/login");
            return;
          }

          await loadVehicles();

          if (!active) return;

          const currentVehicle = getVehicleById(id);

          setVehicle(currentVehicle);

          if (!currentVehicle) return;

          await loadInspections();

          if (!active) return;

          const currentUser = getCurrentUser();

          if (
            !currentUser?.activo ||
            currentUser.id !== initialUser.id ||
            currentUser.rol !== initialUser.rol
          ) {
            if (!currentUser?.activo) {
              router.replace("/login");
            } else {
              setInspectionError(true);
            }

            return;
          }

          const visibleInspections =
            getVisibleInspectionsByVehicleId(
              currentVehicle.id
            );

          setInspectionSession(currentUser);
          setInspections(visibleInspections);
        } catch (error) {
          console.error(
            "Error al cargar inspecciones:",
            error
          );

          if (active) {
            setInspections([]);
            setInspectionSession(null);
            setInspectionError(true);
          }
        } finally {
          if (active) {
            setLoadingInspections(false);
          }
        }
      }

      void cargar();

      return () => {
        active = false;
      };
    }, [id])
  );

  const inspectionUser = getCurrentUser();

  const hasValidInspectionSession =
    !!inspectionUser?.activo &&
    !!inspectionSession?.activo &&
    inspectionUser.id === inspectionSession.id &&
    inspectionUser.rol === inspectionSession.rol;

  const inspections =
    hasValidInspectionSession
      ? storedInspections.filter(
          (inspection) =>
            inspection.vehicleId === id
        )
      : [];



  const [maintenanceHistory, setMaintenanceHistory] = useState<Maintenance[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [historyError, setHistoryError] = useState(false);
const user = getCurrentUser();

const canManageVehicles =
  !!user?.activo &&
  user.rol === "administrador";

const canInspectVehicle =
  !!user?.activo &&
  user.rol === "trabajador";

const canViewHistory = canManageVehicles;
  useFocusEffect(
    useCallback(() => {
      let active = true;
      setMaintenanceHistory([]);
      setLoadingHistory(true);
      setHistoryError(false);

      async function loadHistory() {
        try {
          if (!canViewHistory) return;
          await loadMaintenances();
          const currentUser = getCurrentUser();
          if (active && currentUser?.activo && currentUser.rol === "administrador") {
            setMaintenanceHistory(
  getMaintenancesByVehicleId(id)
);
          }
        } catch (error) {
          console.error("Error al cargar mantenciones:", error);
          if (active) setHistoryError(true);
        } finally {
          if (active) setLoadingHistory(false);
        }
      }
      void loadHistory();
      return () => { active = false; };
    }, [id, canViewHistory])
  );

  const estadoColor =
    vehicle?.estado === "Activo"
      ? Theme.colors.success
      : vehicle?.estado === "Mantenimiento"
        ? Theme.colors.warning
        : Theme.colors.danger;


const editarVehiculo = () => {
  const currentUser = getCurrentUser();

  if (
    !currentUser?.activo ||
    currentUser.rol !== "administrador"
  ) {
    Alert.alert(
      "Acceso restringido",
      "Solo un administrador puede editar vehículos."
    );

    return;
  }

  if (!vehicle) return;

  router.push({
    pathname: "/vehicles/edit",
    params: {
      id: vehicle.id,
    },
  });
};

const realizarInspeccion = () => {
  const currentUser = getCurrentUser();

  if (
    !currentUser?.activo ||
    currentUser.rol !== "trabajador"
  ) {
    Alert.alert(
      "Acceso restringido",
      "Solo un trabajador activo puede realizar una inspección."
    );

    return;
  }

  if (!vehicle) return;

  router.push({
    pathname: "/check-in/checklist/vehicle",
    params: {
      id: String(vehicle.id),
    },
  });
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

  const maintenance = getMaintenanceInfo(vehicle);
  const maintenanceColor = maintenance.estado === "Vencida" || maintenance.estado === "Requerida"
    ? "#DC2626" : maintenance.estado === "Por vencer"
      ? "#B45309" : String(maintenance.estado) === "Al dia" || String(maintenance.estado) === "Al día"
        ? "#15803D" : "#64748B";
  const start = vehicle.kilometrajeUltimaMantencion;
  const end = vehicle.kilometrajeProximaMantencion;
  const progress = maintenance.estado !== "Sin configurar" && typeof start === "number" && Number.isFinite(start) &&
    typeof end === "number" && Number.isFinite(end) && end > start &&
    Number.isFinite(vehicle.kilometraje) && vehicle.kilometraje >= start
    ? Math.min(100, (vehicle.kilometraje - start) / (end - start) * 100)
    : null;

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
            label="Fecha de referencia de mantención"
            value={formatDate(vehicle.mantencion)}
          />

          <TechnicalInspectionStatus vehicleId={vehicle.id} />
          <DocumentSummary current={vehicle.documentos} />
        </View>

        <Text style={styles.sectionTitle}>Mantención preventiva</Text>
        <View style={styles.infoCard}>
          <View style={styles.maintenanceHeader}>
            <Ionicons name="construct-outline" size={26} color={maintenanceColor} />
            <Text style={[styles.maintenanceStatus, { color: maintenanceColor }]}>
              {String(maintenance.estado) === "Al dia" || String(maintenance.estado) === "Al día" ? "Al día" : maintenance.estado}
            </Text>
          </View>
          <Text style={styles.observation}>{maintenance.mensaje}</Text>
          {canManageVehicles && maintenance.estado === "Sin configurar" && (
            <Text style={styles.observation}>
              Programación {maintenance.cobertura.toLowerCase()} · Pendiente de regularización.
              {maintenance.kilometrajeActual === null
                ? " Verifique primero la lectura del odómetro."
                : " Use «Editar vehículo» para corregir el plan preventivo."}
            </Text>
          )}
          {progress !== null && (
            <View style={styles.progressSection}>
              <View style={styles.progressTrack}>
                <View style={[styles.progressFill, { width: `${progress}%` as `${number}%`, backgroundColor: maintenanceColor }]} />
              </View>
              <View style={styles.progressLabels}>
                <Text style={styles.itemLabel}>{formatKm(start)}</Text>
                <Text style={styles.itemLabel}>{formatKm(end)}</Text>
              </View>
              <Text style={styles.itemLabel}>{progress.toFixed(1).replace(".", ",")}% del intervalo recorrido</Text>
            </View>
          )}
          <View style={styles.maintenanceDivider} />
          <Item icon="construct" label="Última mantención (km)" value={formatKm(start)} />
          <Item icon="speedometer" label="Kilometraje actual" value={formatKm(vehicle.kilometraje)} />
          <Item icon="flag-outline" label="Próxima mantención" value={formatKm(end)} />
          <Item icon="repeat" label="Intervalo de mantención" value={formatKm(vehicle.intervaloMantencionKm)} />
          <Item icon="notifications-outline" label="Anticipación de alerta" value={formatKm(PREVENTIVE_NOTICE_KM)} />
          <View style={styles.maintenanceDivider} />
          <Item icon="person-outline" label="Último kilometraje registrado por" value={vehicle.kilometrajeActualizadoPorNombre || "Sin registrar"} />
          <Item icon="time-outline" label="Fecha y hora de actualización" value={formatDateTime(vehicle.fechaActualizacionKilometraje)} />
        </View>

        {canViewHistory && (
          <>
            <Text style={styles.sectionTitle}>Historial de mantenciones</Text>
            <View style={styles.infoCard}>
              {loadingHistory ? (
                <Text style={styles.observation}>Cargando mantenciones...</Text>
              ) : historyError ? (
                <Text style={styles.observation}>No se pudo cargar el historial de mantenciones.</Text>
              ) : maintenanceHistory.length === 0 ? (
                <Text style={styles.observation}>Este vehículo aún no tiene mantenciones registradas.</Text>
              ) : maintenanceHistory.map((record, index) => (
                <Pressable
                  key={record.id}
                  style={[styles.historyItem, index > 0 && styles.historySeparator]}
                  accessibilityRole="button"


                  onPress={() => router.push({
                    pathname: "/maintenance/details",
                    params: { id: record.id },
                  })}


                >
                  <View style={styles.historyHeader}>
                    <View
  style={[
    styles.historyIcon,
    record.tipo === "correctiva" && {
      backgroundColor: "#FFF3E0",
    },
  ]}
>
  <Ionicons
    name={
      record.tipo === "preventiva"
        ? "construct-outline"
        : "build-outline"
    }
    size={24}
    color={
      record.tipo === "preventiva"
        ? Theme.colors.primary
        : Theme.colors.warning
    }
  />
</View>
                    <View style={styles.historyHeading}>
                      <Text style={styles.itemValue}>
                        {record.tipo === "preventiva" ? "Mantención preventiva" : "Mantención correctiva"}
                      </Text>
                      <Text style={styles.itemLabel}>{formatDate(record.fechaMantencion)}</Text>
                    </View>
                    <Ionicons name="chevron-forward" size={20} color={Theme.colors.textSecondary} />
                  </View>
                  <View style={styles.historyMetrics}>
                    <View style={styles.historyHeading}>
                      <Text style={styles.itemLabel}>Kilometraje</Text>
                      <Text style={styles.itemValue}>{formatKm(record.kilometrajeMantencion)}</Text>
                    </View>
                    {record.tipo === "preventiva" && (
                      <View style={styles.historyHeading}>
                        <Text style={styles.itemLabel}>Próxima mantención</Text>
                        <Text style={styles.itemValue}>{formatKm(record.kilometrajeProximaMantencion)}</Text>
                      </View>
                    )}
                  </View>

{record.tipo === "correctiva" && (
  <View style={styles.historyMeta}>
    <Ionicons
      name="alert-circle-outline"
      size={20}
      color={Theme.colors.warning}
    />

    <Text
      style={[
        styles.observation,
        styles.historyHeading,
      ]}
      numberOfLines={2}
    >
      {record.fallaDetectada ||
        "Falla no registrada"}
    </Text>
  </View>
)}

<View style={styles.historyMeta}>
  <Ionicons
    name="business-outline"
    size={20}
    color={Theme.colors.primary}
  />

  <Text
    style={[
      styles.observation,
      styles.historyHeading,
    ]}
  >
    {record.taller}
  </Text>
</View>

                  <View style={styles.historyMeta}>
                    <Ionicons name="attach-outline" size={20} color={Theme.colors.primary} />
                    <Text style={[styles.observation, styles.historyHeading]}>
                     {record.documentos.length} {record.documentos.length === 1 ? "documento adjunto" : "documentos adjuntos"}
                    </Text>
                  </View>
                </Pressable>
              ))}
            </View>
          </>
        )}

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
              No hay inspecciones disponibles para consultar.
            </Text>
          ) : (
            inspections.map((inspection) => {
              const reviewDate = formatReviewDate(inspection);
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

                  onPress={() => {
                    const currentUser = getCurrentUser();

                    if (
                      !currentUser?.activo ||
                      !inspectionSession ||
                      currentUser.id !== inspectionSession.id ||
                      currentUser.rol !== inspectionSession.rol
                    ) {
                      setInspections([]);
                      setInspectionSession(null);

                      Alert.alert(
                        "Acceso restringido",
                        "La sesión cambió. Vuelve a ingresar."
                      );

                      return;
                    }

                    const visibleInspection =
                      getVisibleInspectionById(
                        inspection.id
                      );

                    if (
                      !visibleInspection ||
                      visibleInspection.vehicleId !== id
                    ) {
                      Alert.alert(
                        "Inspección no disponible",
                        "No puedes consultar este registro."
                      );

                      return;
                    }

                    router.push({
                      pathname: "/inspections/[id]",
                      params: {
                        id: visibleInspection.id,
                      },
                    });
                  }}

                >
                  <View style={styles.inspectionHeader}>
                    <Text style={styles.inspectionDate}>
                      Realización: {formatInspectionDate(inspection.fecha)}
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
                    {inspectorPresentation(inspection).display}
                  </Text>
                  {reviewDate !== null && (
                    <Text style={styles.observation}>Revisión: {reviewDate}</Text>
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


        {canInspectVehicle && (
          <Pressable
            style={[styles.button, styles.inspectButton]}
            accessibilityRole="button"
            onPress={realizarInspeccion}
          >
            <Ionicons
              name="clipboard-outline"
              size={22}
              color="white"
            />

            <Text style={styles.buttonText}>
              Realizar check-in
            </Text>
          </Pressable>
        )}

        {canManageVehicles && (
          <Pressable
            style={[styles.button, styles.editButton]}
            accessibilityRole="button"
            onPress={editarVehiculo}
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
        )}

      </ScrollView>
    </GradientBackground>
  );
}

function formatKm(value?: number) {
  return typeof value === "number" && Number.isFinite(value) && value >= 0
    ? `${value.toLocaleString("es-CL")} km` : "Sin registrar";
}

function formatDateTime(value?: string) {
  if (!value) return "Sin registrar";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Fecha inválida" : date.toLocaleString("es-CL");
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
  historyItem: { gap: 12, paddingVertical: 8 },
  historySeparator: { borderTopWidth: 1, borderTopColor: "#E5E7EB", marginTop: 12, paddingTop: 20 },
  historyHeader: { flexDirection: "row", alignItems: "center", gap: 12 },
  historyIcon: { width: 44, height: 44, borderRadius: 12, backgroundColor: "#EAF3F8", alignItems: "center", justifyContent: "center" },
  historyHeading: { flex: 1, minWidth: 0 },
  historyMetrics: { flexDirection: "row", gap: 12, borderTopWidth: 1, borderTopColor: "#E5E7EB", paddingTop: 12 },
  historyMeta: { flexDirection: "row", alignItems: "center", gap: 8 },
  maintenanceHeader: { flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 10 },
  maintenanceStatus: { fontSize: 20, fontWeight: "700", flexShrink: 1 },
  progressSection: { marginTop: 18, gap: 8 },
  progressTrack: { height: 10, borderRadius: 8, backgroundColor: "#E5E7EB", overflow: "hidden" },
  progressFill: { height: 10, borderRadius: 8 },
  progressLabels: { flexDirection: "row", justifyContent: "space-between", gap: 8 },
  maintenanceDivider: { height: 1, backgroundColor: "#E5E7EB", marginVertical: 18 },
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
    flexShrink: 1,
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
