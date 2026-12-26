import { useFocusEffect } from "@react-navigation/native";
import { router } from "expo-router";
import { useCallback, useState } from "react";
import {
  ActivityIndicator,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import AppInput from "../../src/components/ui/AppInput";
import InspectionCard from "../../src/components/cards/InspectionCard";
import { formatReviewDate } from "../../src/utils/inspectionReviewDate";
import { inspectorPresentation } from "../../src/utils/inspectionInspector";
import GradientBackground from "../../src/components/layout/GradientBackground";

import { Theme } from "../../src/theme/theme";
import { Inspection } from "../../src/types/Inspection";
import { User } from "../../src/types/User";

import {
  getVisibleInspections,
  loadInspections,
} from "../../src/services/inspection.service";

import {
  getVehicles,
  loadVehicles,
} from "../../src/services/vehicle.service";

import { getCurrentUser } from "../../src/services/auth.service";

function getDateValue(fecha: string): number {
  const parts = fecha.match(
    /^(\d{2})[/-](\d{2})[/-](\d{4})$/
  );

  if (parts) {
    return new Date(
      Number(parts[3]),
      Number(parts[2]) - 1,
      Number(parts[1])
    ).getTime();
  }

  const value = new Date(fecha).getTime();

  return Number.isNaN(value) ? 0 : value;
}

export default function InspectionsScreen() {
  const insets = useSafeAreaInsets();

  const [user, setUser] = useState<User | null>(null);
  const [inspections, setInspections] = useState<Inspection[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");


  useFocusEffect(
    useCallback(() => {
      let active = true;

      async function cargarInspecciones() {
        setLoading(true);
        setError("");
        setInspections([]);
        setUser(null);

        try {
          const initialUser = getCurrentUser();

          if (!initialUser?.activo) {
            router.replace("/login");
            return;
          }

          await Promise.all([
            loadInspections(),
            loadVehicles(),
          ]);

          if (!active) return;

          const currentUser = getCurrentUser();

          // Verificar que la sesión no haya cambiado
          // durante la carga de los registros.
          if (
            !currentUser?.activo ||
            currentUser.id !== initialUser.id ||
            currentUser.rol !== initialUser.rol
          ) {
            setUser(null);
            setInspections([]);

            if (!currentUser?.activo) {
              router.replace("/login");
            } else {
              setError(
                "La sesión cambió durante la carga. Vuelve a ingresar a esta pantalla."
              );
            }

            return;
          }

          // Consultar únicamente los registros
          // autorizados para la sesión actual.
          const visibleInspections =
            getVisibleInspections();

          visibleInspections.sort(
            (a, b) =>
              getDateValue(b.fecha) -
              getDateValue(a.fecha)
          );

          setUser(currentUser);
          setInspections(visibleInspections);
        } catch (error) {
          console.error(
            "Error al cargar inspecciones:",
            error
          );

          if (active) {
            setUser(null);
            setInspections([]);
            setError(
              "No se pudieron cargar las inspecciones."
            );
          }
        } finally {
          if (active) {
            setLoading(false);
          }
        }
      }

      void cargarInspecciones();

      return () => {
        active = false;
      };
    }, [])
  );



  const currentUser = getCurrentUser();

  const hasValidSession =
    !!currentUser?.activo &&
    !!user?.activo &&
    currentUser.id === user.id &&
    currentUser.rol === user.rol;

  const isWorker = user?.rol === "trabajador";

  const vehicles = getVehicles();

  const filtered = (
    hasValidSession ? inspections : []
  ).filter((inspection) => {

    const text = search.trim().toLowerCase();

    const vehicle = vehicles.find(
      (v) =>
        String(v.id) === String(inspection.vehicleId)
    );

    const searchableText = [
      inspection.trabajadorNombre,
      inspection.inspectorNombre,
      inspection.inspector,
      inspection.estado,
      inspection.fecha,
      vehicle?.patente,
      vehicle?.marca,
      vehicle?.modelo,
    ]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();

    return searchableText.includes(text);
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
        <Text style={styles.title}>
          {isWorker
            ? "Mis inspecciones"
            : "Inspecciones"}
        </Text>

        <Text style={styles.subtitle}>
          {isWorker
            ? "Consulta tus checklists y resultados."
            : "Consulta y revisa las inspecciones registradas."}
        </Text>

        <AppInput
          label="Buscar"
          placeholder="Patente, nombre o estado..."
          value={search}
          onChangeText={setSearch}
        />

        {loading ? (
          <View style={styles.emptyContainer}>
            <ActivityIndicator
              size="large"
              color={Theme.colors.primary}
            />

            <Text style={styles.emptyDescription}>
              Cargando inspecciones...
            </Text>
          </View>
        ) : error ? (
          <View style={styles.emptyContainer}>
            <Ionicons
              name="alert-circle-outline"
              size={48}
              color={Theme.colors.warning}
            />

            <Text style={styles.emptyTitle}>
              Error de carga
            </Text>

            <Text style={styles.emptyDescription}>
              {error}
            </Text>
          </View>
        ) : (
          <>
            <Text style={styles.results}>
              {filtered.length} inspección(es)
              encontrada(s)
            </Text>

            <ScrollView
              style={styles.scroll}
              contentContainerStyle={styles.list}
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
            >
              {filtered.length === 0 ? (
                <View style={styles.emptyContainer}>
                  <Ionicons
                    name="clipboard-outline"
                    size={60}
                    color={Theme.colors.primary}
                  />

                  <Text style={styles.emptyTitle}>
                    {search.trim()
                      ? "Sin resultados"
                      : "No hay inspecciones"}
                  </Text>

                  <Text style={styles.emptyDescription}>
                    {search.trim()
                      ? "Prueba con otro término de búsqueda."
                      : isWorker
                        ? "Tus inspecciones aparecerán aquí después de realizar un check-in."
                        : "Las inspecciones registradas aparecerán aquí."}
                  </Text>
                </View>
              ) : (
                filtered.map((inspection) => {
                  const vehicle = vehicles.find(
                    (v) =>
                      String(v.id) ===
                      String(inspection.vehicleId)
                  );

                  return (
                    <InspectionCard
                      key={inspection.id}
                      vehicle={
                        vehicle
                          ? `${vehicle.marca} ${vehicle.modelo}`
                          : "Vehículo no disponible"
                      }
                      plate={vehicle?.patente ?? "-"}
                      inspector={inspectorPresentation(inspection).display}
                      fecha={inspection.fecha}
                      reviewDate={formatReviewDate(inspection)}
                      estado={inspection.estado}
                      onPress={() =>
                        router.push({
                          pathname: "/inspections/[id]",
                          params: {
                            id: inspection.id,
                          },
                        })
                      }
                    />
                  );
                })
              )}
            </ScrollView>
          </>
        )}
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
    marginBottom: 10,
  },

  subtitle: {
    fontSize: 16,
    color: Theme.colors.textSecondary,
    marginBottom: 24,
    lineHeight: 23,
  },

  results: {
    fontSize: 14,
    color: Theme.colors.textSecondary,
    marginTop: 12,
    marginBottom: 16,
  },

  scroll: {
    flex: 1,
  },

  list: {
    flexGrow: 1,
    paddingBottom:
      Platform.OS === "android" ? Theme.spacing.lg : Theme.layout.bottomBarHeight + Theme.spacing.lg,
  },

  emptyContainer: {
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
    marginTop: 30,
  },

  emptyTitle: {
    fontSize: 20,
    fontWeight: "700",
    color: Theme.colors.text,
    marginTop: 16,
    textAlign: "center",
  },

  emptyDescription: {
    fontSize: 15,
    color: Theme.colors.textSecondary,
    textAlign: "center",
    marginTop: 10,
    lineHeight: 22,
  },
});
