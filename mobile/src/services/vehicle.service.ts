

import AsyncStorage from "@react-native-async-storage/async-storage";
import { vehicles as initialVehicles } from "../data/vehicles";
import { Vehicle } from "../types/Vehicle";
import { Maintenance } from "../types/Maintenance";
import { getCurrentUser } from "./auth.service";
import {
  TECHNICAL_INSPECTION_VERSION,
  MONTHLY_INSPECTION_VERSION,
  lastInspectionDay,
  getTechnicalInspectionValidity,
  isCivilDate,
  isSerializedInstant,
  localCalendarDate,
  type DocumentaryDate,
  type TechnicalInspectionValidity,
} from "./technicalInspection.service";
import type {
  InspectionMileageResult,
} from "../types/InspectionWorkflow";

import type { TechnicalInspectionEvidence } from "../types/Inspection";


const STORAGE_KEY = "vehicles";

// Validar permisos administrativos sobre vehículos
function requireVehicleAdministrator() {
  const user = getCurrentUser();

  if (
    !user?.activo ||
    user.rol !== "administrador"
  ) {
    throw new Error(
      "Solo un administrador activo puede realizar esta operación sobre vehículos."
    );
  }

  return user;
}

// Verificar que la identidad administrativa
// no haya cambiado mientras esperaba la operación.
function verifyVehicleAdministratorSession(
  initialUserId: string
) {
  const user = requireVehicleAdministrator();

  if (user.id !== initialUserId) {
    throw new Error(
      "La sesión cambió durante la operación sobre el vehículo."
    );
  }

  return user;
}

// Las actualizaciones por kilometraje y mantención copian el vehículo con spread.
// El símbolo conserva el valor JSON exacto sin exponerlo en las copias públicas.
const rawRevision = Symbol("revisionTecnicaOriginal");
type StoredVehicle = Vehicle & {
  [rawRevision]?: unknown;
  revisionTecnicaHeredada?: unknown;
};

function projectRevision(raw: unknown): Date | undefined {
  if (isCivilDate(raw)) {
    // Mediodía local evita cambios de horario en la medianoche.
    const date = new Date(raw + "T12:00:00");
    return localCalendarDate(date) === raw ? date : undefined;
  }
  return isSerializedInstant(raw) ? new Date(raw) : undefined;
}

// Solo los registros etiquetados admiten un mes sin día.
function documentaryDay(raw: unknown, precision: Vehicle["precisionRevisionTecnica"]) {
  if (precision === "mensual") return lastInspectionDay(raw);
  if (precision !== undefined && precision !== "diaria") return;
  return isCivilDate(raw) ? raw : undefined;
}

function selectedRevision(value: string) {
  const precision: Vehicle["precisionRevisionTecnica"] = isCivilDate(value) ? "diaria" : "mensual";
  const day = documentaryDay(value, precision);
  if (!day) throw new Error("Fecha de revisión técnica inválida.");
  return {
    revisionTecnica: projectRevision(day),
    precisionRevisionTecnica: precision,
    origenRevisionTecnica: "selector" as const,
    [rawRevision]: value,
  };
}

// Crear una copia independiente del vehículo,
// conservando los valores originales y las fechas.
function cloneVehicle({
  [rawRevision]: _raw,
  revisionTecnicaHeredada: _legacy,
  ...vehicle
}: StoredVehicle): Vehicle {
  return {
    ...vehicle,

    revisionTecnica: vehicle.revisionTecnica instanceof Date &&
      Number.isFinite(vehicle.revisionTecnica.getTime())
      ? new Date(vehicle.revisionTecnica.getTime())
      : undefined,

    mantencion: new Date(
      vehicle.mantencion.getTime()
    ),
  };
}
// Arreglo operacional privado del servicio.
// Los datos iniciales se utilizan únicamente como semilla.
const vehicles: StoredVehicle[] = initialVehicles.map((vehicle) => {
  const seed = cloneVehicle(vehicle);
  // Solo se conoce el origen UTC al construir la semilla, nunca por su ID.
  const day = seed.revisionTecnica?.toISOString().slice(0, 10);
  return day ? {
    ...seed,
    revisionTecnica: projectRevision(day),
    origenRevisionTecnica: "semilla-utc",
    [rawRevision]: day,
  } : seed;
});
// Estados de mantención por kilometraje
export type MaintenanceStatus =
  | "Al dia"
  | "Por vencer"
  | "Requerida"
  | "Vencida"
  | "Sin configurar";

