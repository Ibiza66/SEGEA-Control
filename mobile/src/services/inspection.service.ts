import { santiagoDay } from "./vehicleDocuments";
import { historicalMapping, provisionalMapping } from "../config/operationalMappings";
import { isStoredInstant } from "../utils/dateFormatting";
import { assertChecklistContract, assertUniqueSeal, projectSeal } from "./inspectionChecklist";
import { requireOwnSeal, verifyStoredSeal, type StoredChecklist } from "./checklistStorage.service";
import AsyncStorage from "@react-native-async-storage/async-storage";

import { inspections } from "../data/inspections";

import {
  Inspection,
  ChecklistResult,
  InspectionResult,
  InspectionReviewStatus,
} from "../types/Inspection";

import {
  isLegacyInspection,
  canViewInspection,
  filterVisibleInspections,
} from "../utils/inspectionPermissions";

import { VehicleInspection } from "../types/VehicleInspections";

import {
  loadVehicleInspections,
  getVehicleInspections,
} from "./vehicleInspection.service";

import { captureSessionCheck, getCurrentUser } from "./auth.service";
import type { PendingInspectionWorkflow } from "../types/InspectionWorkflow";
import { captureStoredInspectionEvidence } from "./vehicle.service";
import { uniquePreventiveIndex } from "./preventiveMaintenance.service";
import type { ToleranceInput } from "../types/Inspection";
import { captureTolerance, validateTolerance } from "./maintenanceTolerance";

import {
  validateInspectionWorkflowInput,
} from "./inspectionWorkflowValidation.service";
import {
  readPendingInspectionWorkflow,
  validatePendingWorkflow,
  ACCREDITATION_KEY,
  accreditationReference,
  WORKFLOW_STORAGE_KEY,
} from "./inspectionWorkflowStorage.service";

const STORAGE_KEY = "inspections";

const MIGRATION_KEY = "inspections_migration_v1";
const BACKUP_KEY = "vehicleInspections_backup_v1";

const MIGRATION_V2_KEY = "inspections_migration_v2";
const BACKUP_V2_KEY = "vehicleInspections_backup_v2";
const RULES_VERSION = "1.0-provisional";

interface EvaluationResult {
  resultado: InspectionResult;
  motivos: string[];
}

export interface InspectionPersistenceResult {
  inspection: Inspection;
  resultado: "creada" | "ya_registrada";
}

// ==========================================
// CONTROL DE CONCURRENCIA
// ==========================================

let operationQueue: Promise<void> =
  Promise.resolve();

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

// ==========================================
// FUNCIONES AUXILIARES
// ==========================================

function cloneInspection(
  inspection: Inspection
): Inspection {
  return JSON.parse(
    JSON.stringify(inspection)
  );
}

function normalizeForComparison(
  value: unknown
): unknown {
  if (Array.isArray(value)) {
    return value.map(normalizeForComparison);
  }

  if (value !== null && typeof value === "object") {
    const source =
      value as Record<string, unknown>;

    const normalized: Record<string, unknown> =
      {};

    for (const key of Object.keys(source).sort()) {
      if (source[key] !== undefined) {
        normalized[key] =
          normalizeForComparison(source[key]);
      }
    }

    return normalized;
  }

  return value;
}

function sameData(
  first: unknown,
  second: unknown
): boolean {
  return (
    JSON.stringify(normalizeForComparison(first)) ===
    JSON.stringify(normalizeForComparison(second))
  );
}

// Datos originales que no deben modificarse
// durante una revisión posterior.
function getOriginalInspectionData(
  inspection: Inspection
) {
  return {
    id: inspection.id,
    vehicleId: inspection.vehicleId,

    trabajadorId: inspection.trabajadorId,
    trabajadorNombre: inspection.trabajadorNombre,
    trabajadorRut: inspection.trabajadorRut,

    proyectoId: inspection.proyectoId,
    proyectoNombre: inspection.proyectoNombre,

    fecha: inspection.fecha,
    evidenciaRevisionTecnica: inspection.evidenciaRevisionTecnica,
    evidenciaDocumental: inspection.evidenciaDocumental,
    evidenciaTolerancia: inspection.evidenciaTolerancia,
    estadoProgramacionPreventiva: inspection.estadoProgramacionPreventiva,
    identidadVehicular: inspection.identidadVehicular,

    kilometrajeActual:
      inspection.kilometrajeActual,

    kilometrajeAnterior:
      inspection.kilometrajeAnterior,

    kilometrajeProximaMantencion:
      inspection.kilometrajeProximaMantencion,

    observaciones: inspection.observaciones,

    checklist: inspection.checklist,
    fotos: inspection.fotos,

    versionChecklist:
      inspection.versionChecklist,
    versionCorrespondencias: inspection.versionCorrespondencias,
    vinculoChecklist: inspection.vinculoChecklist,

    origen: inspection.origen,
    legacyId: inspection.legacyId,
  };
}

