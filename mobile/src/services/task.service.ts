import AsyncStorage from "@react-native-async-storage/async-storage";

import { tasks } from "../data/tasks";
import { Task, TaskPriority, TaskHistory, TaskAction } from "../types/Task";
import { Vehicle } from "../types/Vehicle";
import { loadVehicles, getVehicleById } from "./vehicle.service";
import { legacyMaintenanceInfo } from "./preventiveMaintenance.service";
import { loadMaintenances, getMaintenanceById } from "./maintenance.service";
import { maintenanceDocumentExists } from "./maintenanceDocument.service";
import { loadMembers, getMemberById } from "./member.service";
import { getCurrentUser } from "./auth.service";
import {
  loadInspections,
  getInspectionById,
} from "./inspection.service";

import {
  evaluateCorrectiveIncidents,
} from "./correctiveMaintenance.service";

import {
  generateCorrectiveTasks,
} from "./correctiveTaskGenerator";

const STORAGE_KEY = "tasks";


function requireAdministrator() {
  const user = getCurrentUser();

  if (!user?.activo || user.rol !== "administrador") {
    throw new Error(
      "Solo un administrador activo puede gestionar esta tarea."
    );
  }

  return user;
}

function createHistory(
  accion: TaskAction,
  descripcion: string,
  usuarioId?: string,
  usuarioNombre?: string,
  valorAnterior?: string,
  valorNuevo?: string
): TaskHistory {
  return {
    id: `HIST-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
    accion,
    descripcion,
    fecha: new Date().toISOString(),
    usuarioId,
    usuarioNombre: usuarioNombre ?? "Sistema",
    valorAnterior,
    valorNuevo,
  };
}
function getTaskStatusLabel(status: Task["estado"]): string {
  switch (status) {
    case "pendiente":
      return "Pendiente";

    case "en_proceso":
      return "En proceso";

    case "completada":
      return "Completada";

    default:
      return status;
  }
}

function isMaintenanceTask(task: Task) {
  return (
    task.categoria === "mantencion_preventiva" ||
    task.categoria === "mantencion_correctiva"
  );
}


async function persistTask(
  index: number,
  updatedTask: Task
): Promise<Task> {
  const previousTask = tasks[index];

  tasks[index] = updatedTask;

  try {
    await saveTasks();
    return updatedTask;
  } catch (error) {
    tasks[index] = previousTask;
    throw error;
  }
}



// Evita operaciones simultáneas sobre el almacenamiento.
let operationQueue: Promise<void> = Promise.resolve();

function runExclusive<T>(
  operation: () => Promise<T>
): Promise<T> {
  const result = operationQueue.then(operation);

  operationQueue = result.then(
    () => undefined,
    () => undefined
  );

  return result;
}

async function saveTasks() {
  await AsyncStorage.setItem(
    STORAGE_KEY,
    JSON.stringify(tasks)
  );
}

async function restoreTasks() {
  const data = await AsyncStorage.getItem(STORAGE_KEY);

  if (data !== null) {
    const saved: Task[] = JSON.parse(data);

    if (!Array.isArray(saved)) {
      throw new Error("Almacenamiento de tareas inválido.");
    }

    const restored = saved.map(task => ({
      ...task,
      origen: task.origen ?? "manual",
      categoria: task.categoria ?? "general",
      fechaCreacion: new Date(task.fechaCreacion),
      fechaLimite: new Date(task.fechaLimite),
    } as Task));

    tasks.length = 0;
    tasks.push(...restored);
  } else {
    await saveTasks();
  }
}

export async function loadTasks() {
  return runExclusive(restoreTasks);
}

export function getTasks() {
  return tasks;
}

export function getTaskById(id: string) {
  return tasks.find(task => task.id === id);
}

export function getTasksByVehicleId(vehicleId: string) {
  return tasks.filter(
    task => String(task.vehicleId) === String(vehicleId)
  );
}


export async function addTask(task: Task) {
  return runExclusive(async () => {
    requireAdministrator();

    await restoreTasks();
    await loadVehicles();
    await loadMembers();

    const user = requireAdministrator();

    const userName =
      `${user.nombre} ${user.apellido}`.trim();

    // ==========================================
    // VALIDACIONES GENERALES
    // ==========================================

    const normalizedId = task.id?.trim();

if (!normalizedId) {
  throw new Error("El ID de la tarea no es válido.");
}

if (getTaskById(normalizedId)) {
  throw new Error("Ya existe una tarea con este ID.");
}

    const titulo = task.titulo?.trim();
    const descripcion = task.descripcion?.trim();

    if (!titulo) {
      throw new Error("Debes ingresar un título.");
    }

    if (!descripcion) {
      throw new Error("Debes ingresar una descripción.");
    }

    const categoria = task.categoria ?? "general";

    if (
      categoria !== "general" &&
      categoria !== "mantencion_correctiva"
    ) {
      throw new Error(
        "La categoría no está habilitada para creación manual."
      );
    }

    if (task.origen && task.origen !== "manual") {
      throw new Error(
        "Esta función solo permite crear tareas manuales."
      );
    }

    if (task.estado !== "pendiente") {
      throw new Error(
        "Una nueva tarea debe comenzar en estado pendiente."
      );
    }

    if (
      task.prioridad !== "alta" &&
      task.prioridad !== "media" &&
      task.prioridad !== "baja"
    ) {
      throw new Error("La prioridad no es válida.");
    }

    // ==========================================
    // VALIDACIÓN DE FECHAS
    // ==========================================

    const now = new Date();

    const fechaLimite = new Date(task.fechaLimite);

    if (!Number.isFinite(fechaLimite.getTime())) {
      throw new Error("La fecha límite no es válida.");
    }

    const today = new Date(now);
    today.setHours(0, 0, 0, 0);

    const deadlineDay = new Date(fechaLimite);
    deadlineDay.setHours(0, 0, 0, 0);

    if (deadlineDay.getTime() < today.getTime()) {
      throw new Error(
        "La fecha límite no puede ser anterior a hoy."
      );
    }

    // ==========================================
    // VALIDACIÓN DEL VEHÍCULO
    // ==========================================

    const vehicle = task.vehicleId
      ? getVehicleById(task.vehicleId)
      : undefined;

    if (task.vehicleId && !vehicle) {
      throw new Error("El vehículo seleccionado no existe.");
    }

    if (
      categoria === "mantencion_correctiva" &&
      !vehicle
    ) {
      throw new Error(
        "Debes seleccionar un vehículo para la mantención correctiva."
      );
    }

    // ==========================================
    // VALIDACIÓN DEL RESPONSABLE
    // ==========================================

    const responsable = task.responsableId
      ? getMemberById(task.responsableId)
      : undefined;

    if (task.responsableId && !responsable) {
      throw new Error(
        "El responsable seleccionado no existe."
      );
    }

    // ==========================================
    // HISTORIAL DE CREACIÓN
    // ==========================================

    const historial: TaskHistory[] = [
      createHistory(
        "creacion",
        categoria === "mantencion_correctiva"
          ? `Mantención correctiva creada manualmente para el vehículo ${vehicle?.patente}.`
          : "Tarea general creada manualmente.",
        user.id,
        userName
      ),
    ];

    if (responsable) {
      historial.push(
        createHistory(
          "asignacion",
          `Tarea asignada a ${responsable.nombre}.`,
          user.id,
          userName,
          "Por asignar",
          responsable.nombre
        )
      );
    }

    // ==========================================
    // CONSTRUIR NUEVA TAREA
    // ==========================================

    const newTask: Task = {
      id: normalizedId,

      titulo,
      descripcion,

      origen: "manual",
      categoria,

      estado: "pendiente",
      prioridad: task.prioridad,

      fechaCreacion: now,
      fechaLimite,
      fechaActualizacion: now.toISOString(),

      vehicleId: vehicle?.id,
      proyectoId: vehicle?.proyectoId,

      asignadoA:
        responsable?.nombre ?? "Por asignar",

      responsableId: responsable?.id,
      responsableNombre: responsable?.nombre,
      responsableCargo: responsable?.cargo,

      fechaAsignacion: responsable
        ? now.toISOString()
        : undefined,

      asignadoPorId: responsable
        ? user.id
        : undefined,

      asignadoPorNombre: responsable
        ? userName
        : undefined,

      kilometrajeActual: vehicle?.kilometraje,

      historial,
    };

    // ==========================================
    // GUARDADO PERSISTENTE
    // ==========================================

    tasks.push(newTask);

    try {
      await saveTasks();

      return newTask;
    } catch (error) {
      tasks.pop();

      throw error;
    }
  });
}








export async function deleteTask(id: string) {
  return runExclusive(async () => {
    requireAdministrator();

    await restoreTasks();

    requireAdministrator();

    const index = tasks.findIndex(t => t.id === id);

    if (index === -1) {
      throw new Error("Tarea no encontrada.");
    }

    const removedTask = tasks[index];

if (removedTask.estado === "completada") {
  throw new Error(
    "No se pueden eliminar tareas completadas."
  );
}

    if (removedTask.origen === "automatica") {
      throw new Error(
        "No se pueden eliminar tareas automáticas."
      );
    }

    if (isMaintenanceTask(removedTask)) {
      throw new Error(
        "No se pueden eliminar tareas de mantención."
      );
    }
if (
  removedTask.origen !== "manual" ||
  removedTask.categoria !== "general" ||
  (
    removedTask.estado !== "pendiente" &&
    removedTask.estado !== "en_proceso"
  )
) {
  throw new Error(
    "Solo se pueden eliminar tareas generales manuales pendientes o en proceso."
  );
}
    tasks.splice(index, 1);

    try {
      await saveTasks();
    } catch (error) {
      tasks.splice(index, 0, removedTask);
      throw error;
    }
  });
}

// ==========================================
// TAREAS AUTOMÁTICAS DE MANTENCIÓN
// ==========================================

export async function syncVehicleMaintenanceTask(
  vehicleOrId: Vehicle | string
): Promise<Task | null> {
  const vehicleId =
    typeof vehicleOrId === "string"
      ? vehicleOrId
      : vehicleOrId.id;

  if (!vehicleId?.trim()) {
    throw new Error(
      "El identificador del vehículo no es válido."
    );
  }

  return runExclusive(async () => {
    await restoreTasks();
    await loadVehicles();

    // Utilizar siempre el vehículo actualizado
    // desde el almacenamiento.
    const vehicle = getVehicleById(vehicleId);

    if (!vehicle) {
      throw new Error(
        "El vehículo asociado a la mantención no existe."
      );
    }

    const maintenance = legacyMaintenanceInfo(vehicle);

    const target = vehicle.kilometrajeProximaMantencion;

    if (
      typeof target !== "number" ||
      !Number.isSafeInteger(target) ||
      target <= 0
    ) {
      return null;
    }

    const automaticKey =
      `mantencion-preventiva-${vehicle.id}-${target}`;

    const openTasks = tasks.filter(task =>
      task.origen === "automatica" &&
      task.categoria === "mantencion_preventiva" &&
      String(task.vehicleId) === String(vehicle.id) &&
      task.estado !== "completada"
    );

    // Solo consolidar automáticamente duplicados sin gestión ni evidencias.
    const isManaged = (task: Task) =>
      task.estado !== "pendiente" || !!task.responsableId ||
      !!task.fechaAsignacion || !!task.fechaInicio ||
      !!task.observacionesSeguimiento || !!task.observacionesCierre ||
      !!task.mantencionId || !!task.certificadoMantencion ||
      !!task.facturaMantencion || !!task.evidencias?.length ||
      (task.historial ?? []).some(event =>
        event.accion !== "creacion" && event.accion !== "actualizacion_automatica"
      );
    const managed = openTasks.filter(isManaged);
    if (managed.length > 1) {
      throw new Error("Existen varias tareas de mantención con gestión. Requieren revisión antes de consolidarlas.");
    }
    const existingTask = managed[0] ?? openTasks.find(task =>
      task.claveAutomatica === automaticKey
    ) ?? openTasks[0];
    const existingIndex = existingTask ? tasks.indexOf(existingTask) : -1;
    const duplicates = openTasks.filter(task => task !== existingTask);

    if (!existingTask) {
      const completed = tasks.find(task =>
        task.claveAutomatica === automaticKey && task.estado === "completada"
      );
      if (completed) return completed;
    }

    const requiresTask =
      maintenance.estado === "Por vencer" ||
      maintenance.estado === "Requerida" ||
      maintenance.estado === "Vencida";

    if (!requiresTask && !existingTask) {
      return null;
    }

    if (maintenance.estado === "Sin configurar") {
      return existingTask ?? null;
    }

    const priority: TaskPriority =
      maintenance.estado === "Vencida" ||
      maintenance.estado === "Requerida"
        ? "alta"
        : maintenance.estado === "Por vencer"
          ? "media"
          : "baja";

    const now = new Date();

    const description = [
      `Vehículo: ${vehicle.marca} ${vehicle.modelo}`,
      `Patente: ${vehicle.patente}`,
      `Kilometraje actual: ${vehicle.kilometraje.toLocaleString("es-CL")} km`,
      `Próxima mantención: ${target.toLocaleString("es-CL")} km`,
      maintenance.mensaje,
      "Coordinar y registrar la mantención preventiva.",
    ].join("\n");

    // Mantener el ID original y actualizar el objetivo del ciclo abierto.
if (existingTask) {
  // Evitar escrituras si la tarea ya está
  // sincronizada con el vehículo actual.
  const alreadySynchronized =
    duplicates.length === 0 &&
    existingTask.claveAutomatica === automaticKey &&
    existingTask.descripcion === description &&
    existingTask.prioridad === priority &&
    existingTask.kilometrajeActual ===
      vehicle.kilometraje &&
    existingTask.kilometrajeObjetivo === target &&
    existingTask.kilometrosRestantes ===
      Math.max(0, target - vehicle.kilometraje);

  if (alreadySynchronized) {
    return existingTask;
  }

  const history = [...(existingTask.historial ?? [])];

if (existingTask.kilometrajeObjetivo !== target) {
        history.push(createHistory(
          "actualizacion_automatica",
          "Kilometraje objetivo actualizado por cambio del plan de mantención.",
          undefined, "Sistema", String(existingTask.kilometrajeObjetivo ?? "Sin registrar"), String(target)
        ));
      }
      for (const duplicate of duplicates) {
        history.push(...(duplicate.historial ?? []));
        history.push(createHistory(
          "actualizacion_automatica",
          `Tarea automática sin gestión consolidada: ${duplicate.id}. Objetivo anterior: ${duplicate.kilometrajeObjetivo ?? "Sin registrar"} km.`
        ));
      }
      const updatedTask: Task = {
        ...existingTask,
        claveAutomatica: automaticKey,
        descripcion: description,
        prioridad: priority,
        kilometrajeActual: vehicle.kilometraje,
        kilometrajeObjetivo: target,
        kilometrosRestantes: Math.max(0, target - vehicle.kilometraje),
        fechaActualizacion: now.toISOString(),
        historial: history,
      };
      const previousTasks = [...tasks];
      // Respaldo persistente antes de retirar duplicados de la lista activa.
      if (duplicates.length) {
        const backupKey = "tasks_maintenance_duplicates_backup_v1";
        const raw = await AsyncStorage.getItem(backupKey);
        const backup = raw ? JSON.parse(raw) : [];
        if (!Array.isArray(backup)) throw new Error("Respaldo de tareas inválido.");
        await AsyncStorage.setItem(backupKey, JSON.stringify([
          ...backup, { fecha: now.toISOString(), tareaConservada: existingTask.id, duplicados: duplicates }
        ]));
      }
      tasks[existingIndex] = updatedTask;
      for (let i = tasks.length - 1; i >= 0; i--) {
        if (duplicates.includes(tasks[i])) tasks.splice(i, 1);
      }
      try {
        await saveTasks();
        return updatedTask;
      } catch (error) {
        tasks.splice(0, tasks.length, ...previousTasks);
        throw error;
      }
    }

    // Crear una nueva tarea automática.
    const newTask: Task = {
      id: tasks.some(task => task.id === `AUTO-${automaticKey}`)
        ? `AUTO-${automaticKey}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
        : `AUTO-${automaticKey}`,

      titulo: `Mantención preventiva - ${vehicle.patente}`,

      descripcion: description,

      asignadoA: "Por asignar",

      fechaCreacion: now,

      // Fecha provisional para mantener compatibilidad.
      fechaLimite: now,

      prioridad: priority,

      estado: "pendiente",

      origen: "automatica",

      categoria: "mantencion_preventiva",

      claveAutomatica: automaticKey,

      vehicleId: vehicle.id,

      proyectoId: vehicle.proyectoId,

      kilometrajeActual: vehicle.kilometraje,

      kilometrajeObjetivo: target,

      kilometrosRestantes: Math.max(
        0,
        target - vehicle.kilometraje
      ),

      fechaActualizacion: now.toISOString(),

historial: [
  createHistory(
    "creacion",
    `Tarea preventiva generada automáticamente para el vehículo ${vehicle.patente}. Kilometraje actual: ${vehicle.kilometraje.toLocaleString("es-CL")} km. Próxima mantención: ${target.toLocaleString("es-CL")} km.`,
    undefined,
    "Sistema"
  ),
],
    };

    tasks.push(newTask);

    try {
      await saveTasks();
      return newTask;
    } catch (error) {
      tasks.pop();
      throw error;
    }
  });
}

