import AsyncStorage from "@react-native-async-storage/async-storage";
import { checklistCatalog } from "../config/checklistCatalog";
import { assertPhysicalOrigin, capturePhysicalValues, physicalAnswers, rPrev05Mapping, type PhysicalObservation } from "../config/physicalEvidence";
import type { ChecklistReference, ChecklistSnapshot, ChecklistSubmission } from "../types/ChecklistTemplate";
import type { Inspection, InspectionVehicleIdentity } from "../types/Inspection";
import { isStoredInstant } from "../utils/dateFormatting";
import { createChecklistCatalog } from "../utils/checklistTemplate";
import { captureSessionCheck, getCurrentUser } from "./auth.service";
import { matchSeal } from "./inspectionChecklist";
import type { Field, TrialForm } from "../dev/trialFields";

// El id pertenece al espacio de checklists del trabajador. Nunca es un id de inspección.
// Una copia sellada es evidencia preparada, no acredita envío ni aptitud operacional.
export type StoredChecklist = Readonly<{
  id: string;
  revision: number;
  estado: "borrador" | "sellado";
  trabajadorId: string;
  trabajadorNombre: string;
  vehiculo: InspectionVehicleIdentity;
  copia: ChecklistSnapshot;
  formulario?: TrialForm;
}>;

type Context = {
  trial: boolean;
  key: string;
  owner: string;
  name: string;
  verify: () => void;
};

// El objeto devuelto actúa como base de edición solo durante su sesión.
// Después de reiniciar o reingresar se necesita una lectura nueva.
const sessions = new WeakMap<StoredChecklist, () => void>();
// Solo los objetos restaurados en el espacio de ensayo pueden continuar editándolo.
const trialVehicle = typeof __DEV__ !== "undefined" && __DEV__
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  ? (require("../dev/trialVehicle") as typeof import("../dev/trialVehicle")).trialVehicle
  : undefined;
const trials = new WeakSet<StoredChecklist>();
const fields = typeof __DEV__ !== "undefined" && __DEV__
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  ? require("../dev/trialFields") as typeof import("../dev/trialFields")
  : undefined;
let queue = Promise.resolve();

function check(ok: unknown): asserts ok {
  if (!ok) throw new Error("Checklist incompatible, desactualizado o no disponible.");
}

function text(value: unknown): asserts value is string {
  check(typeof value === "string" && value.length && value.trim() === value);
}

function context(trial = false): Context {
  const verify = captureSessionCheck();
  const user = getCurrentUser();
  check(user?.activo && user.rol === "trabajador");
  text(user.id);
  const name = [user.nombre, user.apellido].join(" ").trim();
  text(name);
  let key = "checklists_v1:" + user.id;
  if (trial && !trialVehicle) throw new Error("Acceso deshabilitado.");
  if (trial && __DEV__) {
    key = "trial:" + key;
  }
  return { key, trial, owner: user.id, name, verify };
}

// Control de corrupción accidental. No es una firma ni autentica el almacenamiento.
function checksum(payload: string) {
  let hash = 2166136261;
  for (let i = 0; i < payload.length; i++) {
    hash = Math.imul(hash ^ payload.charCodeAt(i), 16777619);
  }
  return hash >>> 0;
}

function encode(records: readonly StoredChecklist[]) {
  return JSON.stringify({ version: 1, registros: records, control: checksum(JSON.stringify(records)) });
}

