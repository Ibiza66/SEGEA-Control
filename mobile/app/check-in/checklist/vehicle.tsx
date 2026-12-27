import { useRef, useState } from "react";
import { Alert, Image, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { router, useLocalSearchParams } from "expo-router";
import * as ImagePicker from "expo-image-picker";
import GradientBackground from "@/src/components/layout/GradientBackground";
import PrimaryButton from "@/src/components/ui/PrimaryButton";
import TechnicalInspectionStatus from "@/src/components/vehicles/TechnicalInspectionStatus";
import { Theme } from "@/src/theme/theme";
import { loadVehicles, getVehicleById, updateVehicleMileage } from "@/src/services/vehicle.service";
import { prepareInspectionSubmission, loadInspections, getInspectionById, getInspectionResult, verifyPreventiveCheckIn } from "@/src/services/inspection.service";
import { Inspection, ChecklistCondition } from "@/src/types/Inspection";
import { captureSessionCheck, getCurrentUser } from "@/src/services/auth.service";
import { getPreventiveNotice } from "@/src/services/preventiveMaintenance.service";
import { generalConditions, isLevel, toleranceExcess, ToleranceMismatch } from "@/src/services/maintenanceTolerance";
import type { ToleranceAnswer } from "@/src/types/Inspection";
import { syncVehicleMaintenanceTask } from "@/src/services/task.service";
import {
  VEHICLE_CHECKLIST_ITEMS,
  VEHICLE_CHECKLIST_VERSION,
  VEHICLE_CHECKLIST_CONDITIONS,
} from "@/src/config/vehicleChecklist";

const checklistItems = VEHICLE_CHECKLIST_ITEMS;

const items = checklistItems.map(
  (item) => item.nombre
);

const conditionColors: Record<
  ChecklistCondition,
  string
> = {
  Bueno: "#15803D",
  Malo: "#DC2626",
  "Con observaciones": "#B45309",
  "No aplica": "#64748B",
};

const options = VEHICLE_CHECKLIST_CONDITIONS.map(
  (condition) => ({
    value: condition,
    color: conditionColors[condition],
  })
);

export default function VehicleChecklistScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <ChecklistForm key={id} id={id} />;
}

