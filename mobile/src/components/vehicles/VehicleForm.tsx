import { DocumentEditor } from "./VehicleDocuments";
import { documentFields, validateDocuments } from "../../services/vehicleDocuments";
import DateTimePicker from "@react-native-community/datetimepicker";
import { Ionicons } from "@expo/vector-icons";
import { useRef, useState } from "react";
import {
  Alert,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import * as ImagePicker from "expo-image-picker";
import { router } from "expo-router";

import { addVehicle, updateVehicle, getVehicleById, getMaintenanceInfo,
  PREVENTIVE_NOTICE_KM, REFERENCE_INTERVAL_KM } from "../../services/vehicle.service";
import { captureSessionCheck, getCurrentUser } from "../../services/auth.service";
import { inspectionMonthInput, lastInspectionDay } from "../../services/technicalInspection.service";
import TechnicalInspectionStatus from "./TechnicalInspectionStatus";
import { syncVehicleMaintenanceTask } from "../../services/task.service";
import { Vehicle, VehicleStatus } from "../../types/Vehicle";

import AppInput from "../ui/AppInput";
import AppSelect from "../ui/AppSelect";
import PrimaryButton from "../ui/PrimaryButton";
import GradientBackground from "../layout/GradientBackground";

import { Theme } from "@/src/theme/theme";

type VehicleFormProps = {
  mode: "create" | "edit";
  vehicle?: Vehicle;
};

// Los valores heredados de otro tipo requieren corrección explícita.
function planInput(value: unknown) {
  return value == null ? "" : typeof value === "number" ? String(value) : "Dato inválido";
}

export default function VehicleForm({
  mode,
  vehicle,
}: VehicleFormProps) {
  const insets = useSafeAreaInsets();

  const [patente, setPatente] = useState(vehicle?.patente ?? "");
  const [marca, setMarca] = useState(vehicle?.marca ?? "");
  const [modelo, setModelo] = useState(vehicle?.modelo ?? "");
  const [anio, setAnio] = useState(vehicle?.anio?.toString() ?? "");
  const [color, setColor] = useState(vehicle?.color ?? "");

  const [kilometraje, setKilometraje] = useState(
    vehicle?.kilometraje?.toString() ?? ""
  );

  const [estado, setEstado] = useState<VehicleStatus>(
    vehicle?.estado ?? "Activo"
  );

  const [documents, setDocuments] = useState(() => documentFields(vehicle?.documentos));
  const documentsChanged = JSON.stringify(documents) !== JSON.stringify(documentFields(vehicle?.documentos));
  const [revisionMonth, setRevisionMonth] = useState("");
  const [revisionYear, setRevisionYear] = useState("");
  const selectedRevision = inspectionMonthInput(revisionMonth, revisionYear);
  const expiry = lastInspectionDay(selectedRevision);

  const [mantencion, setMantencion] = useState(vehicle?.mantencion);

  const [mostrarMantencion, setMostrarMantencion] = useState(false);

  const [observaciones, setObservaciones] = useState(
    vehicle?.observaciones ?? ""
  );

  const [foto, setFoto] = useState(vehicle?.foto ?? "");

  const [ultimaKm, setUltimaKm] = useState(planInput(vehicle?.kilometrajeUltimaMantencion));
  const [intervaloKm, setIntervaloKm] = useState(planInput(vehicle?.intervaloMantencionKm));
  const [proximaKm, setProximaKm] = useState(planInput(vehicle?.kilometrajeProximaMantencion));
  const [dateChanged, setDateChanged] = useState(false);
  const [saving, setSaving] = useState(false);
  const busy = useRef(false);
  const parseKm = (value: string): number | undefined => value.trim() === "" ? undefined : /^\d+$/.test(value.trim()) && Number.isSafeInteger(Number(value)) ? Number(value) : NaN;
  const actual = mode === "edit" && vehicle ? getVehicleById(vehicle.id) : undefined;
  const planChanged = ultimaKm !== planInput(vehicle?.kilometrajeUltimaMantencion) ||
    intervaloKm !== planInput(vehicle?.intervaloMantencionKm) ||
    proximaKm !== planInput(vehicle?.kilometrajeProximaMantencion);
  const plan = {
    kilometrajeUltimaMantencion: parseKm(ultimaKm),
    intervaloMantencionKm: parseKm(intervaloKm),
    kilometrajeProximaMantencion: parseKm(proximaKm),
  };
  const preview = getMaintenanceInfo(actual && !planChanged ? actual : {
    ...plan, kilometraje: actual ? actual.kilometraje : parseKm(kilometraje),
  });

  const guardarVehiculo = async () => {
    if (busy.current) return;
    const user = getCurrentUser();
    if (!user?.activo || user.rol !== "administrador") {
      Alert.alert("Acceso restringido", "Solo el administrador puede guardar vehículos.");
      return;
    }
    const vigente = mode === "edit" && vehicle ? getVehicleById(vehicle.id) : undefined;
    if (mode === "edit" && !vigente) {
      Alert.alert("Error", "Vehículo no encontrado.");
      return;
    }
    if (
      !patente ||
      !marca.trim() ||
      !modelo.trim() ||
      !anio ||
      !color.trim() ||
      !kilometraje
    ) {
      Alert.alert(
        "Campos incompletos",
        "Complete toda la información."
      );
      return;
    }

    if (patente.length !== 8) {
      Alert.alert(
        "Patente inválida",
        "La patente debe tener el formato AA-BB-11."
      );
      return;
    }

    const anioNumero = Number(anio);
    const kilometrajeNumero = vigente?.kilometraje ?? Number(kilometraje);

    if (
      !/^\d{4}$/.test(anio) ||
      anioNumero < 1900 ||
      anioNumero > new Date().getFullYear() + 1
    ) {
      Alert.alert(
        "Año inválido",
        "Ingrese un año válido para el vehículo."
      );
      return;
    }

    if (
      (mode === "create" && !/^\d+$/.test(kilometraje)) ||
      !Number.isSafeInteger(kilometrajeNumero) ||
      kilometrajeNumero < 0
    ) {
      Alert.alert(
        "Kilometraje inválido",
        "Ingrese un kilometraje válido."
      );
      return;
    }

    if ((planChanged || mode === "create") && preview.estado === "Sin configurar" &&
        preview.situacion !== "sin_programacion") {
      Alert.alert("Mantención inválida", preview.mensaje);
      return;
    }
    if (selectedRevision === null) {
      Alert.alert("Revisión técnica", "Ingrese un mes del 1 al 12 y un año de cuatro dígitos.");
      return;
    }
    if (documentsChanged) {
      try {
        validateDocuments(documents);
      } catch (error) {
        Alert.alert("Vencimientos", error instanceof Error ? error.message : "Revise los documentos.");
        return;
      }
    }
    const nuevoVehiculo: Vehicle = {
      ...(documentsChanged && { documentos: documents }),
      id: vehicle?.id ?? `VH-${Date.now()}`,
      nfcId: vehicle?.nfcId ?? "",
      patente,
      marca: marca.trim(),
      modelo: modelo.trim(),
      anio: anioNumero,
      color: color.trim(),
      kilometraje: kilometrajeNumero,
      ...plan,
      estado,
      mantencion,
      observaciones,
      foto,
    };

    const verifySession = captureSessionCheck();
    busy.current = true;
    setSaving(true);
    try {
      if (mode === "create") {
        await addVehicle(nuevoVehiculo, selectedRevision);
      } else {
        await updateVehicle(nuevoVehiculo, selectedRevision, vehicle && (planChanged || dateChanged || documentsChanged)
          ? { original: vehicle, plan: planChanged, fecha: dateChanged, documentos: documentsChanged } : undefined);
      }

      verifySession();
      const savedVehicle = getVehicleById(nuevoVehiculo.id);
      try {
        if (!savedVehicle) {
          throw new Error("Vehículo guardado no encontrado.");
        }
        await syncVehicleMaintenanceTask(savedVehicle);
      } catch (error) {
        verifySession();
        console.error("Error al sincronizar tarea preventiva:", error);
        Alert.alert(
          "Vehículo guardado",
          "Los cambios se guardaron, pero no fue posible sincronizar la tarea preventiva. Vuelve a editar y guardar el vehículo para reintentar.",
          [{ text: "OK", onPress: () => router.replace("/vehicles") }]
        );
        return;
      }

      verifySession();
      Alert.alert(
        "Éxito",
        savedVehicle && getMaintenanceInfo(savedVehicle).estado === "Sin configurar"
          ? "Vehículo guardado. Programación preventiva pendiente de regularización."
          : mode === "create"
          ? "Vehículo registrado correctamente"
          : "Vehículo actualizado correctamente",
        [
          {
            text: "OK",
            onPress: () => router.replace("/vehicles"),
          },
        ]
      );
    } catch (error) {
      console.error("Error al guardar vehículo:", error);

      Alert.alert(
        "Error",
        error instanceof Error && /^(La programación preventiva cambió|Referencia ambigua)/.test(error.message)
          ? error.message : "No fue posible guardar el vehículo."
      );
    } finally {
      busy.current = false;
      setSaving(false);
    }
  };

  const formatearPatente = (texto: string) => {
    let valor = texto.toUpperCase();

    valor = valor.replace(/[^A-Z0-9]/g, "");
    valor = valor.substring(0, 6);

    if (valor.length <= 2) {
      return valor;
    }

    if (valor.length <= 4) {
      return `${valor.slice(0, 2)}-${valor.slice(2)}`;
    }

    return `${valor.slice(0, 2)}-${valor.slice(2, 4)}-${valor.slice(4)}`;
  };

  const seleccionarFoto = async () => {
    const permiso =
      await ImagePicker.requestMediaLibraryPermissionsAsync();

    if (!permiso.granted) {
      Alert.alert(
        "Permiso requerido",
        "Debe permitir el acceso a la galería."
      );
      return;
    }

    const resultado =
      await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        allowsEditing: true,
        aspect: [4, 3],
        quality: 0.8,
      });

    if (!resultado.canceled) {
      setFoto(resultado.assets[0].uri);
    }
  };

  return (
    <GradientBackground>
      <KeyboardAvoidingView
  style={[
    styles.keyboardContainer,
    { paddingTop: insets.top },
  ]}
  behavior={
    Platform.OS === "ios" ? "padding" : "height"
  }
>
        <ScrollView
          style={styles.container}
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          showsVerticalScrollIndicator={false}
        >
          <Text style={styles.title}>
            {mode === "create"
              ? "Nuevo Vehículo"
              : "Editar Vehículo"}
          </Text>

          <AppInput
            label="Patente"
            placeholder="AA-BB-11"
            value={patente}
            autoCapitalize="characters"
            autoCorrect={false}
            maxLength={8}
            onChangeText={(texto) =>
              setPatente(formatearPatente(texto))
            }
          />

          <AppInput
            label="Marca"
            placeholder="Toyota"
            value={marca}
            onChangeText={setMarca}
          />

          <AppInput
            label="Modelo"
            placeholder="Hilux"
            value={modelo}
            onChangeText={setModelo}
          />

          <AppInput
            label="Año"
            placeholder="2024"
            keyboardType="numeric"
            value={anio}
            maxLength={4}
            onChangeText={setAnio}
          />

          <AppInput
            label="Color"
            placeholder="Blanco"
            value={color}
            onChangeText={setColor}
          />

          {mode === "create" ? (
            <AppInput label="Kilometraje inicial" placeholder="125000" keyboardType="number-pad" value={kilometraje} onChangeText={setKilometraje} />
          ) : (
            <View style={styles.maintenanceCard}>
              <Text style={styles.label}>Último kilometraje registrado</Text>
              <Text style={styles.dateText}>{actual?.kilometraje?.toLocaleString("es-CL") ?? "Sin registrar"} km</Text>
              <Text style={styles.hint}>Se actualiza mediante el checklist del trabajador.</Text>
            </View>
          )}

          <AppSelect
            label="Estado"
            value={estado}
            onValueChange={(value) =>
              setEstado(value as VehicleStatus)
            }
            items={[
              {
                label: "Activo",
                value: "Activo",
              },
              {
                label: "Mantenimiento",
                value: "Mantenimiento",
              },
              {
                label: "Fuera de servicio",
                value: "Fuera de servicio",
              },
            ]}
          />

          <View style={styles.maintenanceCard}>
            <Text style={styles.sectionTitle}>Documentos y extintores</Text>
            <DocumentEditor data={documents} change={setDocuments} />
          </View>
          {actual && <TechnicalInspectionStatus vehicleId={actual.id} />}
          <Text style={styles.label}>Nuevo vencimiento de revisión técnica</Text>
          <Text style={styles.hint}>
            {actual ? "Deje ambos campos vacíos para conservar el registro actual."
              : "Si desconoce el vencimiento, deje ambos campos vacíos."}
          </Text>
          <AppInput label="Mes de vencimiento" placeholder="MM" keyboardType="number-pad"
            value={revisionMonth} onChangeText={setRevisionMonth} maxLength={2} />
          <AppInput label="Año de vencimiento" placeholder="AAAA" keyboardType="number-pad"
            value={revisionYear} onChangeText={setRevisionYear} maxLength={4} />
          {expiry && <Text style={styles.hint}>Último día de vigencia: {expiry.split("-").reverse().join("/")}</Text>}

          <Text style={styles.label}>
            Fecha de referencia de mantención (opcional)
          </Text>
          <Text style={styles.hint}>El control preventivo se realiza por kilometraje.</Text>

          <Pressable
            style={styles.dateButton}
            onPress={() => setMostrarMantencion(true)}
          >
            <Ionicons
              name="construct-outline"
              size={22}
              color={Theme.colors.primary}
            />

            <Text style={styles.dateText}>
              {mantencion?.toLocaleDateString("es-CL") ?? "Sin registrar"}
            </Text>

            <Ionicons
              name="chevron-down"
              size={18}
              color={Theme.colors.textSecondary}
            />
          </Pressable>

          {mostrarMantencion && (
            <DateTimePicker
              value={mantencion ?? new Date()}
              mode="date"
              display="default"
              onChange={(event, date) => {
                setMostrarMantencion(false);

                if (event.type === "set" && date && Number.isFinite(date.getTime())) {
                  setMantencion(date);
                  setDateChanged(true);
                }
              }}
            />
          )}

          <View style={styles.maintenanceCard}>
            <Text style={styles.sectionTitle}>Mantención preventiva</Text>
            <Text style={styles.hint}>Ingrese el kilometraje programado para este vehículo. Intervalo de referencia de {REFERENCE_INTERVAL_KM.toLocaleString("es-CL")} km. Aviso desde {PREVENTIVE_NOTICE_KM} km antes.</Text>
            <AppInput label="Kilometraje de última mantención" placeholder="40000" keyboardType="number-pad" value={ultimaKm} onChangeText={setUltimaKm} />
            <AppInput label="Intervalo de mantención (km)" placeholder="10000" keyboardType="number-pad" value={intervaloKm} onChangeText={setIntervaloKm} />
            <AppInput label="Kilometraje de próxima mantención" placeholder="50000" keyboardType="number-pad" value={proximaKm} onChangeText={setProximaKm} />
            <Text style={styles.label}>{preview.estado === "Sin configurar"
              ? `Programación ${preview.cobertura.toLowerCase()} · Pendiente de regularización`
              : preview.estado === "Al dia" ? "Al día" : preview.estado}</Text>
            <Text style={styles.hint}>{preview.mensaje}</Text>
          </View>

          <Text style={styles.label}>
            Foto del vehículo
          </Text>

          <Pressable
            style={styles.imageButton}
            onPress={seleccionarFoto}
          >
            <Ionicons
              name="image-outline"
              size={22}
              color="#FFFFFF"
            />

            <Text style={styles.imageButtonText}>
              {foto ? "Cambiar foto" : "Seleccionar foto"}
            </Text>
          </Pressable>

          {!!foto && (
            <Image
              source={{ uri: foto }}
              style={styles.preview}
            />
          )}

          <AppInput
            label="Observaciones"
            placeholder="Ingrese observaciones..."
            value={observaciones}
            onChangeText={setObservaciones}
            multiline
            numberOfLines={4}
          />

          <View style={styles.buttonContainer}>
            <PrimaryButton
              title={
                saving ? "Guardando..." : mode === "create"
                  ? "Guardar Vehículo"
                  : "Guardar Cambios"
              }
              onPress={guardarVehiculo}
            />
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </GradientBackground>
  );
}

