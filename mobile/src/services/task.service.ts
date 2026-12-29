import AsyncStorage from "@react-native-async-storage/async-storage";

import { tasks } from "../data/tasks";
import { Task, TaskPriority, TaskHistory, TaskAction } from "../types/Task";
import { Vehicle } from "../types/Vehicle";
import { loadVehicles, getVehicleById, loadPreventiveVehicle } from "./vehicle.service";
import { getPreventiveNotice, uniquePreventiveIndex } from "./preventiveMaintenance.service";
import { assertPendingRecord, loadMaintenances, getMaintenanceById } from "./maintenance.service";
import type { Maintenance } from "../types/Maintenance";
import { validateDocuments } from "./maintenanceDocument.service";
import { loadMembers, getMemberById } from "./member.service";
import { captureSessionCheck, getCurrentUser } from "./auth.service";
import { assertCurrentWorkflow, readPendingInspectionWorkflow } from "./inspectionWorkflowStorage.service";
import { validateInspectionWorkflowInput, workflowTime } from "./inspectionWorkflowValidation.service";
import type { PendingInspectionWorkflow } from "../types/InspectionWorkflow";
import {
  loadInspections,
  getInspectionById,
  verifyPreventiveCheckIn,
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

async function restoreTasks(initialize = true) {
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
    return saved;
  } else {
    if (initialize) await saveTasks();
    else if (tasks.length) throw new Error("No se pudieron confirmar las tareas almacenadas.");
    return [...tasks];
  }
}