// ==========================================
// TAREAS AUTOMÁTICAS CORRECTIVAS
// ==========================================

export async function syncInspectionCorrectiveTasks(
  inspectionId: string
) {
  // Capturar la sesión antes de entrar en la cola.
  const initialUser = getCurrentUser();

  if (
    !initialUser?.activo ||
    (
      initialUser.rol !== "trabajador" &&
      initialUser.rol !== "administrador"
    )
  ) {
    throw new Error(
      "No tienes permisos para sincronizar tareas correctivas."
    );
  }

  const normalizedId = inspectionId?.trim();

  if (!normalizedId) {
    throw new Error(
      "El identificador de la inspección no es válido."
    );
  }

  return runExclusive(async () => {
    const queuedUser = getCurrentUser();

    if (
      !queuedUser?.activo ||
      queuedUser.id !== initialUser.id ||
      queuedUser.rol !== initialUser.rol
    ) {
      throw new Error(
        "La sesión cambió antes de iniciar la sincronización."
      );
    }

    // ==========================================
    // RECUPERAR DATOS PERSISTIDOS
    // ==========================================
    await restoreTasks();
    await loadInspections();
    await loadVehicles();

    // Verificar que la sesión no haya cambiado
    // durante las operaciones asíncronas.

    const user = getCurrentUser();

    if (
      !user?.activo ||
      user.id !== initialUser.id ||
      user.rol !== initialUser.rol
    ) {
      throw new Error(
        "La sesión cambió durante la sincronización."
      );
    }

    // ==========================================
    // VALIDAR INSPECCIÓN
    // ==========================================

    const inspection = getInspectionById(
      normalizedId
    );

    if (!inspection) {
      throw new Error(
        "La inspección no existe en el almacenamiento."
      );
    }

    if (inspection.origen !== "check-in") {
      throw new Error(
        "Solo se pueden sincronizar inspecciones de Check-in."
      );
    }

    if (
      user.rol === "trabajador" &&
      inspection.trabajadorId !== user.id
    ) {
      throw new Error(
        "No puedes sincronizar inspecciones de otro trabajador."
      );
    }

    // ==========================================
    // VALIDAR VEHÍCULO
    // ==========================================

    const vehicle = getVehicleById(
      inspection.vehicleId
    );

    if (!vehicle) {
      throw new Error(
        "El vehículo asociado a la inspección no existe."
      );
    }

    // ==========================================
    // EVALUAR INCIDENCIAS CORRECTIVAS
    // ==========================================

    const incidents = evaluateCorrectiveIncidents(
      inspection
    );

    // ==========================================
    // GENERAR O ACTUALIZAR TAREAS
    // ==========================================

    const result = generateCorrectiveTasks(
      tasks,
      incidents,
      vehicle
    );

    const summary = {
      inspectionId: inspection.id,
      vehicleId: vehicle.id,

      incidencias: incidents.length,

      creadas: result.created.length,
      actualizadas: result.updated.length,
      omitidas: result.skipped,

      taskIds: Array.from(
        new Set([
          ...result.created.map(task => task.id),
          ...result.updated.map(task => task.id),
        ])
      ),
    };

    // Si no existen cambios, evitar escrituras
    // innecesarias en el almacenamiento.

    if (
      result.created.length === 0 &&
      result.updated.length === 0
    ) {
      return summary;
    }

    // ==========================================
    // PERSISTENCIA Y REVERSIÓN ANTE ERRORES
    // ==========================================

    const previousTasks = [...tasks];

    tasks.splice(
      0,
      tasks.length,
      ...result.tasks
    );

    try {
      await saveTasks();

      return summary;
    } catch (error) {
      tasks.splice(
        0,
        tasks.length,
        ...previousTasks
      );

      throw error;
    }
  });
}