function sameOriginalInspection(
  first: Inspection,
  second: Inspection
): boolean {
  return sameData(
    getOriginalInspectionData(first),
    getOriginalInspectionData(second)
  );
}

function requireWorker() {
  const user = getCurrentUser();

  if (
    !user?.activo ||
    user.rol !== "trabajador"
  ) {
    throw new Error(
      "Solo un trabajador activo puede registrar una inspección."
    );
  }

  return user;
}

function requirePersistencePermission(
  inspection: Inspection
) {
  const user = getCurrentUser();

  if (!user?.activo) {
    throw new Error(
      "Debes iniciar sesión para guardar una inspección."
    );
  }

  if (user.rol === "administrador") {
    return user;
  }

  if (
    user.rol === "trabajador" &&
    user.id === inspection.trabajadorId
  ) {
    return user;
  }

  throw new Error(
    "No tienes permisos para guardar esta inspección."
  );
}

async function requireMatchingPendingWorkflow(
  inspection: Inspection, baseline?: string
) {
  const pending =
    await readPendingInspectionWorkflow();

  if (!pending) {
    throw new Error(
      "No existe una operación pendiente para guardar esta inspección."
    );
  }
  if (baseline !== undefined && JSON.stringify(pending) !== baseline) {
    throw new Error("El marcador cambió durante la persistencia de la inspección.");
  }

  if (
    pending.inspection.id !== inspection.id
  ) {
    throw new Error(
      "La inspección no coincide con la operación pendiente."
    );
  }

  if (
    pending.iniciadoPorId !==
      inspection.trabajadorId ||
    pending.iniciadoPorNombre !==
      inspection.trabajadorNombre
  ) {
    throw new Error(
      "La autoría no coincide con la operación pendiente."
    );
  }

  if (
    !sameOriginalInspection(
      pending.inspection,
      inspection
    )
  ) {
    throw new Error(
      "Los datos originales no coinciden con la inspección pendiente."
    );
  }

  if (pending.inspection.vinculoChecklist && pending.registroEnvioSellado !== JSON.stringify(inspection)) {
    throw new Error("El contenido del envío sellado no coincide con el marcador.");
  }
  if (pending.intentos < 1) {
    throw new Error(
      "La operación pendiente aún no ha iniciado su ejecución."
    );
  }
  return pending;
}

function requireReviewer() {
  const user = getCurrentUser();

  if (
    !user?.activo ||
    (
      user.rol !== "inspector" &&
      user.rol !== "administrador"
    )
  ) {
    throw new Error(
      "No tienes permisos para revisar inspecciones."
    );
  }

  return { id: user.id, nombre: user.nombre, apellido: user.apellido, rol: user.rol };
}

// ==========================================
// ALMACENAMIENTO
// ==========================================

async function saveInspections() {
  await AsyncStorage.setItem(
    STORAGE_KEY,
    JSON.stringify(inspections)
  );
}

// ==========================================
// EVALUACIÓN AUTOMÁTICA
// ==========================================

export function evaluateChecklist(
  checklist: ChecklistResult[]
): EvaluationResult {
  const motivosRechazo: string[] = [];
  const motivosObservacion: string[] = [];
  const motivosEvaluacion: string[] = [];

  if (!checklist || checklist.length === 0) {
    return {
      resultado: "Por evaluar",
      motivos: [
        "El checklist no contiene respuestas.",
      ],
    };
  }

  for (const item of checklist) {
    const condicion = item.condicion;

    const criticidad =
      item.criticidad ?? "Por definir";

    if (!condicion) {
      motivosEvaluacion.push(
        `${item.item}: condición no registrada.`
      );

      continue;
    }

    if (condicion === "No aplica") {
      if (!item.motivoNoAplica?.trim()) {
        motivosEvaluacion.push(
          `${item.item}: falta justificar por qué no aplica.`
        );
      } else {
        motivosEvaluacion.push(
          `${item.item}: aplicabilidad pendiente de validar.`
        );
      }

      continue;
    }

    if (condicion === "Bueno") {
      continue;
    }

    if (!item.observacion?.trim()) {
      motivosEvaluacion.push(
        `${item.item}: falta registrar una observación.`
      );
    }

    if (condicion === "Malo") {
      if (criticidad === "Critico") {
        motivosRechazo.push(
          `${item.item}: falla crítica detectada.`
        );
      } else {
        motivosEvaluacion.push(
          `${item.item}: falla que requiere evaluación.`
        );
      }

      continue;
    }

    if (condicion === "Con observaciones") {
      if (criticidad === "No critico") {
        motivosObservacion.push(
          `${item.item}: ${item.observacion}`
        );
      } else {
        motivosEvaluacion.push(
          `${item.item}: observación que requiere evaluación.`
        );
      }
    }
  }

  if (motivosRechazo.length > 0) {
    return {
      resultado: "Rechazada",
      motivos: [
        ...motivosRechazo,
        ...motivosEvaluacion,
        ...motivosObservacion,
      ],
    };
  }

  if (motivosEvaluacion.length > 0) {
    return {
      resultado: "Por evaluar",
      motivos: [
        ...motivosEvaluacion,
        ...motivosObservacion,
      ],
    };
  }

  if (motivosObservacion.length > 0) {
    return {
      resultado: "Con observaciones",
      motivos: motivosObservacion,
    };
  }

  return {
    resultado: "Por evaluar",
    motivos: [
      "Checklist sin incidencias declaradas. Reglas de seguridad pendientes de validación.",
    ],
  };
}