// Información de la alerta de mantención
export interface MaintenanceInfo {
  estado: MaintenanceStatus;
  kilometrosRestantes: number | null;
  kilometrosExcedidos: number;
  mensaje: string;
}

// Datos para actualizar el kilometraje
export interface MileageUpdate {
  vehicleId: string;
  kilometraje: number;
  trabajadorId: string;
  trabajadorNombre: string;
  inspeccionId: string;
  fecha: string;
}

// Serializar operaciones dentro del servicio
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

// Guardar vehículos
async function saveVehicles() {
  await AsyncStorage.setItem(
    STORAGE_KEY,
    JSON.stringify(vehicles.map(vehicle => rawRevision in vehicle
      ? { ...vehicle, revisionTecnica: vehicle[rawRevision] }
      : vehicle))
  );
}

// Cargar vehículos
export async function loadVehicles() {
  return runExclusive(() => restoreVehicles());
}

// Solo dentro de la cola vehicular. Una lectura documental no debe
// inicializar el almacenamiento con una copia potencialmente desactualizada.
async function restoreVehicles(verifySession?: () => void) {
  verifySession?.();
  const data = await AsyncStorage.getItem(
    STORAGE_KEY
  );
  verifySession?.();

  if (data !== null) {
    const savedVehicles: (Omit<Vehicle, "revisionTecnica"> & {
      revisionTecnica?: unknown;
    })[] = JSON.parse(data);

    if (!Array.isArray(savedVehicles)) {
      throw new Error(
        "El almacenamiento de vehículos no es válido."
      );
    }

    const restoredVehicles = savedVehicles.map(
      (vehicle) => ({
        ...vehicle,
        [rawRevision]: vehicle.revisionTecnica,
        revisionTecnica: projectRevision(vehicle.precisionRevisionTecnica === undefined
          ? vehicle.revisionTecnica
          : documentaryDay(vehicle.revisionTecnica, vehicle.precisionRevisionTecnica)),
        mantencion: new Date(vehicle.mantencion),
      })
    );

    vehicles.length = 0;
    vehicles.push(...restoredVehicles);
  } else if (verifySession) {
    throw new Error("No hay vehículos persistidos para preparar la inspección.");
  } else {
    await saveVehicles();
  }
}

// Obtener copias independientes de los vehículos
export function getVehicles(): Vehicle[] {
  return vehicles.map(cloneVehicle);
}

// Buscar vehículo por ID sin exponer el original
export function getVehicleById(
  id: string
): Vehicle | undefined {
  const vehicle = vehicles.find(
    (item) => String(item.id) === String(id)
  );

  return vehicle
    ? cloneVehicle(vehicle)
    : undefined;
}



// Evaluar el dato documental original, nunca la proyección local de la pantalla.
function evaluateDocument(
  vehicle: StoredVehicle,
  reference: DocumentaryDate
): TechnicalInspectionValidity {
  const raw = rawRevision in vehicle ? vehicle[rawRevision] : vehicle.revisionTecnica;
  if (vehicle.precisionRevisionTecnica !== undefined && raw != null && raw !== "") {
    const day = documentaryDay(raw, vehicle.precisionRevisionTecnica);
    return day ? getTechnicalInspectionValidity(day, reference)
      : { estado: "Fecha inválida", diasRestantes: null };
  }
  if (raw != null && typeof raw !== "string" && !(raw instanceof Date)) {
    return { estado: "Fecha inválida", diasRestantes: null };
  }
  return getTechnicalInspectionValidity(raw, reference);
}

function requireStoredVehicle(id: string): StoredVehicle {
  const vehicle = vehicles.find(item => String(item.id) === String(id));
  if (!vehicle) throw new Error("Vehículo no encontrado.");
  return vehicle;
}

export function getVehicleTechnicalInspectionValidity(id: string, reference: DocumentaryDate) {
  return evaluateDocument(requireStoredVehicle(id), reference);
}

