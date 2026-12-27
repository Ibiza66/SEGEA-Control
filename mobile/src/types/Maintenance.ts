
export type MaintenanceType =
  | "preventiva"
  | "correctiva";

export type MaintenanceDocumentType =
  | "certificado"
  | "factura"
  | "orden_trabajo"
  | "otro";

export interface MaintenanceDocument {
  id: string;
  tipo: MaintenanceDocumentType;
  nombre: string;
  uri: string;
  mimeType?: string;
  tamanoBytes?: number;
  fechaCarga: string;
  cargadoPorId?: string;
}

export interface Maintenance {
  // Identificación del registro
  id: string;

  // Relaciones con vehículo, tarea e inspección
  vehicleId: string;
  taskId?: string;
  proyectoId?: string;
  inspectionId?: string;

  // Información histórica del vehículo
  patente: string;
  marca: string;
  modelo: string;

  // Información de la mantención
  tipo: MaintenanceType;
  fechaMantencion: string;
  taller: string;

  // Información de la falla correctiva
  fallaDetectada?: string;

  // Trabajos y observaciones
  trabajosRealizados: string;
  observaciones?: string;

  // Kilometraje de la mantención realizada
  kilometrajeMantencion: number;

  // Ciclo preventivo anterior
  kilometrajeUltimaMantencionAnterior?: number;
  kilometrajeProximaMantencionAnterior?: number;

  // Nuevo ciclo: exclusivo de mantenciones preventivas
  kilometrajeProximaMantencion?: number;
  intervaloMantencionKm?: number;
  fechaProximaMantencion?: string;

  // Información económica
  costo?: number;
  moneda?: "CLP";
  numeroFactura?: string;

  // Responsable de la mantención
  responsableId?: string;
  responsableNombre?: string;

  // Documentación y evidencias
  documentos: MaintenanceDocument[];

  // Trazabilidad del registro
  registradoPorId: string;
  registradoPorNombre: string;
  fechaRegistro: string;
}