export function getInspectionResult(
  inspection: Inspection
): InspectionResult {
  return (
    inspection.resultadoAutomatico ??
    "Por evaluar"
  );
}

export function getReviewStatus(
  inspection: Inspection
): InspectionReviewStatus {
  if (
    inspection.fechaRevision &&
    inspection.inspectorId
  ) {
    return "Revisada";
  }

  return (
    inspection.estadoRevision ??
    "Pendiente"
  );
}

function prepareNewInspection(
  inspection: Inspection
): Inspection {
  const evaluation = evaluateChecklist(
    inspection.checklist
  );

  return {
    ...inspection,

    resultadoAutomatico:
      evaluation.resultado,

    motivosResultado:
      evaluation.motivos,

    estadoRevision: "Pendiente",

    versionReglas: RULES_VERSION,

    estado: "Pendiente",

    inspector: "",
    inspectorId: undefined,
    inspectorNombre: undefined,
    inspectorRol: undefined,
    inspectorRut: undefined,

    fechaRevision: undefined,
    observacionesRevision: undefined,
    motivoRechazo: undefined,
  };
}

function validateLegacyInspection(
  value: unknown
): asserts value is VehicleInspection {
  if (
    value === null ||
    typeof value !== "object" ||
    Array.isArray(value)
  ) {
    throw new Error(
      "Se encontró una inspección histórica inválida."
    );
  }

  const legacy = value as Partial<VehicleInspection>;

  if (
    typeof legacy.id !== "string" ||
    !legacy.id.trim()
  ) {
    throw new Error(
      "Una inspección histórica no tiene un identificador válido."
    );
  }

  const prefix = `Inspección histórica ${legacy.id}:`;

  if (
    typeof legacy.vehicleId !== "string" ||
    !legacy.vehicleId.trim()
  ) {
    throw new Error(
      `${prefix} vehículo inválido.`
    );
  }

  if (typeof legacy.inspector !== "string") {
    throw new Error(
      `${prefix} inspector inválido.`
    );
  }

  if (
    typeof legacy.fecha !== "string" ||
    !legacy.fecha.trim()
  ) {
    throw new Error(
      `${prefix} fecha inválida.`
    );
  }

  if (
    legacy.estado !== "Pendiente" &&
    legacy.estado !== "Aprobada" &&
    legacy.estado !== "Rechazada"
  ) {
    throw new Error(
      `${prefix} estado inválido.`
    );
  }

  if (!Array.isArray(legacy.checklist)) {
    throw new Error(
      `${prefix} checklist inválido.`
    );
  }

  for (const item of legacy.checklist) {
    if (
      !item ||
      typeof item !== "object" ||
      typeof item.id !== "string" ||
      !item.id.trim() ||
      typeof item.descripcion !== "string" ||
      !item.descripcion.trim() ||
      typeof item.realizado !== "boolean"
    ) {
      throw new Error(
        `${prefix} contiene un elemento de checklist inválido.`
      );
    }
  }

  if (
    legacy.observaciones != null &&
    typeof legacy.observaciones !== "string"
  ) {
    throw new Error(
      `${prefix} observaciones inválidas.`
    );
  }

  if (
    legacy.fotos != null &&
    (
      !Array.isArray(legacy.fotos) ||
      !legacy.fotos.every(
        (foto) => typeof foto === "string"
      )
    )
  ) {
    throw new Error(
      `${prefix} fotografías inválidas.`
    );
  }
}

// ==========================================
// MIGRACIÓN DE INSPECCIONES ANTIGUAS
// ==========================================

function convertLegacyInspection(
  legacy: VehicleInspection
): Inspection {
  return {
    id: `LEGACY-${legacy.id}`,
    vehicleId: legacy.vehicleId,

    inspector: legacy.inspector,
    fecha: legacy.fecha,
    estado: legacy.estado,

    resultadoAutomatico: "Por evaluar",

    observaciones:
      legacy.observaciones ?? "",

    fotos: legacy.fotos ?? [],

    checklist: (legacy.checklist ?? []).map(
      (item) => ({
        item: item.descripcion,
        cumple: null,
        observacion: "",
        realizadoOriginal: item.realizado,
      })
    ),

    origen: "legacy",
    legacyId: legacy.id,
  };
}