function restore(ctx: Pick<Context, "owner" | "verify"> & { trial?: boolean }, raw: string | null): StoredChecklist[] {
  if (raw === null) return [];
  try {
    const data = JSON.parse(raw);
    const rows: StoredChecklist[] = data.registros;
    check(Array.isArray(rows) && raw === encode(rows));
    const ids = new Set<string>();
    return rows.map(row => {
      text(row.id);
      check(!ids.has(row.id));
      ids.add(row.id);
      check(row.trabajadorId === ctx.owner);
      text(row.trabajadorNombre);
      check(Number.isSafeInteger(row.revision) && row.revision > 0);
      check(row.estado === "borrador" || (row.estado === "sellado" && row.revision >= 2));
      const { version, vehicleId, capturedAt, patente, marca, modelo } = row.vehiculo;
      text(vehicleId);
      check(version === 1 && typeof capturedAt === "string" && isStoredInstant(capturedAt));
      for (const field of [patente, marca, modelo]) if (field !== undefined) text(field);
      const vehiculo = Object.freeze({ version, vehicleId, capturedAt, patente, marca, modelo });
      // Solo la misma definición archivada. Nunca sustituir por la versión más reciente.
      const { plantilla, envio } = row.copia;
      const references = [plantilla.referencia];
      const approved = checklistCatalog.resolve(references);
      check(JSON.stringify(approved) === JSON.stringify(plantilla));
      const archived = createChecklistCatalog([plantilla]);
      const copia = row.estado === "sellado"
        ? archived.snapshot(references, envio)
        : archived.copyDraft(references, envio);
      assertPhysicalOrigin(physicalAnswers(copia.envio), row);
      const record = Object.freeze({
        id: row.id, revision: row.revision, estado: row.estado, trabajadorId: ctx.owner,
        trabajadorNombre: row.trabajadorNombre, vehiculo, copia,
        ...(ctx.trial && fields && row.formulario !== undefined && {
          formulario: fields.trialForm(row.id, ctx.owner, vehicleId, row.formulario.datos),
        }),
      });
      check(JSON.stringify(record) === JSON.stringify(row));
      sessions.set(record, ctx.verify);
      if (ctx.trial && __DEV__) {
        check(trialVehicle && trialVehicle({ ...vehiculo, id: vehicleId }, ctx.owner));
        check(row.id === "v7-" + vehicleId && row.estado === "borrador");
        check(plantilla.referencia.codigo === rPrev05Mapping.plantilla.codigo &&
          plantilla.referencia.version === rPrev05Mapping.plantilla.version);
        trials.add(record);
      }
      return record;
    });
  } catch {
    throw new Error("No se pudo validar el historial de checklists. Se conserva el almacenamiento original.");
  }
}

function serialize<T>(ctx: Context, operation: (rows: StoredChecklist[], raw: string | null) => Promise<T>) {
  const result = queue.then(async () => {
    ctx.verify();
    const raw = await AsyncStorage.getItem(ctx.key);
    ctx.verify();
    const value = await operation(restore(ctx, raw), raw);
    ctx.verify();
    return value;
  });
  queue = result.then(() => undefined, () => undefined);
  return result;
}

export async function loadOwnChecklists(): Promise<readonly StoredChecklist[]> {
  const ctx = context();
  return serialize(ctx, async rows => Object.freeze(rows));
}

async function persist(ctx: Context, id: string, vehicleId: string, copia: ChecklistSnapshot,
  estado: StoredChecklist["estado"], previous?: StoredChecklist, formulario = previous?.formulario) {
  text(id);
  text(vehicleId);
  return serialize(ctx, async (rows, raw) => {
    const index = rows.findIndex(row => row.id === id);
    if (previous) {
      check(index >= 0 && JSON.stringify(rows[index]) === JSON.stringify(previous));
    } else {
      check(index === -1);
    }
    const { loadPreventiveVehicle } = await import("./vehicle.service");
    ctx.verify();
    const vehicle = await loadPreventiveVehicle(vehicleId);
    ctx.verify();
    if (ctx.trial) {
      check(trialVehicle && trialVehicle(vehicle, ctx.owner));
    }
    const description = (v: unknown) => typeof v === "string" ? v.trim() || undefined : undefined;
    const vehiculo = {
      version: 1 as const, vehicleId, capturedAt: previous?.vehiculo.capturedAt ?? new Date().toISOString(),
      patente: description(vehicle.patente), marca: description(vehicle.marca), modelo: description(vehicle.modelo),
    };
    if (previous) {
      check(JSON.stringify(previous.vehiculo) === JSON.stringify(vehiculo));
      check(previous.trabajadorNombre === ctx.name);
    }
    const position = previous ? index : rows.length;
    rows[position] = {
      id, revision: (previous?.revision ?? 0) + 1, estado, trabajadorId: ctx.owner,
      trabajadorNombre: ctx.name, vehiculo, copia,
      ...(formulario && { formulario }),
    };
    const next = encode(rows);
    const saved = restore(ctx, next)[position];
    const current = await AsyncStorage.getItem(ctx.key);
    ctx.verify();
    check(current === raw);
    await AsyncStorage.setItem(ctx.key, next);
    ctx.verify();
    const confirmed = await AsyncStorage.getItem(ctx.key);
    ctx.verify();
    check(confirmed === next);
    return saved;
  });
}