export function captureTechnicalInspectionEvidence(
  id: string,
  at = new Date()
): TechnicalInspectionEvidence {
  const vehicle = requireStoredVehicle(id);
  const diaEvaluacion = localCalendarDate(at);
  const result = evaluateDocument(vehicle, diaEvaluacion);
  const raw = vehicle[rawRevision];
  const source = vehicle.origenRevisionTecnica;
  const day = documentaryDay(raw, vehicle.precisionRevisionTecnica);
  const monthly = vehicle.precisionRevisionTecnica === "mensual";
  return Object.freeze({
    fechaDocumental: day ?? null,
    ...(day && result.diasRestantes !== null ? {
      precision: monthly ? "mensual" as const : "diaria" as const,
      diasRestantes: result.diasRestantes,
      ...(monthly && typeof raw === "string" ? { mesDocumental: raw } : {}),
    } : {}),
    estado: result.estado,
    fechaEvaluacion: at.toISOString(),
    diaEvaluacion,
    ...(source === "selector" || source === "semilla-utc" ? { procedencia: source } : {}),
    ...(result.estado === "Sin información" ? { motivo: result.motivo } : {}),
    versionCalculo: monthly ? MONTHLY_INSPECTION_VERSION : TECHNICAL_INSPECTION_VERSION,
  });
}

// La lectura y la captura comparten la cola de updateVehicle. Ninguna
// renovación puede intercalarse entre ambas ni aportar cambios sin guardar.
export function captureStoredInspectionEvidence(
  vehicleId: string,
  mileage: number | undefined,
  verifySession: () => void
) {
  return runExclusive(async () => {
    await restoreVehicles(verifySession);
    verifySession();
    const vehicle = requireStoredVehicle(vehicleId);
    if (!Number.isSafeInteger(vehicle.kilometraje) || vehicle.kilometraje < 0) {
      throw new Error("El kilometraje almacenado del vehículo no es válido.");
    }
    if (mileage === undefined || !Number.isSafeInteger(mileage) || mileage < vehicle.kilometraje) {
      throw new Error("El kilometraje ingresado es inferior al kilometraje registrado del vehículo.");
    }
    const evidenciaRevisionTecnica = captureTechnicalInspectionEvidence(vehicleId);
    // La selección operacional de F05 admite datos heredados. Solo acreditar
    // descriptores si la misma ficha tiene una referencia textual exacta y única.
    const unique = vehicle.id === vehicleId && vehicleId.trim() === vehicleId &&
      vehicles.filter(item => String(item.id) === vehicleId).length === 1;
    const description = (field: unknown) =>
      unique && typeof field === "string" ? field.trim() || undefined : undefined;
    const identidadVehicular = Object.freeze({
      version: 1 as const,
      vehicleId,
      capturedAt: evidenciaRevisionTecnica.fechaEvaluacion,
      patente: description(vehicle.patente),
      marca: description(vehicle.marca),
      modelo: description(vehicle.modelo),
    });
    return { evidenciaRevisionTecnica, identidadVehicular };
  });
}

export async function addVehicle(vehicle: Vehicle, selection?: string) {
  // Validar permisos antes de ingresar a la cola.
  const initialUserId =
    requireVehicleAdministrator().id;

  // Proteger los datos recibidos.
  const snapshot: StoredVehicle = cloneVehicle(vehicle);
  if (selection !== undefined) Object.assign(snapshot, selectedRevision(selection));

  return runExclusive(async () => {
    // Verificar identidad y permisos al ejecutar.
    verifyVehicleAdministratorSession(initialUserId);

    if (getVehicleById(snapshot.id)) {
      throw new Error(
        "Ya existe un vehículo con este identificador."
      );
    }

    vehicles.push(snapshot);

    try {
      await saveVehicles();
    } catch (error) {
      const index = vehicles.indexOf(snapshot);

      if (index !== -1) {
        vehicles.splice(index, 1);
      }

      throw error;
    }
  });
}