async function migrateLegacyInspections() {
  const migratedV2 = await AsyncStorage.getItem(
    MIGRATION_V2_KEY
  );

  if (migratedV2 === "true") {
    return;
  }

  const migratedV1 = await AsyncStorage.getItem(
    MIGRATION_KEY
  );

  await loadVehicleInspections();

  const legacyInspections =
    getVehicleInspections();

  // Conservar el respaldo original V1.
  const existingBackupV1 =
    await AsyncStorage.getItem(BACKUP_KEY);

  if (existingBackupV1 === null) {
    await AsyncStorage.setItem(
      BACKUP_KEY,
      JSON.stringify(legacyInspections)
    );
  }

  // Crear un respaldo independiente para V2.
  const existingBackupV2 =
    await AsyncStorage.getItem(BACKUP_V2_KEY);

  if (existingBackupV2 === null) {
    await AsyncStorage.setItem(
      BACKUP_V2_KEY,
      JSON.stringify(legacyInspections)
    );
  }

  // Validar todos los registros antes de modificar
  // las inspecciones operacionales.
  const legacyIds = new Set<string>();

  for (const legacy of legacyInspections) {
    validateLegacyInspection(legacy);

    if (legacyIds.has(legacy.id)) {
      throw new Error(
        `Identificador histórico duplicado: ${legacy.id}.`
      );
    }

    legacyIds.add(legacy.id);
  }

  // Preparar los registros faltantes sin modificar
  // las inspecciones existentes.
  const pendingInspections: Inspection[] = [];

  for (const legacy of legacyInspections) {
    const existingInspection = inspections.find(
      (inspection) =>
        inspection.legacyId === legacy.id ||
        inspection.id === `LEGACY-${legacy.id}`
    );

    if (existingInspection) {
      if (
        existingInspection.origen !== "legacy" ||
        existingInspection.legacyId !== legacy.id ||
        existingInspection.vehicleId !== legacy.vehicleId
      ) {
        throw new Error(
          `Conflicto de identidad durante la migración histórica: ${legacy.id}.`
        );
      }

      continue;
    }

    pendingInspections.push(
      convertLegacyInspection(legacy)
    );
  }

  // Guardar únicamente si existen registros nuevos.
  if (pendingInspections.length > 0) {
    const previousInspections = [
      ...inspections,
    ];

    inspections.push(
      ...pendingInspections
    );

    try {
      await saveInspections();
    } catch (error) {
      inspections.splice(
        0,
        inspections.length,
        ...previousInspections
      );

      throw error;
    }
  }

  // Mantener compatibilidad con la migración V1.
  if (migratedV1 !== "true") {
    await AsyncStorage.setItem(
      MIGRATION_KEY,
      "true"
    );
  }

  // Marcar V2 como completada solamente después
  // de persistir correctamente los registros.
  await AsyncStorage.setItem(
    MIGRATION_V2_KEY,
    "true"
  );
}

// ==========================================
// CARGA DE INSPECCIONES
// ==========================================

// Función interna sin cola.
// Solo se invoca desde operaciones serializadas.
async function restoreInspections() {
  const data = await AsyncStorage.getItem(
    STORAGE_KEY
  );

  if (data !== null) {
    const parsed = JSON.parse(data);

    if (!Array.isArray(parsed)) {
      throw new Error(
        "El almacenamiento de inspecciones no es válido."
      );
    }

    inspections.splice(
      0,
      inspections.length,
      ...parsed
    );
  } else {
    await saveInspections();
  }

  await migrateLegacyInspections();
}

export async function loadInspections() {
  return runExclusive(async () => {
    await restoreInspections();
  });
}

// ==========================================
// CONSULTAS
// ==========================================

export function getInspections(): Inspection[] {
  return inspections.map(cloneInspection);
}

// No inicializar, migrar ni exponer inspecciones al comprobar una referencia.
export function verifyPreventiveCheckIn(id: string, vehicleId: string, original?: Inspection): Promise<void> {
  const verify = captureSessionCheck();
  return runExclusive(async () => {
    verify();
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    verify();
    const records = raw === null ? [] : JSON.parse(raw);
    const index = Array.isArray(records) ? uniquePreventiveIndex(records, id) : -1;
    const check: Inspection | undefined = index < 0 ? undefined : records[index];
    const user = getCurrentUser();
    if (!check || check.origen !== "check-in" || isLegacyInspection(check) ||
        check.vehicleId !== vehicleId || (original && !sameOriginalInspection(check, original)) ||
        (check.identidadVehicular !== undefined && check.identidadVehicular?.vehicleId !== vehicleId) ||
        typeof check.trabajadorId !== "string" || !check.trabajadorId.trim() ||
        !user?.activo || (user.rol !== "administrador" &&
          (user.rol !== "trabajador" || check.trabajadorId !== user.id))) {
      throw new Error("Inspección no autorizada.");
    }
    validateTolerance(check);
    assertChecklistContract(check);
    if (check.vinculoChecklist) {
      assertUniqueSeal(records, check);
      await verifyStoredSeal(check);
      verify();
    }
  });
}

