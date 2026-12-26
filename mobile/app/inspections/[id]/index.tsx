import { Ionicons } from "@expo/vector-icons";
import { router, useLocalSearchParams, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { Alert, StyleSheet, Text, View, ScrollView, Image, Pressable, TextInput, KeyboardAvoidingView, Platform } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import GradientBackground from "../../../src/components/layout/GradientBackground";
import { Theme } from "../../../src/theme/theme";
import {
  loadVehicles,
  getVehicleById,
} from "../../../src/services/vehicle.service";
import { Inspection } from "../../../src/types/Inspection";
import TechnicalInspectionStatus from "../../../src/components/vehicles/TechnicalInspectionStatus";
import {
  loadInspections,
  getVisibleInspectionById,
  updateInspection,
} from "../../../src/services/inspection.service";

import {
  canReviewInspection,
  isLegacyInspection,
} from "../../../src/utils/inspectionPermissions";

import type { User } from "../../../src/types/User";
import { getCurrentUser } from "../../../src/services/auth.service";

function formatDate(value?: string) {
  if (!value) return "Sin registrar";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString("es-CL");
}


export default function InspectionDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();

  const [storedInspection, setInspection] =
    useState<Inspection | undefined>();

  const [sessionUser, setSessionUser] =
    useState<User | null>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [observaciones, setObservaciones] = useState("");
  const [motivo, setMotivo] = useState("");
  const [saving, setSaving] = useState(false);

  useFocusEffect(
    useCallback(() => {
      let active = true;

      setLoading(true);
      setError(false);
      setInspection(undefined);
      setSessionUser(null);
      setObservaciones("");
      setMotivo("");

      async function refreshInspection() {
        try {
          const initialUser = getCurrentUser();

          if (!initialUser?.activo) {
            router.replace("/login");
            return;
          }

          await Promise.all([
            loadVehicles(),
            loadInspections(),
          ]);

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
              setError(true);
            }

            return;
          }

          if (
            typeof id !== "string" ||
            !id.trim()
          ) {
            return;
          }

          const visibleInspection =
            getVisibleInspectionById(id);

          setSessionUser(currentUser);
          setInspection(visibleInspection);
        } catch (error) {
          console.error(
            "Error al cargar la inspección:",
            error
          );

          if (active) {
            setInspection(undefined);
            setSessionUser(null);
            setError(true);
          }
        } finally {
          if (active) {
            setLoading(false);
          }
        }
      }

      void refreshInspection();

      return () => {
        active = false;
      };
    }, [id])
  );

  const currentUser = getCurrentUser();

  const hasValidSession =
    !!currentUser?.activo &&
    !!sessionUser?.activo &&
    currentUser.id === sessionUser.id &&
    currentUser.rol === sessionUser.rol;

  const inspection =
    hasValidSession
      ? storedInspection
      : undefined;

  const isHistorical =
    !!inspection &&
    isLegacyInspection(inspection);

  const canReview =
    !!inspection &&
    canReviewInspection(
      currentUser,
      inspection
    );



  const vehicle = inspection
  ? getVehicleById(inspection.vehicleId)
  : undefined;
  const checklist = inspection?.checklist ?? [];
    const allCompliant =
    checklist.length > 0 &&
    checklist.every(
      (item) => item.cumple === true
    ) &&
    inspection?.resultadoAutomatico !== "Rechazada";
  const pending = inspection?.estado === "Pendiente";
  const statusColor = inspection?.estado === "Aprobada" ? Theme.colors.success : inspection?.estado === "Rechazada" ? Theme.colors.danger : Theme.colors.warning;


  async function review(
    estado: "Aprobada" | "Rechazada"
  ) {
    const user = getCurrentUser();

    if (
      !user?.activo ||
      !sessionUser ||
      user.id !== sessionUser.id ||
      user.rol !== sessionUser.rol
    ) {
      setInspection(undefined);

      Alert.alert(
        "Acceso denegado",
        "La sesión cambió. Vuelve a ingresar."
      );

      return;
    }

    if (!inspection || saving) return;

    const current =
      getVisibleInspectionById(inspection.id);

    if (
      !current ||
      !canReviewInspection(user, current)
    ) {
      setInspection(current);

      Alert.alert(
        "Revisión no disponible",
        "No tienes permisos o la inspección ya no admite revisiones."
      );

      return;
    }

    if (
      estado === "Aprobada" &&
      (
        !current.checklist?.length ||
        !current.checklist.every(
          (item) => item.cumple === true
        ) ||
        current.resultadoAutomatico === "Rechazada"
      )
    ) {
      Alert.alert(
        "Aprobación bloqueada",
        "La inspección contiene resultados que impiden su aprobación."
      );

      return;
    }

    if (
      estado === "Rechazada" &&
      !motivo.trim()
    ) {
      Alert.alert(
        "Motivo obligatorio",
        "Indica el motivo del rechazo."
      );

      return;
    }

    setSaving(true);

    try {
      const nombreInspector =
        `${user.nombre} ${user.apellido}`.trim();

      const updated: Inspection = {
        ...current,
        estado,
        inspectorId: user.id,
        inspectorNombre: nombreInspector,
        inspector: nombreInspector,
        fechaRevision: new Date().toISOString(),
        observacionesRevision: observaciones.trim(),
        motivoRechazo:
          estado === "Rechazada"
            ? motivo.trim()
            : undefined,
      };

      await updateInspection(updated);

      const latestUser = getCurrentUser();

      if (
        !latestUser?.activo ||
        latestUser.id !== user.id ||
        latestUser.rol !== user.rol
      ) {
        setInspection(undefined);
        setSessionUser(null);
        return;
      }

      const savedInspection =
        getVisibleInspectionById(updated.id);

      setInspection(savedInspection);

      Alert.alert(
        "Revisión guardada",
        `Inspección ${estado.toLowerCase()}.`
      );
    } catch (error) {
      console.error(
        "Error al guardar la revisión:",
        error
      );

      Alert.alert(
        "Error",
        "No se pudo guardar la revisión."
      );
    } finally {
      setSaving(false);
    }
  }


  return (
    <GradientBackground>
      <KeyboardAvoidingView style={[styles.container, { paddingTop: insets.top }]} behavior={Platform.OS === "ios" ? "padding" : "height"}>
        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
          <Pressable style={styles.back} onPress={() => router.canGoBack() ? router.back() : router.replace("/inspections")}>
            <Ionicons name="arrow-back" size={22} color={Theme.colors.primary} />
            <Text style={styles.backText}>Volver</Text>
          </Pressable>
          <Text style={styles.title}>Detalle de inspección</Text>
          {loading ? <Text style={styles.value}>Cargando inspección...</Text> : error ? <Text style={styles.value}>No se pudo cargar la inspección.</Text> : !inspection ? <Text style={styles.value}>Inspección no disponible.</Text> : <>
            <View style={styles.card}>
              <View style={styles.row}>
                <Ionicons name="car-sport" size={34} color={Theme.colors.primary} />
                <View style={styles.flex}>
                  <Text style={styles.vehicleTitle}>{vehicle ? `${vehicle.marca} ${vehicle.modelo}` : "Vehículo no encontrado"}</Text>
                  <Text style={styles.value}>{vehicle?.patente ?? inspection.vehicleId}</Text>
                </View>
              </View>
              <View style={[styles.badge, { backgroundColor: statusColor }]}><Text style={styles.badgeText}>{inspection.estado}</Text></View>
              <Field label="Trabajador responsable" value={inspection.trabajadorNombre || "Sin identificar"} />
              <Field label="Fecha de realización" value={formatDate(inspection.fecha)} />
              <Field label="Inspector responsable" value={inspection.inspectorNombre || (pending ? "Pendiente de revisión" : "Sin identificar")} />
              {!inspection.inspectorNombre && !!inspection.inspector && <Field label="Nombre registrado anteriormente (rol no confirmado)" value={inspection.inspector} />}
              <Field label="Observaciones generales" value={inspection.observaciones || "Sin observaciones"} />
              {(inspection.fotos ?? []).filter(Boolean).map((foto, index) => <Image key={index} source={{ uri: foto }} style={styles.photo} />)}
            </View>
            <TechnicalInspectionStatus evidence={inspection.evidenciaRevisionTecnica} />
            <Text style={styles.sectionTitle}>Resultados del checklist</Text>
            <View style={styles.card}>
              {!checklist.length && <Text style={styles.value}>Sin información del checklist.</Text>}
              {checklist.map((item, index) => {
                const color = item.cumple === true ? Theme.colors.success : item.cumple === false ? Theme.colors.danger : Theme.colors.textSecondary;
                return <View key={`${item.item}-${index}`} style={styles.checkItem}>
                  <View style={styles.row}>
                    <Ionicons name={item.cumple === true ? "checkmark-circle" : item.cumple === false ? "close-circle" : "help-circle-outline"} size={26} color={color} />
                    <View style={styles.flex}>
                      <Text style={styles.checkTitle}>{item.item}</Text>
                      <Text style={[styles.checkStatus, { color }]}>{item.cumple === true ? "Cumple" : item.cumple === false ? "No cumple" : "Sin información"}</Text>
                    </View>
                  </View>
                  {typeof item.realizadoOriginal === "boolean" && <Text style={styles.value}>Registro anterior: {item.realizadoOriginal ? "Marcado" : "No marcado"}</Text>}
                  {!!item.observacion && <Text style={styles.value}>Observación: {item.observacion}</Text>}
                  {!!item.foto && <Image source={{ uri: item.foto }} style={styles.photo} />}
                </View>;
              })}
            </View>
            <Text style={styles.sectionTitle}>Revisión del inspector</Text>
            <View style={styles.card}>
              {isHistorical ? (
                <Text style={styles.notice}>
                  Inspección histórica conservada exclusivamente
                  para consulta. No admite nuevas revisiones
                  ni modificaciones.
                </Text>
              ) : !pending ? <>
                <Field label="Resultado" value={inspection.estado} />
                <Field label="Fecha de revisión" value={formatDate(inspection.fechaRevision)} />
                <Field label="Observaciones de revisión" value={inspection.observacionesRevision || "Sin registrar"} />
                {inspection.estado === "Rechazada" && <Field label="Motivo del rechazo" value={inspection.motivoRechazo || "Sin registrar"} />}
              </> : !canReview ? <Text style={styles.value}>Pendiente de revisión por un inspector autorizado.</Text> : <>
                <Text style={styles.label}>Observaciones de revisión</Text>
                <TextInput style={styles.input} multiline value={observaciones} onChangeText={setObservaciones} placeholder="Ingresar observaciones..." />
                <Text style={styles.label}>Motivo del rechazo (obligatorio para rechazar)</Text>
                <TextInput style={styles.input} multiline value={motivo} onChangeText={setMotivo} placeholder="Indicar motivo..." />
                {!allCompliant && <Text style={styles.value}>Aprobación bloqueada: existen resultados no conformes o sin información.</Text>}
                <Pressable disabled={!allCompliant || saving} style={[styles.button, { backgroundColor: allCompliant && !saving ? Theme.colors.success : "#94A3B8" }]} onPress={() => review("Aprobada")}><Ionicons name="checkmark-circle-outline" size={22} color="white" /><Text style={styles.buttonText}>Aprobar inspección</Text></Pressable>
                <Pressable disabled={saving} style={[styles.button, { backgroundColor: Theme.colors.danger }]} onPress={() => review("Rechazada")}><Ionicons name="close-circle-outline" size={22} color="white" /><Text style={styles.buttonText}>Rechazar inspección</Text></Pressable>
              </>}
              <Text style={styles.notice}>El estado de la inspección no autoriza por sí solo el uso del vehículo.</Text>
            </View>
          </>}
        </ScrollView>
      </KeyboardAvoidingView>
    </GradientBackground>
  );
}