const styles = StyleSheet.create({
  maintenanceCard: { backgroundColor: Theme.colors.surface, borderRadius: Theme.radius.lg, padding: Theme.spacing.md, marginBottom: Theme.spacing.lg },
  sectionTitle: { fontSize: Theme.typography.cardTitle, fontWeight: "700", color: Theme.colors.text, marginBottom: Theme.spacing.sm },
  hint: { color: Theme.colors.textSecondary, fontSize: 14, marginBottom: Theme.spacing.md },
  keyboardContainer: {
    flex: 1,
  },

  container: {
    flex: 1,
    backgroundColor: "transparent",
  },

  content: {
  flexGrow: 1,
  paddingTop: Theme.spacing.md,
  paddingHorizontal: Theme.spacing.lg,
  paddingBottom: Theme.spacing.xxl,
},

  title: {
    fontSize: Theme.typography.screenTitle,
    fontWeight: "700",
    color: Theme.colors.text,
    marginBottom: Theme.spacing.xl,
  },

  label: {
    fontSize: Theme.typography.label,
    fontWeight: "600",
    color: Theme.colors.text,
    marginBottom: Theme.spacing.xs,
  },

  dateButton: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: Theme.colors.surface,
    borderWidth: 1,
    borderColor: Theme.colors.border,
    borderRadius: Theme.radius.md,
    padding: Theme.spacing.md,
    marginBottom: Theme.spacing.lg,
    minHeight: 52,
    gap: 12,
  },

  dateText: {
    flex: 1,
    fontSize: Theme.typography.body,
    color: Theme.colors.text,
  },

  buttonContainer: {
    marginTop: Theme.spacing.lg,
    marginBottom: Theme.spacing.md,
  },

  imageButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    backgroundColor: Theme.colors.primary,
    padding: Theme.spacing.md,
    borderRadius: Theme.radius.md,
    marginBottom: Theme.spacing.lg,
    minHeight: 52,
  },

  imageButtonText: {
    color: "#FFFFFF",
    fontWeight: "600",
    fontSize: Theme.typography.body,
  },

  preview: {
    width: "100%",
    height: 220,
    borderRadius: Theme.radius.lg,
    marginBottom: Theme.spacing.lg,
    resizeMode: "cover",
  },
});
