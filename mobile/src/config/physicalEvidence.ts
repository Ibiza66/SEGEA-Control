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

export function physicalFields(ref: ChecklistReference, section: string, item: string): ChecklistField[] {
  if (ref.codigo !== rPrev05Mapping.plantilla.codigo || ref.version !== rPrev05Mapping.plantilla.version ||
      section !== "general") return [];
  let names: PhysicalObservation["id"][];
  if (/^general\.0[1-5]$/.test(item)) names = ["luzQuemada"];
  else if (item === "general.06") names = ["luzQuemada", "alarmaSonoraMala"];
  else if (item === "general.26") names = ["parabrisasQuebrado"];
  else if (item === "general.27") names = ["aireAcondicionadoMalo", "calefaccionMala"];
  else return [];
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