export async function syncAllMaintenanceTasks(
  vehicles: Vehicle[]
) {
  const results: Task[] = [];

  for (const vehicle of vehicles) {
    const task = await syncVehicleMaintenanceTask(vehicle);

    if (task) {
      results.push(task);
    }
  }

  return results;
}

// ==========================================
// GESTIÓN DE RESPONSABLES Y SEGUIMIENTO
// ==========================================

export async function assignTask(
  taskId: string,
  memberId: string
): Promise<Task> {
  return runExclusive(async () => {
    requireAdministrator();

    await restoreTasks();
    await loadMembers();

    const user = requireAdministrator();

    const index = tasks.findIndex(
      task => task.id === taskId
    );

    if (index === -1) {
      throw new Error("Tarea no encontrada.");
    }

    const task = tasks[index];

    if (task.estado === "completada") {
      throw new Error(
        "No se puede reasignar una tarea completada."
      );
    }

    const member = getMemberById(memberId);

    if (!member) {
      throw new Error("Responsable no encontrado.");
    }

    if (task.responsableId === member.id) {
      return task;
    }

    const now = new Date().toISOString();

    const userName =
      `${user.nombre} ${user.apellido}`.trim();

    const previousName =
      task.responsableNombre ||
      task.asignadoA ||
      "Por asignar";

    const action: TaskAction =
      task.responsableId
        ? "reasignacion"
        : "asignacion";

    const history = createHistory(
      action,
      `Responsable asignado: ${member.nombre}.`,
      user.id,
      userName,
      previousName,
      member.nombre
    );

    const updatedTask: Task = {
      ...task,

      asignadoA: member.nombre,

      responsableId: member.id,
      responsableNombre: member.nombre,
      responsableCargo: member.cargo,

      fechaAsignacion: now,
      asignadoPorId: user.id,
      asignadoPorNombre: userName,

      fechaActualizacion: now,

      historial: [
        ...(task.historial ?? []),
        history,
      ],
    };

    return persistTask(index, updatedTask);
  });
}