// Actualizar vehículo
export async function updateVehicle(vehicle: Vehicle, selection?: string) {
  // Validar permisos antes de ingresar a la cola.
  const initialUserId =
    requireVehicleAdministrator().id;

  // Proteger los datos recibidos.
  const snapshot = cloneVehicle(vehicle);

  return runExclusive(async () => {
    // Verificar identidad y permisos al ejecutar.
    verifyVehicleAdministratorSession(initialUserId);

    const index = vehicles.findIndex(
      (v) => v.id === snapshot.id
    );

    if (index === -1) {
      throw new Error("Vehículo no encontrado.");
    }

    const previous = vehicles[index];
    // Conservar también la fecha diaria original al renovar por mes.
    const renewal = selection === undefined ? undefined : selectedRevision(selection);
    const changingToMonth = renewal?.precisionRevisionTecnica === "mensual" &&
      previous.precisionRevisionTecnica !== "mensual";
    const preserveLegacy = renewal !== undefined && !("revisionTecnicaHeredada" in previous) &&
      (!previous.origenRevisionTecnica || changingToMonth);

    // Conservar el kilometraje y su trazabilidad.
    vehicles[index] = {
      ...previous,
      ...snapshot,
      ...(preserveLegacy ? {
        revisionTecnicaHeredada: rawRevision in previous
          ? previous[rawRevision]
          : previous.revisionTecnica?.toJSON(),
      } : {}),
      // Un formulario desactualizado no debe revertir una renovación posterior.
      ...(renewal ?? {
        revisionTecnica: previous.revisionTecnica,
        precisionRevisionTecnica: previous.precisionRevisionTecnica,
        origenRevisionTecnica: previous.origenRevisionTecnica,
      }),

      kilometraje: previous.kilometraje,

      fechaActualizacionKilometraje:
        previous.fechaActualizacionKilometraje,

      kilometrajeActualizadoPorId:
        previous.kilometrajeActualizadoPorId,

      kilometrajeActualizadoPorNombre:
        previous.kilometrajeActualizadoPorNombre,

      ultimaInspeccionKilometrajeId:
        previous.ultimaInspeccionKilometrajeId,
    };

    try {
      await saveVehicles();
    } catch (error) {
      vehicles[index] = previous;

      throw error;
    }
  });
}



// Eliminar vehículo
export async function deleteVehicle(id: string) {
  // Validar permisos antes de ingresar a la cola.
  const initialUserId =
    requireVehicleAdministrator().id;

  return runExclusive(async () => {
    // Verificar identidad y permisos al ejecutar.
    verifyVehicleAdministratorSession(initialUserId);

    const index = vehicles.findIndex(
      (v) => v.id === id
    );

    // Mantener el comportamiento idempotente
    // cuando el vehículo no existe.
    if (index === -1) return;

    // Bloquear la eliminación física para conservar
    // las referencias y los registros históricos.
    throw new Error(
      "La eliminación física de vehículos está deshabilitada para proteger la trazabilidad de inspecciones, tareas y mantenciones."
    );
  });
}

// Actualizar kilometraje desde una inspección
export async function updateVehicleMileage(
  data: MileageUpdate
): Promise<Vehicle> {
  data = { ...data };

  return runExclusive(async () => {
    const index = vehicles.findIndex(
      (vehicle) =>
        String(vehicle.id) === String(data.vehicleId)
    );

    if (index === -1) {
      throw new Error("Vehículo no encontrado.");
    }

    const vehicle = vehicles[index];

    // Evitar procesar dos veces la misma inspección
    if (
      vehicle.ultimaInspeccionKilometrajeId ===
      data.inspeccionId
    ) {
      if (vehicle.kilometraje !== data.kilometraje) {
        throw new Error(
          "La inspección ya fue registrada con otro kilometraje."
        );
      }

      return cloneVehicle(vehicle);
    }

    // Validar kilometraje
    if (
      !Number.isSafeInteger(data.kilometraje) ||
      data.kilometraje < 0
    ) {
      throw new Error("El kilometraje no es válido.");
    }

    if (
      Number.isFinite(vehicle.kilometraje) &&
      data.kilometraje < vehicle.kilometraje
    ) {
      throw new Error(
        "El kilometraje no puede ser inferior al registrado."
      );
    }

    // Validar trazabilidad
    if (
      !data.trabajadorId.trim() ||
      !data.trabajadorNombre.trim() ||
      !data.inspeccionId.trim()
    ) {
      throw new Error(
        "Faltan datos de trazabilidad del kilometraje."
      );
    }

    const updateDate = Date.parse(data.fecha);

    if (!Number.isFinite(updateDate)) {
      throw new Error(
        "La fecha de actualización no es válida."
      );
    }

    const previousDate = Date.parse(
      vehicle.fechaActualizacionKilometraje ?? ""
    );

    if (
      Number.isFinite(previousDate) &&
      updateDate < previousDate
    ) {
      throw new Error(
        "Existe un registro de kilometraje más reciente."
      );
    }

    const updatedVehicle: Vehicle = {
      ...vehicle,

      kilometraje: data.kilometraje,

      fechaActualizacionKilometraje: data.fecha,

      kilometrajeActualizadoPorId:
        data.trabajadorId,

      kilometrajeActualizadoPorNombre:
        data.trabajadorNombre,

      ultimaInspeccionKilometrajeId:
        data.inspeccionId,
    };

    vehicles[index] = updatedVehicle;

    try {
      await saveVehicles();

      return cloneVehicle(updatedVehicle);
    } catch (error) {
      vehicles[index] = vehicle;
      throw error;
    }
  });
}
// Resultado del procesamiento de kilometraje
// mediante el coordinador de inspecciones.
export interface InspectionMileageProcessingResult {
  vehicle: Vehicle;
  resultado: InspectionMileageResult;
}