export function getInspectionById(
  id: string
): Inspection | undefined {
  const inspection = inspections.find(
    (item) => item.id === id
  );

  return inspection
    ? cloneInspection(inspection)
    : undefined;
}


export function getInspectionsByVehicleId(
  vehicleId: string
): Inspection[] {
  return inspections
    .filter(
      (inspection) =>
        String(inspection.vehicleId) ===
        String(vehicleId)
    )
    .map(cloneInspection);
}

// ==========================================
// CONSULTAS AUTORIZADAS DE INSPECCIONES
// ==========================================

export function getVisibleInspections(): Inspection[] {
  const user = getCurrentUser();

  return filterVisibleInspections(
    user,
    getInspections()
  );
}

export function getVisibleInspectionById(
  id: string
): Inspection | undefined {
  const user = getCurrentUser();

  if (!user?.activo) {
    return undefined;
  }

  const inspection = getInspectionById(id);

  if (
    !inspection ||
    (inspection.evidenciaDocumental !== undefined && uniquePreventiveIndex(inspections, id) < 0) ||
    !canViewInspection(user, inspection)
  ) {
    return undefined;
  }

  return inspection;
}

export function getVisibleInspectionsByVehicleId(
  vehicleId: string
): Inspection[] {
  const user = getCurrentUser();

  return filterVisibleInspections(
    user,
    getInspectionsByVehicleId(vehicleId)
  );
}


export function getInspectionsByWorkerId(
  trabajadorId: string
): Inspection[] {
  return inspections
    .filter(
      (inspection) =>
        inspection.trabajadorId === trabajadorId
    )
    .map(cloneInspection);
}

export function getPendingInspections(): Inspection[] {
  return inspections
    .filter(
      (inspection) =>
        getReviewStatus(inspection) ===
        "Pendiente"
    )
    .map(cloneInspection);
}

export function getInspectionsByResult(
  resultado: InspectionResult
): Inspection[] {
  return inspections
    .filter(
      (inspection) =>
        getInspectionResult(inspection) ===
        resultado
    )
    .map(cloneInspection);
}
// ==========================================
// PERSISTENCIA INTERNA
// ==========================================

async function insertInspection(
  inspection: Inspection
): Promise<Inspection> {
  const newInspection =
    prepareNewInspection(
      cloneInspection(inspection)
    );

  inspections.push(newInspection);

  try {
    await saveInspections();

    return cloneInspection(newInspection);
  } catch (error) {
    const index =
      inspections.indexOf(newInspection);

    if (index !== -1) {
      inspections.splice(index, 1);
    }

    throw error;
  }
}

// ==========================================
// REGISTRO COMPATIBLE CON CHECK-IN ACTUAL
// ==========================================

type Channel = "direct" | "workflow";
type Preparation = {
  channel: Channel;
  controls?: ToleranceInput;
  input: Inspection;
  ready: Promise<Inspection>;
};

// Solo operaciones sin confirmar en este proceso. Nunca expulsar un envío
// fallido para recalcularlo silenciosamente al reintentar.
const preparations = new Map<string, Preparation>();
const MAX_PREPARATIONS = 32;

function release(entry: Preparation) {
  if (preparations.get(entry.input.id) === entry) preparations.delete(entry.input.id);
}

export function verifyInspectionAuthor(input: Inspection) {
  const user = requireWorker();
  if (input.trabajadorId !== user.id) {
    throw new Error("No puedes registrar inspecciones de otro trabajador.");
  }
  if (input.trabajadorNombre !== `${user.nombre} ${user.apellido}`.trim()) {
    throw new Error("El nombre del trabajador no coincide con la sesión activa.");
  }
  return user;
}

async function captureSubmission(input: Inspection, channel: Channel, verify: () => void, controls?: ToleranceInput) {
  const pending = await readPendingInspectionWorkflow();
  verify();
  if (pending && (channel === "workflow" || pending.inspection.id === input.id)) {
    throw new Error("Existe una inspección pendiente con este identificador.");
  }
  // No mantener la cola de inspecciones mientras se espera a la de vehículos.
  await loadInspections();
  verify();
  assertUniqueSeal(inspections, input);
  if (uniquePreventiveIndex([...inspections, input], input.id) < 0) {
    throw new Error("Ya existe una inspección con este identificador.");
  }
  const { objetivoPreventivo, registro, kilometrajeAnterior, ...evidence } = await captureStoredInspectionEvidence(
    input.vehicleId, input.kilometrajeActual, verify, !!input.vinculoChecklist
  );
  verify();
  const evidenciaTolerancia = captureTolerance(input, objetivoPreventivo, controls);
  const captured = {
    ...input, ...evidence, evidenciaTolerancia,
    versionCorrespondencias: provisionalMapping.versionCorrespondencias,
    ...(input.vinculoChecklist && { kilometrajeAnterior }),
    kilometrajeProximaMantencion: objetivoPreventivo,
    ...(registro && { evidenciaDocumental: {
      version: 1 as const, inspectionId: input.id, vehicleId: input.vehicleId, registro,
      fechaEvaluacion: evidence.evidenciaRevisionTecnica.fechaEvaluacion,
      diaEvaluacion: santiagoDay(evidence.evidenciaRevisionTecnica.fechaEvaluacion),
    } }),
  };
  historicalMapping(captured);
  if (input.vinculoChecklist) {
    await verifyStoredSeal(captured);
    verify();
  }
  return captured;
}