export async function createChecklistDraft(id: string, vehicleId: string,
  references: readonly ChecklistReference[], draft: ChecklistSubmission) {
  const ctx = context();
  const copy = checklistCatalog.copyDraft(references, draft);
  check(!physicalAnswers(copy.envio).length);
  return persist(ctx, id, vehicleId, copy, "borrador");
}

function editing(previous: StoredChecklist) {
  const ctx = context(trials.has(previous));
  const verify = sessions.get(previous);
  check(verify);
  verify();
  check(previous.estado === "borrador" && previous.trabajadorId === ctx.owner);
  return ctx;
}

export async function updateChecklistDraft(previous: StoredChecklist, draft: ChecklistSubmission) {
  const ctx = editing(previous);
  const refs = [previous.copia.plantilla.referencia];
  let copy = checklistCatalog.copyDraft(refs, draft);
  // La edición general solo puede conservar el detalle ya acreditado. Cambiar
  // la condición o retirar la pregunta rompe el vínculo incluso si luego vuelve.
  const current = new Map(physicalAnswers(previous.copia.envio).map(a => [a.itemId, a]));
  for (const answer of physicalAnswers(copy.envio)) {
    check(JSON.stringify(answer.complementos) === JSON.stringify(current.get(answer.itemId)?.complementos));
  }
  if (current.size) {
    const secciones = copy.envio.secciones.map(section => ({
      ...section,
      respuestas: section.respuestas.map(answer => {
        const prior = current.get(answer.itemId);
        return prior && prior.condicion === answer.condicion
          ? { ...answer, complementos: prior.complementos } : answer;
      }),
    }));
    copy = checklistCatalog.copyDraft(refs, { ...copy.envio, secciones });
  }
  return persist(ctx, previous.id, previous.vehiculo.vehicleId, copy, "borrador", previous);
}

// Reemplazo explícito por pregunta. Una lista vacía retira las observaciones
// del borrador, sin modificar la respuesta, las fotografías ni la copia anterior.
export async function recordPhysicalEvidence(previous: StoredChecklist, itemId: string,
  observations: readonly PhysicalObservation[]) {
  const ctx = editing(previous);
  const { envio } = previous.copia;
  const answer = envio.secciones.find(s => s.seccionId === "general")?.respuestas.find(a => a.itemId === itemId);
  check(answer);
  const values = capturePhysicalValues(envio.referencia, "general", answer, observations);
  const replacement = { ...answer };
  if (values.length) {
    replacement.complementos = [
      { id: "vehicleId", valor: previous.vehiculo.vehicleId },
      { id: "condicionOriginal", valor: answer.condicion },
      { id: "versionCorrespondencias", valor: rPrev05Mapping.versionCorrespondencias },
      { id: "borradorId", valor: previous.id },
      { id: "trabajadorId", valor: previous.trabajadorId },
      { id: "revisionCaptura", valor: previous.revision + 1 },
      { id: "instanteIdentidad", valor: previous.vehiculo.capturedAt },
      ...values,
    ];
  } else delete replacement.complementos;
  const refs = [envio.referencia];
  const next = checklistCatalog.replaceAnswer(refs, envio, "general", itemId, replacement);
  return persist(ctx, previous.id, previous.vehiculo.vehicleId,
    checklistCatalog.copyDraft(refs, next), "borrador", previous);
}