// ==========================================
// CAMBIO DE ESTADO
// ==========================================

export async function changeTaskStatus(
  taskId: string,
  newStatus: Task["estado"]
): Promise<Task> {
  return runExclusive(async () => {
    requireAdministrator();

    await restoreTasks();

    const user = requireAdministrator();

    const index = tasks.findIndex(
      task => task.id === taskId
    );

    if (index === -1) {
      throw new Error("Tarea no encontrada.");
    }

    const task = tasks[index];

    if (task.estado === newStatus) {
      return task;
    }

    if (task.estado === "completada") {
      throw new Error(
        "Una tarea completada no puede modificarse."
      );
    }

    if (
      newStatus !== "pendiente" &&
      newStatus !== "en_proceso" &&
      newStatus !== "completada"
    ) {
      throw new Error("Estado de tarea inválido.");
    }

    if (
      newStatus === "en_proceso" &&
      !task.responsableId
    ) {
      throw new Error(
        "Debes asignar un responsable antes de iniciar la tarea."
      );
    }

    if (
      newStatus === "completada" &&
      isMaintenanceTask(task)
    ) {
      throw new Error(
        "Debes registrar la mantención realizada antes de completar esta tarea."
      );
    }

    if (
      newStatus === "completada" &&
      task.estado !== "en_proceso"
    ) {
      throw new Error(
        "La tarea debe estar en proceso antes de completarse."
      );
    }

    const now = new Date().toISOString();

    const userName =
      `${user.nombre} ${user.apellido}`.trim();

    const history = createHistory(
      "cambio_estado",
      `Estado actualizado de ${getTaskStatusLabel(task.estado)} a ${getTaskStatusLabel(newStatus)}.`,
      user.id,
      userName,
      task.estado,
      newStatus
    );

    const updatedTask: Task = {
      ...task,

      estado: newStatus,

      fechaActualizacion: now,

      fechaInicio:
        newStatus === "en_proceso"
          ? task.fechaInicio ?? now
          : task.fechaInicio,

      fechaCompletada:
        newStatus === "completada"
          ? now
          : task.fechaCompletada,

      completadoPorId:
        newStatus === "completada"
          ? user.id
          : task.completadoPorId,

      completadoPorNombre:
        newStatus === "completada"
          ? userName
          : task.completadoPorNombre,

      historial: [
        ...(task.historial ?? []),
        history,
      ],
    };

    return persistTask(index, updatedTask);
  });
}