async function reserve(inspection: Inspection, channel: Channel, verify: () => void, answers?: ToleranceInput) {
  verify();
  const controls = answers === undefined ? undefined : { ...answers };
  const input = cloneInspection({
    ...inspection, evidenciaDocumental: undefined, evidenciaRevisionTecnica: undefined, identidadVehicular: undefined, evidenciaTolerancia: undefined,
    kilometrajeProximaMantencion: undefined, estadoProgramacionPreventiva: undefined,
    versionCorrespondencias: undefined,
  });
  verifyInspectionAuthor(input);
  validateInspectionWorkflowInput(input);
  if (channel === "direct" && input.vinculoChecklist) {
    throw new Error("Un checklist sellado requiere el coordinador recuperable.");
  }
  let entry = preparations.get(input.id);
  if (entry) {
    if (entry.channel !== channel || !sameData(entry.input, input) || !sameData(entry.controls, controls)) {
      throw new Error("El identificador ya corresponde a otro envío.");
    }
  } else {
    if (preparations.size >= MAX_PREPARATIONS) {
      throw new Error("Hay demasiadas inspecciones sin confirmar. Reintenta los envíos pendientes.");
    }
    entry = { channel, input, controls, ready: captureSubmission(input, channel, verify, controls) };
    preparations.set(input.id, entry);
  }
  let snapshot: Inspection;
  try {
    snapshot = await entry.ready;
  } catch (error) {
    release(entry);
    throw error;
  }
  verify();
  return { entry, snapshot };
}

export async function prepareInspectionSubmission(inspection: Inspection, controls?: ToleranceInput) {
  const verify = captureSessionCheck();
  const { entry, snapshot } = await reserve(inspection, "direct", verify, controls);
  verify();
  return {
    inspection: cloneInspection(snapshot),
    save: () => savePreparedInspection(entry, snapshot),
    matches: (stored: Inspection) => sameOriginalInspection(stored, snapshot),
  };
}

export async function addInspection(inspection: Inspection, controls?: ToleranceInput) {
  const verify = captureSessionCheck();
  const submission = await prepareInspectionSubmission(inspection, controls);
  verify();
  await submission.save();
  verify();
}

async function savePreparedInspection(entry: Preparation, snapshot: Inspection) {
  const verify = captureSessionCheck();
  verifyInspectionAuthor(snapshot);
  return runExclusive(async () => {
    verify();
    await restoreInspections();
    verify();
    verifyInspectionAuthor(snapshot);
    if (preparations.get(snapshot.id) !== entry || uniquePreventiveIndex([...inspections, snapshot], snapshot.id) < 0) {
      release(entry);
      throw new Error("Ya existe una inspección con este identificador.");
    }
    await insertInspection(cloneInspection(snapshot));
    release(entry);
    verify();
  });
}

// El coordinador serializa la creación del marcador. Una vez persistido,
// la recuperación usa su copia durable y, si corresponde, contrasta el sello original.
export async function persistInitialWorkflow(inspection: Inspection, controls?: ToleranceInput) {
  const input = cloneInspection(inspection);
  if (input.vinculoChecklist !== undefined) throw new Error("Vínculo de checklist externo no permitido.");
  return createInitialMarker(input, controls);
}

export type SealedSubmission = Readonly<{
  fecha: string;
  kilometrajeActual: number;
  observaciones: string;
}>;

export async function persistSealedWorkflow(seal: StoredChecklist, details: SealedSubmission, controls?: ToleranceInput) {
  const { fecha, kilometrajeActual, observaciones } = details;
  requireOwnSeal(seal);
  if (!isStoredInstant(fecha) || typeof observaciones !== "string") {
    throw new Error("Datos de envío del checklist inválidos.");
  }
  return createInitialMarker({
    ...projectSeal(seal), fecha, kilometrajeActual, observaciones,
    estado: "Pendiente", estadoRevision: "Pendiente", inspector: "", origen: "check-in",
  }, controls);
}

