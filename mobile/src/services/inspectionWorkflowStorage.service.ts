import { sameDocumentInstant, validDocumentLink } from "./vehicleDocuments";
import AsyncStorage from "@react-native-async-storage/async-storage";

import type {
  PendingInspectionWorkflow,
  InspectionWorkflowStage,
  WorkflowClockAdjustment,
} from "../types/InspectionWorkflow";
import { isStoredInstant } from "../utils/dateFormatting";

import { validStoredIdentity } from "../utils/inspectionVehicleIdentity";
import { validateTolerance } from "./maintenanceTolerance";
import { verifyStoredSeal } from "./checklistStorage.service";
import { assertChecklistContract } from "./inspectionChecklist";
import { historicalMapping } from "../config/operationalMappings";
import { validateInspectionWorkflowInput } from "./inspectionWorkflowValidation.service";
import { captureSessionCheck, getCurrentUser } from "./auth.service";

export const WORKFLOW_STORAGE_KEY = "pending_inspection_workflow_v1";
export const ACCREDITATION_KEY = "pending_inspection_accreditation_v2";

// Una sola referencia local para la única operación activa. El alta siguiente
// la sustituye únicamente después de comprobar que no hay marcador pendiente.
export function accreditationReference(row: PendingInspectionWorkflow) {
  return JSON.stringify([2, row.inspection.id, row.inspection.vehicleId, row.iniciadoPorId,
    row.fechaInicio, !!row.inspection.vinculoChecklist, !!row.inspection.evidenciaDocumental,
    !!row.inspection.evidenciaTolerancia, !!row.inspection.evidenciaRevisionTecnica,
    // Conservar exactamente la referencia anterior para marcadores sin esta captura.
    ...(row.inspection.estadoProgramacionPreventiva === undefined ? [] : [
      row.inspection.estadoProgramacionPreventiva, row.inspection.kilometrajeProximaMantencion,
      row.inspection.kilometrajeActual,
    ]),
    ...(row.inspection.versionCorrespondencias === undefined ? [] : [
      row.inspection.versionChecklist, row.inspection.versionCorrespondencias,
    ])]);
}

// Solo se prepara esta segunda referencia al acreditar una lectura conservada.
// Si falla la escritura del marcador, sigue vigente la etapa anterior, nunca
// se toma una referencia preparada como autorización para avanzar.
function readingReference(row: PendingInspectionWorkflow, previous: PendingInspectionWorkflow) {
  return JSON.stringify([accreditationReference(row), row.registroLecturaConservada,
    previous.versionAcreditacion ?? null]);
}

function checkReference(row: PendingInspectionWorkflow, reference: string | null) {
  const contract = accreditationReference(row);
  if (row.versionAcreditacion === undefined && reference === null) return;
  if (row.versionAcreditacion === 2 && !row.registroLecturaConservada && reference === contract) return;
  if (reference) {
    const prepared: unknown = JSON.parse(reference);
    if (Array.isArray(prepared) && prepared.length === 3 && prepared[0] === contract &&
        typeof prepared[1] === "string" && prepared[1] && (prepared[2] === null || prepared[2] === 2)) {
      if (row.versionAcreditacion === 2 && row.registroLecturaConservada === prepared[1]) return;
      if (row.etapa === "inspeccion_guardada" && row.resultadoKilometraje === undefined &&
          row.registroLecturaConservada === undefined && prepared[2] === (row.versionAcreditacion ?? null)) return;
    }
  }
  throw new Error("La versión de acreditación no corresponde a la operación registrada.");
}

// Testigo local de la primera confirmación. Permite detectar la sustitución
// completa por otra lectura real, incluso si después cambia el odómetro.
export function retainedReadingRecord(row: PendingInspectionWorkflow): string {
  return JSON.stringify([row.inspection.id, row.inspection.vehicleId, row.iniciadoPorId,
    row.fechaInicio, row.acreditacion?.kilometraje]);
}

const VALID_STAGES: readonly InspectionWorkflowStage[] = [
  "pendiente",
  "inspeccion_guardada",
  "kilometraje_procesado",
  "preventiva_sincronizada",
  "correctiva_sincronizada",
];

function markerInstant(value: unknown): value is string {
  return typeof value === "string" && isStoredInstant(value) && Number.isFinite(Date.parse(value));
}