// ==========================================
// OBSERVACIONES DE SEGUIMIENTO
// ==========================================

export async function addTaskObservation(
  taskId: string,
  observation: string
): Promise<Task> {
  return runExclusive(async () => {
    requireAdministrator();

    await restoreTasks();

    const user = requireAdministrator();

    const index = tasks.findIndex(
      task => task.id === taskId
    );

    if (index === -1) {
      throw new Error("Tarea no encontrada.");
    }

    const task = tasks[index];

    if (task.estado === "completada") {
      throw new Error(
        "No se puede modificar una tarea completada."
      );
    }

    const text = observation.trim();

    if (!text) {
      throw new Error(
        "Debes ingresar una observación."
      );
    }

    const now = new Date().toISOString();

    const userName =
      `${user.nombre} ${user.apellido}`.trim();

    const history = createHistory(
      "observacion",
      text,
      user.id,
      userName
    );

    const updatedTask: Task = {
      ...task,

      observacionesSeguimiento: text,

      fechaActualizacion: now,

      historial: [
        ...(task.historial ?? []),
        history,
      ],
    };

    return persistTask(index, updatedTask);
  });
}


// Cierre de una tarea mediante una mantención persistida.
export async function completeMaintenanceTask(
  taskId: string,
  maintenanceId: string
): Promise<Task> {
  return runExclusive(async () => {
    requireAdministrator();
    await restoreTasks();
    await loadMaintenances();
    await loadVehicles();
    const user = requireAdministrator();

    const index = tasks.findIndex(task => task.id === taskId);
    if (index === -1) throw new Error("Tarea no encontrada.");
    const task = tasks[index];
    if (!isMaintenanceTask(task)) {
      throw new Error("La tarea no corresponde a una mantención.");
    }

    const maintenance = getMaintenanceById(maintenanceId);
    if (!maintenance || maintenance.taskId !== task.id ||
        !task.vehicleId || maintenance.vehicleId !== task.vehicleId) {
      throw new Error("No existe una mantención registrada para esta tarea y vehículo.");
    }
    const expectedType = task.categoria === "mantencion_preventiva"
      ? "preventiva" : "correctiva";
    if (maintenance.tipo !== expectedType) {
  throw new Error("El tipo de mantención no coincide con la tarea.");
}

if (maintenance.inspectionId !== task.inspectionId) {
  throw new Error(
    "La inspección asociada a la mantención no coincide con la tarea."
  );
}
    if (task.estado === "completada") {
      if (task.mantencionId === maintenanceId) return task;
      throw new Error("La tarea ya fue completada con otro registro.");
    }
    if (task.estado !== "en_proceso" || !task.responsableId) {
      throw new Error("La tarea debe estar en proceso y tener un responsable.");
    }
    if (maintenance.responsableId !== task.responsableId) {
      throw new Error("El responsable de la tarea cambió durante el registro.");
    }
    if (maintenance.documentos.some(doc => !maintenanceDocumentExists(doc))) {
      throw new Error("Faltan documentos de la mantención en el almacenamiento local.");
    }
    const vehicle = getVehicleById(task.vehicleId);
    if (!vehicle) throw new Error("Vehículo no encontrado.");
    // Comprobar que el kilometraje de la reparación
// ya esté reflejado en el vehículo.
if (
  maintenance.tipo === "correctiva" &&
  (
    !Number.isSafeInteger(vehicle.kilometraje) ||
    vehicle.kilometraje < maintenance.kilometrajeMantencion
  )
) {
  throw new Error(
    "El kilometraje del vehículo todavía no se ha actualizado."
  );
}
    if (maintenance.tipo === "preventiva" && (
      vehicle.ultimaMantencionId !== maintenance.id ||
      vehicle.kilometrajeUltimaMantencion !== maintenance.kilometrajeMantencion ||
      vehicle.kilometrajeProximaMantencion !== maintenance.kilometrajeProximaMantencion
    )) {
      throw new Error("El ciclo de mantención del vehículo todavía no se ha actualizado.");
    }

    const now = new Date().toISOString();
    const userName = `${user.nombre} ${user.apellido}`.trim();
    const history = createHistory(
      "cierre",
      `Mantención registrada: ${maintenance.id}. Taller: ${maintenance.taller}. Kilometraje: ${maintenance.kilometrajeMantencion.toLocaleString("es-CL")} km.`,
      user.id, userName, task.estado, "completada"
    );
    return persistTask(index, {
      ...task,
      estado: "completada",
      mantencionId: maintenance.id,
      fechaCompletada: now,
      fechaActualizacion: now,
      completadoPorId: user.id,
      completadoPorNombre: userName,
      observacionesCierre: maintenance.observaciones,
      historial: [...(task.historial ?? []), history],
    });
  });
}
