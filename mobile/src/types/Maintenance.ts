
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
}

export interface Maintenance {
  // Identificación del registro
  id: string;

  // Relaciones con vehículo y tarea
  vehicleId: string;
  taskId?: string;
  proyectoId?: string;

  // Información histórica del vehículo
  patente: string;
  marca: string;
  modelo: string;

  // Información de la mantención
  tipo: MaintenanceType;
  fechaMantencion: string;
  taller: string;
  trabajosRealizados: string;
  observaciones?: string;

  // Control de kilometraje
  kilometrajeMantencion: number;
  kilometrajeUltimaMantencionAnterior?: number;
  kilometrajeProximaMantencionAnterior?: number;
  kilometrajeProximaMantencion: number;
  intervaloMantencionKm?: number;

  // Próxima mantención por fecha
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