export async function processInspectionMileage(
  inspectionId: string
): Promise<InspectionMileageProcessingResult> {
  const initialUser = getCurrentUser();

  if (
    !initialUser?.activo ||
    (
      initialUser.rol !== "trabajador" &&
      initialUser.rol !== "administrador"
    )
  ) {
    throw new Error(
      "No tienes permisos para procesar el kilometraje."
    );
  }


  return runExclusive(async () => {
    if (!inspectionId?.trim()) {
      throw new Error(
        "El identificador de inspección no es válido."
      );
    }

    // Cargar aquí para evitar un ciclo al capturar evidencia desde inspecciones.
    const { loadInspections, getInspectionById } = await import("./inspection.service");
    await loadInspections();

    const user = getCurrentUser();

    if (
      !user?.activo ||
      user.id !== initialUser.id ||
      user.rol !== initialUser.rol
    ) {
      throw new Error(
        "La sesión cambió durante el procesamiento."
      );
    }

    const inspection =
      getInspectionById(inspectionId);

    if (!inspection) {
      throw new Error(
        "La inspección no existe en el almacenamiento."
      );
    }

    if (inspection.origen !== "check-in") {
      throw new Error(
        "Solo se pueden procesar inspecciones de Check-in."
      );
    }

    if (
      user.rol === "trabajador" &&
      inspection.trabajadorId !== user.id
    ) {
      throw new Error(
        "No puedes procesar inspecciones de otro trabajador."
      );
    }

    const workerId =
      inspection.trabajadorId;

    const workerName =
      inspection.trabajadorNombre;

    if (
      !workerId?.trim() ||
      !workerName?.trim()
    ) {
      throw new Error(
        "La inspección no contiene datos válidos del trabajador."
      );
    }

    const mileage =
      inspection.kilometrajeActual;

    if (
      typeof mileage !== "number" ||
      !Number.isSafeInteger(mileage) ||
      mileage < 0
    ) {
      throw new Error(
        "El kilometraje de la inspección no es válido."
      );
    }

    const inspectionDate = Date.parse(
      inspection.fecha
    );

    if (
      !Number.isFinite(inspectionDate) ||
      inspectionDate > Date.now()
    ) {
      throw new Error(
        "La fecha de la inspección no es válida."
      );
    }

    const index = vehicles.findIndex(
      (vehicle) =>
        String(vehicle.id) ===
        String(inspection.vehicleId)
    );

    if (index === -1) {
      throw new Error(
        "El vehículo asociado no existe."
      );
    }

    const vehicle = vehicles[index];

    if (
      !Number.isSafeInteger(
        vehicle.kilometraje
      ) ||
      vehicle.kilometraje < 0
    ) {
      throw new Error(
        "El kilometraje almacenado del vehículo no es válido."
      );
    }

    const previousDate = Date.parse(
      vehicle.fechaActualizacionKilometraje ?? ""
    );

    if (
      vehicle.fechaActualizacionKilometraje &&
      (
        !Number.isFinite(previousDate) ||
        previousDate > Date.now()
      )
    ) {
      throw new Error(
        "La fecha del kilometraje almacenado no es válida."
      );
    }

    // CASO A:
    // La misma inspección ya fue procesada.
    if (
      vehicle.ultimaInspeccionKilometrajeId ===
      inspection.id
    ) {
      if (
        vehicle.kilometraje !== mileage ||
        previousDate !== inspectionDate ||
        vehicle.kilometrajeActualizadoPorId !==
          workerId ||
        vehicle.kilometrajeActualizadoPorNombre !==
          workerName
      ) {
        throw new Error(
          "Existe una inconsistencia en el kilometraje previamente registrado."
        );
      }

      return {
  vehicle: cloneVehicle(vehicle),
  resultado: "ya_registrado",
};
    }

    // CASO B:
    // Existe un registro posterior.
    if (
      Number.isFinite(previousDate) &&
      previousDate > inspectionDate
    ) {
      if (vehicle.kilometraje < mileage) {
        throw new Error(
          "Existe un conflicto entre el kilometraje de la inspección y un registro posterior."
        );
      }

      if (
        !vehicle.kilometrajeActualizadoPorId?.trim() ||
        !vehicle.kilometrajeActualizadoPorNombre?.trim()
      ) {
        throw new Error(
          "El registro posterior no tiene trazabilidad suficiente."
        );
      }

      return {
  vehicle: cloneVehicle(vehicle),
  resultado: "historico_conservado",
};
    }

    // CASO C:
    // Dos registros distintos tienen la misma fecha.
    if (
      Number.isFinite(previousDate) &&
      previousDate === inspectionDate
    ) {
      throw new Error(
        "Existe otro registro de kilometraje con la misma fecha. Se requiere revisión."
      );
    }

    // CASO D:
    // Nunca reducir el kilometraje actual.
    if (mileage < vehicle.kilometraje) {
      throw new Error(
        "El kilometraje de la inspección es inferior al registrado."
      );
    }

    // CASO E:
    // Procesar normalmente el kilometraje.
    const updatedVehicle: Vehicle = {
      ...vehicle,

      kilometraje: mileage,

      fechaActualizacionKilometraje:
        inspection.fecha,

      kilometrajeActualizadoPorId:
        workerId,

      kilometrajeActualizadoPorNombre:
        workerName,

      ultimaInspeccionKilometrajeId:
        inspection.id,
    };

    vehicles[index] = updatedVehicle;

    try {
      await saveVehicles();

      return {
  vehicle: cloneVehicle(updatedVehicle),
  resultado: "actualizado",
};
    } catch (error) {
      vehicles[index] = vehicle;

      throw error;
    }
  });
}

