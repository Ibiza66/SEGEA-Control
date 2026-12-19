import DateTimePicker from "@react-native-community/datetimepicker";
import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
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

import { addVehicle, updateVehicle } from "../../services/vehicle.service";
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

  const [revisionTecnica, setRevisionTecnica] = useState(
    vehicle?.revisionTecnica ?? new Date()
  );

  const [mantencion, setMantencion] = useState(
    vehicle?.mantencion ?? new Date()
  );

  const [mostrarRevision, setMostrarRevision] = useState(false);
  const [mostrarMantencion, setMostrarMantencion] = useState(false);

  const [observaciones, setObservaciones] = useState(
    vehicle?.observaciones ?? ""
  );

  const [foto, setFoto] = useState(vehicle?.foto ?? "");

  const guardarVehiculo = async () => {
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
    const kilometrajeNumero = Number(kilometraje);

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
      !/^\d+$/.test(kilometraje) ||
      !Number.isSafeInteger(kilometrajeNumero) ||
      kilometrajeNumero < 0
    ) {
      Alert.alert(
        "Kilometraje inválido",
        "Ingrese un kilometraje válido."
      );
      return;
    }

    const nuevoVehiculo: Vehicle = {
      id: vehicle?.id ?? `VH-${Date.now()}`,
      nfcId: vehicle?.nfcId ?? "",
      patente,
      marca: marca.trim(),
      modelo: modelo.trim(),
      anio: anioNumero,
      color: color.trim(),
      kilometraje: kilometrajeNumero,
      estado,
      revisionTecnica,
      mantencion,
      observaciones,
      foto,
    };

    try {
      if (mode === "create") {
        await addVehicle(nuevoVehiculo);
      } else {
        await updateVehicle(nuevoVehiculo);
      }

      Alert.alert(
        "Éxito",
        mode === "create"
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
        "No fue posible guardar el vehículo."
      );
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

          <AppInput
            label="Kilometraje"
            placeholder="125000"
            keyboardType="numeric"
            value={kilometraje}
            onChangeText={setKilometraje}
          />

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

          <Text style={styles.label}>
            Próxima revisión técnica
          </Text>

          <Pressable
            style={styles.dateButton}
            onPress={() => setMostrarRevision(true)}
          >
            <Ionicons
              name="calendar-outline"
              size={22}
              color={Theme.colors.primary}
            />

            <Text style={styles.dateText}>
              {revisionTecnica.toLocaleDateString("es-CL")}
            </Text>

            <Ionicons
              name="chevron-down"
              size={18}
              color={Theme.colors.textSecondary}
            />
          </Pressable>

          {mostrarRevision && (
            <DateTimePicker
              value={revisionTecnica}
              mode="date"
              display="default"
              onChange={(event, date) => {
                setMostrarRevision(false);

                if (date && event.type !== "dismissed") {
                  setRevisionTecnica(date);
                }
              }}
            />
          )}

          <Text style={styles.label}>
            Próxima mantención
          </Text>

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
              {mantencion.toLocaleDateString("es-CL")}
            </Text>

            <Ionicons
              name="chevron-down"
              size={18}
              color={Theme.colors.textSecondary}
            />
          </Pressable>

          {mostrarMantencion && (
            <DateTimePicker
              value={mantencion}
              mode="date"
              display="default"
              onChange={(event, date) => {
                setMostrarMantencion(false);

                if (date && event.type !== "dismissed") {
                  setMantencion(date);
                }
              }}
            />
          )}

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
                mode === "create"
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