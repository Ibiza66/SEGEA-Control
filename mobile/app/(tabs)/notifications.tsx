import ScreenScrollView from "@/src/components/layout/ScreenScrollView";

import { useCallback, useState } from "react";
import {
  StyleSheet,
  Text,
  View,
  Pressable,
  ActivityIndicator,
} from "react-native";

import { Ionicons } from "@expo/vector-icons";
import { router, useFocusEffect } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { getNotifications, groupNotifications, type LocalNotification } from "../../src/services/notification.service";
import { Notification } from "../../src/types/notification";

import {
  loadVehicles,
  getVehiclesWithMaintenanceAlerts,
} from "../../src/services/vehicle.service";

import { getCurrentUser } from "../../src/services/auth.service";
import GradientBackground from "../../src/components/layout/GradientBackground";
import { Theme } from "@/src/theme/theme";

type MaintenanceAlert = ReturnType<
  typeof getVehiclesWithMaintenanceAlerts
>[number];

function notificationText(notification: Notification) {
  const days = notification.daysRemaining;
  if (days === null) return notification.message;
  if (days === 0) return "Vence hoy";
  if (days === 1) return "Falta 1 día";
  if (days === -1) return "Vencido hace 1 día";
  return days < 0 ? `Vencido hace ${Math.abs(days)} días` : `Faltan ${days} días`;
}

