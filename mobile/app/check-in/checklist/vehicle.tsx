import { useRef, useState } from "react";
import { Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { router, useLocalSearchParams } from "expo-router";
import * as ImagePicker from "expo-image-picker";
import GradientBackground from "@/src/components/layout/GradientBackground";
import PrimaryButton from "@/src/components/ui/PrimaryButton";
import ChecklistItem from "@/src/components/checklist/ChecklistItem";
import { Theme } from "@/src/theme/theme";
import { vehicles } from "@/src/data/vehicles";
import { addInspection, loadInspections, getInspectionById } from "@/src/services/inspection.service";
import { Inspection } from "@/src/types/Inspection";
import { getCurrentUser } from "@/src/services/auth.service";

const items = [
  "Neumáticos", "Luces", "Frenos", "Espejos", "Bocina",
  "Cinturones", "Extintor", "Botiquín", "Documentación",
  "Nivel de aceite", "Nivel de refrigerante", "Limpiaparabrisas",
  "Triángulos de seguridad",
];

function formatDate(value?: Date | string | null) {
  if (!value) return "Sin registrar";
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleDateString("es-CL");
}

export default function VehicleChecklistScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  const [worker] = useState(() => getCurrentUser());
  const canInspect = worker?.activo === true && worker.rol === "trabajador";

  function validateWorker() {
    const current = getCurrentUser();
    if (!canInspect || !current?.activo || current.rol !== "trabajador" || current.id !== worker?.id) {
      Alert.alert("Acceso restringido", "Debes iniciar sesión como trabajador para realizar esta inspección.");
      return null;
    }
    return current;
  }
  const vehicle = vehicles.find(v => String(v.id) === String(id));
  const [checked, setChecked] = useState<(boolean | null)[]>(items.map(() => null));
  const [observations, setObservations] = useState<string[]>(items.map(() => ""));
  const [photos, setPhotos] = useState<string[]>(items.map(() => ""));
  const [general, setGeneral] = useState("");
  const [saving, setSaving] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const busy = useRef(false);
  const saved = useRef(false);
  const pendingRecord = useRef<Inspection | null>(null);
  const answered = checked.filter(v => v !== null).length;
  const failed = checked.filter(v => v === false).length;

  function goBack() {
    if (router.canGoBack()) router.back();
    else router.replace("/(tabs)");
  }

  function toggle(index: number, value: boolean) {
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
    try {
      // Identidad obtenida de la sesión local de prueba.
      const inspection: Inspection = {
        id: pendingRecord.current?.id ?? `INSP-${Date.now()}`,
        vehicleId: vehicle.id,
        inspector: "",
        trabajadorId: current.id,
        trabajadorNombre: `${current.nombre} ${current.apellido}`,
        fecha: pendingRecord.current?.fecha ?? new Date().toISOString(),
        estado: "Pendiente",
        observaciones: general.trim(),
        origen: "check-in",
        checklist: items.map((item, index) => ({
          item, cumple: checked[index], observacion: observations[index].trim(),
          foto: photos[index] || undefined,
        })),
      };
      pendingRecord.current = inspection;
      await loadInspections();
      // Reintento con el mismo ID si el guardado anterior fue incierto.
      if (!validateWorker()) return;
      if (!getInspectionById(inspection.id)) await addInspection(inspection);
      saved.current = true;
      setSubmitted(true);
      Alert.alert("Inspección guardada", "Quedó pendiente de revisión del inspector en este dispositivo.", [{ text: "OK", onPress: goBack }]);
    } catch (error) {
      console.error(error);
      Alert.alert("Error de guardado", "No se pudo confirmar el guardado. Puedes volver a intentarlo.");
    } finally {
      busy.current = false;
      setSaving(false);
    }
  }

  function confirmSend() {
    if (!vehicle || busy.current || saved.current) return;
    if (!validateWorker()) return;
    if (checked.includes(null)) {
      Alert.alert("Checklist incompleto", "Debe revisar todos los puntos.");
      return;
    }
    const missing = checked.findIndex((v, i) => v === false && !observations[i].trim());
    if (missing !== -1) {
      Alert.alert("Observación requerida", `Debe ingresar una observación para ${items[missing]}.`);
      return;
    }
    Alert.alert("Enviar inspección", failed ? `Hay ${failed} punto(s) no conforme(s). Se registrarán para revisión. No utilices el vehículo si presenta fallas que comprometan la seguridad.` : "El checklist quedará pendiente de revisión. Esto no autoriza por sí solo el uso del vehículo.", [
      { text: "Cancelar", style: "cancel" }, { text: "Enviar", onPress: save },
    ]);
  }

  return (
    <GradientBackground>
      <KeyboardAvoidingView style={[styles.container, { paddingTop: insets.top }]} behavior={Platform.OS === "ios" ? "padding" : "height"}>
        <ScrollView style={styles.container} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          <Pressable style={styles.back} onPress={() => {
            if (busy.current) return;
            if (!saved.current && (answered || general.trim() || observations.some(Boolean) || photos.some(Boolean))) {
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
              <Text style={styles.vehicleInfo}>Revisión técnica: {formatDate(vehicle.revisionTecnica)}</Text>
              <Text style={styles.vehicleInfo}>Trabajador: {worker?.nombre} {worker?.apellido}</Text>
            </View>
            <Text style={styles.subtitle}>Revise cada punto antes de salir a terreno.</Text>
            <View style={styles.vehicleCard}>
              <Text style={styles.vehicleTitle}>Avance: {answered} de {items.length}</Text>
              <View style={styles.track}><View style={[styles.fill, { width: `${answered / items.length * 100}%` }]} /></View>
              <Text style={styles.vehicleInfo}>{failed} punto(s) no conforme(s)</Text>
            </View>
            {items.map((item, index) => <ChecklistItem key={item} title={item} value={checked[index]} observation={observations[index]} onObservationChange={text => updateObservation(index, text)} onChange={value => toggle(index, value)} photo={photos[index]} onAddPhoto={() => addPhoto(index)} />)}
            <View style={styles.vehicleCard}>
              <Text style={styles.vehicleTitle}>Observaciones generales</Text>
              <TextInput style={styles.input} multiline value={general} onChangeText={setGeneral} editable={!saving && !submitted} placeholder="Agregar observaciones (opcional)" placeholderTextColor={Theme.colors.textSecondary} textAlignVertical="top" />
            </View>
            <PrimaryButton title={submitted ? "Inspección guardada" : saving ? "Guardando..." : "Enviar inspección"} onPress={confirmSend} />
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
  note: { color: Theme.colors.textSecondary, fontSize: 13, marginTop: 12, textAlign: "center" },
});
