import { getPreventiveNotice, PREVENTIVE_NOTICE_KM } from "@/src/services/preventiveMaintenance.service";
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { useFocusEffect } from "@react-navigation/native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import {
  Alert,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  View,
  ActivityIndicator,
  TextInput,
} from "react-native";

import GradientBackground from "@/src/components/layout/GradientBackground";

import {
  getTasks,
  loadTasks,
  deleteTask,
  getTaskById,
  assignTask,
  changeTaskStatus,
  addTaskObservation,
} from "@/src/services/task.service";

import { getMaintenanceById, loadMaintenances, getMaintenances } from "@/src/services/maintenance.service";
import type { Maintenance } from "@/src/types/Maintenance";
import {
  getVehicleById,
  loadVehicles,
} from "@/src/services/vehicle.service";
import { captureSessionCheck, getCurrentUser } from "@/src/services/auth.service";
import { getPendingMaintenance } from "@/src/services/maintenanceWorkflow.service";
import { Task, TaskStatus } from "@/src/types/Task";
import { Member } from "@/src/types/Member";
import { loadMembers, getMembers } from "@/src/services/member.service";

type Filter = "todas" | "automaticas" | "manuales";

const filters: { value: Filter; label: string }[] = [
  { value: "todas", label: "Todas" },
  { value: "automaticas", label: "Automáticas" },
  { value: "manuales", label: "Manuales" },
];

const priorityConfig = {
  alta: {
    label: "Alta",
    color: "#DC2626",
    background: "#FEE2E2",
  },
  media: {
    label: "Media",
    color: "#B45309",
    background: "#FEF3C7",
  },
  baja: {
    label: "Baja",
    color: "#15803D",
    background: "#DCFCE7",
  },
};

const statusConfig = {
  pendiente: {
    label: "Pendiente",
    color: "#B45309",
    background: "#FEF3C7",
  },
  en_proceso: {
    label: "En proceso",
    color: "#005A9C",
    background: "#DBEAFE",
  },
  completada: {
    label: "Completada",
    color: "#15803D",
    background: "#DCFCE7",
  },
};

function canDeleteTask(task: Task): boolean {
  return (
    (task.origen ?? "manual") === "manual" &&
    (task.categoria ?? "general") === "general" &&
    (
      task.estado === "pendiente" ||
      task.estado === "en_proceso"
    )
  );
}

function formatHistoryDescription(
  entry: NonNullable<Task["historial"]>[number]
): string {
  if (entry.accion !== "cambio_estado") {
    return entry.descripcion;
  }

  return entry.descripcion
    .replace(/\bpendiente\b/g, "Pendiente")
    .replace(/\ben_proceso\b/g, "En proceso")
    .replace(/\bcompletada\b/g, "Completada");
}

function formatKm(value?: number) {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return "Sin registrar";
  }

  return `${value.toLocaleString("es-CL")} km`;
}

function formatDate(value: Date) {
  const date = new Date(value);

  return Number.isNaN(date.getTime())
    ? "Sin definir"
    : date.toLocaleDateString("es-CL");
}

