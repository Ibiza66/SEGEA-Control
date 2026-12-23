
import {
  useCallback,
  useRef,
  useState,
} from "react";

import {
  ActivityIndicator,
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";

import {
  router,
  useFocusEffect,
} from "expo-router";

import {
  getCurrentUser,
} from "../../src/services/auth.service";

import {
  loadReportSnapshot,
  isReportSessionValid,
} from "../../src/services/report.service";

import type {
  ReportSnapshot,
} from "../../src/services/report.service";

import {
  canAccessReports,
  canExportReports,
} from "../../src/utils/reportPermissions";

import {
  isLegacyInspection,
} from "../../src/utils/inspectionPermissions";

import {
  generateReportPDF,
} from "../../src/services/pdf.service";

import ReportCard from "../../src/components/reports/ReportCard";
import ReportSection from "../../src/components/reports/ReportSection";
import PrimaryButton from "../../src/components/ui/PrimaryButton";
export default function ReportsScreen() {
  const [snapshot, setSnapshot] =
    useState<ReportSnapshot | null>(null);

  const [loading, setLoading] =
    useState(true);

  const [error, setError] =
    useState("");

  const [exporting, setExporting] =
    useState(false);

  const [reloadKey, setReloadKey] =
    useState(0);

  const exportInProgress = useRef(false);
  const screenActive = useRef(false);

  useFocusEffect(
    useCallback(() => {
      let active = true;

      screenActive.current = true;

      async function cargarReporte() {
        setSnapshot(null);
        setLoading(true);
        setError("");

        const initialUser = getCurrentUser();

        if (!initialUser?.activo) {
          setLoading(false);
          router.replace("/login");
          return;
        }

        if (!canAccessReports(initialUser)) {
          setLoading(false);
          setError(
            "No tienes permisos para acceder a los reportes."
          );
          return;
        }

        try {
          const report =
            await loadReportSnapshot();

          if (!active) {
            return;
          }

          if (
            !isReportSessionValid(initialUser) ||
            report.user.id !== initialUser.id ||
            report.user.rol !== initialUser.rol
          ) {
            setSnapshot(null);

            if (!getCurrentUser()?.activo) {
              router.replace("/login");
            } else {
              setError(
                "La sesión cambió durante la carga del reporte."
              );
            }

            return;
          }

          setSnapshot(report);
        } catch (error) {
          console.error(
            "Error al cargar reporte:",
            error
          );

          if (active) {
            setSnapshot(null);
            setError(
              "No se pudieron cargar los datos del reporte."
            );
          }
        } finally {
          if (active) {
            setLoading(false);
          }
        }
      }

      void cargarReporte();

      return () => {
        active = false;
        screenActive.current = false;
      };
    }, [reloadKey])
  );

  const currentUser = getCurrentUser();

  const validSnapshot =
    snapshot &&
    isReportSessionValid(snapshot.user)
      ? snapshot
      : null;

  const isGeneral =
    validSnapshot?.scope === "general";

  const inspections =
    validSnapshot?.inspections ?? [];

  const currentInspections =
    inspections.filter(
      (inspection) =>
        !isLegacyInspection(inspection)
    );

  const historicalInspections =
    inspections.filter(
      isLegacyInspection
    );

  const pendingInspections =
    currentInspections.filter(
      (inspection) =>
        inspection.estado === "Pendiente"
    );

  const approvedInspections =
    currentInspections.filter(
      (inspection) =>
        inspection.estado === "Aprobada"
    );

  const rejectedInspections =
    currentInspections.filter(
      (inspection) =>
        inspection.estado === "Rechazada"
    );

  const pendingItems =
    pendingInspections.map(
      (inspection) => ({
        title:
          inspection.trabajadorNombre ||
          "Trabajador sin identificar",

        subtitle:
          `${inspection.fecha} • Vehículo ${inspection.vehicleId}`,
      })
    );

  const recentTasks =
    isGeneral && validSnapshot
      ? validSnapshot.tasks
          .slice(-5)
          .reverse()
          .map((task) => ({
            title: task.titulo,

            subtitle:
              `${task.asignadoA} • ${new Date(
                task.fechaLimite
              ).toLocaleDateString("es-CL")}`,
          }))
      : [];

  async function exportarReporte() {
    if (exportInProgress.current) {
      return;
    }

    if (
      !validSnapshot ||
      !isReportSessionValid(validSnapshot.user) ||
      !canExportReports(getCurrentUser())
    ) {
      setSnapshot(null);

      Alert.alert(
        "Acceso no autorizado",
        "No tienes una sesión válida para exportar este reporte."
      );

      return;
    }

    exportInProgress.current = true;
    setExporting(true);

    try {
      await generateReportPDF();
    } catch (error) {
      console.error(
        "Error al exportar reporte:",
        error
      );

      if (screenActive.current) {
        Alert.alert(
          "Error de exportación",
          error instanceof Error
            ? error.message
            : "No se pudo generar el archivo PDF."
        );
      }
    } finally {
      exportInProgress.current = false;
      setExporting(false);
    }
  }

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator
          size="large"
          color="#005A9C"
        />

        <Text style={styles.message}>
          Cargando reporte...
        </Text>
      </View>
    );
  }

  if (
    !currentUser?.activo ||
    !canAccessReports(currentUser)
  ) {
    return (
      <View style={styles.center}>
        <Text style={styles.error}>
          No tienes permisos para acceder
          a los reportes.
        </Text>
      </View>
    );
  }

  if (error || !validSnapshot) {
    return (
      <View style={styles.center}>
        <Text style={styles.error}>
          {error ||
            "La información del reporte ya no está disponible."}
        </Text>

        <View style={styles.retryButton}>
          <PrimaryButton
            title="Reintentar"
            onPress={() =>
              setReloadKey(
                (previous) => previous + 1
              )
            }
          />
        </View>
      </View>
    );
  }

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
    >
      <Text style={styles.title}>
        Reportes
      </Text>

      <Text style={styles.subtitle}>
        {validSnapshot.title}
      </Text>

      <Text style={styles.updatedAt}>
        Actualizado:{" "}
        {new Date(
          validSnapshot.generatedAt
        ).toLocaleString("es-CL")}
      </Text>

      {isGeneral && (
        <>
          <Text style={styles.sectionTitle}>
            Resumen general
          </Text>

          <View style={styles.cards}>
            <ReportCard
              title="Vehículos"
              value={
                validSnapshot.vehicles.length
              }
            />

            <ReportCard
              title="Tareas"
              value={
                validSnapshot.tasks.length
              }
            />

            <ReportCard
              title="Personal"
              value={
                validSnapshot.members.length
              }
            />

            <ReportCard
              title="Inspecciones"
              value={inspections.length}
            />
          </View>
        </>
      )}

      <Text style={styles.sectionTitle}>
        Inspecciones actuales
      </Text>

      <View style={styles.cards}>
        <ReportCard
          title="Total actuales"
          value={currentInspections.length}
        />

        <ReportCard
          title="Pendientes"
          value={pendingInspections.length}
        />

        <ReportCard
          title="Aprobadas"
          value={approvedInspections.length}
        />

        <ReportCard
          title="Rechazadas"
          value={rejectedInspections.length}
        />
      </View>

      {(
        validSnapshot.scope === "general" ||
        validSnapshot.scope === "inspections"
      ) && (
        <>
          <Text style={styles.sectionTitle}>
            Registros históricos
          </Text>

          <View style={styles.cards}>
            <ReportCard
              title="Históricas"
              value={
                historicalInspections.length
              }
            />
          </View>

          <View style={styles.historicalNote}>
            <Text style={styles.historicalText}>
              Los registros históricos se
              conservan únicamente para
              consulta y no forman parte de
              los indicadores operacionales
              actuales.
            </Text>
          </View>
        </>
      )}

      {pendingItems.length > 0 ? (
        <ReportSection
          title="Inspecciones pendientes"
          items={pendingItems}
        />
      ) : (
        <View style={styles.emptyCard}>
          <Text style={styles.emptyText}>
            No hay inspecciones actuales
            pendientes.
          </Text>
        </View>
      )}

      {isGeneral && (
        recentTasks.length > 0 ? (
          <ReportSection
            title="Últimas tareas"
            items={recentTasks}
          />
        ) : (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyText}>
              No hay tareas disponibles.
            </Text>
          </View>
        )
      )}

      {canExportReports(currentUser) && (
        <View style={styles.exportContainer}>
          {exporting ? (
            <View style={styles.exportLoading}>
              <ActivityIndicator
                color="#005A9C"
              />

              <Text style={styles.message}>
                Generando reporte PDF...
              </Text>
            </View>
          ) : (
            <PrimaryButton
              title="Generar reporte PDF"
              onPress={exportarReporte}
            />
          )}

          <Text style={styles.exportNote}>
            El PDF se genera con los datos
            actualizados y autorizados para
            tu perfil.
          </Text>
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#F5F7FA",
  },

  content: {
    padding: 20,
    paddingBottom: 40,
  },

  title: {
    fontSize: 30,
    fontWeight: "bold",
    color: "#1E293B",
    marginBottom: 6,
  },

  subtitle: {
    fontSize: 16,
    fontWeight: "600",
    color: "#005A9C",
    marginBottom: 8,
  },

  updatedAt: {
    fontSize: 12,
    color: "#64748B",
    marginBottom: 20,
  },

  sectionTitle: {
    fontSize: 20,
    fontWeight: "700",
    color: "#1E293B",
    marginTop: 20,
    marginBottom: 14,
  },

  cards: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
  },

  center: {
    flex: 1,
    backgroundColor: "#F5F7FA",
    justifyContent: "center",
    alignItems: "center",
    padding: 24,
  },

  message: {
    fontSize: 14,
    color: "#64748B",
    marginTop: 12,
    textAlign: "center",
  },

  error: {
    fontSize: 15,
    color: "#B91C1C",
    textAlign: "center",
    lineHeight: 22,
  },

  retryButton: {
    width: "100%",
    marginTop: 20,
  },

  historicalNote: {
    backgroundColor: "#FFF7E6",
    borderLeftWidth: 4,
    borderLeftColor: "#D97706",
    borderRadius: 8,
    padding: 14,
    marginBottom: 20,
  },

  historicalText: {
    fontSize: 13,
    color: "#92400E",
    lineHeight: 20,
  },

  emptyCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 12,
    padding: 18,
    marginTop: 16,
    borderWidth: 1,
    borderColor: "#E5E7EB",
  },

  emptyText: {
    fontSize: 14,
    color: "#64748B",
    textAlign: "center",
  },

  exportContainer: {
    marginTop: 30,
  },

  exportLoading: {
    padding: 16,
    alignItems: "center",
  },

  exportNote: {
    fontSize: 12,
    color: "#64748B",
    textAlign: "center",
    lineHeight: 18,
    marginTop: 12,
  },
});