export async function loadTasks(initialize = true) {
  await runExclusive(() => restoreTasks(initialize));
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

type PreventiveStatus = Readonly<Pick<Task, "estado">>;

function preventiveStatus(task: Task): PreventiveStatus {
  const { estado } = task;
  if (estado !== "pendiente" && estado !== "en_proceso" && estado !== "completada") {
    throw new Error("Estado de tarea preventiva inválido.");
  }
  return Object.freeze({ estado });
}

function administrativeCopy(task: Task): Task {
  // El almacenamiento es JSON. Restaurar las dos fechas del contrato de Task.
  const copy: Task = JSON.parse(JSON.stringify(task));
  copy.fechaCreacion = new Date(task.fechaCreacion.getTime());
  copy.fechaLimite = new Date(task.fechaLimite.getTime());
  return copy;
}

// Un vínculo confirmado puede pertenecer a un objetivo anterior. Comprobar la
// tarea original sin recalcular el ciclo ni devolver datos de gestión.
export async function verifyPendingPreventiveLink(workflow: PendingInspectionWorkflow) {
  if (workflow.tareaPreventivaId === undefined) return;
  const verify = captureSessionCheck();
  const snapshot: PendingInspectionWorkflow = JSON.parse(JSON.stringify(workflow));
  const { tareaPreventivaId: id, etapa, inspection } = snapshot;
  if (!id || (etapa !== "preventiva_sincronizada" && etapa !== "correctiva_sincronizada")) {
    throw new Error("El vínculo preventivo no corresponde a la etapa pendiente.");
  }
  await assertCurrentWorkflow(snapshot);
  verify();
  await runExclusive(async () => {
    verify();
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    verify();
    const records = raw === null ? [] : JSON.parse(raw);
    const index = Array.isArray(records) ? uniquePreventiveIndex(records, id) : -1;
    const task: Task | undefined = index < 0 ? undefined : records[index];
    if (!task || task.origen !== "automatica" || task.categoria !== "mantencion_preventiva" ||
        task.vehicleId !== inspection.vehicleId || !Number.isSafeInteger(task.kilometrajeObjetivo) ||
        (task.kilometrajeObjetivo ?? 0) <= 0 ||
        (task.claveAutomatica !== undefined &&
          task.claveAutomatica !== `mantencion-preventiva-${inspection.vehicleId}-${task.kilometrajeObjetivo}`)) {
      throw new Error("No se pudo confirmar el vínculo preventivo de la inspección.");
    }
  });
  verify();
  await assertCurrentWorkflow(snapshot);
  verify();
}

export function syncVehicleMaintenanceTask(vehicle: Vehicle | string): Promise<Task | null>;
export function syncVehicleMaintenanceTask(vehicle: Vehicle | string, inspectionId: string): Promise<PreventiveStatus | null>;
export function syncVehicleMaintenanceTask(vehicle: Vehicle | string, inspectionId?: string) {
  if (inspectionId !== undefined) {
    return synchronizePreventive(vehicle, inspectionId, preventiveStatus);
  }
  // La ruta sin inspección exige administración dentro del sincronizador.
  return synchronizePreventive(vehicle, undefined, administrativeCopy);
}

// Solo el marcador pendiente necesita enlazar la tarea. El check-in visible
// no puede pedir el identificador mediante una opción del consumidor.
export async function syncPendingPreventiveTask(
  vehicleId: string, inspectionId: string, expected?: PendingInspectionWorkflow
) {
  const verify = captureSessionCheck();
  verify();
  const baseline = JSON.stringify(expected);
  const pending = await readPendingInspectionWorkflow();
  verify();
  const user = getCurrentUser();
  if (!pending || pending.etapa !== "kilometraje_procesado" ||
      (baseline !== undefined && JSON.stringify(pending) !== baseline) ||
      pending.intentos < 1 || pending.ultimoError !== undefined ||
      pending.tareaPreventivaId !== undefined || pending.resumenCorrectivo !== undefined ||
      !["actualizado", "ya_registrado", "historico_conservado"].includes(pending.resultadoKilometraje ?? "") ||
      pending.inspection.id !== inspectionId || pending.inspection.vehicleId !== vehicleId ||
      (user?.rol !== "administrador" && pending.iniciadoPorId !== user?.id)) {
    throw new Error("Sin autorización para vincular la tarea preventiva.");
  }
  validateInspectionWorkflowInput(pending.inspection, pending);
  const result = await synchronizePreventive(vehicleId, inspectionId, task => {
    if (typeof task.id !== "string" || !task.id.trim()) {
      throw new Error("Identificador de tarea preventiva inválido.");
    }
    return Object.freeze({ ...preventiveStatus(task), id: task.id });
  }, pending);
  verify();
  return result;
}

async function synchronizePreventive<T>(
  vehicleOrId: Vehicle | string, inspectionId: string | undefined, project: (task: Task) => T,
  pending?: PendingInspectionWorkflow
): Promise<T | null> {
  const vehicleId =
    typeof vehicleOrId === "string"
      ? vehicleOrId
      : vehicleOrId?.id;

  if (typeof vehicleId !== "string" || !vehicleId || vehicleId.trim() !== vehicleId) {
    throw new Error(
      "El identificador del vehículo no es válido."
    );
  }

  const verify = captureSessionCheck();
  verify();
  const user = getCurrentUser();
  if (!user || (user.rol !== "administrador" && user.rol !== "trabajador")) {
    throw new Error("Sin permiso para sincronizar mantenciones preventivas.");
  }

  const result = await runExclusive(async () => {
    verify();
    if (pending) {
      await assertCurrentWorkflow(pending);
      verify();
    }
    if (inspectionId !== undefined) {
      await verifyPreventiveCheckIn(inspectionId, vehicleId, pending?.inspection);
      verify();
    } else if (user.rol === "trabajador") {
      throw new Error("Se requiere una inspección propia.");
    }
    // Leer sin inicializar tareas antes de verificar la referencia vehicular.
    const originals = await restoreTasks(false);
    verify();
    let confirmedTasks = JSON.stringify(originals);
    const vehicle = await loadPreventiveVehicle(vehicleId);
    verify();

    // Desde la cola de tareas se consulta cada servicio por separado.
    // Ninguna consulta espera a su vez la cola de tareas.
    async function revalidate() {
      verify();
      if (inspectionId !== undefined) {
        await verifyPreventiveCheckIn(inspectionId, vehicleId, pending?.inspection);
        verify();
      }
      const current = await loadPreventiveVehicle(vehicleId);
      verify();
      if (JSON.stringify(current) !== JSON.stringify(vehicle)) {
        throw new Error("La referencia o programación vehicular cambió durante la sincronización.");
      }
      const stored = await AsyncStorage.getItem(STORAGE_KEY);
      verify();
      if (JSON.stringify(JSON.parse(stored ?? "[]")) !== confirmedTasks) {
        throw new Error("Las tareas cambiaron durante la sincronización preventiva.");
      }
      if (pending) {
        await assertCurrentWorkflow(pending);
        verify();
      }
    }

    async function savePreventive(records: Task[]) {
      const next = JSON.stringify(records);
      await revalidate();
      verify();
      await AsyncStorage.setItem(STORAGE_KEY, next);
      confirmedTasks = next;
    }

    const task = await applyPreventiveTask(vehicle, originals, savePreventive);
    verify();
    if (pending) {
      await revalidate();
      verify();
    }
    return task === null ? null : project(task);
  });
  verify();
  return result;
}

async function applyPreventiveTask(
  vehicle: Awaited<ReturnType<typeof loadPreventiveVehicle>>, originals: Task[],
  savePreventive: (records: Task[]) => Promise<void>
): Promise<Task | null> {
  const maintenance = getPreventiveNotice(vehicle);
  const target = maintenance.kilometrajeProgramado;
  if (target === null || maintenance.kilometrajeActual === null ||
      maintenance.estado === "Al dia" || maintenance.estado === "Sin configurar") return null;

  const automaticKey = `mantencion-preventiva-${vehicle.id}-${target}`;
  // Cada objetivo conserva su propia historia. Nunca reasignar ni fusionar ciclos.
  const candidates = tasks.filter(task => task.origen === "automatica" &&
    task.categoria === "mantencion_preventiva" && task.vehicleId === vehicle.id);
  const matches = candidates.filter(task => task.kilometrajeObjetivo === target ||
    task.claveAutomatica === automaticKey);
  const open = matches.filter(task => task.estado !== "completada");
  const conflictingKey = tasks.some(task => task.claveAutomatica === automaticKey &&
    (!matches.includes(task) || task.kilometrajeObjetivo !== target));
  if (conflictingKey || open.length > 1 || candidates.some(task => task.estado !== "completada" &&
      (!Number.isSafeInteger(task.kilometrajeObjetivo) || (task.kilometrajeObjetivo ?? 0) <= 0 ||
       (task.claveAutomatica && task.claveAutomatica !==
         `mantencion-preventiva-${vehicle.id}-${task.kilometrajeObjetivo}`)))) {
    throw new Error("Hay tareas preventivas ambiguas. Se requiere revisión administrativa.");
  }
  const existing = open[0];
  if (existing && uniquePreventiveIndex(tasks, existing.id) < 0) {
    throw new Error("Referencia de tarea preventiva ambigua.");
  }
  if (!existing && matches.length) return null;
  if (existing && (existing.criterioPreventivo !== "km_600" || existing.estado !== "pendiente" ||
      existing.responsableId || existing.responsableNombre || existing.responsableCargo ||
      existing.asignadoPorId || existing.asignadoPorNombre || existing.fechaCompletada ||
      existing.asignadoA !== "Por asignar" || existing.fechaAsignacion ||
      existing.fechaInicio || existing.observacionesSeguimiento || existing.observacionesCierre ||
      existing.mantencionId || existing.certificadoMantencion || existing.facturaMantencion ||
      existing.evidencias?.length || existing.historial?.some(event =>
        event.accion !== "creacion" && event.accion !== "actualizacion_automatica"))) {
    return existing;
  }
  const priority: TaskPriority = maintenance.estado === "Por vencer" ? "media" : "alta";
  const now = new Date();

  const description = [
    `Vehículo: ${vehicle.marca} ${vehicle.modelo}`,
    `Patente: ${vehicle.patente}`,
    `Kilometraje actual: ${vehicle.kilometraje.toLocaleString("es-CL")} km`,
    `Próxima mantención: ${target.toLocaleString("es-CL")} km`,
    maintenance.mensaje,
    "Coordinar y registrar la mantención preventiva.",
  ].join("\n");

  if (existing) {
    if (existing.descripcion === description && existing.prioridad === priority &&
        existing.kilometrajeActual === vehicle.kilometraje &&
        existing.kilometrosRestantes === maintenance.kilometrosRestantes) return existing;
    const index = tasks.indexOf(existing);
    const changes = {
      descripcion: description, prioridad: priority, kilometrajeActual: vehicle.kilometraje,
      kilometrosRestantes: maintenance.kilometrosRestantes ?? undefined,
      fechaActualizacion: now.toISOString(),
      historial: [...(existing.historial ?? []), createHistory("actualizacion_automatica",
        maintenance.mensaje, undefined, "Sistema", String(existing.kilometrajeActual), String(vehicle.kilometraje))],
    };
    // Conservar la representación persistida de fechas y campos históricos ajenos.
    originals[index] = { ...originals[index], ...changes };
    await savePreventive(originals);
    tasks[index] = { ...existing, ...changes };
    return tasks[index];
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
    criterioPreventivo: "km_600",

    vehicleId: vehicle.id,

    proyectoId: vehicle.proyectoId,

    kilometrajeActual: vehicle.kilometraje,

    kilometrajeObjetivo: target,

    kilometrosRestantes: maintenance.kilometrosRestantes ?? undefined,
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

  await savePreventive([...originals, newTask]);
  tasks.push(newTask);
  return newTask;
}

// ==========================================
// TAREAS AUTOMÁTICAS CORRECTIVAS
// ==========================================

export async function syncInspectionCorrectiveTasks(
  inspectionId: string, expected?: PendingInspectionWorkflow
) {
  // Capturar la sesión antes de entrar en la cola.
  const verify = captureSessionCheck();
  const pending: PendingInspectionWorkflow | undefined = expected && JSON.parse(JSON.stringify(expected));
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
    verify();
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
    verify();
    await loadInspections();
    verify();
    await loadVehicles();
    verify();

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

    if (pending || inspection.vinculoChecklist) {
      if (normalizedId !== inspectionId || (pending && pending.inspection.id !== inspectionId)) {
        throw new Error("Referencia correctiva incompatible.");
      }
      await verifyPreventiveCheckIn(inspectionId, inspection.vehicleId, inspection);
      verify();
      await loadPreventiveVehicle(inspection.vehicleId);
      verify();
      if (pending) {
        await verifyPreventiveCheckIn(inspectionId, inspection.vehicleId, pending.inspection);
        verify();
        await assertCurrentWorkflow(pending);
        verify();
      }
    }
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
      vehicle,
      new Date(workflowTime(pending))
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
    } catch (error) {
      tasks.splice(
        0,
        tasks.length,
        ...previousTasks
      );

      throw error;
    }
    verify();
    return summary;
  });
}

