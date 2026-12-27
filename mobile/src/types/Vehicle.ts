
export type VehicleStatus =
  | "Activo"
  | "Mantenimiento"
  | "Fuera de servicio";

export interface Vehicle {
  documentos?: import("../services/vehicleDocuments").VehicleDocuments;
  // Identificador interno del sistema
  id: string;

  // Identificación NFC y QR
  nfcId: string;
  qrId?: string;

  // Información del vehículo
  patente: string;
  marca: string;
  modelo: string;
  anio: number;
  color: string;

  // Control de kilometraje
  kilometraje: number;
  fechaActualizacionKilometraje?: string;
  kilometrajeActualizadoPorId?: string;
  kilometrajeActualizadoPorNombre?: string;
  ultimaInspeccionKilometrajeId?: string;

  // Control de mantenciones
  kilometrajeUltimaMantencion?: number;
  kilometrajeProximaMantencion?: number;
  intervaloMantencionKm?: number;
  umbralAlertaMantencionKm?: number;
  fechaUltimaMantencion?: string;
  ultimaMantencionId?: string;

  // Estado administrativo
  estado: VehicleStatus;

  // Vencimientos y fechas programadas
  // Proyección para los consumidores de Date. Puede faltar en registros incompletos.
  revisionTecnica?: Date;
  precisionRevisionTecnica?: "diaria" | "mensual";
  origenRevisionTecnica?: "selector" | "semilla-utc";
  // Referencia de calendario opcional, independiente del objetivo por kilometraje.
  mantencion?: Date;
  permisoCirculacion?: string;
  soap?: string;

  // Proyecto asociado
  proyectoId?: string;
  proyectoNombre?: string;

  // Información adicional
  observaciones: string;
  foto?: string;
}