function ChecklistForm({ id }: { id: string }) {
  const insets = useSafeAreaInsets();
  const [verifyFormSession] = useState(() => captureSessionCheck());
  const [worker] = useState(() => getCurrentUser());
  const canInspect = worker?.activo === true && worker.rol === "trabajador";

  function validateWorker() {
    try {
      verifyFormSession();
    } catch {
      Alert.alert("Sesión modificada", "Vuelve a abrir el checklist con tu sesión actual.");
      return null;
    }
    const current = getCurrentUser();
    if (!canInspect || !current?.activo || current.rol !== "trabajador" || current.id !== worker?.id) {
      Alert.alert("Acceso restringido", "Debes iniciar sesión como trabajador para realizar esta inspección.");
      return null;
    }
    return current;
  }
  const vehicle = getVehicleById(String(id));
  const [checked, setChecked] = useState<(ChecklistCondition | null)[]>(items.map(() => null));
  const [observations, setObservations] = useState<string[]>(items.map(() => ""));
  const [photos, setPhotos] = useState<string[]>(items.map(() => ""));
  const [km, setKm] = useState("");
  const [general, setGeneral] = useState("");
  const [saving, setSaving] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const busy = useRef(false);
  const saved = useRef(false);
  const [pendingRecord, setPendingRecord] = useState<Awaited<ReturnType<typeof prepareInspectionSubmission>> | null>(null);
  const [retrying, setRetrying] = useState(false);
  const locked = saving || submitted || retrying;
  const [condition, setCondition] = useState<ToleranceAnswer>();
  const target = pendingRecord ? pendingRecord.inspection.evidenciaTolerancia?.objetivo : vehicle?.kilometrajeProximaMantencion;
  const excess = /^\d+$/.test(km) ? toleranceExcess(Number(km), target) : null;
  const [previousTarget, setPreviousTarget] = useState(target);

  function resetChecks() {
    setCondition(undefined);
    const reset = (i: number) => isLevel(checklistItems[i].id);
    setChecked(values => values.map((v, i) => reset(i) ? null : v));
    setObservations(values => values.map((v, i) => reset(i) ? "" : v));
    setPhotos(values => values.map((v, i) => reset(i) ? "" : v));
  }

  if (!locked && !Object.is(previousTarget, target)) {
    setPreviousTarget(target);
    if (excess !== null || toleranceExcess(Number(km), previousTarget) !== null) resetChecks();
  }

  function changeMileage(value: string) {
    if (locked || busy.current || value === km) return;
    if (excess !== null || toleranceExcess(Number(value), target) !== null) resetChecks();
    setKm(value);
  }
  const answered = checked.filter(v => v !== null).length;
  const failed = checked.filter(v => v === "Malo").length;
  const observed = checked.filter(v => v === "Con observaciones").length;
  const notApplicable = checked.filter(v => v === "No aplica").length;

  function goBack() {
    if (router.canGoBack()) router.back();
    else router.replace("/(tabs)");
  }

  function toggle(index: number, value: ChecklistCondition) {
    if (busy.current || saved.current) return;
    setChecked(prev => prev.map((v, i) => i === index ? value : v));
  }
  function updateObservation(index: number, text: string) {
    if (busy.current || saved.current) return;
    setObservations(prev => prev.map((v, i) => i === index ? text : v));
  }
  async function addPhoto(index: number) {
    if (busy.current || saved.current) return;
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        Alert.alert("Permiso requerido", "Autoriza el acceso a las fotografías para adjuntar evidencia.");
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], allowsEditing: true, quality: 0.8 });
      if (!result.canceled && result.assets[0]?.uri && !busy.current && !saved.current) {
        setPhotos(prev => prev.map((v, i) => i === index ? result.assets[0].uri : v));
      }
    } catch (error) {
      console.error(error);
      Alert.alert("Error", "No se pudo seleccionar la fotografía.");
    }
  }

  async function save() {
    if (!vehicle || busy.current || saved.current) return;
    const current = validateWorker();
    if (!current) return;
    busy.current = true;
    setSaving(true);
    let prepared = Boolean(pendingRecord);
    try {
      // Identidad obtenida de la sesión local de prueba.
      const verify = captureSessionCheck();
      if (pendingRecord) await loadVehicles();
      verify();
      if (!validateWorker()) return;
      const inspection: Inspection = pendingRecord?.inspection ?? {
        id: `INSP-${Date.now()}`,
        vehicleId: vehicle.id,
        inspector: "",
        trabajadorId: current.id,
        trabajadorNombre: `${current.nombre} ${current.apellido}`,
        fecha: new Date().toISOString(),
        estado: "Pendiente",
        observaciones: general.trim(),
        kilometrajeActual: Number(km),
        kilometrajeAnterior: Number.isFinite(vehicle.kilometraje) ? vehicle.kilometraje : undefined,
        versionChecklist: VEHICLE_CHECKLIST_VERSION,
        origen: "check-in",
        checklist: checklistItems.map((item, index) => ({
  item: item.nombre,
  itemId: item.id,
  condicion: checked[index] ?? undefined,
  criticidad: item.criticidad,
  cumple: checked[index] === "Bueno"
    ? true
    : checked[index] === "Malo"
      ? false
      : null,
  observacion: observations[index].trim(),
  motivoNoAplica: checked[index] === "No aplica"
    ? observations[index].trim()
    : undefined,
  foto: photos[index] || undefined,
})),
      };
      const submission = pendingRecord ?? await prepareInspectionSubmission(inspection,
        excess !== null && target !== undefined && condition ? {
          vehicleId: vehicle.id, kilometraje: Number(km), objetivo: target, estadoGeneral: condition,
        } : undefined);
      verify();
      prepared = true;
      setPendingRecord(submission);
      setRetrying(true);
      await loadInspections();
      verify();
      // Reintento con el mismo ID si el guardado anterior fue incierto.
      if (!validateWorker()) return;
      if (!getInspectionById(inspection.id)) {
        const latest = getVehicleById(inspection.vehicleId);
        if (!latest || inspection.kilometrajeActual === undefined ||
            inspection.kilometrajeActual < latest.kilometraje) {
          setPendingRecord(null);
          setRetrying(false);
          Alert.alert("Kilometraje inválido", "Revisa el kilometraje vigente del vehículo antes de enviar.");
          return;
        }
        await submission.save();
        verify();
      }
      await verifyPreventiveCheckIn(inspection.id, inspection.vehicleId);
      verify();
      const stored = getInspectionById(inspection.id);
      if (!stored || !submission.matches(stored) || stored.trabajadorId !== current.id ||
          stored.vehicleId !== inspection.vehicleId ||
          stored.kilometrajeActual === undefined || !stored.trabajadorNombre) {
        throw new Error("No se pudo verificar la inspección guardada.");
      }
      if (!validateWorker()) return;
      const updated = await updateVehicleMileage({
        vehicleId: stored.vehicleId,
        kilometraje: stored.kilometrajeActual,
        trabajadorId: current.id,
        trabajadorNombre: stored.trabajadorNombre,
        inspeccionId: stored.id,
        fecha: stored.fecha,
      });
      verify();
      const maintenance = getPreventiveNotice(updated);
      let taskMessage = "";
      try {
        const task = await syncVehicleMaintenanceTask(updated, stored.id);
        if (task && task.estado !== "completada") {
          taskMessage = "\nExiste una tarea preventiva para este objetivo.";
        }
      } catch (taskError) {
        console.error("Error al sincronizar tarea de mantención:", taskError);
        taskMessage = "\nNo se pudo sincronizar la tarea de mantención. Informa al administrador. No repitas la inspección.";
      }
      verify();
      saved.current = true;
      setSubmitted(true);
      setRetrying(false);
      Alert.alert("Inspección guardada", `Resultado: ${getInspectionResult(stored)}.\nKilometraje: ${updated.kilometraje.toLocaleString("es-CL")} km.\n${maintenance.mensaje}${taskMessage}\nPendiente de revisión. Este registro no autoriza la salida a terreno.`, [{ text: "OK", onPress: goBack }]);
    } catch (error) {
      console.error(error);
      if (!prepared && error instanceof ToleranceMismatch) {
        resetChecks();
        Alert.alert("Programación modificada", "Revisa el kilometraje y vuelve a comprobar los niveles y el estado general si corresponde.");
      } else if (!prepared) {
        Alert.alert("No se pudo preparar la inspección", "Comprueba la sesión, el vehículo y el kilometraje antes de reintentar.");
      } else {
        Alert.alert("Guardado no confirmado", "La inspección o el kilometraje pueden haberse guardado parcialmente. Reintenta sin cambiar los datos. Si el error persiste, informa al responsable.");
      }
    } finally {
      busy.current = false;
      setSaving(false);
    }
  }

  function confirmSend() {
    if (!vehicle || busy.current || saved.current) return;
    if (!validateWorker()) return;
    if (pendingRecord) { void save(); return; }
    if (!/^\d+$/.test(km) || !Number.isSafeInteger(Number(km)) || (Number.isFinite(vehicle.kilometraje) && Number(km) < vehicle.kilometraje)) {
      Alert.alert("Kilometraje inválido", "Ingresa un kilometraje entero, no inferior al registrado. Si el odómetro fue reemplazado, informa al responsable.");
      return;
    }
    if (excess !== null && !condition) {
      Alert.alert("Control de tolerancia", "Indica el estado general o selecciona No verificado.");
      return;
    }
    if (checked.includes(null)) {
      Alert.alert("Checklist incompleto", "Debe revisar todos los puntos.");
      return;
    }
    const missing = checked.findIndex((v, i) => v !== "Bueno" && !observations[i].trim());
    if (missing !== -1) {
      Alert.alert("Observación requerida", `Debe ingresar una observación o justificación para ${items[missing]}.`);
      return;
    }
    Alert.alert("Enviar inspección", `Buenos: ${checked.filter(v => v === "Bueno").length}\nMalos: ${failed}\nCon observaciones: ${observed}\nNo aplica: ${notApplicable}\nKilometraje: ${Number(km).toLocaleString("es-CL")} km\n\nPendiente de revisión. Este registro no autoriza la salida a terreno.`, [
      { text: "Cancelar", style: "cancel" }, { text: "Enviar", onPress: save },
    ]);
  }

  return (
    <GradientBackground>
      <KeyboardAvoidingView style={[styles.container, { paddingTop: insets.top }]} behavior={Platform.OS === "ios" ? "padding" : "height"}>
        <ScrollView style={styles.container} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          <Pressable style={styles.back} onPress={() => {
            if (busy.current) return;
            if (retrying && !saved.current) { Alert.alert("Guardado pendiente", "Reintenta el guardado antes de salir. Si persiste el error, informa al responsable."); return; }
            if (!saved.current && (answered || km.trim() || general.trim() || observations.some(Boolean) || photos.some(Boolean))) {
              Alert.alert("Salir del checklist", "Se perderán los cambios no guardados.", [{ text: "Cancelar", style: "cancel" }, { text: "Salir", style: "destructive", onPress: goBack }]);
            } else goBack();
          }}>
            <Ionicons name="arrow-back" size={24} color={Theme.colors.primary} />
            <Text style={styles.backText}>Volver</Text>
          </Pressable>
          <Text style={styles.title}>Checklist del vehículo</Text>
          {!canInspect ? <Text style={styles.subtitle}>Solo un trabajador activo puede realizar el checklist.</Text> : !vehicle ? <Text style={styles.subtitle}>Vehículo no encontrado.</Text> : <>
            <View style={styles.vehicleCard}>
              <View style={styles.vehicleHeader}>
                <Ionicons name="car-sport" size={36} color={Theme.colors.primary} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.vehicleTitle}>{vehicle.marca} {vehicle.modelo}</Text>
                  <Text style={styles.vehicleInfo}>{vehicle.patente}</Text>
                </View>
              </View>
              <Text style={styles.vehicleInfo}>Kilometraje: {typeof vehicle.kilometraje === "number" && Number.isFinite(vehicle.kilometraje) ? `${vehicle.kilometraje.toLocaleString("es-CL")} km` : "Sin registrar"}</Text>
              <Text style={styles.vehicleInfo}>Kilometraje actual (km) *</Text>
              <TextInput style={[styles.input, { minHeight: 48, marginBottom: 12 }]} value={km} onChangeText={changeMileage} keyboardType="number-pad" editable={!locked} placeholder="Ej. 125150" placeholderTextColor={Theme.colors.textSecondary} />
              {pendingRecord ? (
                <TechnicalInspectionStatus evidence={pendingRecord.inspection.evidenciaRevisionTecnica} />
              ) : (
                <TechnicalInspectionStatus vehicleId={vehicle.id} />
              )}
              <Text style={styles.vehicleInfo}>Registrar la inspección no autoriza la salida a terreno.</Text>
              <Text style={styles.vehicleInfo}>Trabajador: {worker?.nombre} {worker?.apellido}</Text>
            </View>
            <Text style={styles.subtitle}>Revise cada punto antes de salir a terreno.</Text>
            {excess !== null && (
              <View style={styles.vehicleCard}>
                <Text style={[styles.vehicleTitle, { color: "#B45309" }]}>Tolerancia condicionada · Exceso de {excess} km</Text>
                <Text style={styles.vehicleInfo}>Objetivo: {target?.toLocaleString("es-CL")} km. Verifica los niveles de aceite y refrigerante en sus puntos del checklist. Si cambias el kilometraje deberás repetir los controles.</Text>
                <Text style={styles.vehicleTitle}>Estado general del vehículo</Text>
                <View style={styles.options}>
                  {generalConditions.map(value => (
                    <Pressable key={value} disabled={locked} accessibilityRole="button"
                      accessibilityState={{ selected: condition === value, disabled: locked }}
                      onPress={() => setCondition(value)}
                      style={[styles.option, condition === value && { borderColor: Theme.colors.primary, backgroundColor: "#DBEAFE" }]}>
                      <Text style={styles.backText}>{value}</Text>
                    </Pressable>
                  ))}
                </View>
                <Text style={styles.vehicleInfo}>Registrar estos controles no autoriza la salida.</Text>
              </View>
            )}
            <View style={styles.vehicleCard}>
              <Text style={styles.vehicleTitle}>Avance: {answered} de {items.length}</Text>
              <View style={styles.track}><View style={[styles.fill, { width: `${answered / items.length * 100}%` }]} /></View>
              <Text style={styles.vehicleInfo}>{checked.filter(v => v === "Bueno").length} buenos · {failed} malos · {observed} con observaciones · {notApplicable} no aplica</Text>
            </View>
            {items.map((item, index) => (
              <View key={item} style={styles.vehicleCard}>
                <Text style={styles.vehicleTitle}>{item}</Text>
                {excess !== null && isLevel(checklistItems[index].id) && (
                  <Text style={styles.vehicleInfo}>Control de tolerancia. Bueno indica favorable y Malo indica desfavorable. Con observaciones o No aplica dejan el nivel sin confirmar.</Text>
                )}
                <View style={styles.options}>
                  {options.map(option => (
                    <Pressable key={option.value} disabled={locked}
                      accessibilityRole="button"
                      accessibilityState={{ selected: checked[index] === option.value, disabled: locked }}
                      onPress={() => toggle(index, option.value)}
                      style={[styles.option, checked[index] === option.value && { borderColor: option.color, backgroundColor: option.color + "18" }]}>
                      <Text style={{ color: option.color, fontWeight: "600", textAlign: "center" }}>{option.value}</Text>
                    </Pressable>
                  ))}
                </View>
                <Text style={styles.vehicleInfo}>{checked[index] === "No aplica" ? "Justificación obligatoria" : checked[index] === "Malo" || checked[index] === "Con observaciones" ? "Observación obligatoria" : "Observación opcional"}</Text>
                <TextInput style={styles.input} multiline value={observations[index]} onChangeText={text => updateObservation(index, text)} editable={!locked} placeholder="Escribe aquí" placeholderTextColor={Theme.colors.textSecondary} textAlignVertical="top" />
                <Pressable disabled={locked} onPress={() => addPhoto(index)} style={styles.photoAction}>
                  <Ionicons name="camera-outline" size={22} color={Theme.colors.primary} />
                  <Text style={styles.backText}>{photos[index] ? "Cambiar evidencia" : "Adjuntar evidencia"}</Text>
                </Pressable>
                {!!photos[index] && <>
                  <Image source={{ uri: photos[index] }} style={styles.photo} resizeMode="cover" />
                  <Pressable disabled={locked} onPress={() => setPhotos(prev => prev.map((v, i) => i === index ? "" : v))}>
                    <Text style={{ color: "#DC2626", marginTop: 8 }}>Eliminar fotografía</Text>
                  </Pressable>
                </>}
              </View>
            ))}
            <View style={styles.vehicleCard}>
              <Text style={styles.vehicleTitle}>Observaciones generales</Text>
              <TextInput style={styles.input} multiline value={general} onChangeText={setGeneral} editable={!locked} placeholder="Agregar observaciones (opcional)" placeholderTextColor={Theme.colors.textSecondary} textAlignVertical="top" />
            </View>
            <PrimaryButton title={submitted ? "Inspección guardada" : saving ? "Guardando..." : retrying ? "Reintentar guardado" : "Enviar inspección"} onPress={confirmSend} />
            <Text style={styles.note}>Registro local de prueba. Pendiente de autenticación segura y sincronización entre dispositivos.</Text>
          </>}
        </ScrollView>
      </KeyboardAvoidingView>
    </GradientBackground>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "transparent" },
  content: { paddingHorizontal: Theme.spacing.lg, paddingTop: Theme.spacing.md, paddingBottom: Theme.spacing.xxxl },
  back: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 16 },
  backText: { color: Theme.colors.primary, fontSize: 17, fontWeight: "600" },
  title: { fontSize: Theme.typography.screenTitle, fontWeight: "700", color: Theme.colors.text, marginBottom: Theme.spacing.lg },
  subtitle: { fontSize: Theme.typography.body, color: Theme.colors.textSecondary, marginBottom: Theme.spacing.lg },
  vehicleCard: { backgroundColor: Theme.colors.surface, borderRadius: Theme.radius.lg, padding: Theme.spacing.lg, marginBottom: Theme.spacing.lg, ...Theme.shadows.md },
  vehicleHeader: { flexDirection: "row", alignItems: "center", gap: 14, marginBottom: 12 },
  vehicleTitle: { fontSize: Theme.typography.cardTitle, fontWeight: "700", color: Theme.colors.text, marginBottom: Theme.spacing.sm },
  vehicleInfo: { fontSize: Theme.typography.body, color: Theme.colors.textSecondary, marginBottom: Theme.spacing.xs },
  track: { height: 8, borderRadius: 8, backgroundColor: "#E2E8F0", overflow: "hidden", marginBottom: 10 },
  fill: { height: 8, borderRadius: 8, backgroundColor: Theme.colors.primary },
  input: { minHeight: 100, borderWidth: 1, borderColor: "#CBD5E1", borderRadius: 12, padding: 12, color: Theme.colors.text, fontSize: Theme.typography.body },
  options: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", marginBottom: 12 },
  option: { width: "48%", minHeight: 48, justifyContent: "center", borderWidth: 1, borderColor: "#CBD5E1", borderRadius: 10, padding: 8, marginBottom: 8 },
  photoAction: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 12 },
  photo: { width: "100%", height: 160, borderRadius: 10, marginTop: 12 },
  note: { color: Theme.colors.textSecondary, fontSize: 13, marginTop: 12, textAlign: "center" },
});