// Calcular estado de mantención por kilometraje
export function getMaintenanceInfo(
  vehicle: Vehicle
): MaintenanceInfo {
  const actual = vehicle.kilometraje;
  const proxima = vehicle.kilometrajeProximaMantencion;
  const umbral = vehicle.umbralAlertaMantencionKm;

  if (
    !Number.isSafeInteger(actual) ||
    actual < 0 ||
    typeof proxima !== "number" ||
    !Number.isSafeInteger(proxima) ||
    proxima <= 0
  ) {
    return {
      estado: "Sin configurar",
      kilometrosRestantes: null,
      kilometrosExcedidos: 0,
      mensaje:
        "No existe un kilometraje válido de próxima mantención.",
    };
  }

  const diferencia = proxima - actual;

  // Mantención vencida
  if (diferencia < 0) {
    return {
      estado: "Vencida",
      kilometrosRestantes: 0,
      kilometrosExcedidos: Math.abs(diferencia),
      mensaje:
        `Mantención excedida en ${Math.abs(diferencia)
          .toLocaleString("es-CL")} km.`,
    };
  }

  // Alcanzó el kilometraje de mantención
  if (diferencia === 0) {
    return {
      estado: "Requerida",
      kilometrosRestantes: 0,
      kilometrosExcedidos: 0,
      mensaje:
        "Se alcanzó el kilometraje de mantención.",
    };
  }

  // Verificar configuración del umbral
  if (
    typeof umbral !== "number" ||
    !Number.isSafeInteger(umbral) ||
    umbral < 0
  ) {
    return {
      estado: "Sin configurar",
      kilometrosRestantes: diferencia,
      kilometrosExcedidos: 0,
      mensaje:
        "Falta configurar el umbral de alerta.",
    };
  }

  // Mantención próxima
  if (diferencia <= umbral) {
    return {
      estado: "Por vencer",
      kilometrosRestantes: diferencia,
      kilometrosExcedidos: 0,
      mensaje:
        `Mantención próxima en ${diferencia
          .toLocaleString("es-CL")} km.`,
    };
  }

  // Mantención dentro del plazo por kilometraje
  return {
    estado: "Al dia",
    kilometrosRestantes: diferencia,
    kilometrosExcedidos: 0,
    mensaje:
      `Faltan ${diferencia
        .toLocaleString("es-CL")} km para la mantención.`,
  };
}


// Obtener vehículos con alertas de mantención
export function getVehiclesWithMaintenanceAlerts() {
  return vehicles
    .map((vehicle) => ({
      vehicle: cloneVehicle(vehicle),
      maintenance: getMaintenanceInfo(vehicle),
    }))
    .filter(
      ({ maintenance }) =>
        maintenance.estado === "Por vencer" ||
        maintenance.estado === "Requerida" ||
        maintenance.estado === "Vencida"
    );
}

