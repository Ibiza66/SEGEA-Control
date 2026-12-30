import type { ChecklistAnswer, ChecklistField, ChecklistReference, ChecklistSubmission } from "../types/ChecklistTemplate";
import type { StoredChecklist } from "../services/checklistStorage.service";
import { sameDocumentInstant } from "../services/vehicleDocuments";

export const rPrev05Mapping = Object.freeze({
  plantilla: Object.freeze({ codigo: "R-PREV-05", version: "7" }),
  versionCorrespondencias: "f07-rprev05-v7-1",
});

// Hechos opcionales del borrador. No son requisitos de cierre ni respuestas del formulario.
export type PhysicalObservation = Readonly<{
  id: "parabrisasQuebrado" | "aireAcondicionadoMalo" | "calefaccionMala" | "luzQuemada" | "alarmaSonoraMala";
  valor: boolean;
}>;

export function physicalKeys(ref: ChecklistReference, section: string, item: string): PhysicalObservation["id"][] {
  if (ref.codigo !== rPrev05Mapping.plantilla.codigo || ref.version !== rPrev05Mapping.plantilla.version ||
      section !== "general") return [];
  if (/^general\.0[1-5]$/.test(item)) return ["luzQuemada"];
  if (item === "general.06") return ["luzQuemada", "alarmaSonoraMala"];
  if (item === "general.26") return ["parabrisasQuebrado"];
  if (item === "general.27") return ["aireAcondicionadoMalo", "calefaccionMala"];
  return [];
}

// Parte pura de la captura. La procedencia persistida la incorpora exclusivamente el servicio.
export function capturePhysicalValues(ref: ChecklistReference, section: string, answer: ChecklistAnswer,
  observations: readonly PhysicalObservation[]) {
  const remaining = new Set(physicalKeys(ref, section, answer.itemId));
  if (!remaining.size || !Array.isArray(observations)) throw new Error("Pregunta sin detalle físico.");
  return Object.freeze(observations.map(({ id, valor }: PhysicalObservation) => {
    if (!remaining.delete(id) || typeof valor !== "boolean" || answer.condicion === "No Aplica" ||
        (answer.condicion === "Bueno" && valor)) throw new Error("Detalle físico incompatible.");
    return Object.freeze({ id: answer.itemId + "." + id, valor });
  }));
}

export function physicalFields(ref: ChecklistReference, section: string, item: string): ChecklistField[] {
  const names = physicalKeys(ref, section, item);
  if (!names.length) return [];
  return [
    { id: "vehicleId", tipo: "texto" },
    { id: "condicionOriginal", tipo: "texto" },
    { id: "versionCorrespondencias", tipo: "texto" },
    { id: "borradorId", tipo: "texto" },
    { id: "trabajadorId", tipo: "texto" },
    { id: "revisionCaptura", tipo: "numero" },
    { id: "instanteIdentidad", tipo: "texto" },
    ...names.map(name => ({ id: item + "." + name, tipo: "booleano" as const })),
  ];
}

export function validatePhysicalFields(answer: ChecklistAnswer) {
  const fields = answer.complementos ?? [];
  const get = (id: string) => fields.find(field => field.id === id)?.valor;
  const vehicle = get("vehicleId");
  const revision = get("revisionCaptura");
  if (typeof vehicle !== "string" || !vehicle || vehicle.trim() !== vehicle ||
      typeof revision !== "number" || !Number.isSafeInteger(revision) || revision < 2 ||
      !get("borradorId") || !get("trabajadorId") || !get("instanteIdentidad") ||
      get("condicionOriginal") !== answer.condicion ||
      get("versionCorrespondencias") !== rPrev05Mapping.versionCorrespondencias ||
      !fields.some(field => typeof field.valor === "boolean") ||
      answer.condicion === "No Aplica" ||
      (answer.condicion === "Bueno" && fields.some(field => field.valor === true))) {
    throw new Error("Evidencia física incompatible con la respuesta original.");
  }
}

// Se llama después de validar y copiar el envío con el catálogo.
export function physicalAnswers(envio: ChecklistSubmission) {
  const answers = envio.secciones.flatMap(section => section.respuestas.filter(answer =>
    answer.complementos && physicalFields(envio.referencia, section.seccionId, answer.itemId).length > 0));
  return answers;
}

export function assertPhysicalOrigin(answers: readonly ChecklistAnswer[], draft: StoredChecklist) {
  for (const answer of answers) {
    const get = (id: string) => answer.complementos?.find(field => field.id === id)?.valor;
    const revision = get("revisionCaptura");
    if (draft.estado !== "borrador" || get("borradorId") !== draft.id ||
        get("trabajadorId") !== draft.trabajadorId || get("vehicleId") !== draft.vehiculo.vehicleId ||
        !Number.isSafeInteger(draft.revision) || typeof revision !== "number" || revision > draft.revision ||
        !sameDocumentInstant(get("instanteIdentidad"), draft.vehiculo.capturedAt)) {
      throw new Error("La evidencia física no corresponde al borrador.");
    }
  }
}
