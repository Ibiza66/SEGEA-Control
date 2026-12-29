import { checklistCatalog, PROVISIONAL_REFERENCE } from "../config/checklistCatalog";
import type { Inspection } from "../types/Inspection";
import type { ChecklistAnswer } from "../types/ChecklistTemplate";
import type { StoredChecklist } from "./checklistStorage.service";

const prefix = "checklist-v1-";

function requireMatch(ok: unknown): asserts ok {
  if (!ok) throw new Error("La inspección no corresponde al checklist sellado.");
}

// Clave determinista por trabajador y checklist, independiente de los intentos.
// Dos cadenas de unidades UTF-16 en hexadecimal evitan separadores ambiguos.
function inspectionId(owner: string, id: string) {
  const encode = (s: string) => s.split("").map(c => c.charCodeAt(0).toString(16).padStart(4, "0")).join("");
  return prefix + encode(owner) + "-" + encode(id);
}

export function assertChecklistContract(row: Inspection) {
  const link = row.vinculoChecklist;
  if (link === undefined) {
    requireMatch(typeof row.id !== "string" || !row.id.trim().startsWith(prefix));
    if (row.versionChecklist !== undefined && row.versionChecklist !== PROVISIONAL_REFERENCE.version) {
      throw new Error("No hay correspondencias aprobadas para esta versión del checklist.");
    }
    return;
  }
  requireMatch(link && typeof link.id === "string" && link.id && link.id.trim() === link.id &&
    Number.isSafeInteger(link.revision) && link.revision >= 2 &&
    row.origen === "check-in" && typeof row.trabajadorId === "string" && row.trabajadorId &&
    row.id === inspectionId(row.trabajadorId, link.id) &&
    link.referencia?.codigo === PROVISIONAL_REFERENCE.codigo &&
    link.referencia.version === PROVISIONAL_REFERENCE.version &&
    row.versionChecklist === link.referencia.version && typeof link.capturaVehiculo === "string");
  // No inferir correspondencias para nuevas plantillas desde etiquetas o índices.
  checklistCatalog.snapshot([link.referencia], {
    referencia: link.referencia,
    secciones: [{ seccionId: "general", aplicabilidad: "aplica",
      respuestas: row.checklist as readonly ChecklistAnswer[] }],
  });
}

// Un segundo identificador de inspección tampoco puede consumir la misma copia.
export function assertUniqueSeal(records: readonly Inspection[], row: Inspection) {
  if (!row.vinculoChecklist) return;
  const matches = records.filter(other => other?.trabajadorId === row.trabajadorId &&
    other.vinculoChecklist?.id === row.vinculoChecklist?.id);
  requireMatch(matches.length <= 1 && matches.every(other => other.id === row.id));
}

export function projectSeal(seal: StoredChecklist) {
  const { plantilla, envio } = seal.copia;
  const referencia = plantilla.referencia;
  requireMatch(seal.estado === "sellado" && referencia.codigo === PROVISIONAL_REFERENCE.codigo &&
    referencia.version === PROVISIONAL_REFERENCE.version &&
    JSON.stringify(plantilla) === JSON.stringify(checklistCatalog.resolve([PROVISIONAL_REFERENCE])));
  const snapshot = checklistCatalog.snapshot([PROVISIONAL_REFERENCE], envio);
  const answers = snapshot.envio.secciones[0].respuestas;
  return {
    id: inspectionId(seal.trabajadorId, seal.id),
    trabajadorId: seal.trabajadorId, trabajadorNombre: seal.trabajadorNombre,
    vehicleId: seal.vehiculo.vehicleId, versionChecklist: referencia.version,
    vinculoChecklist: { id: seal.id, revision: seal.revision, referencia,
      capturaVehiculo: seal.vehiculo.capturedAt },
    checklist: JSON.parse(JSON.stringify(answers)) as Inspection["checklist"],
  };
}

export function matchSeal(row: Inspection, seal: StoredChecklist) {
  const expected = projectSeal(seal);
  const identity = row.identidadVehicular;
  requireMatch(identity && identity.vehicleId === expected.vehicleId &&
    identity.patente === seal.vehiculo.patente && identity.marca === seal.vehiculo.marca &&
    identity.modelo === seal.vehiculo.modelo &&
    row.id === expected.id && row.vehicleId === expected.vehicleId &&
    row.trabajadorId === expected.trabajadorId && row.trabajadorNombre === expected.trabajadorNombre &&
    row.versionChecklist === expected.versionChecklist &&
    JSON.stringify(row.vinculoChecklist) === JSON.stringify(expected.vinculoChecklist) &&
    JSON.stringify(row.checklist) === JSON.stringify(expected.checklist));
}
