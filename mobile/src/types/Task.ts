
export type TaskStatus =
  | "pendiente"
  | "en_proceso"
  | "completada";

export type TaskPriority =
  | "alta"
  | "media"
  | "baja";

export type TaskOrigin =
  | "manual"
  | "automatica";

export type TaskCategory =
  | "general"
  | "mantencion_preventiva"
  | "mantencion_correctiva"
  | "revision_tecnica"
  | "documentacion"
  | "calibracion"
  | "inspeccion"
  | "verificacion";

// Acciones registradas en el historial
export type TaskAction =
  | "creacion"
  | "actualizacion_automatica"
  | "asignacion"
  | "reasignacion"
  | "cambio_estado"
  | "cambio_prioridad"
  | "observacion"
  | "evidencia"
  | "cierre";

// Historial de movimientos
export interface TaskHistory {
  id: string;
  accion: TaskAction;
  fecha: string;
  descripcion: string;

  usuarioId?: string;
  usuarioNombre?: string;

  valorAnterior?: string;
  valorNuevo?: string;

}

export interface Task {
  id: string;

  titulo: string;
  descripcion: string;
  asignadoA: string;

  fechaCreacion: Date;
  fechaLimite: Date;

  prioridad: TaskPriority;
  estado: TaskStatus;

  // Clasificación de la tarea
  origen?: TaskOrigin;
  categoria?: TaskCategory;

  // Activos asociados
  vehicleId?: string;
  equipmentId?: string;
  inspectionId?: string;
  proyectoId?: string;

  // Identificación de tareas automáticas
  claveAutomatica?: string;

  // Responsable y asignación
  responsableId?: string;
  responsableNombre?: string;
  responsableCargo?: string;

  fechaAsignacion?: string;
  asignadoPorId?: string;
  asignadoPorNombre?: string;

  // Mantención por kilometraje
  kilometrajeActual?: number;
  kilometrajeObjetivo?: number;
  kilometrosRestantes?: number;

  // Seguimiento y trazabilidad
  fechaActualizacion?: string;
  fechaInicio?: string;
  fechaCompletada?: string;

  completadoPorId?: string;
  completadoPorNombre?: string;

  observacionesSeguimiento?: string;
  observacionesCierre?: string;

  // Historial de acciones
  historial?: TaskHistory[];

  // Evidencias y documentación
  evidencias?: string[];
  certificadoMantencion?: string;
  mantencionId?: string;
  facturaMantencion?: string;
}