export async function syncAllMaintenanceTasks(
  vehicles: Vehicle[]
) {
  const results: Task[] = [];
  const verify = captureSessionCheck();
  requireAdministrator();
  for (const id of new Set(vehicles.map(vehicle => vehicle.id))) {
    verify();
    const task = await syncVehicleMaintenanceTask(id);
    verify();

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
  expected: Maintenance, checkPending: () => Promise<void>
): Promise<void> {
  const verify = captureSessionCheck();
  const taskId = expected.taskId!;
  const maintenanceId = expected.id;
  await runExclusive(async () => {
    verify();
    requireAdministrator();
    const records = await restoreTasks(false);
    verify();
    await loadMaintenances();
    verify();
    const user = requireAdministrator();

    const index = uniquePreventiveIndex(tasks, taskId);
    if (index < 0) throw new Error("Tarea no encontrada o ambigua.");
    const task = tasks[index];
    if (!isMaintenanceTask(task)) {
      throw new Error("La tarea no corresponde a una mantención.");
    }

    const maintenance = getMaintenanceById(maintenanceId);
    if (!maintenance || JSON.stringify(maintenance) !== JSON.stringify(expected) || maintenance.taskId !== task.id ||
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
      if (task.mantencionId === maintenanceId) return;
      throw new Error("La tarea ya fue completada con otro registro.");
    }
    if (task.estado !== "en_proceso" || !task.responsableId) {
      throw new Error("La tarea debe estar en proceso y tener un responsable.");
    }
    if (maintenance.responsableId !== task.responsableId) {
      throw new Error("El responsable de la tarea cambió durante el registro.");
    }
    if (task.mantencionId || (maintenance.tipo === "preventiva" &&
        ((task.origen === "automatica" || task.kilometrajeObjetivo !== undefined) &&
          task.kilometrajeObjetivo !== maintenance.kilometrajeProximaMantencionAnterior))) {
      throw new Error("La tarea ya está vinculada o corresponde a otro ciclo.");
    }
    await assertPendingRecord(maintenance);
    verify();
    const current = await AsyncStorage.getItem(STORAGE_KEY);
    verify();
    if (!current || JSON.stringify(JSON.parse(current)) !== JSON.stringify(records)) {
      throw new Error("Las tareas cambiaron durante el cierre.");
    }
    await checkPending();
    verify();
    validateDocuments(maintenance);
    const now = new Date().toISOString();
    const userName = `${user.nombre} ${user.apellido}`.trim();
    const history = createHistory(
      "cierre",
      `Mantención registrada: ${maintenance.id}. Taller: ${maintenance.taller}. Kilometraje: ${maintenance.kilometrajeMantencion.toLocaleString("es-CL")} km.`,
      user.id, userName, task.estado, "completada"
    );
    const closed: Task = {
      ...task,
      estado: "completada",
      mantencionId: maintenance.id,
      fechaCompletada: now,
      fechaActualizacion: now,
      completadoPorId: user.id,
      completadoPorNombre: userName,
      observacionesCierre: maintenance.observaciones,
      historial: [...(task.historial ?? []), history],
    };
    records[index] = closed;
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(records));
    tasks[index] = closed;
    verify();
  });
  verify();
}
