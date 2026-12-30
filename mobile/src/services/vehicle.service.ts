import { documentFields, validateDocuments } from "./vehicleDocuments";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { vehicles as initialVehicles } from "../data/vehicles";
import { Vehicle } from "../types/Vehicle";
import { Maintenance } from "../types/Maintenance";
import { assertPendingRecord } from "./maintenance.service";
import { captureSessionCheck, getCurrentUser } from "./auth.service";
import { isStoredInstant } from "../utils/dateFormatting";
import {
  getMaintenanceInfo, getPreventiveNotice, preventivePlan, uniquePreventiveIndex, validatePreventivePlan,
} from "./preventiveMaintenance.service";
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
  PendingInspectionWorkflow,
} from "../types/InspectionWorkflow";
import { assertCurrentWorkflow } from "./inspectionWorkflowStorage.service";
import { workflowTime } from "./inspectionWorkflowValidation.service";

import type { TechnicalInspectionEvidence } from "../types/Inspection";

export { getMaintenanceInfo, PREVENTIVE_NOTICE_KM, REFERENCE_INTERVAL_KM } from "./preventiveMaintenance.service";
export type { MaintenanceInfo, MaintenanceStatus } from "./preventiveMaintenance.service";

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
const rawMaintenance = Symbol("fechaMantencionOriginal");
type StoredVehicle = Vehicle & {
  [rawMaintenance]?: unknown;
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
  [rawMaintenance]: _maintenance,
  [rawRevision]: _raw,
  revisionTecnicaHeredada: _legacy,
  ...vehicle
}: StoredVehicle): Vehicle {
  return {
    ...vehicle,
    ...(vehicle.documentos !== undefined && { documentos: JSON.parse(JSON.stringify(vehicle.documentos)) }),

    revisionTecnica: vehicle.revisionTecnica instanceof Date &&
      Number.isFinite(vehicle.revisionTecnica.getTime())
      ? new Date(vehicle.revisionTecnica.getTime())
      : undefined,

    mantencion: vehicle.mantencion instanceof Date && Number.isFinite(vehicle.mantencion.getTime())
      ? new Date(vehicle.mantencion.getTime()) : undefined,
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
    JSON.stringify(vehicles.map(vehicle => ({
      ...vehicle,
      ...(rawRevision in vehicle ? { revisionTecnica: vehicle[rawRevision] } : {}),
      ...(rawMaintenance in vehicle ? { mantencion: vehicle[rawMaintenance] } : {}),
    })))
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
    const savedVehicles: (Omit<Vehicle, "revisionTecnica" | "mantencion"> & {
      revisionTecnica?: unknown;
      mantencion?: unknown;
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
        [rawMaintenance]: vehicle.mantencion,
        mantencion: typeof vehicle.mantencion === "string" && isStoredInstant(vehicle.mantencion)
          ? new Date(vehicle.mantencion) : projectRevision(vehicle.mantencion),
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

// Proyección de consulta al abrir el ensayo. No constituye una captura de inspección.
export const loadTrialReference = typeof __DEV__ !== "undefined" && __DEV__ ? (id: string) => {
  const verify = captureSessionCheck();
  const user = getCurrentUser();
  return runExclusive(async () => {
    verify();
    if (!user?.activo || user.rol !== "trabajador") throw new Error("Acceso no autorizado.");
    const { trialVehicle } = await import("../dev/trialVehicle");
    verify();
    await restoreVehicles(verify);
    verify();
    const index = uniquePreventiveIndex(vehicles, id);
    if (index < 0 || !trialVehicle(vehicles[index], user.id)) throw new Error("Ficha de ensayo incompatible.");
    const vehicle = vehicles[index];
    const plan = getMaintenanceInfo(vehicle);
    return {
      revision: captureTechnicalInspectionEvidence(id),
      documentos: documentFields(vehicle.documentos),
      lectura: plan.kilometrajeActual, objetivo: plan.kilometrajeProgramado, cobertura: plan.cobertura,
      ultima: typeof vehicle.fechaUltimaMantencion === "string" ? vehicle.fechaUltimaMantencion : undefined,
    };
  });
} : undefined;

// La ausencia de almacenamiento no debe restaurar una ficha antigua en memoria.
export function loadPreventiveVehicle(id: string) {
  const verify = captureSessionCheck();
  return runExclusive(async () => {
    await restoreVehicles(verify);
    verify();
    const index = uniquePreventiveIndex(vehicles, id);
    if (index < 0) throw new Error("Vehículo inexistente o con referencia ambigua.");
    const vehicle = vehicles[index];
    return {
      id, marca: vehicle.marca, modelo: vehicle.modelo, patente: vehicle.patente,
      proyectoId: vehicle.proyectoId, kilometraje: vehicle.kilometraje,
      ...preventivePlan(vehicle),
    };
  });
}

// Buscar vehículo por ID sin exponer el original
export function getVehicleById(
  id: string
): Vehicle | undefined {
  const vehicle = vehicles.find(
    (item) => String(item.id) === String(id)
  );

  if (!vehicle) return;
  const copy = cloneVehicle(vehicle);
  if (uniquePreventiveIndex(vehicles, id) < 0) delete copy.documentos;
  return copy;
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
  verifySession: () => void,
  requireUnique = false
) {
  return runExclusive(async () => {
    await restoreVehicles(verifySession);
    verifySession();
    const vehicle = requireStoredVehicle(vehicleId);
    if (requireUnique && uniquePreventiveIndex(vehicles, vehicleId) < 0) {
      throw new Error("Referencia vehicular ambigua para el checklist sellado.");
    }
    if (!Number.isSafeInteger(vehicle.kilometraje) || vehicle.kilometraje < 0) {
      throw new Error("El kilometraje almacenado del vehículo no es válido.");
    }
    if (mileage === undefined || !Number.isSafeInteger(mileage) || mileage < vehicle.kilometraje) {
      throw new Error("El kilometraje ingresado es inferior al kilometraje registrado del vehículo.");
    }
    // Mantener la compatibilidad histórica de F09 fuera de la ventana. Si alguna
    // ficha en conflicto requiere controles, el orden no puede decidir si se omiten.
    if (uniquePreventiveIndex(vehicles, vehicleId) < 0 && vehicles.some(candidate =>
      String(candidate.id).trim() === vehicleId.trim() &&
      getPreventiveNotice({ ...candidate, kilometraje: mileage }).situacion === "tolerancia_condicionada"
    )) throw new Error("Referencia preventiva ambigua.");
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
    const exact = unique && uniquePreventiveIndex(vehicles, vehicleId) >= 0;
    const plan = getMaintenanceInfo(vehicle);
    const estadoProgramacionPreventiva = !exact ? "datos_contradictorios" :
      plan.situacion === "datos_invalidos" || plan.situacion === "datos_contradictorios" ||
      plan.situacion === "sin_programacion" ? plan.situacion : "registrada";
    return {
      evidenciaRevisionTecnica, identidadVehicular,
      registro: exact ? documentFields(vehicle.documentos) : undefined,
      estadoProgramacionPreventiva,
      objetivoPreventivo: exact ? plan.kilometrajeProgramado ?? undefined : undefined,
      kilometrajeAnterior: vehicle.kilometraje,
    } as const;
  });
}

export async function addVehicle(vehicle: Vehicle, selection?: string) {
  // Validar permisos antes de ingresar a la cola.
  const initialUserId =
    requireVehicleAdministrator().id;

  // Proteger los datos recibidos.
  const snapshot: StoredVehicle = cloneVehicle(vehicle);
  const verify = captureSessionCheck();
  if (snapshot.documentos !== undefined) {
    validateDocuments(snapshot.documentos);
    snapshot.documentos = documentFields(snapshot.documentos);
  }
  validatePreventivePlan(snapshot);
  if (selection !== undefined) Object.assign(snapshot, selectedRevision(selection));

  return runExclusive(async () => {
    // Verificar identidad y permisos al ejecutar.
    verifyVehicleAdministratorSession(initialUserId);

    verify();
    if (snapshot.documentos) {
      await restoreVehicles(verify);
      verify();
    }
    if (snapshot.documentos && uniquePreventiveIndex([...vehicles, snapshot], snapshot.id) < 0) {
      throw new Error("Referencia vehicular ambigua.");
    }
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
    if (snapshot.documentos) verify();
  });
}



// Actualizar vehículo
// Sin una edición explícita se conserva el ciclo que haya al ejecutar en la cola.
export async function updateVehicle(vehicle: Vehicle, selection?: string,
  changes?: { original: Vehicle; plan: boolean; fecha: boolean; documentos?: boolean }) {
  // Validar permisos antes de ingresar a la cola.
  const initialUserId =
    requireVehicleAdministrator().id;

  // Proteger los datos recibidos.
  const snapshot = cloneVehicle(vehicle);
  const verify = captureSessionCheck();
  const editing = changes?.documentos === true;
  const original = editing ? JSON.stringify(changes.original.documentos) : undefined;
  if (editing) {
    if (!snapshot.documentos) throw new Error("Falta el registro documental.");
    validateDocuments(snapshot.documentos);
    snapshot.documentos = documentFields(snapshot.documentos);
  }
  const expected = changes && {
    id: changes.original.id, ...preventivePlan(changes.original),
    ultimaMantencionId: changes.original.ultimaMantencionId,
    date: changes.original.mantencion?.getTime(), plan: changes.plan, fecha: changes.fecha,
  };

  return runExclusive(async () => {
    // Verificar identidad y permisos al ejecutar.
    verifyVehicleAdministratorSession(initialUserId);

    verify();
    if (editing) {
      await restoreVehicles(verify);
      verify();
      const unique = uniquePreventiveIndex(vehicles, snapshot.id);
      if (unique < 0 || JSON.stringify(vehicles[unique].documentos) !== original) {
        throw new Error("Referencia ambigua o documentos modificados. Vuelva a abrir la ficha.");
      }
    }
    const index = vehicles.findIndex(
      (v) => v.id === snapshot.id
    );

    if (index === -1) {
      throw new Error("Vehículo no encontrado.");
    }

    const previous = vehicles[index];
    if (expected) {
      if (previous.id !== expected.id || previous.ultimaMantencionId !== expected.ultimaMantencionId ||
          (expected.fecha && previous.mantencion?.getTime() !== expected.date) ||
          previous.kilometrajeUltimaMantencion !== expected.kilometrajeUltimaMantencion ||
          previous.kilometrajeProximaMantencion !== expected.kilometrajeProximaMantencion ||
          previous.intervaloMantencionKm !== expected.intervaloMantencionKm) {
        throw new Error("La programación preventiva cambió. Vuelve a abrir la ficha antes de editarla.");
      }
      if (expected.plan) validatePreventivePlan({ ...preventivePlan(snapshot), kilometraje: previous.kilometraje });
      if (expected.fecha && !snapshot.mantencion) throw new Error("Fecha de referencia inválida.");
    }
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
      documentos: editing ? snapshot.documentos : previous.documentos,
      ...preventivePlan(expected?.plan ? snapshot : previous),
      umbralAlertaMantencionKm: previous.umbralAlertaMantencionKm,
      ultimaMantencionId: previous.ultimaMantencionId,
      fechaUltimaMantencion: previous.fechaUltimaMantencion,
      mantencion: expected?.fecha ? snapshot.mantencion : previous.mantencion,
      ...(expected?.fecha && snapshot.mantencion ? { [rawMaintenance]: snapshot.mantencion.toISOString() } : {}),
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
    if (editing) verify();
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
  const verify = captureSessionCheck();

  return runExclusive(async () => {
    verify();
    // El reintento ya registrado no escribe. La preventiva vuelve a verificar
    // el almacenamiento incluso si aquí no se necesita actualizar el odómetro.
    const cached = vehicles[uniquePreventiveIndex(vehicles, data.vehicleId)];
    if (!cached || cached.ultimaInspeccionKilometrajeId !== data.inspeccionId) {
      await restoreVehicles(verify);
      verify();
    }
    const index = uniquePreventiveIndex(vehicles, data.vehicleId);

    if (index === -1) {
      throw new Error("Vehículo inexistente o con referencia ambigua.");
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
  inspectionId: string,
  expected?: PendingInspectionWorkflow
): Promise<InspectionMileageProcessingResult> {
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
      "No tienes permisos para procesar el kilometraje."
    );
  }


  return runExclusive(async () => {
    verify();
    if (!inspectionId?.trim()) {
      throw new Error(
        "El identificador de inspección no es válido."
      );
    }

    // Cargar aquí para evitar un ciclo al capturar evidencia desde inspecciones.
    const { loadInspections, getInspectionById, verifyPreventiveCheckIn } = await import("./inspection.service");
    verify();
    if (pending) {
      if (pending.inspection.id !== inspectionId) throw new Error("Inspección pendiente incompatible.");
      await verifyPreventiveCheckIn(inspectionId, pending.inspection.vehicleId, pending.inspection);
    } else {
      await loadInspections();
    }
    verify();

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

    const inspection = pending?.inspection ?? getInspectionById(inspectionId);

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
    if (pending && Date.parse(pending.fechaInicio) > Date.now()) {
      await assertCurrentWorkflow(pending);
      verify();
    }
    const reference = workflowTime(pending);

    if (
      !Number.isFinite(inspectionDate) ||
      inspectionDate > reference
    ) {
      throw new Error(
        "La fecha de la inspección no es válida."
      );
    }

    await restoreVehicles(verify);
    verify();
    const index = uniquePreventiveIndex(vehicles, inspection.vehicleId);

    if (index === -1) {
      throw new Error(
        "El vehículo asociado no existe o su referencia es ambigua."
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
        previousDate > reference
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
    if (pending) {
      await assertCurrentWorkflow(pending);
      verify();
    }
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
    } catch (error) {
      vehicles[index] = vehicle;
      throw error;
    }
    verify();
    return { vehicle: cloneVehicle(updatedVehicle), resultado: "actualizado" };
  });
}



// Obtener vehículos con alertas de mantención
export function getVehiclesWithMaintenanceAlerts() {
  return vehicles
    .map(vehicle => ({ vehicle: cloneVehicle(vehicle), maintenance: getPreventiveNotice(vehicle) }))
    .filter(
      ({ maintenance }) =>
        maintenance.situacion === "datos_invalidos" ||
        maintenance.situacion === "datos_contradictorios" ||
        maintenance.estado === "Por vencer" ||
        maintenance.estado === "Requerida" ||
        maintenance.estado === "Vencida"
    );
}

// ==========================================
// ACTUALIZAR CICLO DE MANTENCIÓN PREVENTIVA
// ==========================================

export async function applyVehicleMaintenance(
  maintenance: Maintenance,
  checkClosure?: () => Promise<void>
): Promise<Vehicle> {
  const verify = captureSessionCheck();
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

    verify();
    if (maintenance.taskId && !checkClosure) throw new Error("Usa el cierre de mantención asociado a la tarea.");
    if (checkClosure) {
      await restoreVehicles(verify);
      await assertPendingRecord(maintenance);
      verify();
      await checkClosure();
      verify();
    }
    const index = uniquePreventiveIndex(vehicles, maintenance.vehicleId);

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
  if (maintenance.tipo !== "preventiva" ||
      vehicle.kilometrajeUltimaMantencion !== maintenance.kilometrajeMantencion ||
      vehicle.kilometrajeProximaMantencion !== maintenance.kilometrajeProximaMantencion) {
    throw new Error("El registro no coincide con el ciclo aplicado.");
  }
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
    const updatedVehicle: StoredVehicle = {
      ...vehicle,
      ...(maintenance.fechaProximaMantencion && nextMaintenanceDate
        ? { [rawMaintenance]: nextMaintenanceDate.toISOString() } : {}),

      kilometraje: currentKm,

      kilometrajeUltimaMantencion:
        maintenanceKm,

      kilometrajeProximaMantencion:
        nextKm,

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
  }).then(result => { verify(); return result; });
}
