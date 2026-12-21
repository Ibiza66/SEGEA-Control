import type {
  Task,
  TaskPriority,
  TaskCorrectiveDetection,
} from "../types/Task";

import type { Vehicle } from "../types/Vehicle";

import type {
  CorrectiveIncident,
} from "./correctiveMaintenance.service";

export interface CorrectiveTaskGenerationResult {
  tasks: Task[];
  created: Task[];
  updated: Task[];
  skipped: number;
}

const priorityRank: Record<TaskPriority, number> = {
  baja: 1,
  media: 2,
  alta: 3,
};

function getHighestPriority(
  current: TaskPriority,
  incoming: TaskPriority
): TaskPriority {
  return priorityRank[incoming] > priorityRank[current]
    ? incoming
    : current;
}

function createDetection(
  incident: CorrectiveIncident
): TaskCorrectiveDetection {
  return {
    inspectionId: incident.inspectionId,
    itemId: incident.itemId,
    itemNombre: incident.itemNombre,
    descripcion: incident.descripcion,
    fechaDeteccion: incident.fechaDeteccion,
    trabajadorId: incident.trabajadorId,
    trabajadorNombre: incident.trabajadorNombre,
    proyectoId: incident.proyectoId,
    kilometrajeActual: incident.kilometrajeActual,
    prioridad: incident.prioridad,
    evidencias: [...incident.evidencias],
    versionReglas: incident.versionReglas,
  };
}

