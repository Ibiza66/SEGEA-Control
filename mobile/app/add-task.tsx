
import { useCallback, useRef, useState } from "react";
import { router, useFocusEffect } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { Picker } from "@react-native-picker/picker";

import {
  ActivityIndicator,
  Alert,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";

import ScreenContainer from "../src/components/layout/ScreenContainer";
import { Theme } from "../src/theme/theme";

import { addTask } from "../src/services/task.service";
import { getCurrentUser } from "../src/services/auth.service";

import {
  getVehicles,
  loadVehicles,
} from "../src/services/vehicle.service";

import {
  getMembers,
  loadMembers,
} from "../src/services/member.service";

import type { Vehicle } from "../src/types/Vehicle";
import type { Member } from "../src/types/Member";
import type { TaskPriority } from "../src/types/Task";

type ManualTaskCategory =
  | "general"
  | "mantencion_correctiva";

// ==========================================
// FUNCIONES AUXILIARES
// ==========================================

function getToday() {
  const now = new Date();

  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
}

function formatDateInput(value: string) {
  const digits = value.replace(/\D/g, "").slice(0, 8);

  if (digits.length <= 4) {
    return digits;
  }

  if (digits.length <= 6) {
    return `${digits.slice(0, 4)}-${digits.slice(4)}`;
  }

  return `${digits.slice(0, 4)}-${digits.slice(4, 6)}-${digits.slice(6)}`;
}

function parseDate(value: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return null;
  }

  const [year, month, day] = value.split("-").map(Number);

  const date = new Date(year, month - 1, day);

  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day
  ) {
    return null;
  }

  return date;
}

// ==========================================
// PANTALLA PRINCIPAL
// ==========================================