export default function NotificationsTab() {
  const insets = useSafeAreaInsets();

  const [items, setNotifications] = useState<LocalNotification[]>([]);
  const { references, deadlines: notifications } = groupNotifications(items);
  const [maintenanceAlerts, setMaintenanceAlerts] = useState<
    MaintenanceAlert[]
  >([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useFocusEffect(
    useCallback(() => {
      let active = true;

      async function load() {
        setLoading(true);
        setError("");
        setNotifications([]);
        setMaintenanceAlerts([]);

        try {
          await loadVehicles();

          const user = getCurrentUser();
          const data = await getNotifications();

          const alerts =
            user?.activo && user.rol === "administrador"
              ? getVehiclesWithMaintenanceAlerts()
              : [];

          if (active) {
            setNotifications(data);
            setMaintenanceAlerts(alerts);
          }
        } catch (error) {
          console.error("Error al cargar avisos:", error);

          if (active) {
            setError("No fue posible cargar los avisos.");
          }
        } finally {
          if (active) {
            setLoading(false);
          }
        }
      }

      load();

      return () => {
        active = false;
      };
    }, [])
  );

  const criticalCount =
    notifications.filter(
      (notification) => notification.type === "critical"
    ).length +
    maintenanceAlerts.filter(
      ({ maintenance }) =>
        maintenance.estado === "Vencida" ||
        maintenance.estado === "Requerida"
    ).length;

  const warningCount =
    notifications.filter(
      (notification) => notification.type !== "critical"
    ).length +
    maintenanceAlerts.filter(
      ({ maintenance }) =>
        maintenance.estado === "Por vencer" || maintenance.estado === "Sin configurar"
    ).length;

  const totalAlerts =
    notifications.length + maintenanceAlerts.length;

  return (
    <GradientBackground>
      <ScreenScrollView
        androidContentStyle={{ paddingTop: Theme.spacing.md }}
        style={styles.container}
        contentContainerStyle={[
          styles.content,
          { paddingTop: insets.top + Theme.spacing.md },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <Text style={styles.title}>Avisos</Text>

        <Text style={styles.subtitle}>
          Mantente informado sobre los eventos importantes
          de la empresa.
        </Text>

        {loading ? (
          <ActivityIndicator
            size="large"
            color={Theme.colors.primary}
          />
        ) : error ? (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>
              Error al cargar
            </Text>
            <Text style={styles.cardText}>{error}</Text>
          </View>
        ) : (
          <>
            <View style={styles.summaryRow}>
              <View style={styles.summaryCard}>
                <Ionicons
                  name="alert-circle-outline"
                  size={28}
                  color="#DC2626"
                />
                <Text style={styles.summaryNumber}>
                  {criticalCount}
                </Text>
                <Text style={styles.cardText}>
                  Críticos
                </Text>
              </View>

              <View style={styles.summaryCard}>
                <Ionicons
                  name="time-outline"
                  size={28}
                  color="#D97706"
                />
                <Text style={styles.summaryNumber}>
                  {warningCount}
                </Text>
                <Text style={styles.cardText}>
                  Advertencias
                </Text>
              </View>
            </View>

            {totalAlerts === 0 && references.length === 0 && (
              <View style={styles.emptyCard}>
                <Ionicons
                  name="checkmark-circle-outline"
                  size={48}
                  color="#16A34A"
                />

                <Text style={styles.cardTitle}>
                  Todo está al día
                </Text>

                <Text style={styles.cardText}>
                  No existen avisos pendientes.
                </Text>
              </View>
            )}

            {maintenanceAlerts.length > 0 && (
              <>
                <Text style={styles.section}>
                  Mantenciones preventivas
                </Text>

                {maintenanceAlerts.map(
                  ({ vehicle, maintenance }) => {
                    const critical =
                      maintenance.estado === "Vencida" ||
                      maintenance.estado === "Requerida";

                    const color = critical
                      ? "#DC2626"
                      : "#D97706";

                    const title = maintenance.situacion === "limite_superado" ? "Límite de tolerancia superado"
                      : maintenance.situacion === "tolerancia_condicionada" ? "Tolerancia condicionada"
                      : maintenance.estado === "Sin configurar" ? "Verificar programación"
                      : maintenance.estado === "Vencida"
                        ? "Mantención vencida"
                        : maintenance.estado === "Requerida"
                          ? "Mantención requerida"
                          : "Mantención próxima";

                    return (
                      <View
                        key={`maintenance-${vehicle.id}`}
                        style={[
                          styles.card,
                          { borderLeftColor: color },
                        ]}
                      >
                        <View style={styles.cardHeader}>
                          <View
                            style={[
                              styles.iconContainer,
                              {
                                backgroundColor: color + "18",
                              },
                            ]}
                          >
                            <Ionicons
                              name="construct-outline"
                              size={25}
                              color={color}
                            />
                          </View>

                          <View style={styles.headerText}>
                            <Text style={styles.cardTitle}>
                              {title}
                            </Text>

                            <Text style={styles.vehicleName}>
                              {vehicle.marca} {vehicle.modelo}
                            </Text>

                            <Text style={styles.cardText}>
                              {vehicle.patente}
                            </Text>
                          </View>
                        </View>

                        <Text
                          style={[
                            styles.status,
                            { color },
                          ]}
                        >
                          {maintenance.estado}
                        </Text>

                        <Text style={styles.cardText}>
                          {maintenance.mensaje}
                        </Text>

                        <View style={styles.separator} />

                        <View style={styles.infoRow}>
                          <Text style={styles.infoLabel}>
                            Kilometraje actual
                          </Text>
                          <Text style={styles.infoValue}>
                            {maintenance.kilometrajeActual === null ? "Sin confirmar"
                              : `${maintenance.kilometrajeActual.toLocaleString("es-CL")} km`}
                          </Text>
                        </View>

                        <View style={styles.infoRow}>
                          <Text style={styles.infoLabel}>
                            Próxima mantención
                          </Text>
                          <Text style={styles.infoValue}>
                            {maintenance.kilometrajeProgramado === null ? "Sin confirmar"
                              : `${maintenance.kilometrajeProgramado.toLocaleString("es-CL")} km`}
                          </Text>
                        </View>

                        <Pressable
                          style={styles.link}
                          onPress={() =>
                            router.push({
                              pathname: "/vehicles/details",
                              params: { id: vehicle.id },
                            })
                          }
                        >
                          <Text style={styles.linkText}>
                            Ver vehículo
                          </Text>

                          <Ionicons
                            name="chevron-forward"
                            size={20}
                            color={Theme.colors.primary}
                          />
                        </Pressable>
                      </View>
                    );
                  }
                )}
              </>
            )}

            {notifications.length > 0 && (
              <>
                <Text style={styles.section}>
                  Vencimientos y verificaciones
                </Text>

                {notifications.map((notification) => (
                  <View
                    key={`date-${notification.id}`}
                    style={[
                      styles.card,
                      {
                        borderLeftColor:
                          notification.type === "critical"
                            ? "#DC2626"
                            : notification.type === "urgent"
                              ? "#EA580C"
                              : "#EAB308",
                      },
                    ]}
                  >
                    <Text style={styles.cardTitle}>
                      {notification.icon} {notification.title}
                    </Text>

                    <Text style={styles.cardText}>
                      {notification.description}
                    </Text>

                    <Text style={styles.cardDate}>
                      {notificationText(notification)}
                    </Text>
                  </View>
                ))}
              </>
            )}

            {references.length > 0 && (
              <>
                <Text style={styles.section}>Referencias de calendario</Text>
                <Text style={styles.subtitle}>
                  Estas fechas son informativas. La mantención preventiva se controla por kilometraje.
                </Text>
                {references.map(item => (
                  <View key={item.id} style={[styles.card, { borderLeftColor: Theme.colors.textSecondary }]}>
                    <Text style={styles.cardTitle}>{item.icon} {item.title}</Text>
                    <Text style={styles.cardText}>{item.description} · {item.fechaReferencia}</Text>
                  </View>
                ))}
              </>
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
    paddingHorizontal: Theme.spacing.lg,
    paddingBottom: Theme.spacing.xxl,
  },

  title: {
    fontSize: Theme.typography.screenTitle,
    fontWeight: "700",
    color: Theme.colors.text,
  },

  subtitle: {
    fontSize: Theme.typography.body,
    color: Theme.colors.textSecondary,
    marginTop: 8,
    marginBottom: 24,
  },

  summaryRow: {
    flexDirection: "row",
    gap: 12,
    marginBottom: 24,
  },

  summaryCard: {
    flex: 1,
    backgroundColor: Theme.colors.surface,
    borderRadius: Theme.radius.lg,
    padding: 18,
    ...Theme.shadows.md,
  },

  summaryNumber: {
    fontSize: 30,
    fontWeight: "700",
    color: Theme.colors.text,
    marginTop: 8,
  },

  section: {
    fontSize: Theme.typography.sectionTitle,
    fontWeight: "700",
    color: Theme.colors.text,
    marginBottom: 16,
    marginTop: 8,
  },

  card: {
    backgroundColor: Theme.colors.surface,
    borderRadius: Theme.radius.lg,
    padding: 18,
    marginBottom: 16,
    borderLeftWidth: 5,
    borderLeftColor: Theme.colors.primary,
    ...Theme.shadows.md,
  },

  emptyCard: {
    backgroundColor: Theme.colors.surface,
    borderRadius: Theme.radius.lg,
    padding: 28,
    alignItems: "center",
    gap: 10,
    ...Theme.shadows.md,
  },

  cardHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginBottom: 12,
  },

  iconContainer: {
    width: 48,
    height: 48,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },

  headerText: {
    flex: 1,
  },

  cardTitle: {
    fontSize: 18,
    fontWeight: "700",
    color: Theme.colors.text,
  },

  vehicleName: {
    fontSize: 16,
    fontWeight: "600",
    color: Theme.colors.text,
    marginTop: 4,
  },

  cardText: {
    fontSize: 15,
    color: Theme.colors.textSecondary,
    marginTop: 4,
  },

  status: {
    fontSize: 15,
    fontWeight: "700",
    marginTop: 8,
    marginBottom: 4,
  },

  cardDate: {
    fontSize: 14,
    color: Theme.colors.textSecondary,
    marginTop: 10,
  },

  separator: {
    height: 1,
    backgroundColor: Theme.colors.border,
    marginVertical: 14,
  },

  infoRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 8,
    marginBottom: 10,
  },

  infoLabel: {
    flex: 1,
    fontSize: 14,
    color: Theme.colors.textSecondary,
  },

  infoValue: {
    fontSize: 14,
    fontWeight: "600",
    color: Theme.colors.text,
  },

  link: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingTop: 14,
    marginTop: 6,
    borderTopWidth: 1,
    borderTopColor: Theme.colors.border,
  },

  linkText: {
    fontSize: 15,
    fontWeight: "600",
    color: Theme.colors.primary,
  },
});