export function generateCorrectiveTasks(
  currentTasks: readonly Task[],
  incidents: readonly CorrectiveIncident[],
  vehicle: Vehicle,
  now: Date = new Date()
): CorrectiveTaskGenerationResult {
  const nextTasks = [...currentTasks];

  const created: Task[] = [];
  const updated: Task[] = [];

  let skipped = 0;

  const nowISO = now.toISOString();

  for (const incident of incidents) {
    // ==========================================
    // VALIDAR INCIDENCIA
    // ==========================================

    if (incident.vehicleId !== vehicle.id) {
      throw new Error(
        "La incidencia no corresponde al vehículo."
      );
    }

    if (
      !incident.inspectionId?.trim() ||
      !incident.itemId?.trim() ||
      !incident.descripcion?.trim()
    ) {
      throw new Error(
        "La incidencia correctiva está incompleta."
      );
    }

    const detectedAt = Date.parse(
      incident.fechaDeteccion
    );

    if (
      !Number.isFinite(detectedAt) ||
      detectedAt > now.getTime()
    ) {
      throw new Error(
        "La fecha de detección no es válida."
      );
    }

    // ==========================================
    // IDENTIFICAR TAREAS RELACIONADAS
    // ==========================================

    const relatedTasks = nextTasks.filter(
      task =>
        task.origen === "automatica" &&
        task.categoria === "mantencion_correctiva" &&
        task.vehicleId === vehicle.id &&
        task.checklistItemId === incident.itemId
    );

    // ==========================================
    // EVITAR PROCESAR DOS VECES UNA DETECCIÓN
    // ==========================================

    const alreadyProcessed = relatedTasks.some(
      task =>
        task.inspectionId === incident.inspectionId ||
        (task.deteccionesCorrectivas ?? []).some(
          detection =>
            detection.inspectionId ===
              incident.inspectionId &&
            detection.itemId === incident.itemId
        )
    );

    if (alreadyProcessed) {
      skipped++;
      continue;
    }

    // ==========================================
    // VALIDAR DETECCIONES HISTÓRICAS
    // ==========================================

    const completedTasks = relatedTasks.filter(
      task => task.estado === "completada"
    );

    for (const task of completedTasks) {
      const completedAt = Date.parse(
        task.fechaCompletada ?? ""
      );

      if (!Number.isFinite(completedAt)) {
        throw new Error(
          `La tarea ${task.id} no tiene una fecha de cierre válida.`
        );
      }

      if (detectedAt <= completedAt) {
        throw new Error(
          `La inspección ${incident.inspectionId} contiene una detección histórica que requiere revisión antes de generar otra mantención.`
        );
      }
    }

    // ==========================================
    // BUSCAR TAREA CORRECTIVA ABIERTA
    // ==========================================

    const openTasks = relatedTasks.filter(
      task => task.estado !== "completada"
    );

    if (openTasks.length > 1) {
      throw new Error(
        `Existen varias tareas correctivas abiertas para ${incident.itemNombre}. Se requiere revisión.`
      );
    }

    const existingTask = openTasks[0];

    const detection = createDetection(incident);

    // ==========================================
    // VINCULAR NUEVA DETECCIÓN
    // ==========================================

    if (existingTask) {
      const index = nextTasks.findIndex(
        task => task.id === existingTask.id
      );

      const updatedTask: Task = {
        ...existingTask,

        prioridad: getHighestPriority(
          existingTask.prioridad,
          incident.prioridad
        ),

        deteccionesCorrectivas: [
          ...(existingTask.deteccionesCorrectivas ?? []),
          detection,
        ],

        evidencias: Array.from(
          new Set([
            ...(existingTask.evidencias ?? []),
            ...incident.evidencias,
          ])
        ),

        fechaActualizacion: nowISO,

        historial: [
          ...(existingTask.historial ?? []),
          {
            id: `HIST-CORR-${encodeURIComponent(
              incident.inspectionId
            )}-${encodeURIComponent(incident.itemId)}`,

            accion: "actualizacion_automatica",
            fecha: nowISO,

            descripcion:
              `Nueva detección de ${incident.itemNombre}. ` +
              `Inspección: ${incident.inspectionId}. ` +
              `Observación: ${incident.descripcion}`,

            usuarioNombre: "Sistema",
          },
        ],
      };

      nextTasks[index] = updatedTask;
      updated.push(updatedTask);

      continue;
    }

    // ==========================================
    // CREAR NUEVA TAREA CORRECTIVA
    // ==========================================

    const automaticKey = [
      "mantencion-correctiva",
      vehicle.id,
      incident.itemId,
      incident.inspectionId,
    ]
      .map(value => encodeURIComponent(value))
      .join(":");

    const taskId = `AUTO-${automaticKey}`;

    if (nextTasks.some(task => task.id === taskId)) {
      throw new Error(
        "Existe una tarea con el mismo identificador automático."
      );
    }

    const newTask: Task = {
      id: taskId,

      titulo:
        `Mantención correctiva - ${incident.itemNombre}`,

      descripcion: [
        `Vehículo: ${vehicle.marca} ${vehicle.modelo}`,
        `Patente: ${vehicle.patente}`,
        `Falla detectada: ${incident.descripcion}`,
        `Inspección: ${incident.inspectionId}`,
        "Coordinar y registrar la reparación.",
      ].join("\n"),

      asignadoA: "Por asignar",

      fechaCreacion: new Date(now.getTime()),

      // Fecha provisional hasta definir plazos oficiales.
      fechaLimite: new Date(now.getTime()),

      prioridad: incident.prioridad,
      estado: "pendiente",

      origen: "automatica",
      categoria: "mantencion_correctiva",

      vehicleId: vehicle.id,
      proyectoId: incident.proyectoId,

      inspectionId: incident.inspectionId,
      checklistItemId: incident.itemId,

      claveAutomatica: automaticKey,

      kilometrajeActual: incident.kilometrajeActual,

      deteccionesCorrectivas: [detection],

      evidencias: [...incident.evidencias],

      fechaActualizacion: nowISO,

      historial: [
        {
          id: `HIST-CORR-${encodeURIComponent(
            incident.inspectionId
          )}-${encodeURIComponent(incident.itemId)}`,

          accion: "creacion",
          fecha: nowISO,

          descripcion:
            `Tarea correctiva generada automáticamente ` +
            `para el vehículo ${vehicle.patente}. ` +
            `Punto detectado: ${incident.itemNombre}. ` +
            `Inspección: ${incident.inspectionId}.`,

          usuarioNombre: "Sistema",
        },
      ],
    };

    nextTasks.push(newTask);
    created.push(newTask);
  }

  return {
    tasks: nextTasks,
    created,
    updated,
    skipped,
  };
}