// Sellar únicamente la revisión guardada. No se aceptan respuestas ni identidades externas.
export async function sealChecklist(previous: StoredChecklist) {
  check(!trials.has(previous));
  const ctx = editing(previous);
  const copy = checklistCatalog.snapshot([previous.copia.plantilla.referencia], previous.copia.envio);
  return persist(ctx, previous.id, previous.vehiculo.vehicleId, copy, "sellado", previous);
}

// Una copia emitida en otra sesión no autoriza un nuevo envío.
export function requireOwnSeal(seal: StoredChecklist) {
  const ctx = context();
  const verify = sessions.get(seal);
  check(verify);
  verify();
  check(seal.estado === "sellado" && seal.trabajadorId === ctx.owner && seal.trabajadorNombre === ctx.name);
}

// Sin tomar la cola de edición desde las colas de kilometraje o marcadores.
// Solo verifica una asociación. El administrador no recibe el archivo de borradores.
export async function verifyStoredSeal(inspection: Inspection) {
  const verify = captureSessionCheck();
  const user = getCurrentUser();
  const row: Inspection = JSON.parse(JSON.stringify(inspection));
  const owner = row.trabajadorId;
  text(owner);
  check(user?.activo && (user.rol === "administrador" ||
    (user.rol === "trabajador" && user.id === owner)));
  const key = "checklists_v1:" + owner;
  const raw = await AsyncStorage.getItem(key);
  verify();
  const seal = restore({ owner, verify }, raw).find(r => r.id === row.vinculoChecklist?.id);
  check(seal);
  matchSeal(row, seal);
}

// Reinicio y edición comparten la misma escritura versionada que las preguntas.
export const writeTrialForm = typeof __DEV__ !== "undefined" && __DEV__ ? async (
  previous: StoredChecklist, change: { key: Field | "conductor"; value: string } | "reset"
) => {
  const ctx = editing(previous);
  check(ctx.trial && fields);
  const values = change === "reset" ? fields.emptyFields :
    fields.changeField(previous.formulario?.datos ?? fields.emptyFields, change.key, change.value);
  const refs = [rPrev05Mapping.plantilla];
  const copy = change === "reset" ? checklistCatalog.copyDraft(refs, checklistCatalog.start(refs)) : previous.copia;
  const id = previous.vehiculo.vehicleId;
  return persist(ctx, previous.id, id, copy, "borrador", previous, fields.trialForm(previous.id, ctx.owner, id, values));
} : undefined;

// La prueba utiliza la misma cola, validaciones y control de revisión. No admite
// una colección, plantilla, propietario ni respuestas elegidos por el llamador.
export const openTrialDraft = typeof __DEV__ !== "undefined" && __DEV__ ? async (vehicleId: string) => {
  if (!trialVehicle) throw new Error("Acceso deshabilitado.");
  const ctx = context(true);
  const { loadPreventiveVehicle } = await import("./vehicle.service");
  ctx.verify();
  const vehicle = await loadPreventiveVehicle(vehicleId);
  ctx.verify();
  check(trialVehicle(vehicle, ctx.owner));
  const id = "v7-" + vehicleId;
  const previous = await serialize(ctx, async rows => rows.find(row => row.id === id));
  ctx.verify();
  const refs = [rPrev05Mapping.plantilla];
  if (previous) {
    check(previous.trabajadorNombre === ctx.name && previous.vehiculo.vehicleId === vehicleId);
    return previous;
  }
  return persist(ctx, id, vehicleId, checklistCatalog.copyDraft(refs, checklistCatalog.start(refs)), "borrador");
} : undefined;