function validateClockHistory(workflow: Partial<PendingInspectionWorkflow>) {
  if (workflow.ajustesReloj === undefined) return;
  const invalid = () => new Error("El historial de regularizaciones del reloj es inválido.");
  if (!Array.isArray(workflow.ajustesReloj) || !workflow.ajustesReloj.length) throw invalid();
  let lastAttempt = 0;
  let lastStage = -1;
  for (const event of workflow.ajustesReloj) {
    const stage = VALID_STAGES.indexOf(event?.etapa);
    if (!event || !Number.isSafeInteger(event.intento) || event.intento < 1 ||
        event.intento > workflow.intentos! || stage < 0 || stage > VALID_STAGES.indexOf(workflow.etapa!) ||
        event.intento < lastAttempt || stage < lastStage ||
        (event.intento === lastAttempt && stage === lastStage) ||
        !markerInstant(event.horaLocal) || !["trabajador", "administrador"].includes(event.rol) ||
        !event.motivo || event.motivo !== adjustmentReason(event.anterior, event.horaLocal, workflow.fechaInicio!)) throw invalid();
    lastStage = stage;
    lastAttempt = event.intento;
  }
}

export function adjustmentReason(previous: unknown, local: string, start: string):
  WorkflowClockAdjustment["motivo"] | undefined {
  if (previous === undefined) return "ausente";
  if (!markerInstant(previous)) return "invalida";
  if (Date.parse(previous) > Date.parse(local)) return "retroceso";
  if (Date.parse(previous) < Date.parse(start)) return "anterior_al_inicio";
}

function isNonEmptyString(
  value: unknown
): value is string {
  return (
    typeof value === "string" &&
    value.trim().length > 0
  );
}

export function validatePendingWorkflow(
  value: unknown
): asserts value is PendingInspectionWorkflow {
  validateRecord(value, false);
}

function validateRecord(value: unknown, reading: boolean): asserts value is PendingInspectionWorkflow {
  if (!value || typeof value !== "object") {
    throw new Error(
      "La operación pendiente no tiene un formato válido."
    );
  }

  const workflow =
    value as Partial<PendingInspectionWorkflow>;

  if (workflow.version !== 1) {
    throw new Error(
      "La versión de la operación pendiente no es compatible."
    );
  }

  if (
    !workflow.inspection ||
    !isNonEmptyString(workflow.inspection.id) ||
    !isNonEmptyString(workflow.inspection.vehicleId) ||
    workflow.inspection.origen !== "check-in" ||
    !Array.isArray(workflow.inspection.checklist)
  ) {
    throw new Error(
      "La inspección pendiente no tiene un formato válido."
    );
  }

  assertChecklistContract(workflow.inspection);
  historicalMapping(workflow.inspection);
  if (workflow.versionAcreditacion !== undefined || workflow.cantidadAjustes !== undefined) {
    const proof = workflow.acreditacion;
    if (workflow.versionAcreditacion !== 2 || !proof || proof.etapa !== workflow.etapa ||
        workflow.cantidadAjustes !== (workflow.ajustesReloj?.length ?? 0) ||
        (workflow.resultadoKilometraje === "historico_conservado" &&
          (!workflow.registroLecturaConservada || !proof.kilometraje?.inspeccionOrigenId))) {
      throw new Error("Contrato de acreditación incompleto o incompatible.");
    }
  }
  if (workflow.registroLecturaConservada !== undefined &&
      (workflow.resultadoKilometraje !== "historico_conservado" ||
       workflow.acreditacion?.kilometraje?.resultado !== "historico_conservado" ||
       workflow.registroLecturaConservada !== retainedReadingRecord(workflow as PendingInspectionWorkflow))) {
    throw new Error("Cambió la acreditación histórica del kilometraje.");
  }
  if (workflow.inspection.vinculoChecklist) {
    validateInspectionWorkflowInput(workflow.inspection, workflow as PendingInspectionWorkflow);
    if (workflow.registroEnvioSellado !== JSON.stringify(workflow.inspection) ||
        !workflow.inspection.identidadVehicular || !workflow.inspection.evidenciaRevisionTecnica) {
      throw new Error("Se alteró el envío sellado.");
    }
  } else if (workflow.registroEnvioSellado !== undefined) {
    throw new Error("Falta el vínculo del checklist sellado.");
  }

  // Detecta pérdida o sustitución parcial. No autentica el almacenamiento local.
  if (workflow.registroDocumentalOriginal !== JSON.stringify(workflow.inspection.evidenciaDocumental)) {
    throw new Error("Cambió la evidencia documental de la operación.");
  }
  if (workflow.inspection.evidenciaDocumental !== undefined &&
      (!validDocumentLink(workflow.inspection) ||
       !sameDocumentInstant(workflow.inspection.evidenciaDocumental.fechaEvaluacion, workflow.fechaInicio) ||
       !sameDocumentInstant(workflow.inspection.evidenciaRevisionTecnica?.fechaEvaluacion, workflow.fechaInicio))) {
    throw new Error("Evidencia documental incompatible con la operación.");
  }
  validateTolerance(workflow.inspection);
  if (workflow.objetivoTolerancia !== workflow.inspection.evidenciaTolerancia?.objetivo) {
    throw new Error("La evidencia no coincide con el objetivo de tolerancia del marcador.");
  }
  if (workflow.inspection.identidadVehicular !== undefined &&
      (!validStoredIdentity(workflow.inspection) ||
       workflow.inspection.identidadVehicular.capturedAt !== workflow.fechaInicio)) {
    throw new Error("La identidad vehicular del marcador es incompatible.");
  }

  if (
    !workflow.etapa ||
    !VALID_STAGES.includes(workflow.etapa)
  ) {
    throw new Error(
      "La etapa de la operación pendiente no es válida."
    );
  }

  // Solo la última actualización admite regularización. Nunca suplir el inicio.
  if (!markerInstant(workflow.fechaInicio) || (!reading && !markerInstant(workflow.fechaActualizacion))) {
    throw new Error(
      "Las fechas de la operación pendiente no son válidas."
    );
  }

  validateClockHistory(workflow);

  if (
    typeof workflow.intentos !== "number" ||
    !Number.isSafeInteger(workflow.intentos) ||
    workflow.intentos < 0
  ) {
    throw new Error(
      "El número de intentos no es válido."
    );
  }

  if (
    !isNonEmptyString(workflow.iniciadoPorId) ||
    !isNonEmptyString(workflow.iniciadoPorNombre)
  ) {
    throw new Error(
      "La operación pendiente no tiene un responsable válido."
    );
  }

  if (
  workflow.inspection.trabajadorId !==
  workflow.iniciadoPorId
) {
  throw new Error(
    "El responsable no coincide con el trabajador de la inspección."
  );
}

if (
  !isNonEmptyString(
    workflow.inspection.trabajadorNombre
  ) ||
  workflow.inspection.trabajadorNombre !==
    workflow.iniciadoPorNombre
) {
  throw new Error(
    "El nombre del responsable no coincide con el trabajador de la inspección."
  );
}
}