export default function TasksScreen() {
  const insets = useSafeAreaInsets();

  const [maintenanceRecords, setMaintenanceRecords] = useState<Maintenance[]>([]);
  const [pendingClosure, setPendingClosure] = useState<string>();
  const [maintenanceLoadError, setMaintenanceLoadError] = useState(false);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [filter, setFilter] = useState<Filter>("todas");
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);

  const [members, setMembers] = useState<Member[]>([]);
  const [membersError, setMembersError] = useState(false);
  const [responsibleId, setResponsibleId] = useState("");
  const [draftStatus, setDraftStatus] = useState<TaskStatus>("pendiente");
  const [observation, setObservation] = useState("");
  const [selectorOpen, setSelectorOpen] = useState(false);
  const [statusOpen, setStatusOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);

  const user = getCurrentUser();

  const canManage =
    user?.activo === true &&
    user.rol === "administrador";

  const canViewAll =
    canManage ||
    (user?.activo === true && user.rol === "inspector");

  function canViewTask(task: Task) {
    if (!user?.activo) return false;

    // Member IDs are not yet linked to authenticated users.
    return canViewAll;
  }

  useFocusEffect(
    useCallback(() => {
      let active = true;

      async function loadData() {
        setLoading(true);
        setLoadError(false);

        try {
         await loadTasks();
await loadVehicles();

if (active) {
  setMaintenanceRecords([]);
            setMaintenanceLoadError(false);
          }
          if (canManage) {
            try {
              const verify = captureSessionCheck();
              await loadMaintenances();
              verify();
              const unfinished = await getPendingMaintenance();
              verify();
              const current = getCurrentUser();
              if (active && current?.activo && current.id === user?.id && current.rol === "administrador") {
                setPendingClosure(unfinished?.taskId);
                setMaintenanceRecords([...getMaintenances()]);
              }
            } catch (error) {
              console.error(error);
              if (active) setMaintenanceLoadError(true);
            }
          }
          try {
            await loadMembers();
            if (active) {
              setMembers([...getMembers()]);
              setMembersError(false);
            }
          } catch (error) {
            console.error(error);
            if (active) {
              setMembers([]);
              setMembersError(true);
            }
          }

          if (active) {
            setTasks([...getTasks()]);
          }
        } catch (error) {
          console.error(error);

          if (active) {
            setLoadError(true);
          }
        } finally {
          if (active) {
            setLoading(false);
          }
        }
      }

      void loadData();

      return () => {
        active = false;
      };
    }, [canManage, user?.id])
  );

  const visibleTasks = tasks.filter(canViewTask);

  const pending = visibleTasks.filter(
    task => task.estado === "pendiente"
  ).length;

  const inProgress = visibleTasks.filter(
    task => task.estado === "en_proceso"
  ).length;

  const completed = visibleTasks.filter(
    task => task.estado === "completada"
  ).length;

  const filteredTasks = visibleTasks
    .filter(task => {
      if (filter === "automaticas") {
        return task.origen === "automatica";
      }

      if (filter === "manuales") {
        return task.origen !== "automatica";
      }

      return true;
    })
    .sort((a, b) => {
      if (a.estado === "completada" && b.estado !== "completada") {
        return 1;
      }

      if (b.estado === "completada" && a.estado !== "completada") {
        return -1;
      }

      const priorities = { alta: 0, media: 1, baja: 2 };

      return (
        priorities[a.prioridad] - priorities[b.prioridad] ||
        new Date(b.fechaCreacion).getTime() -
          new Date(a.fechaCreacion).getTime()
      );
    });

  function toggleDetails(task: Task) {
    if (savingRef.current) return;
    if (expandedId === task.id) {
      setExpandedId(null);
      return;
    }
    setResponsibleId(task.responsableId ?? "");
    setDraftStatus(task.estado);
    setObservation("");
    setSelectorOpen(false);
    setStatusOpen(false);
    setHistoryOpen(false);
    setExpandedId(task.id);
  }

  async function saveManagement(task: Task) {
    if (!canManage || savingRef.current) return;
    const maintenance = task.categoria === "mantencion_preventiva" ||
      task.categoria === "mantencion_correctiva";
    if (draftStatus === "en_proceso" && !responsibleId) {
      Alert.alert("Responsable requerido", "Selecciona un responsable antes de iniciar la tarea.");
      return;
    }
    if (draftStatus === "completada" && (maintenance || task.estado !== "en_proceso")) {
      Alert.alert("Estado no permitido", "La tarea requiere su flujo de cierre correspondiente.");
      return;
    }
    savingRef.current = true;
    setSaving(true);
    let saved = task;
    let changes = 0;
    try {
      if (responsibleId && responsibleId !== task.responsableId) {
        saved = await assignTask(task.id, responsibleId);
        changes++;
      }
      if (observation.trim()) {
        saved = await addTaskObservation(task.id, observation);
        setObservation("");
        changes++;
      }
      if (draftStatus !== saved.estado) {
        saved = await changeTaskStatus(task.id, draftStatus);
        changes++;
      }
      Alert.alert("Tarea", changes ? "Cambios guardados correctamente." : "No hay cambios para guardar.");
    } catch (error) {
      Alert.alert("No se pudo guardar todo", `${changes ? "Algunos cambios ya fueron guardados. " : ""}${error instanceof Error ? error.message : "Intenta nuevamente."}`);
    } finally {
      setTasks([...getTasks()]);
      setResponsibleId(saved.responsableId ?? "");
      setDraftStatus(saved.estado);
      setSaving(false);
      savingRef.current = false;
    }
  }

  function openMaintenance(task: Task) {
    const current = getCurrentUser();
    if (savingRef.current || !current?.activo || current.rol !== "administrador") return;

    const latest = getTaskById(task.id);
    if (!latest || latest.estado !== "en_proceso" ||
        (latest.categoria !== "mantencion_preventiva" && latest.categoria !== "mantencion_correctiva") ||
        !latest.vehicleId || !getVehicleById(latest.vehicleId) || !latest.responsableId) {
      Alert.alert("Registro no disponible", "La tarea debe estar en proceso, con vehículo y responsable asignados.");
      return;
    }
    if (responsibleId !== (latest.responsableId ?? "") ||
        draftStatus !== latest.estado || observation.trim()) {
      Alert.alert("Cambios pendientes", "Guarda los cambios de gestión antes de registrar la mantención.");
      return;
    }
    router.push({
      pathname: "/maintenance/create",
      params: { taskId: latest.id, vehicleId: latest.vehicleId },
    });
  }

  function openCompletedMaintenance(task: Task) {
    const current = getCurrentUser();
    if (savingRef.current || !current?.activo || current.rol !== "administrador") return;
    const latest = getTaskById(task.id);
    const record = latest?.mantencionId ? getMaintenanceById(latest.mantencionId) : undefined;
    if (!latest || latest.estado !== "completada" || !record ||
        !latest.vehicleId || record.taskId !== latest.id || record.vehicleId !== latest.vehicleId ||
        !((latest.categoria === "mantencion_preventiva" && record.tipo === "preventiva") ||
          (latest.categoria === "mantencion_correctiva" && record.tipo === "correctiva"))) {
      Alert.alert("Mantención no disponible", "No se pudo verificar el registro asociado a esta tarea.");
      return;
    }
    router.push({ pathname: "/maintenance/details", params: { id: record.id } });
  }

  function removeTask(task: Task) {
  if (
    savingRef.current ||
    !canManage ||
    !canDeleteTask(task)
  ) {
    return;
  }

  Alert.alert(
    "Eliminar tarea",
    "¿Estás seguro de que deseas eliminar esta tarea manual? Esta acción no se puede deshacer.",
    [
      {
        text: "Cancelar",
        style: "cancel",
      },
      {
        text: "Eliminar",
        style: "destructive",
        onPress: async () => {
          if (savingRef.current) return;

          savingRef.current = true;
          setSaving(true);

          try {
            const current = getCurrentUser();

            if (
              !current?.activo ||
              current.rol !== "administrador"
            ) {
              throw new Error("Acceso restringido.");
            }

            await loadTasks();

            const latest = getTaskById(task.id);

            if (!latest || !canDeleteTask(latest)) {
              throw new Error(
                "Esta tarea ya no se puede eliminar."
              );
            }

            await deleteTask(task.id);

            setTasks([...getTasks()]);

            if (expandedId === task.id) {
              setExpandedId(null);
            }

            Alert.alert(
              "Tarea eliminada",
              "La tarea se eliminó correctamente."
            );
          } catch (error) {
            console.error(error);

            Alert.alert(
              "No se pudo eliminar",
              error instanceof Error
                ? error.message
                : "Intenta nuevamente."
            );
          } finally {
            setSaving(false);
            savingRef.current = false;
          }
        },
      },
    ]
  );
}

  function renderTask({ item }: { item: Task }) {
    const automatic = item.origen === "automatica";

    const maintenance =
      item.categoria === "mantencion_preventiva";

    const corrective =
  item.categoria === "mantencion_correctiva";

const requiresMaintenanceClosure =
  maintenance || corrective;
    const completedMaintenance = canManage && requiresMaintenanceClosure && item.estado === "completada";
    const linkedMaintenance = completedMaintenance && !maintenanceLoadError && item.mantencionId && item.vehicleId
      ? maintenanceRecords.find(record => record.id === item.mantencionId &&
          record.taskId === item.id && record.vehicleId === item.vehicleId &&
          record.tipo === (maintenance ? "preventiva" : "correctiva"))
      : undefined;
    const selectedMember = members.find(member => member.id === responsibleId);
    const allowedStatuses: TaskStatus[] = ["pendiente", "en_proceso"];
    if (!requiresMaintenanceClosure && item.estado === "en_proceso") allowedStatuses.push("completada");

    const mileageTask = maintenance && (automatic || typeof item.kilometrajeObjetivo === "number");

    const vehicle = item.vehicleId
      ? getVehicleById(item.vehicleId)
      : undefined;

    const priority =
      priorityConfig[item.prioridad] ?? priorityConfig.media;

    const status =
      statusConfig[item.estado] ?? statusConfig.pendiente;

    const expanded = expandedId === item.id;

    const active = automatic && maintenance && item.estado !== "completada";
    const currentPlan = active && vehicle && typeof item.kilometrajeObjetivo === "number" &&
      vehicle.kilometrajeProximaMantencion === item.kilometrajeObjetivo
      ? getPreventiveNotice(vehicle) : undefined;
    const historicalMetrics = item.estado === "completada" || (active && !currentPlan);
    const currentKm = currentPlan ? currentPlan.kilometrajeActual ?? undefined : item.kilometrajeActual;
    const targetKm = item.kilometrajeObjetivo;
    const notice = currentPlan ?? getPreventiveNotice({
      kilometraje: currentKm, kilometrajeProximaMantencion: targetKm,
    });
    const maintenanceMessage = active && !currentPlan
      ? "Objetivo anterior o sin confirmar. Revisar la programación vigente."
      : notice.mensaje;
    const due = (!active || !!currentPlan) && (notice.estado === "Requerida" || notice.estado === "Vencida");
    const maintenanceColor = due ? "#DC2626" : priority.color;
    const maintenanceBackground = due ? "#FEE2E2" : priority.background;

    return (
      <View style={styles.card}>

        {/* Encabezado */}

        <View style={styles.cardHeader}>
          <View
            style={[
              styles.taskIcon,
              {
                backgroundColor: requiresMaintenanceClosure
  ? "#FFF3DF"
  : "#E8F2FC",
              },
            ]}
          >
            <Ionicons
  name={
    maintenance
      ? "construct-outline"
      : corrective
        ? "build-outline"
        : "clipboard-outline"
  }
  size={25}
  color={
    requiresMaintenanceClosure
      ? "#B45309"
      : "#005A9C"
  }
/>
          </View>
<View style={styles.cardHeading}>
  <Text style={styles.taskTitle}>
    {maintenance
      ? "Mantención preventiva"
      : item.titulo}
  </Text>

  {automatic && maintenance && (
    <Text style={styles.vehicleSubtitle}>
      {item.criterioPreventivo === "km_600" ? `Criterio de ${PREVENTIVE_NOTICE_KM} km` : "Heredada · sin versión de criterio"}
    </Text>
  )}

  {corrective && (
    <Text style={styles.correctiveCategory}>
      Mantención correctiva
    </Text>
  )}

  {vehicle && (
    <Text style={styles.vehicleSubtitle}>
      {vehicle.marca} {vehicle.modelo} · {vehicle.patente}
    </Text>
  )}

  {requiresMaintenanceClosure && !vehicle && (
    <Text style={styles.vehicleSubtitle}>
      Vehículo no disponible
    </Text>
  )}
</View>

          {canManage && canDeleteTask(item) && (
            <Pressable
  accessibilityRole="button"
  accessibilityLabel="Eliminar tarea manual"
  disabled={saving}
  hitSlop={10}
  onPress={() => removeTask(item)}
>
              <Ionicons
                name="trash-outline"
                size={21}
                color="#DC2626"
              />
            </Pressable>
          )}
        </View>

        {/* Prioridad y estado */}

        <View style={styles.badgesRow}>
          {item.estado !== "completada" && <View
            style={[
              styles.badge,
              { backgroundColor: priority.background },
            ]}
          >
            <Ionicons
              name="flag-outline"
              size={13}
              color={priority.color}
            />

            <Text
              style={[
                styles.badgeText,
                { color: priority.color },
              ]}
            >
              Prioridad {priority.label.toLowerCase()}
            </Text>
          </View>}

          <View
            style={[
              styles.badge,
              { backgroundColor: status.background },
            ]}
          >
            <Text
              style={[
                styles.badgeText,
                { color: status.color },
              ]}
            >
              {status.label}
            </Text>
          </View>
        </View>

        <View style={styles.divider} />
{corrective && (
  <View style={styles.failureCard}>
    <View style={styles.infoRow}>
      <Ionicons
        name="alert-circle-outline"
        size={20}
        color="#B45309"
      />

      <Text style={styles.failureTitle}>
        Falla detectada
      </Text>
    </View>

    <Text
      style={styles.failureText}
      numberOfLines={3}
    >
      {item.descripcion || "Falla no registrada"}
    </Text>

    <Text style={styles.infoText}>
      Kilometraje al crear la tarea:{" "}
      {formatKm(item.kilometrajeActual)}
    </Text>
  </View>
)}
        {/* Mantención por kilometraje */}

        {mileageTask ? (
          <>
            <View style={styles.metricsRow}>
              <View style={styles.metric}>
                <Text style={styles.metricLabel}>
                  {historicalMetrics ? "Kilometraje de la tarea" : "Kilometraje actual"}
                </Text>

                <Text style={styles.metricValue}>
                  {formatKm(currentKm)}
                </Text>
              </View>

              <View style={styles.metric}>
                <Text style={styles.metricLabel}>
                  {historicalMetrics ? "Objetivo de la tarea" : "Próxima mantención"}
                </Text>

                <Text style={styles.metricValue}>
                  {formatKm(targetKm)}
                </Text>
              </View>
            </View>

            {item.estado !== "completada" && (
              <View
                style={[
                  styles.maintenanceAlert,
                  { backgroundColor: maintenanceBackground },
                ]}
              >
                <Ionicons
                  name="information-circle-outline"
                  size={20}
                  color={maintenanceColor}
                />

                <Text
                  style={[
                    styles.maintenanceText,
                    { color: maintenanceColor },
                  ]}
                >
                  {maintenanceMessage}
                </Text>
              </View>
            )}
          </>
        ) : (
          <View style={styles.infoRow}>
            <Ionicons
              name="calendar-outline"
              size={19}
              color="#64748B"
            />

            <Text style={styles.infoText}>
              Fecha límite: {formatDate(item.fechaLimite)}
            </Text>
          </View>
        )}

        {/* Responsable y origen */}

        <View style={styles.footerRow}>
          <View style={styles.responsible}>
            <Ionicons
              name="person-outline"
              size={18}
              color="#64748B"
            />

            <Text
              style={styles.infoText}
              numberOfLines={2}
            >
              {item.responsableNombre ||
                item.asignadoA ||
                "Por asignar"}
            </Text>
          </View>

          <View style={styles.origin}>
            <Ionicons
              name={automatic ? "settings-outline" : "create-outline"}
              size={15}
              color="#64748B"
            />

            <Text style={styles.originText}>
              {automatic ? "Automática" : "Manual"}
            </Text>
          </View>
        </View>

        <View style={styles.divider} />

        {completedMaintenance && (
          <View style={styles.completedMaintenanceBlock}>
            {pendingClosure === item.id ? (
              <Pressable accessibilityRole="button" style={styles.viewMaintenance}
                onPress={() => router.push({ pathname: "/maintenance/create", params: { taskId: item.id } })}>
                <Text style={styles.registerMaintenanceText}>Cierre pendiente · Recuperar registro</Text>
              </Pressable>
            ) : linkedMaintenance ? (
              <>
                <View style={styles.completedMaintenanceSummary}>
                  <View style={styles.infoRow}>
                    <Ionicons name="checkmark-circle" size={20} color="#15803D" />
                    <Text style={styles.completedMaintenanceTitle}>Mantención registrada</Text>
                  </View>
                  <Text style={styles.infoText}>{formatDate(new Date(linkedMaintenance.fechaMantencion))} · {linkedMaintenance.taller}</Text>
                  <Text style={styles.infoText}>Kilometraje de mantención: {formatKm(linkedMaintenance.kilometrajeMantencion)}</Text>
                  <Text style={styles.infoText}>{linkedMaintenance.documentos.length} documentos adjuntos</Text>
                </View>
                <Pressable accessibilityRole="button" disabled={saving}
                  style={[styles.viewMaintenance, saving && { opacity: 0.6 }]}
                  onPress={() => openCompletedMaintenance(item)}>
                  <Ionicons name="document-text-outline" size={21} color="#FFFFFF" />
                  <Text style={styles.registerMaintenanceText}>Ver detalle de mantención</Text>
                  <Ionicons name="chevron-forward" size={18} color="#FFFFFF" />
                </Pressable>
              </>
            ) : (
              <Text style={styles.detailsText}>{maintenanceLoadError
                ? "No se pudieron cargar las mantenciones. Vuelve a ingresar a esta pantalla."
                : "No se encontró un registro de mantención válido asociado a esta tarea."}</Text>
            )}
          </View>
        )}

        {/* Detalles expandibles */}

        {expanded && (
          <View style={styles.details}>
            <Text style={styles.detailsTitle}>
              {automatic && maintenance ? "Descripción registrada de la tarea" : "Información de la tarea"}
            </Text>

            <Text style={styles.detailsText}>
              {item.descripcion || "Sin descripción"}
            </Text>

            <View style={styles.infoRow}>
              <Ionicons
                name="time-outline"
                size={17}
                color="#64748B"
              />

              <Text style={styles.infoText}>
                Creada el {formatDate(item.fechaCreacion)}
              </Text>
            </View>

            {mileageTask && (
              <Text style={styles.detailsText}>
                Vencimiento determinado por kilometraje.
              </Text>
            )}

            {automatic && (
              <Text style={styles.automaticNote}>
                Tarea generada automáticamente por el sistema.
              </Text>
            )}

            {canManage && item.estado !== "completada" && (
              <>
                <View style={styles.divider} />
                <Text style={styles.detailsTitle}>Gestión de la tarea</Text>
                <Text style={styles.metricLabel}>Responsable</Text>
                <Pressable disabled={saving || membersError} style={styles.managementSelect} onPress={() => setSelectorOpen(!selectorOpen)}>
                  <Ionicons name="person-outline" size={19} color="#005A9C" />
                  <Text style={styles.managementValue}>{selectedMember ? `${selectedMember.nombre} · ${selectedMember.cargo}` : item.responsableNombre || "Seleccionar responsable"}</Text>
                  <Ionicons name={selectorOpen ? "chevron-up" : "chevron-down"} size={18} color="#64748B" />
                </Pressable>
                {membersError && <Text style={styles.detailsText}>No se pudo cargar el equipo. Vuelve a ingresar a la pantalla.</Text>}
                {selectorOpen && members.map(member => (
                  <Pressable key={member.id} disabled={saving} style={styles.managementSelect} onPress={() => { setResponsibleId(member.id); setSelectorOpen(false); }}>
                    <View style={styles.cardHeading}>
                      <Text style={styles.managementValue}>{member.nombre}</Text>
                      <Text style={styles.infoText}>{member.cargo}</Text>
                    </View>
                    {responsibleId === member.id && <Ionicons name="checkmark-circle" size={20} color="#005A9C" />}
                  </Pressable>
                ))}
                {selectorOpen && !members.length && <Text style={styles.detailsText}>No hay integrantes registrados.</Text>}
                <Text style={styles.metricLabel}>Estado de la tarea</Text>
                <Pressable disabled={saving} style={styles.managementSelect} onPress={() => setStatusOpen(!statusOpen)}>
                  <Text style={styles.managementValue}>{statusConfig[draftStatus].label}</Text>
                  <Ionicons name={statusOpen ? "chevron-up" : "chevron-down"} size={18} color="#64748B" />
                </Pressable>
                {statusOpen && allowedStatuses.map(value => (
                  <Pressable key={value} disabled={saving} style={styles.managementSelect} onPress={() => { setDraftStatus(value); setStatusOpen(false); }}>
                    <Text style={styles.managementValue}>{statusConfig[value].label}</Text>
                    {draftStatus === value && <Ionicons name="checkmark-circle" size={20} color="#005A9C" />}
                  </Pressable>
                ))}
                {requiresMaintenanceClosure && <Text style={styles.automaticNote}>Para completar esta tarea se deberá registrar la mantención realizada.</Text>}
                <Text style={styles.metricLabel}>Nueva observación de seguimiento</Text>
                <TextInput style={styles.observationInput} multiline editable={!saving} value={observation} onChangeText={setObservation} placeholder="Escribir una observación..." placeholderTextColor="#94A3B8" maxLength={2000} />
                <Pressable disabled={saving} style={[styles.saveManagement, saving && { opacity: 0.6 }]} onPress={() => void saveManagement(item)}>
                  {saving ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.fabText}>Guardar cambios</Text>}
                </Pressable>
                {requiresMaintenanceClosure && vehicle && item.estado === "en_proceso" && (
                  <Pressable
                    accessibilityRole="button"
                    disabled={saving}
                    style={[styles.registerMaintenance, saving && { opacity: 0.6 }]}
                    onPress={() => openMaintenance(item)}
                  >
                    <Ionicons name="construct-outline" size={21} color="#FFFFFF" />
                    <Text style={styles.registerMaintenanceText}>Registrar mantención realizada</Text>
                  </Pressable>
                )}
              </>
            )}
            <View style={styles.divider} />
            <Pressable style={styles.managementSelect} onPress={() => setHistoryOpen(!historyOpen)}>
              <Ionicons name="time-outline" size={20} color="#005A9C" />
              <Text style={styles.managementValue}>Historial de actividad ({item.historial?.length ?? 0})</Text>
              <Ionicons name={historyOpen ? "chevron-up" : "chevron-down"} size={18} color="#64748B" />
            </Pressable>
            {historyOpen && (
              (item.historial?.length ?? 0) > 0 ? [...(item.historial ?? [])].reverse().map(entry => (
                <View key={entry.id} style={styles.historyEntry}>
                  <Text style={styles.detailsTitle}>
  {formatHistoryDescription(entry)}
</Text>
                  <Text style={styles.infoText}>{entry.usuarioNombre ?? "Sistema"} · {new Date(entry.fecha).toLocaleString("es-CL")}</Text>
                </View>
              )) : <Text style={styles.detailsText}>Aún no hay acciones registradas.</Text>
            )}
          </View>
        )}

        <Pressable
          style={styles.detailsButton}
          accessibilityRole="button"
          accessibilityState={{ expanded }}
          disabled={saving}
          onPress={() => toggleDetails(item)}
        >
          <Text style={styles.detailsButtonText}>
            {expanded ? "Ocultar detalles" : "Ver detalles"}
          </Text>

          <Ionicons
            name={expanded ? "chevron-up" : "chevron-down"}
            size={19}
            color="#005A9C"
          />
        </Pressable>
      </View>
    );
  }

  return (
    <GradientBackground>
      <View
        style={[
          styles.container,
          { paddingTop: insets.top + 12 },
        ]}
      >
        <FlatList
          data={loading || loadError ? [] : filteredTasks}
          keyExtractor={item => item.id}
          renderItem={renderTask}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.listContent}

          ListHeaderComponent={
            <>
              <Text style={styles.title}>Tareas</Text>

              <Text style={styles.subtitle}>
                Gestiona las actividades de tu operación.
              </Text>

              {/* Resumen */}

              <View style={styles.summaryRow}>
                <View style={styles.summaryCard}>
                  <Ionicons
                    name="time-outline"
                    size={23}
                    color="#B45309"
                  />

                  <Text
                    style={[
                      styles.summaryNumber,
                      { color: "#B45309" },
                    ]}
                  >
                    {pending}
                  </Text>

                  <Text style={styles.summaryLabel}>
                    Pendientes
                  </Text>
                </View>

                <View style={styles.summaryCard}>
                  <Ionicons
                    name="sync-outline"
                    size={23}
                    color="#005A9C"
                  />

                  <Text
                    style={[
                      styles.summaryNumber,
                      { color: "#005A9C" },
                    ]}
                  >
                    {inProgress}
                  </Text>

                  <Text style={styles.summaryLabel}>
                    En proceso
                  </Text>
                </View>

                <View style={styles.summaryCard}>
                  <Ionicons
                    name="checkmark-circle-outline"
                    size={23}
                    color="#15803D"
                  />

                  <Text
                    style={[
                      styles.summaryNumber,
                      { color: "#15803D" },
                    ]}
                  >
                    {completed}
                  </Text>

                  <Text style={styles.summaryLabel}>
                    Completadas
                  </Text>
                </View>
              </View>

              {/* Filtros */}

              <View style={styles.filtersRow}>
                {filters.map(option => {
                  const selected = filter === option.value;

                  return (
                    <Pressable
                      key={option.value}
                      accessibilityRole="button"
                      accessibilityState={{ selected }}
                      onPress={() => setFilter(option.value)}
                      style={[
                        styles.filterButton,
                        selected && styles.filterSelected,
                      ]}
                    >
                      <Text
                        style={[
                          styles.filterText,
                          selected && styles.filterTextSelected,
                        ]}
                      >
                        {option.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <View style={styles.sectionHeader}>
                <Text style={styles.sectionTitle}>
                  Lista de tareas
                </Text>

                <Text style={styles.resultCount}>
                  {filteredTasks.length} {filteredTasks.length === 1 ? "registro" : "registros"}
                </Text>
              </View>
            </>
          }

          ListEmptyComponent={
            <View style={styles.emptyContainer}>
              {loading ? (
                <ActivityIndicator
                  size="large"
                  color="#005A9C"
                />
              ) : (
                <>
                  <Ionicons
                    name={
                      loadError
                        ? "alert-circle-outline"
                        : "clipboard-outline"
                    }
                    size={52}
                    color="#94A3B8"
                  />

                  <Text style={styles.emptyTitle}>
                    {loadError
                      ? "No se pudieron cargar las tareas"
                      : "No hay tareas"}
                  </Text>

                  <Text style={styles.emptyText}>
                    {loadError
                      ? "Vuelve a ingresar a esta pantalla."
                      : "No existen tareas para mostrar con este filtro."}
                  </Text>
                </>
              )}
            </View>
          }
        />

        {canManage && (
          <View style={styles.fabContainer}>
            <Pressable
              style={styles.fab}
              onPress={() => router.push("/add-task")}
            >
              <Ionicons
                name="add"
                size={24}
                color="#FFFFFF"
              />

              <Text style={styles.fabText}>
                Nueva tarea
              </Text>
            </Pressable>
          </View>
        )}
      </View>
    </GradientBackground>
  );
}

const styles = StyleSheet.create({
    correctiveCategory: {
    fontSize: 12,
    fontWeight: "600",
    color: "#B45309",
    marginTop: 4,
  },

  failureCard: {
    backgroundColor: "#FFF7ED",
    borderRadius: 12,
    padding: 13,
    gap: 6,
    marginBottom: 14,
  },

  failureTitle: {
    fontSize: 14,
    fontWeight: "700",
    color: "#B45309",
    flexShrink: 1,
  },

  failureText: {
    fontSize: 14,
    lineHeight: 21,
    color: "#475569",
  },
  completedMaintenanceBlock: { gap: 10, marginBottom: 14 },
  completedMaintenanceSummary: { backgroundColor: "#F0FDF4", borderRadius: 12, padding: 12, gap: 5 },
  completedMaintenanceTitle: { color: "#15803D", fontSize: 14, fontWeight: "700", flexShrink: 1 },
  viewMaintenance: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, backgroundColor: "#005A9C", borderRadius: 12, padding: 14 },
  registerMaintenance: {
    flexDirection: "row", alignItems: "center", justifyContent: "center",
    gap: 8, backgroundColor: "#15803D", borderRadius: 12, padding: 14,
  },
  registerMaintenanceText: {
    flexShrink: 1, color: "#FFFFFF", fontSize: 14, fontWeight: "600", textAlign: "center",
  },
  managementSelect: {
    flexDirection: "row", alignItems: "center", gap: 10,
    borderWidth: 1, borderColor: "#E2E8F0", borderRadius: 12,
    padding: 12, backgroundColor: "#F8FAFC",
  },
  managementValue: { flex: 1, fontSize: 14, color: "#1E293B", fontWeight: "500" },
  observationInput: {
    borderWidth: 1, borderColor: "#E2E8F0", borderRadius: 12,
    padding: 12, minHeight: 90, textAlignVertical: "top", color: "#1E293B", fontSize: 14,
  },
  saveManagement: {
    backgroundColor: "#005A9C", borderRadius: 12, padding: 14, alignItems: "center",
  },
  historyEntry: { borderLeftWidth: 2, borderLeftColor: "#CBD5E1", paddingLeft: 12, paddingVertical: 6, gap: 5 },
  container: {
    flex: 1,
  },

  listContent: {
    paddingHorizontal: 20,
    paddingBottom: 24,
    flexGrow: 1,
  },

  title: {
    fontSize: 30,
    fontWeight: "700",
    color: "#1E293B",
  },

  subtitle: {
    fontSize: 15,
    color: "#64748B",
    marginTop: 5,
    marginBottom: 22,
  },

  summaryRow: {
    flexDirection: "row",
    gap: 10,
    marginBottom: 22,
  },

  summaryCard: {
    flex: 1,
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 15,
    paddingHorizontal: 4,
    elevation: 2,
  },

  summaryNumber: {
    fontSize: 27,
    fontWeight: "700",
    marginTop: 6,
  },

  summaryLabel: {
    fontSize: 11,
    fontWeight: "500",
    color: "#64748B",
    marginTop: 3,
    textAlign: "center",
  },

  filtersRow: {
    flexDirection: "row",
    gap: 8,
    marginBottom: 24,
  },

  filterButton: {
    flex: 1,
    backgroundColor: "#FFFFFF",
    borderRadius: 24,
    paddingVertical: 11,
    paddingHorizontal: 4,
    alignItems: "center",
  },

  filterSelected: {
    backgroundColor: "#005A9C",
  },

  filterText: {
    fontSize: 13,
    fontWeight: "600",
    color: "#64748B",
  },

  filterTextSelected: {
    color: "#FFFFFF",
  },

  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 14,
  },

  sectionTitle: {
    fontSize: 19,
    fontWeight: "700",
    color: "#1E293B",
  },

  resultCount: {
    fontSize: 13,
    color: "#64748B",
  },

  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: 20,
    padding: 17,
    marginBottom: 16,
    elevation: 2,
    shadowColor: "#0F172A",
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.06,
    shadowRadius: 8,
  },

  cardHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },

  taskIcon: {
    width: 48,
    height: 48,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },

  cardHeading: {
    flex: 1,
  },

  taskTitle: {
    fontSize: 17,
    fontWeight: "700",
    color: "#1E293B",
  },

  vehicleSubtitle: {
    fontSize: 13,
    color: "#64748B",
    marginTop: 4,
  },

  badgesRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginTop: 16,
  },

  badge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    borderRadius: 20,
    paddingVertical: 6,
    paddingHorizontal: 10,
  },

  badgeText: {
    fontSize: 12,
    fontWeight: "600",
  },

  divider: {
    height: 1,
    backgroundColor: "#E5E7EB",
    marginVertical: 15,
  },

  metricsRow: {
    flexDirection: "row",
    gap: 12,
  },

  metric: {
    flex: 1,
  },

  metricLabel: {
    fontSize: 12,
    color: "#64748B",
    marginBottom: 6,
  },

  metricValue: {
    fontSize: 19,
    fontWeight: "700",
    color: "#1E293B",
  },

  maintenanceAlert: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderRadius: 10,
    padding: 11,
    marginTop: 15,
  },

  maintenanceText: {
    flex: 1,
    fontSize: 13,
    fontWeight: "600",
  },

  footerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    marginTop: 17,
  },

  responsible: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
  },

  origin: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },

  originText: {
    fontSize: 12,
    color: "#64748B",
  },

  infoRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginBottom: 5,
  },

  infoText: {
    flexShrink: 1,
    fontSize: 13,
    color: "#64748B",
  },

  details: {
    gap: 10,
    paddingBottom: 14,
  },

  detailsTitle: {
    fontSize: 15,
    fontWeight: "700",
    color: "#1E293B",
  },

  detailsText: {
    fontSize: 14,
    lineHeight: 22,
    color: "#475569",
  },

  automaticNote: {
    fontSize: 12,
    color: "#64748B",
    fontStyle: "italic",
  },

  detailsButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
    minHeight: 32,
  },

  detailsButtonText: {
    fontSize: 14,
    fontWeight: "600",
    color: "#005A9C",
  },

  emptyContainer: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 40,
    paddingHorizontal: 15,
  },

  emptyTitle: {
    fontSize: 17,
    fontWeight: "700",
    color: "#1E293B",
    marginTop: 15,
    textAlign: "center",
  },

  emptyText: {
    fontSize: 14,
    color: "#64748B",
    textAlign: "center",
    marginTop: 7,
  },

  fabContainer: {
    alignItems: "flex-end",
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 16,
  },

  fab: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: "#005A9C",
    borderRadius: 28,
    paddingHorizontal: 20,
    paddingVertical: 14,
    elevation: 4,
  },

  fabText: {
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "600",
  },
});