export default function AddTaskScreen() {
  const [categoria, setCategoria] =
    useState<ManualTaskCategory>("general");

  const [titulo, setTitulo] = useState("");
  const [descripcion, setDescripcion] = useState("");

  const [vehicleId, setVehicleId] = useState("");
  const [responsableId, setResponsableId] = useState("");

  const [fechaLimite, setFechaLimite] =
    useState(getToday());

  const [prioridad, setPrioridad] =
    useState<TaskPriority>("media");

  const [vehicles, setVehicles] =
    useState<Vehicle[]>([]);

  const [members, setMembers] =
    useState<Member[]>([]);

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);

  const [saving, setSaving] = useState(false);
  const [finished, setFinished] = useState(false);

  const savingRef = useRef(false);

  const taskId = useRef(
    `TASK-${Date.now()}-${Math.random()
      .toString(36)
      .slice(2, 10)}`
  );

  const user = getCurrentUser();

  const allowed =
    !!user?.activo &&
    user.rol === "administrador";

  const isCorrective =
    categoria === "mantencion_correctiva";

  const locked = loading || saving || finished;

  const selectedVehicle = vehicles.find(
    vehicle => String(vehicle.id) === vehicleId
  );

  const selectedMember = members.find(
    member => member.id === responsableId
  );

  // ==========================================
  // CARGA DE DATOS
  // ==========================================

  const loadData = useCallback(async () => {
    await Promise.all([
      loadVehicles(),
      loadMembers(),
    ]);

    return {
      vehicles: [...getVehicles()],
      members: [...getMembers()],
    };
  }, []);

  useFocusEffect(
    useCallback(() => {
      let active = true;

      async function initialize() {
        setLoading(true);
        setLoadError(false);

        try {
          if (!allowed) return;

          const data = await loadData();

          if (!active) return;

          setVehicles(data.vehicles);
          setMembers(data.members);
        } catch (error) {
          console.error(
            "Error al cargar datos de tareas:",
            error
          );

          if (active) {
            setLoadError(true);
          }
        } finally {
          if (active) {
            setLoading(false);
          }
        }
      }

      void initialize();

      return () => {
        active = false;
      };
    }, [allowed, loadData])
  );

  async function retryLoad() {
    setLoading(true);
    setLoadError(false);

    try {
      const data = await loadData();

      setVehicles(data.vehicles);
      setMembers(data.members);
    } catch (error) {
      console.error(error);
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  }

  // ==========================================
  // CAMBIO DE CATEGORÍA
  // ==========================================

  function changeCategory(
    value: ManualTaskCategory
  ) {
    setCategoria(value);

    if (value === "general") {
      setVehicleId("");
    }
  }

  // ==========================================
  // NAVEGACIÓN
  // ==========================================

  function handleBack() {
    if (savingRef.current) return;

    if (finished) {
      router.back();
      return;
    }

    const hasChanges =
      titulo.trim() ||
      descripcion.trim() ||
      vehicleId ||
      responsableId ||
      categoria !== "general" ||
      prioridad !== "media" ||
      fechaLimite !== getToday();

    if (hasChanges) {
      Alert.alert(
        "Descartar tarea",
        "Los datos ingresados no se guardarán.",
        [
          {
            text: "Continuar editando",
            style: "cancel",
          },
          {
            text: "Descartar",
            style: "destructive",
            onPress: () => router.back(),
          },
        ]
      );

      return;
    }

    router.back();
  }

  // ==========================================
  // GUARDAR TAREA
  // ==========================================

  async function saveTask() {
    if (savingRef.current || finished) return;

    const currentUser = getCurrentUser();

    if (
      !currentUser?.activo ||
      currentUser.rol !== "administrador"
    ) {
      Alert.alert(
        "Acceso restringido",
        "Solo un administrador activo puede crear tareas."
      );

      return;
    }

    if (loading || loadError) return;

    if (!titulo.trim()) {
      Alert.alert(
        "Información requerida",
        "Debes ingresar un título."
      );

      return;
    }

    if (!descripcion.trim()) {
      Alert.alert(
        "Información requerida",
        isCorrective
          ? "Debes describir la falla detectada."
          : "Debes ingresar una descripción."
      );

      return;
    }

    if (isCorrective && !selectedVehicle) {
      Alert.alert(
        "Vehículo requerido",
        "Selecciona el vehículo que necesita reparación."
      );

      return;
    }

    if (responsableId && !selectedMember) {
      Alert.alert(
        "Responsable no válido",
        "Selecciona un integrante registrado."
      );

      return;
    }

    const deadline = parseDate(fechaLimite);

    if (!deadline) {
      Alert.alert(
        "Fecha no válida",
        "Ingresa una fecha válida en formato AAAA-MM-DD."
      );

      return;
    }

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    if (deadline.getTime() < today.getTime()) {
      Alert.alert(
        "Fecha no válida",
        "La fecha límite no puede ser anterior a hoy."
      );

      return;
    }

    savingRef.current = true;
    setSaving(true);

    try {
      await addTask({
        id: taskId.current,

        titulo: titulo.trim(),
        descripcion: descripcion.trim(),

        categoria,
        origen: "manual",

        vehicleId: isCorrective
          ? selectedVehicle?.id
          : undefined,

        responsableId:
          selectedMember?.id,

        asignadoA:
          selectedMember?.nombre ??
          "Por asignar",

        fechaCreacion: new Date(),
        fechaLimite: deadline,

        prioridad,
        estado: "pendiente",
      });

      setFinished(true);

      Alert.alert(
        "Tarea creada",
        isCorrective
          ? "La tarea de mantención correctiva se creó correctamente."
          : "La tarea se creó correctamente.",
        [
          {
            text: "Aceptar",
            onPress: () => router.back(),
          },
        ],
        {
          cancelable: false,
        }
      );
    } catch (error) {
      console.error(
        "Error al crear tarea:",
        error
      );

      Alert.alert(
        "No se pudo crear la tarea",
        error instanceof Error
          ? error.message
          : "Ocurrió un error inesperado."
      );
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  // ==========================================
  // ESTADOS DE CARGA Y PERMISOS
  // ==========================================

  if (!allowed) {
    return (
      <ScreenContainer>
        <View style={styles.messageCard}>
          <Ionicons
            name="lock-closed-outline"
            size={42}
            color={Theme.colors.danger}
          />

          <Text style={styles.messageTitle}>
            Acceso restringido
          </Text>

          <Text style={styles.description}>
            Solo los administradores pueden crear tareas.
          </Text>

          <Pressable
            style={styles.button}
            onPress={() => router.back()}
          >
            <Text style={styles.buttonText}>
              Volver
            </Text>
          </Pressable>
        </View>
      </ScreenContainer>
    );
  }

  if (loading) {
    return (
      <ScreenContainer>
        <View style={styles.messageCard}>
          <ActivityIndicator
            size="large"
            color={Theme.colors.primary}
          />

          <Text style={styles.description}>
            Cargando vehículos e integrantes...
          </Text>
        </View>
      </ScreenContainer>
    );
  }

  if (loadError) {
    return (
      <ScreenContainer>
        <View style={styles.messageCard}>
          <Ionicons
            name="alert-circle-outline"
            size={42}
            color={Theme.colors.danger}
          />

          <Text style={styles.messageTitle}>
            Error de carga
          </Text>

          <Text style={styles.description}>
            No se pudieron cargar los datos necesarios.
          </Text>

          <Pressable
            style={styles.button}
            onPress={retryLoad}
          >
            <Text style={styles.buttonText}>
              Reintentar
            </Text>
          </Pressable>

          <Pressable onPress={handleBack}>
            <Text style={styles.backText}>
              Volver
            </Text>
          </Pressable>
        </View>
      </ScreenContainer>
    );
  }

  // ==========================================
  // FORMULARIO
  // ==========================================

  return (
    <ScreenContainer>
      <Pressable
        style={styles.back}
        onPress={handleBack}
        disabled={saving}
        accessibilityRole="button"
      >
        <Ionicons
          name="arrow-back"
          size={24}
          color={Theme.colors.primary}
        />

        <Text style={styles.backText}>
          Volver
        </Text>
      </Pressable>

      <Text style={styles.title}>
        Nueva tarea
      </Text>

      <Text style={styles.subtitle}>
        Planificación y gestión de actividades
      </Text>

      {/* CATEGORÍA */}

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>
          Tipo de tarea
        </Text>

        <Pressable
          disabled={locked}
          onPress={() => changeCategory("general")}
          style={[
            styles.categoryOption,
            categoria === "general" &&
              styles.categorySelected,
          ]}
        >
          <View style={styles.categoryIcon}>
            <Ionicons
              name="clipboard-outline"
              size={26}
              color={Theme.colors.primary}
            />
          </View>

          <View style={styles.flex}>
            <Text style={styles.optionTitle}>
              Tarea general
            </Text>

            <Text style={styles.description}>
              Actividades y gestiones operacionales.
            </Text>
          </View>

          <Ionicons
            name={
              categoria === "general"
                ? "radio-button-on"
                : "radio-button-off"
            }
            size={23}
            color={Theme.colors.primary}
          />
        </Pressable>

        <Pressable
          disabled={locked}
          onPress={() =>
            changeCategory("mantencion_correctiva")
          }
          style={[
            styles.categoryOption,
            isCorrective &&
              styles.categorySelected,
          ]}
        >
          <View
            style={[
              styles.categoryIcon,
              styles.correctiveIcon,
            ]}
          >
            <Ionicons
              name="build-outline"
              size={26}
              color={Theme.colors.warning}
            />
          </View>

          <View style={styles.flex}>
            <Text style={styles.optionTitle}>
              Mantención correctiva
            </Text>

            <Text style={styles.description}>
              Reparación de fallas o desperfectos.
            </Text>
          </View>

          <Ionicons
            name={
              isCorrective
                ? "radio-button-on"
                : "radio-button-off"
            }
            size={23}
            color={Theme.colors.primary}
          />
        </Pressable>
      </View>

      {/* VEHÍCULO */}

      {isCorrective && (
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>
            Vehículo asociado
          </Text>

          <Text style={styles.label}>
            Seleccionar vehículo
          </Text>

          <View style={styles.pickerContainer}>
            <Picker
              enabled={!locked}
              selectedValue={vehicleId}
              onValueChange={value =>
                setVehicleId(String(value))
              }
            >
              <Picker.Item
                label="Seleccionar vehículo..."
                value=""
              />

              {vehicles.map(vehicle => (
                <Picker.Item
                  key={vehicle.id}
                  label={`${vehicle.patente} · ${vehicle.marca} ${vehicle.modelo}`}
                  value={String(vehicle.id)}
                />
              ))}
            </Picker>
          </View>

          {vehicles.length === 0 && (
            <Text style={styles.description}>
              No hay vehículos registrados.
            </Text>
          )}

          {selectedVehicle && (
            <View style={styles.vehicleInfo}>
              <View style={styles.categoryIcon}>
                <Ionicons
                  name="car-outline"
                  size={28}
                  color={Theme.colors.primary}
                />
              </View>

              <View style={styles.flex}>
                <Text style={styles.optionTitle}>
                  {selectedVehicle.marca}{" "}
                  {selectedVehicle.modelo}
                </Text>

                <Text style={styles.description}>
                  Patente: {selectedVehicle.patente}
                </Text>

                <Text style={styles.description}>
                  {selectedVehicle.kilometraje.toLocaleString(
                    "es-CL"
                  )}{" "}
                  km
                </Text>

                <Text style={styles.description}>
                  {selectedVehicle.proyectoNombre ||
                    "Sin proyecto asociado"}
                </Text>
              </View>
            </View>
          )}
        </View>
      )}

      {/* INFORMACIÓN DE LA TAREA */}

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>
          Información de la tarea
        </Text>

        <Text style={styles.label}>
          Título
        </Text>

        <TextInput
          editable={!locked}
          style={styles.input}
          placeholder={
            isCorrective
              ? "Ej: Reparación del sistema de frenos"
              : "Ej: Revisión de documentación"
          }
          placeholderTextColor="#94A3B8"
          value={titulo}
          onChangeText={setTitulo}
          maxLength={120}
        />

        <Text style={styles.label}>
          {isCorrective
            ? "Descripción de la falla"
            : "Descripción"}
        </Text>

        <TextInput
          editable={!locked}
          style={[
            styles.input,
            styles.multilineInput,
          ]}
          placeholder={
            isCorrective
              ? "Describe el desperfecto detectado..."
              : "Describe la actividad que se debe realizar..."
          }
          placeholderTextColor="#94A3B8"
          value={descripcion}
          onChangeText={setDescripcion}
          multiline
          maxLength={2000}
        />

        <Text style={styles.label}>
          Prioridad
        </Text>

        <View style={styles.priorityRow}>
          {(
            [
              {
                value: "baja",
                label: "Baja",
                color: Theme.colors.success,
              },
              {
                value: "media",
                label: "Media",
                color: Theme.colors.warning,
              },
              {
                value: "alta",
                label: "Alta",
                color: Theme.colors.danger,
              },
            ] as const
          ).map(option => (
            <Pressable
              key={option.value}
              disabled={locked}
              onPress={() =>
                setPrioridad(option.value)
              }
              style={[
                styles.priorityOption,
                prioridad === option.value && {
                  borderColor: option.color,
                  backgroundColor:
                    `${option.color}15`,
                },
              ]}
            >
              <View
                style={[
                  styles.priorityDot,
                  {
                    backgroundColor: option.color,
                  },
                ]}
              />

              <Text
                style={[
                  styles.priorityText,
                  prioridad === option.value && {
                    color: option.color,
                  },
                ]}
              >
                {option.label}
              </Text>
            </Pressable>
          ))}
        </View>

        <Text style={styles.label}>
          Fecha límite
        </Text>

        <View style={styles.dateContainer}>
          <Ionicons
            name="calendar-outline"
            size={22}
            color={Theme.colors.primary}
          />

          <TextInput
            editable={!locked}
            style={styles.dateInput}
            placeholder="AAAA-MM-DD"
            placeholderTextColor="#94A3B8"
            keyboardType="number-pad"
            value={fechaLimite}
            onChangeText={value =>
              setFechaLimite(
                formatDateInput(value)
              )
            }
            maxLength={10}
          />
        </View>
      </View>

      {/* RESPONSABLE */}

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>
          Asignación
        </Text>

        <Text style={styles.label}>
          Responsable (opcional)
        </Text>

        <View style={styles.pickerContainer}>
          <Picker
            enabled={!locked}
            selectedValue={responsableId}
            onValueChange={value =>
              setResponsableId(String(value))
            }
          >
            <Picker.Item
              label="Por asignar"
              value=""
            />

            {members.map(member => (
              <Picker.Item
                key={member.id}
                label={`${member.nombre} · ${member.cargo}`}
                value={member.id}
              />
            ))}
          </Picker>
        </View>

        {selectedMember && (
          <View style={styles.vehicleInfo}>
            <View style={styles.categoryIcon}>
              <Ionicons
                name="person-outline"
                size={26}
                color={Theme.colors.primary}
              />
            </View>

            <View style={styles.flex}>
              <Text style={styles.optionTitle}>
                {selectedMember.nombre}
              </Text>

              <Text style={styles.description}>
                {selectedMember.cargo}
              </Text>
            </View>
          </View>
        )}

        <Text style={styles.description}>
          Puedes asignar un responsable posteriormente
          desde la gestión de tareas.
        </Text>
      </View>

      {/* INFORMACIÓN DEL FLUJO */}

      {isCorrective && (
        <View style={styles.notice}>
          <Ionicons
            name="information-circle-outline"
            size={24}
            color={Theme.colors.primary}
          />

          <View style={styles.flex}>
            <Text style={styles.optionTitle}>
              Mantención correctiva
            </Text>

            <Text style={styles.description}>
              La tarea comenzará en estado pendiente.
              Para completarla será necesario registrar
              la reparación realizada.
            </Text>
          </View>
        </View>
      )}

      {/* BOTÓN GUARDAR */}

      <Pressable
        accessibilityRole="button"
        disabled={locked}
        onPress={saveTask}
        style={[
          styles.button,
          locked && styles.buttonDisabled,
        ]}
      >
        {saving ? (
          <ActivityIndicator color="#FFFFFF" />
        ) : (
          <Ionicons
            name={
              finished
                ? "checkmark-done-outline"
                : "checkmark-circle-outline"
            }
            size={24}
            color="#FFFFFF"
          />
        )}

        <Text style={styles.buttonText}>
          {saving
            ? "Guardando tarea..."
            : finished
              ? "Tarea creada"
              : "Crear tarea"}
        </Text>
      </Pressable>
    </ScreenContainer>
  );
}

// ==========================================
// ESTILOS
// ==========================================

const styles = StyleSheet.create({
  back: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginBottom: 20,
  },

  backText: {
    color: Theme.colors.primary,
    fontSize: 16,
    fontWeight: "600",
  },

  title: {
    fontSize: 30,
    fontWeight: "700",
    color: Theme.colors.text,
  },

  subtitle: {
    fontSize: 15,
    color: Theme.colors.textSecondary,
    marginTop: 5,
    marginBottom: 24,
  },

  card: {
    backgroundColor: Theme.colors.surface,
    borderRadius: 18,
    padding: 20,
    marginBottom: 18,
    gap: 12,
    ...Theme.shadows.md,
  },

  sectionTitle: {
    fontSize: 20,
    fontWeight: "700",
    color: Theme.colors.primary,
    marginBottom: 4,
  },

  categoryOption: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    borderRadius: 14,
    padding: 12,
  },

  categorySelected: {
    borderColor: Theme.colors.primary,
    backgroundColor: "#F0F7FC",
  },

  categoryIcon: {
    width: 48,
    height: 48,
    borderRadius: 12,
    backgroundColor: "#EAF3F8",
    alignItems: "center",
    justifyContent: "center",
  },

  correctiveIcon: {
    backgroundColor: "#FFF3E0",
  },

  flex: {
    flex: 1,
    minWidth: 0,
  },

  optionTitle: {
    fontSize: 16,
    fontWeight: "600",
    color: Theme.colors.text,
    marginBottom: 3,
  },

  description: {
    fontSize: 14,
    lineHeight: 20,
    color: Theme.colors.textSecondary,
  },

  label: {
    fontSize: 15,
    fontWeight: "600",
    color: Theme.colors.text,
    marginTop: 4,
  },

  input: {
    backgroundColor: "#F8FAFC",
    borderWidth: 1,
    borderColor: "#E2E8F0",
    borderRadius: 12,
    padding: 14,
    fontSize: 16,
    color: Theme.colors.text,
  },

  multilineInput: {
    minHeight: 115,
    textAlignVertical: "top",
  },

  pickerContainer: {
    backgroundColor: "#F8FAFC",
    borderWidth: 1,
    borderColor: "#E2E8F0",
    borderRadius: 12,
    overflow: "hidden",
  },

  vehicleInfo: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: "#F0F7FC",
    borderRadius: 12,
    padding: 14,
  },

  priorityRow: {
    flexDirection: "row",
    gap: 8,
  },

  priorityOption: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 13,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    borderRadius: 12,
    backgroundColor: "#F8FAFC",
  },

  priorityDot: {
    width: 9,
    height: 9,
    borderRadius: 5,
  },

  priorityText: {
    fontSize: 14,
    fontWeight: "600",
    color: Theme.colors.text,
  },

  dateContainer: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: "#F8FAFC",
    borderWidth: 1,
    borderColor: "#E2E8F0",
    borderRadius: 12,
    paddingHorizontal: 14,
  },

  dateInput: {
    flex: 1,
    fontSize: 16,
    color: Theme.colors.text,
    paddingVertical: 14,
  },

  notice: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 12,
    backgroundColor: "#EAF3F8",
    borderRadius: 14,
    padding: 16,
    marginBottom: 18,
  },

  button: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    backgroundColor: Theme.colors.primary,
    padding: 17,
    borderRadius: 14,
    marginTop: 8,
    marginBottom: 20,
  },

  buttonDisabled: {
    opacity: 0.6,
  },

  buttonText: {
    color: "#FFFFFF",
    fontSize: 17,
    fontWeight: "700",
  },

  messageCard: {
    backgroundColor: Theme.colors.surface,
    borderRadius: 18,
    padding: 24,
    alignItems: "center",
    gap: 16,
    ...Theme.shadows.md,
  },

  messageTitle: {
    fontSize: 22,
    fontWeight: "700",
    color: Theme.colors.text,
  },
});