export async function readPendingInspectionWorkflow():
  Promise<PendingInspectionWorkflow | null> {
  const verify = captureSessionCheck();
  const raw = await AsyncStorage.getItem(WORKFLOW_STORAGE_KEY);

  if (raw === null) {
    return null;
  }

  let parsed: unknown;

  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error(
      "No se pudo interpretar la operación pendiente de inspección."
    );
  }

  validateRecord(parsed, true);
  verify();
  const reference = await AsyncStorage.getItem(ACCREDITATION_KEY);
  verify();
  checkReference(parsed, reference);
  if (parsed.inspection.vinculoChecklist) {
    verify();
    requireOwner(parsed);
    await verifyStoredSeal(parsed.inspection);
    verify();
    const current = await AsyncStorage.getItem(WORKFLOW_STORAGE_KEY);
    verify();
    if (current !== raw) throw new Error("El marcador cambió durante la verificación del checklist.");
  }

  return parsed;
}
// ==========================================
// PROTECCIÓN DE OPERACIONES PENDIENTES
// ==========================================

function normalizeForComparison(
  value: unknown
): unknown {
  if (Array.isArray(value)) {
    return value.map(normalizeForComparison);
  }

  if (
    value !== null &&
    typeof value === "object"
  ) {
    const source =
      value as Record<string, unknown>;

    const normalized:
      Record<string, unknown> = {};

    for (
      const key of Object.keys(source).sort()
    ) {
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
    JSON.stringify(
      normalizeForComparison(first)
    ) ===
    JSON.stringify(
      normalizeForComparison(second)
    )
  );
}

function validateWorkflowTransition(
  previous: PendingInspectionWorkflow,
  next: PendingInspectionWorkflow
): void {

  // No sustituir una operación pendiente
  // por otra inspección.

  if (
    previous.inspection.id !==
    next.inspection.id
  ) {
    throw new Error(
      "No se puede sobrescribir una inspección pendiente con otra diferente."
    );
  }

  // Proteger la identidad original.

  if (
    previous.iniciadoPorId !==
      next.iniciadoPorId ||
    previous.iniciadoPorNombre !==
      next.iniciadoPorNombre
  ) {
    throw new Error(
      "No se puede modificar el responsable de una operación pendiente."
    );
  }

  // Proteger los datos originales.

  if (
    (previous.versionAcreditacion !== next.versionAcreditacion &&
      !(previous.versionAcreditacion === undefined && next.versionAcreditacion === 2 &&
        previous.etapa === "inspeccion_guardada" && next.etapa === "kilometraje_procesado" &&
        next.resultadoKilometraje === "historico_conservado")) ||
    previous.registroEnvioSellado !== next.registroEnvioSellado ||
    (previous.registroLecturaConservada !== next.registroLecturaConservada &&
      !(previous.etapa === "inspeccion_guardada" && next.etapa === "kilometraje_procesado" &&
        previous.registroLecturaConservada === undefined)) ||
    !sameData(
      previous.inspection,
      next.inspection
    )
  ) {
    throw new Error(
      "No se pueden modificar los datos de una inspección pendiente."
    );
  }

  // Conservar la fecha original.

  if (
    previous.fechaInicio !==
    next.fechaInicio
  ) {
    throw new Error(
      "No se puede modificar la fecha de inicio de la operación."
    );
  }

  // La secuencia se comprueba por intento y etapa. El reloj no ordena las escrituras.

  // Proteger el contador de intentos.

  if (
    next.intentos < previous.intentos ||
    next.intentos > previous.intentos + 1
  ) {
    throw new Error(
      "La transición del número de intentos no es válida."
    );
  }

  // Validar la progresión de etapas.

  const previousStage =
    VALID_STAGES.indexOf(previous.etapa);

  const nextStage =
    VALID_STAGES.indexOf(next.etapa);

  if (nextStage < previousStage) {
    throw new Error(
      "No se puede retroceder a una etapa anterior."
    );
  }

  if (nextStage > previousStage + 1) {
    throw new Error(
      "No se pueden omitir etapas de la operación."
    );
  }
}
// Serializa la comparación y la escritura de avances, diagnósticos y retiros.
let mutations = Promise.resolve();
function serialize<T>(operation: () => Promise<T>): Promise<T> {
  const result = mutations.then(operation);
  mutations = result.then(() => undefined, () => undefined);
  return result;
}

function requireOwner(workflow: PendingInspectionWorkflow) {
  const user = getCurrentUser();
  if (!user?.activo || (user.rol !== "administrador" &&
      !(user.rol === "trabajador" && user.id === workflow.iniciadoPorId &&
        user.id === workflow.inspection.trabajadorId))) {
    throw new Error("No tienes permisos para modificar esta operación.");
  }
}

// Compara el intento completo con el confirmado, incluidas etapa, fecha y evidencias.
// Solo ocupa la cola del marcador durante la lectura, sin esperar otras colas.
export function assertCurrentWorkflow(expected: PendingInspectionWorkflow): Promise<void> {
  const verify = captureSessionCheck();
  const baseline = JSON.stringify(expected);
  return serialize(async () => {
    verify();
    const current = await readPendingInspectionWorkflow();
    verify();
    if (!current || JSON.stringify(current) !== baseline) {
      throw new Error("El marcador de la operación cambió o dejó de existir.");
    }
    requireOwner(current);
  });
}

// Una única anotación, ligada al contenido exacto que se acaba de confirmar.
// No acepta datos del consumidor ni propaga errores de una sesión posterior.
function diagnosticFor(confirmed: string) {
  let used = false;
  return async () => {
    if (used) return;
    used = true;
    await serialize(async () => {
      const raw = await AsyncStorage.getItem(WORKFLOW_STORAGE_KEY);
      if (raw !== confirmed) return;
      await AsyncStorage.setItem(WORKFLOW_STORAGE_KEY, JSON.stringify({
        ...JSON.parse(confirmed),
        ultimoError: "Ejecución interrumpida. Se conserva la última etapa confirmada.",
      }));
    });
  };
}

export async function writePendingInspectionWorkflow(
  workflow: PendingInspectionWorkflow,
  verifySession?: () => void,
  expected?: PendingInspectionWorkflow
) {
  const check = captureSessionCheck();
  const baseline = JSON.stringify(expected);

  // Crear una copia independiente antes
  // de realizar operaciones asíncronas.

  const snapshot: PendingInspectionWorkflow =
    JSON.parse(JSON.stringify(workflow));

  // Resolver el coordinador antes de entrar en la cola. No ejecutar servicios bajo este turno.
  const { consumeWorkflowAuthorization } = await import("./inspectionWorkflow.service");
  check();
  return serialize(async () => {
    check();
    const previous = await readPendingInspectionWorkflow();
    check();
    if (!previous) throw new Error("No existe una operación pendiente para actualizar.");
    requireOwner(previous);
    validatePendingWorkflow(snapshot);
    validateWorkflowTransition(previous, snapshot);
    if (snapshot.ultimoError !== undefined || baseline !== JSON.stringify(previous)) {
      throw new Error("El avance no corresponde al marcador confirmado.");
    }
    if (!consumeWorkflowAuthorization(workflow, false)) {
      // Fuera del coordinador solo se admite registrar un intento, sin inyectar resultados.
      const attempt = { ...previous, intentos: previous.intentos + 1, ultimoError: undefined };
      if (JSON.stringify(attempt) !== JSON.stringify(snapshot)) throw new Error("Cambios de etapa no autorizados.");
    }
    verifySession?.();
    check();
    const confirmed = JSON.stringify(snapshot);
    if (previous.etapa === "inspeccion_guardada" && snapshot.etapa === "kilometraje_procesado" &&
        snapshot.resultadoKilometraje === "historico_conservado") {
      const reference = readingReference(snapshot, previous);
      await AsyncStorage.setItem(ACCREDITATION_KEY, reference);
      check();
      const stored = await AsyncStorage.getItem(ACCREDITATION_KEY);
      check();
      const current = await AsyncStorage.getItem(WORKFLOW_STORAGE_KEY);
      check();
      verifySession?.();
      if (stored !== reference || current === null || JSON.stringify(JSON.parse(current)) !== baseline) {
        throw new Error("No se pudo confirmar la referencia de la lectura conservada.");
      }
    }
    await AsyncStorage.setItem(WORKFLOW_STORAGE_KEY, confirmed);
    check();
    return diagnosticFor(confirmed);
  });
}

export async function removePendingInspectionWorkflow(
  inspectionId: string,
  verifySession?: () => void,
  expected?: PendingInspectionWorkflow
): Promise<void> {
  const check = captureSessionCheck();
  const baseline = JSON.stringify(expected);
  const { consumeWorkflowAuthorization } = await import("./inspectionWorkflow.service");
  check();
  const authorized = !!expected && consumeWorkflowAuthorization(expected, true);
  return serialize(async () => {
    check();
    await removeConfirmed(inspectionId, () => {
      verifySession?.();
      check();
    }, baseline, authorized);
    check();
  });
}

async function removeConfirmed(inspectionId: string, verifySession: () => void, baseline: string | undefined,
  authorized: boolean) {
  if (!isNonEmptyString(inspectionId)) {
    throw new Error(
      "El identificador de la inspección no es válido."
    );
  }

  const pending =
    await readPendingInspectionWorkflow();

  verifySession();
  if (baseline !== undefined && JSON.stringify(pending) !== baseline) {
    throw new Error("El marcador cambió antes de finalizar la operación.");
  }
  if (!pending) {
    return;
  }

  requireOwner(pending);
  if (pending.inspection.id !== inspectionId) {
    throw new Error(
      "La operación pendiente corresponde a otra inspección."
    );
  }

  if (
    pending.etapa !== "correctiva_sincronizada"
  ) {
    throw new Error(
      "No se puede eliminar una operación que aún no ha finalizado."
    );
  }

  verifySession();
  if (!authorized) {
    throw new Error("Retirada sin acreditación del coordinador.");
  }
  if (pending.ajustesReloj) {
    // Conservar la trazabilidad después de retirar el marcador. Cada evento
    // se escribe una vez y un reintento exige el mismo contenido.
    for (const adjustment of pending.ajustesReloj) {
      const key = "inspection_clock_v1:" + JSON.stringify([
        pending.iniciadoPorId, pending.inspection.id, pending.fechaInicio, adjustment.intento, adjustment.etapa,
      ]);
      const data = JSON.stringify(adjustment);
      const existing = await AsyncStorage.getItem(key);
      verifySession();
      if (existing === null) {
        await AsyncStorage.setItem(key, data);
        verifySession();
      }
      if (await AsyncStorage.getItem(key) !== data) {
        throw new Error("No se pudo confirmar la regularización del reloj.");
      }
      verifySession();
    }
    const current = await readPendingInspectionWorkflow();
    verifySession();
    if (JSON.stringify(current) !== baseline) throw new Error("El marcador cambió al archivar la regularización.");
  }
  await AsyncStorage.removeItem(WORKFLOW_STORAGE_KEY);
}