async function createInitialMarker(inspection: Inspection, controls?: ToleranceInput) {
  const verify = captureSessionCheck();
  const { entry, snapshot } = await reserve(inspection, "workflow", verify, controls);
  verify();
  const author = verifyInspectionAuthor(snapshot);
  const evidence = snapshot.evidenciaRevisionTecnica;
  if (!evidence) throw new Error("Falta la evidencia de la inspección.");
  const workflow: PendingInspectionWorkflow = {
    version: 1,
    versionAcreditacion: 2,
    cantidadAjustes: 0,
    inspection: cloneInspection(snapshot),
    ...(snapshot.vinculoChecklist && { registroEnvioSellado: JSON.stringify(snapshot) }),
    ...(snapshot.evidenciaDocumental && { registroDocumentalOriginal: JSON.stringify(snapshot.evidenciaDocumental) }),
    ...(snapshot.evidenciaTolerancia && { objetivoTolerancia: snapshot.evidenciaTolerancia.objetivo }),
    etapa: "pendiente",
    acreditacion: { etapa: "pendiente" },
    fechaInicio: evidence.fechaEvaluacion,
    fechaActualizacion: evidence.fechaEvaluacion,
    intentos: 0,
    iniciadoPorId: author.id,
    iniciadoPorNombre: `${author.nombre} ${author.apellido}`.trim(),
  };
  validatePendingWorkflow(workflow);
  await runExclusive(async () => {
    if (snapshot.vinculoChecklist) {
      verify();
      await restoreInspections();
      verify();
      assertUniqueSeal(inspections, snapshot);
      await verifyStoredSeal(snapshot);
      verify();
    }
    const pending = await readPendingInspectionWorkflow();
    verify();
    if (pending || uniquePreventiveIndex([...inspections, snapshot], snapshot.id) < 0) {
      throw new Error("Ya existe una operación pendiente o una inspección con este identificador.");
    }
    const serialized = JSON.stringify(workflow);
    const reference = accreditationReference(workflow);
    await AsyncStorage.setItem(ACCREDITATION_KEY, reference);
    verify();
    const storedReference = await AsyncStorage.getItem(ACCREDITATION_KEY);
    verify();
    if (storedReference !== reference) throw new Error("No se confirmó el contrato de acreditación.");
    try {
      await AsyncStorage.setItem(WORKFLOW_STORAGE_KEY, serialized);
    } catch (error) {
      if (snapshot.vinculoChecklist && await AsyncStorage.getItem(WORKFLOW_STORAGE_KEY) === serialized) {
        release(entry);
      }
      throw error;
    }
    if (snapshot.vinculoChecklist) {
      release(entry);
      verify();
      const confirmed = await readPendingInspectionWorkflow();
      verify();
      if (JSON.stringify(confirmed) !== serialized) throw new Error("No se confirmó el marcador sellado.");
    }
  });
  if (!snapshot.vinculoChecklist) release(entry);
  verify();
  return workflow;
}

// ==========================================
// PERSISTENCIA IDEMPOTENTE DEL COORDINADOR
// ==========================================

export async function persistWorkflowInspection(
  inspection: Inspection, expected?: PendingInspectionWorkflow
): Promise<InspectionPersistenceResult> {
  const checkSession = captureSessionCheck();
  const baseline = JSON.stringify(expected);
  const snapshot =
    cloneInspection(inspection);

  const initialUser =
    requirePersistencePermission(snapshot);

  const initialUserId =
    initialUser.id;

  const initialUserRole =
    initialUser.rol;

  return runExclusive(async () => {

    // ========================================
    // 1. VERIFICAR SESIÓN Y PERMISOS
    // ========================================

    function verifyPersistenceSession() {
      checkSession();
      const user = getCurrentUser();

      if (
        !user?.activo ||
        user.id !== initialUserId ||
        user.rol !== initialUserRole
      ) {
        throw new Error(
          "La sesión cambió durante la persistencia."
        );
      }

      return requirePersistencePermission(
        snapshot
      );
    }

    verifyPersistenceSession();

    // ========================================
    // 2. COMPROBAR EL MARCADOR ANTES DE USAR SU INSTANTE ORIGINAL
    // ========================================

    const originalMarker = await requireMatchingPendingWorkflow(
      snapshot, baseline
    );

    verifyPersistenceSession();
    // 3. Validar la inspección con la referencia persistida.
    validateInspectionWorkflowInput(snapshot, originalMarker);

    // ========================================
    // 4. RESTAURAR INSPECCIONES
    // ========================================

    await restoreInspections();

    verifyPersistenceSession();

    // Confirmar nuevamente el marcador
    // después de cargar el almacenamiento.

    const currentMarker = await requireMatchingPendingWorkflow(
      snapshot, baseline
    );

    const user =
      verifyPersistenceSession();

    // ========================================
    // 5. COMPROBAR REGISTRO EXISTENTE
    // ========================================

    const index = uniquePreventiveIndex(inspections, snapshot.id);
    if (index < 0 && uniquePreventiveIndex([...inspections, snapshot], snapshot.id) < 0) {
      throw new Error("Inspección no autorizada.");
    }
    const existing = inspections[index];
    assertUniqueSeal(inspections, snapshot);

    if (existing) {
      if (
        existing.origen !== "check-in" ||
        !sameOriginalInspection(
          existing,
          snapshot
        )
      ) {
        throw new Error(
          "Existe una inspección con el mismo identificador y datos diferentes."
        );
      }

      // Conservar el registro original,
      // incluyendo su resultado automático
      // y cualquier revisión posterior.

      return {
        inspection:
          cloneInspection(existing),

        resultado: "ya_registrada",
      };
    }

    // ========================================
    // 6. VALIDAR AUTORÍA DEL TRABAJADOR
    // ========================================

    if (currentMarker.etapa !== "pendiente") {
      throw new Error("No se encontró la inspección confirmada por el marcador.");
    }
    if (user.rol === "trabajador") {
      const workerName =
        `${user.nombre} ${user.apellido}`.trim();

      if (
        snapshot.trabajadorNombre !==
        workerName
      ) {
        throw new Error(
          "El nombre del trabajador no coincide con la sesión."
        );
      }
    }

    // ========================================
    // 7. PERSISTIR INSPECCIÓN
    // ========================================

    verifyPersistenceSession();

    const savedInspection =
      await insertInspection(snapshot);

    verifyPersistenceSession();
    return {
      inspection: savedInspection,
      resultado: "creada",
    };
  });
}

