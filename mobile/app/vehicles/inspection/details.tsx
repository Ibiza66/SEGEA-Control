import ScreenScrollView from "@/src/components/layout/ScreenScrollView";
import { unconfirmedName } from "../../../src/utils/inspectionInspector";

import { useCallback, useState } from "react";
import TechnicalInspectionStatus from "../../../src/components/vehicles/TechnicalInspectionStatus";
import {
  Redirect,
  useFocusEffect,
  useLocalSearchParams,
} from "expo-router";

import {
  ActivityIndicator,
  StyleSheet,
  Text,
  View,
} from "react-native";

import {
  getVehicleInspectionById,
  loadVehicleInspections,
} from "../../../src/services/vehicleInspection.service";

import { getCurrentUser } from "../../../src/services/auth.service";

import type { VehicleInspection } from "../../../src/types/VehicleInspections";

function canViewLegacyInspections() {
  const user = getCurrentUser();

  return (
    !!user?.activo &&
    (
      user.rol === "administrador" ||
      user.rol === "inspector"
    )
  );
}

export default function InspectionDetailsScreen() {
  const { inspectionId } = useLocalSearchParams<{
    inspectionId: string;
  }>();

  const [inspection, setInspection] =
    useState<VehicleInspection | undefined>();

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);

  const [authorized, setAuthorized] =
    useState<boolean | null>(null);

  useFocusEffect(
    useCallback(() => {
      let active = true;

      setLoading(true);
      setLoadError(false);
      setInspection(undefined);
      setAuthorized(null);

      async function cargarInspeccion() {
        const initialUser = getCurrentUser();

        if (
          !initialUser ||
          !canViewLegacyInspections()
        ) {
          if (active) {
            setAuthorized(false);
            setLoading(false);
          }

          return;
        }

        try {
          if (
            typeof inspectionId !== "string" ||
            !inspectionId.trim()
          ) {
            setAuthorized(true);
            return;
          }

          await loadVehicleInspections();

          if (!active) return;

          const currentUser = getCurrentUser();

          if (
            !currentUser ||
            !canViewLegacyInspections() ||
            currentUser.id !== initialUser.id ||
            currentUser.rol !== initialUser.rol
          ) {
            setAuthorized(false);
            return;
          }

          setInspection(
            getVehicleInspectionById(inspectionId)
          );

          setAuthorized(true);
        } catch (error) {
          console.error(
            "Error al cargar inspección histórica:",
            error
          );

          if (active) {
            setInspection(undefined);
            setLoadError(true);
          }
        } finally {
          if (active) {
            setLoading(false);
          }
        }
      }

      void cargarInspeccion();

      return () => {
        active = false;
      };
    }, [inspectionId])
  );

  if (
    authorized === false ||
    !canViewLegacyInspections()
  ) {
    return <Redirect href="/vehicles" />;
  }

  if (loading || loadError || !inspection) {
    return (
      <View style={styles.center}>
        {loading && (
          <ActivityIndicator
            size="large"
            color="#005A9C"
          />
        )}

        <Text style={styles.message}>
          {loading
            ? "Cargando inspección histórica..."
            : loadError
              ? "No se pudo cargar la inspección histórica."
              : "Inspección no encontrada."}
        </Text>
      </View>
    );
  }

  return (
    <ScreenScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
    >
      <Text style={styles.title}>
        Detalle de la inspección
      </Text>

      <View style={styles.legacyNotice}>
        <Text style={styles.legacyTitle}>
          Registro histórico
        </Text>

        <Text style={styles.legacyText}>
          Esta inspección pertenece al sistema anterior
          y se conserva únicamente para consulta.
          Sus datos no equivalen a una validación
          del checklist actual.
        </Text>
      </View>

      <View style={styles.card}>
        <TechnicalInspectionStatus evidence={undefined} />
        <Text style={styles.label}>Fecha original de realización</Text>

        <Text style={styles.value}>
          {inspection.fecha}
        </Text>
        <Text style={styles.label}>Fecha de revisión</Text>
        <Text style={styles.value}>Sin registrar</Text>

        <Text style={styles.label}>
          Registro histórico
        </Text>

        <Text style={styles.value}>
          {unconfirmedName(inspection.inspector)}
        </Text>

        <Text style={styles.label}>
          Estado original
        </Text>

        <Text style={styles.value}>
          {inspection.estado}
        </Text>
      </View>

      <Text style={styles.section}>
        Checklist histórico
      </Text>

      <View style={styles.card}>
        {(inspection.checklist ?? []).map(
          (item, index) => (
            <View
              key={`${item.id}-${index}`}
              style={styles.checklistItem}
            >
              <Text style={styles.item}>
                {item.descripcion}
              </Text>

              <Text style={styles.originalResult}>
                {item.realizado
                  ? "Marcado originalmente"
                  : "No marcado originalmente"}
              </Text>
            </View>
          )
        )}
      </View>

      <Text style={styles.section}>
        Observaciones originales
      </Text>

      <View style={styles.card}>
        <Text style={styles.value}>
          {inspection.observaciones ||
            "Sin observaciones"}
        </Text>
      </View>
    </ScreenScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#F5F7FA",
    padding: 20,
  },

  center: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    padding: 24,
    gap: 16,
  },

  message: {
    fontSize: 16,
    color: "#666",
    textAlign: "center",
  },

  title: {
    fontSize: 28,
    fontWeight: "700",
    marginBottom: 20,
  },

  section: {
    fontSize: 20,
    fontWeight: "700",
    marginTop: 20,
    marginBottom: 10,
  },

  card: {
    backgroundColor: "#FFF",
    borderRadius: 16,
    padding: 20,
    marginBottom: 15,
  },

  label: {
    color: "#777",
    fontSize: 14,
    marginTop: 10,
  },

  value: {
    fontSize: 17,
    fontWeight: "600",
  },

  checklistItem: {
    marginBottom: 16,
  },

  item: {
    fontSize: 16,
    marginBottom: 4,
  },

  originalResult: {
    fontSize: 14,
    color: "#666",
  },

  legacyNotice: {
    backgroundColor: "#FFFBEB",
    borderColor: "#F59E0B",
    borderWidth: 1,
    borderRadius: 12,
    padding: 16,
    marginBottom: 20,
  },

  legacyTitle: {
    fontSize: 16,
    fontWeight: "700",
    color: "#92400E",
    marginBottom: 6,
  },

  legacyText: {
    fontSize: 14,
    color: "#92400E",
    lineHeight: 20,
  },

  content: {
    paddingBottom: 60,
  },
});