function Field({ label, value }: { label: string; value: string }) {
  return <View style={styles.field}><Text style={styles.label}>{label}</Text><Text style={styles.value}>{value}</Text></View>;
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "transparent" },
  content: { paddingHorizontal: Theme.spacing.lg, paddingTop: Theme.spacing.md, paddingBottom: Theme.spacing.xxl },
  back: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 12 },
  backText: { color: Theme.colors.primary, fontWeight: "600", fontSize: 16 },
  title: { fontSize: 28, fontWeight: "700", color: Theme.colors.text, marginBottom: 20 },
  card: { backgroundColor: Theme.colors.surface, borderRadius: 18, padding: 20, marginBottom: 20, ...Theme.shadows.md },
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  flex: { flex: 1, minWidth: 0 },
  vehicleTitle: { fontSize: 20, fontWeight: "700", color: Theme.colors.text },
  badge: { alignSelf: "flex-start", paddingHorizontal: 12, paddingVertical: 6, borderRadius: 20, marginVertical: 12 },
  badgeText: { color: "white", fontWeight: "600" },
  field: { marginTop: 12 },
  label: { fontSize: 14, fontWeight: "600", color: Theme.colors.textSecondary },
  value: { fontSize: 16, color: Theme.colors.text, marginTop: 4, lineHeight: 23 },
  sectionTitle: { fontSize: 20, fontWeight: "700", color: Theme.colors.text, marginBottom: 12 },
  checkItem: { backgroundColor: "#F8FAFC", borderRadius: 12, padding: 14, marginBottom: 10 },
  checkTitle: { fontSize: 17, fontWeight: "600", color: Theme.colors.text },
  checkStatus: { fontSize: 14, fontWeight: "600", marginTop: 3 },
  photo: { width: "100%", height: 180, borderRadius: 12, marginTop: 10, resizeMode: "contain" },
  input: { borderWidth: 1, borderColor: "#CBD5E1", borderRadius: 12, padding: 12, minHeight: 80, textAlignVertical: "top", marginVertical: 10, color: Theme.colors.text },
  button: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, borderRadius: 15, padding: 16, marginTop: 12 },
  buttonText: { color: "white", fontSize: 16, fontWeight: "600" },
  notice: { fontSize: 13, color: Theme.colors.textSecondary, marginTop: 16, lineHeight: 19 },
});