// ==========================================
// REVISIÓN AUTORIZADA
// ==========================================

export async function updateInspection(
  inspection: Inspection
) {
  const user = requireReviewer();
  const checkSession = captureSessionCheck();

  const snapshot =
    cloneInspection(inspection);

  return runExclusive(async () => {
    checkSession();
    await restoreInspections();
    checkSession();

    const index = uniquePreventiveIndex(inspections, snapshot.id);

    if (index === -1) {
      throw new Error(
        "No se encontró la inspección."
      );
    }
    const previousInspection =
      inspections[index];

    // Los registros históricos se conservan
    // exclusivamente para consulta.
    if (isLegacyInspection(previousInspection)) {
      throw new Error(
        "No se permite modificar ni revisar una inspección histórica."
      );
    }

    if (
      previousInspection.estado !==
        "Pendiente" ||
      getReviewStatus(previousInspection) ===
        "Revisada"
    ) {
      throw new Error(
        "La inspección ya fue revisada."
      );
    }



    if (
      !sameOriginalInspection(
        previousInspection,
        snapshot
      )
    ) {
      throw new Error(
        "No se pueden modificar los datos originales de la inspección."
      );
    }

    if (
      snapshot.estado !== "Aprobada" &&
      snapshot.estado !== "Rechazada"
    ) {
      throw new Error(
        "El estado de revisión no es válido."
      );
    }

    if (snapshot.estado === "Aprobada") {
      const allCompliant =
        previousInspection.checklist.length > 0 &&
        previousInspection.checklist.every(
          (item) => item.cumple === true
        );

      if (!allCompliant) {
        throw new Error(
          "No se puede aprobar una inspección con puntos sin cumplimiento."
        );
      }

      if (
        getInspectionResult(
          previousInspection
        ) === "Rechazada"
      ) {
        throw new Error(
          "La inspección contiene un resultado automático de rechazo."
        );
      }
    }

    const rejectionReason =
      snapshot.motivoRechazo?.trim();

    if (
      snapshot.estado === "Rechazada" &&
      !rejectionReason
    ) {
      throw new Error(
        "Debes registrar el motivo del rechazo."
      );
    }

    const reviewerName = [user.nombre, user.apellido]
      .filter((part) => typeof part === "string" && part.trim())
      .map((part) => part.trim()).join(" ");

    // Construir la revisión a partir del
    // registro persistido, no del formulario.
    const updatedInspection: Inspection = {
      ...previousInspection,

      estado: snapshot.estado,

      estadoRevision: "Revisada",

      inspector: previousInspection.inspector || reviewerName,
      inspectorId: user.id,
      inspectorNombre: reviewerName,
      inspectorRol: user.rol,

      fechaRevision:
        new Date().toISOString(),

      observacionesRevision:
        snapshot.observacionesRevision?.trim() ??
        "",

      motivoRechazo:
        snapshot.estado === "Rechazada"
          ? rejectionReason
          : undefined,
    };

    inspections[index] =
      updatedInspection;

    try {
      await saveInspections();
    } catch (error) {
      inspections[index] =
        previousInspection;

      throw error;
    }
  });
}

// ==========================================
// ELIMINACIÓN RESTRINGIDA
// ==========================================

export async function deleteInspection(
  id: string
) {
  const initialUser = getCurrentUser();

  if (
    !initialUser?.activo ||
    initialUser.rol !== "administrador"
  ) {
    throw new Error(
      "Solo un administrador puede eliminar inspecciones."
    );
  }

  return runExclusive(async () => {
    await restoreInspections();

    const user = getCurrentUser();

    if (
      !user?.activo ||
      user.rol !== "administrador" ||
      user.id !== initialUser.id
    ) {
      throw new Error(
        "La sesión cambió durante la operación."
      );
    }

    const index = inspections.findIndex(
      (item) => item.id === id
    );

    if (index === -1) {
      return;
    }

    // Preservar el historial operativo.
    // Una futura anulación deberá quedar auditada.
    throw new Error(
      "No se permite eliminar físicamente una inspección registrada."
    );
  });
}