// ==========================================
// ACTUALIZAR CICLO DE MANTENCIÓN PREVENTIVA
// ==========================================

export async function applyVehicleMaintenance(
  maintenance: Maintenance
): Promise<Vehicle> {
  maintenance = {
  ...maintenance,

  documentos: maintenance.documentos.map(
    (document) => ({ ...document })
  ),
};

  return runExclusive(async () => {
    const user = getCurrentUser();

    // Validar permisos
    if (
      !user?.activo ||
      user.rol !== "administrador"
    ) {
      throw new Error(
        "Solo un administrador activo puede registrar una mantención."
      );
    }

    // Buscar vehículo
    const index = vehicles.findIndex(
      vehicle =>
        String(vehicle.id) ===
        String(maintenance.vehicleId)
    );

    if (index === -1) {
      throw new Error("Vehículo no encontrado.");
    }

    const vehicle = vehicles[index];

    // Validar identificador
    if (!maintenance.id?.trim()) {
      throw new Error(
        "Identificador de mantención inválido."
      );
    }

    // Evitar procesar dos veces la misma mantención
    if (
  vehicle.ultimaMantencionId === maintenance.id
) {
  return cloneVehicle(vehicle);
}


// Las mantenciones correctivas pueden actualizar
// el kilometraje sin modificar el ciclo preventivo.
if (maintenance.tipo === "correctiva") {
  const maintenanceKm =
    maintenance.kilometrajeMantencion;

  if (
    !Number.isSafeInteger(maintenanceKm) ||
    maintenanceKm < 0
  ) {
    throw new Error(
      "El kilometraje de mantención no es válido."
    );
  }

  if (
    !Number.isSafeInteger(vehicle.kilometraje) ||
    vehicle.kilometraje < 0
  ) {
    throw new Error(
      "El kilometraje actual del vehículo no es válido."
    );
  }

  const maintenanceDate = Date.parse(
    maintenance.fechaMantencion
  );

  if (
    !Number.isFinite(maintenanceDate) ||
    maintenanceDate > Date.now()
  ) {
    throw new Error(
      "La fecha de mantención no es válida."
    );
  }

  // Una reparación histórica no debe reducir
  // el kilometraje actual del vehículo.
  if (maintenanceKm <= vehicle.kilometraje) {
  return cloneVehicle(vehicle);
}

  // Comprobar la cronología por día calendario.
  const previousMileageDate = Date.parse(
    vehicle.fechaActualizacionKilometraje ?? ""
  );

  if (Number.isFinite(previousMileageDate)) {
    const previousDay = new Date(
      previousMileageDate
    );

    previousDay.setHours(0, 0, 0, 0);

    const maintenanceDay = new Date(
      maintenanceDate
    );

    maintenanceDay.setHours(0, 0, 0, 0);

    if (
      maintenanceDay.getTime() <
      previousDay.getTime()
    ) {
      throw new Error(
        "El kilometraje informado no coincide con la cronología de los registros."
      );
    }
  }

  const userName =
    `${user.nombre} ${user.apellido}`.trim();

  const updatedVehicle: Vehicle = {
    ...vehicle,

    kilometraje: maintenanceKm,

    fechaActualizacionKilometraje:
      maintenance.fechaRegistro,

    kilometrajeActualizadoPorId:
      maintenance.registradoPorId,

    kilometrajeActualizadoPorNombre:
      maintenance.registradoPorNombre || userName,

    ultimaInspeccionKilometrajeId:
      undefined,
  };

  vehicles[index] = updatedVehicle;

  try {
    await saveVehicles();

    return cloneVehicle(updatedVehicle);
  } catch (error) {
    vehicles[index] = vehicle;

    throw error;
  }
}


    if (maintenance.tipo !== "preventiva") {
      throw new Error(
        "Tipo de mantención inválido."
      );
    }

    const maintenanceKm =
      maintenance.kilometrajeMantencion;

    const nextKm =
      maintenance.kilometrajeProximaMantencion;

    // Validar próximo kilometraje
if (
  typeof nextKm !== "number" ||
  !Number.isSafeInteger(nextKm) ||
  nextKm <= maintenanceKm
) {
      throw new Error(
        "El kilometraje de mantención no es válido."
      );
    }

    // Validar kilometraje actual
    if (
      !Number.isSafeInteger(vehicle.kilometraje) ||
      vehicle.kilometraje < 0
    ) {
      throw new Error(
        "El kilometraje actual del vehículo no es válido."
      );
    }

    // Evitar sobrescribir una mantención más reciente
    if (
      typeof vehicle.kilometrajeUltimaMantencion ===
        "number" &&
      maintenanceKm <
        vehicle.kilometrajeUltimaMantencion
    ) {
      throw new Error(
        "Existe una mantención registrada con un kilometraje superior."
      );
    }

    // Comprobar que el ciclo no haya cambiado
    if (
      vehicle.kilometrajeUltimaMantencion !==
        maintenance.kilometrajeUltimaMantencionAnterior ||
      vehicle.kilometrajeProximaMantencion !==
        maintenance.kilometrajeProximaMantencionAnterior
    ) {
      throw new Error(
        "El ciclo de mantención cambió. Actualiza los datos antes de continuar."
      );
    }

    // Validar próximo kilometraje
    if (
      !Number.isSafeInteger(nextKm) ||
      nextKm <= maintenanceKm
    ) {
      throw new Error(
        "La próxima mantención debe tener un kilometraje superior al de la mantención realizada."
      );
    }

    // Validar fecha de mantención
    const maintenanceDate = Date.parse(
      maintenance.fechaMantencion
    );

    if (
      !Number.isFinite(maintenanceDate) ||
      maintenanceDate > Date.now()
    ) {
      throw new Error(
        "La fecha de mantención no es válida."
      );
    }

    const previousMaintenanceDate = Date.parse(
      vehicle.fechaUltimaMantencion ?? ""
    );

    if (
      Number.isFinite(previousMaintenanceDate) &&
      maintenanceDate < previousMaintenanceDate
    ) {
      throw new Error(
        "Existe una mantención con una fecha posterior."
      );
    }

    // Validar próxima mantención por fecha
    let nextMaintenanceDate = vehicle.mantencion;

    if (maintenance.fechaProximaMantencion) {
      const nextDate = new Date(
        maintenance.fechaProximaMantencion
      );

      if (
        !Number.isFinite(nextDate.getTime()) ||
        nextDate.getTime() <= maintenanceDate
      ) {
        throw new Error(
          "La fecha de próxima mantención no es válida."
        );
      }

      nextMaintenanceDate = nextDate;
    }

    // Calcular nuevo intervalo
    const interval = nextKm - maintenanceKm;

    // Nunca reducir el kilometraje actual
    const currentKm = Math.max(
      vehicle.kilometraje,
      maintenanceKm
    );

    const mileageIncreased =
      currentKm > vehicle.kilometraje;

    const previousMileageDate = Date.parse(
      vehicle.fechaActualizacionKilometraje ?? ""
    );

    if (
      mileageIncreased &&
      Number.isFinite(previousMileageDate) &&
      maintenanceDate < previousMileageDate
    ) {
      throw new Error(
        "El kilometraje informado no coincide con la cronología de los registros."
      );
    }

    const userName =
      `${user.nombre} ${user.apellido}`.trim();

    // Actualizar vehículo
    const updatedVehicle: Vehicle = {
      ...vehicle,

      kilometraje: currentKm,

      kilometrajeUltimaMantencion:
        maintenanceKm,

      kilometrajeProximaMantencion:
        nextKm,

      intervaloMantencionKm:
        interval,

      fechaUltimaMantencion:
        maintenance.fechaMantencion,

      ultimaMantencionId:
        maintenance.id,

      mantencion:
        nextMaintenanceDate,

      fechaActualizacionKilometraje:
        mileageIncreased
          ? maintenance.fechaMantencion
          : vehicle.fechaActualizacionKilometraje,

      kilometrajeActualizadoPorId:
        mileageIncreased
          ? user.id
          : vehicle.kilometrajeActualizadoPorId,

      kilometrajeActualizadoPorNombre:
        mileageIncreased
          ? userName
          : vehicle.kilometrajeActualizadoPorNombre,

      ultimaInspeccionKilometrajeId:
        mileageIncreased
          ? undefined
          : vehicle.ultimaInspeccionKilometrajeId,
    };

    vehicles[index] = updatedVehicle;

    try {
      await saveVehicles();
      return cloneVehicle(updatedVehicle);
    } catch (error) {
      vehicles[index] = vehicle;
      throw error;
    }
  });
}
