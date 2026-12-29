import type { ChecklistCondition, Inspection, ToleranceAnswer, ToleranceEvidence, ToleranceInput } from "../types/Inspection";
import { getPreventiveNotice } from "./preventiveMaintenance.service";
import { assertChecklistContract } from "./inspectionChecklist";

export const generalConditions: readonly ToleranceAnswer[] = ["Favorable", "Desfavorable", "No verificado"];
export const isLevel = (id: string) => id === "nivel_aceite" || id === "nivel_refrigerante";

export function toleranceExcess(kilometraje?: number, objetivo?: number) {
  const notice = getPreventiveNotice({ kilometraje, kilometrajeProximaMantencion: objetivo });
  return notice.situacion === "tolerancia_condicionada" ? notice.kilometrosExcedidos : null;
}

export class ToleranceMismatch extends Error {}

function level(inspection: Inspection, id: string): ChecklistCondition {
  const matches = inspection.checklist.filter(item => item.itemId === id);
  const { condicion, cumple } = matches[0] ?? {};
  if (matches.length !== 1 || !condicion ||
      !["Bueno", "Malo", "Con observaciones", "No aplica"].includes(condicion) ||
      cumple !== (condicion === "Bueno" ? true : condicion === "Malo" ? false : null)) {
    throw new Error("Verificación de nivel incompleta o contradictoria.");
  }
  return condicion;
}

export function captureTolerance(
  inspection: Inspection, objetivo?: number, input?: ToleranceInput
): ToleranceEvidence | undefined {
  assertChecklistContract(inspection);
  return calculateTolerance(inspection, objetivo, input);
}

// La comprobación histórica mantiene el cálculo original sin decidir la versión operativa.
function calculateTolerance(
  inspection: Inspection, objetivo?: number, input?: ToleranceInput
): ToleranceEvidence | undefined {
  const exceso = toleranceExcess(inspection.kilometrajeActual, objetivo);
  if (exceso === null && input === undefined) return;
  if (exceso === null || !input || input.vehicleId !== inspection.vehicleId ||
      input.kilometraje !== inspection.kilometrajeActual || input.objetivo !== objetivo ||
      !generalConditions.includes(input.estadoGeneral)) {
    throw new ToleranceMismatch("Revisa la programación y las verificaciones de tolerancia.");
  }
  const aceite = level(inspection, "nivel_aceite");
  const refrigerante = level(inspection, "nivel_refrigerante");
  const { vehicleId, kilometraje, estadoGeneral } = input;
  // Una respuesta con reservas no acredita un nivel favorable. Conservar el texto original.
  const resultado = estadoGeneral === "Desfavorable" || aceite === "Malo" || refrigerante === "Malo"
    ? "Desfavorable" : estadoGeneral === "Favorable" && aceite === "Bueno" && refrigerante === "Bueno"
      ? "Favorable" : "No verificado";
  return { vehicleId, kilometraje, objetivo: input.objetivo, exceso, aceite, refrigerante, estadoGeneral, resultado };
}

// Al recuperar se contrasta con el original, nunca con la programación actual.
export function validateTolerance(inspection: Inspection) {
  const stored = inspection.evidenciaTolerancia;
  if (stored === undefined) return;
  const expected = calculateTolerance(inspection, stored?.objetivo, stored);
  if (!expected || inspection.kilometrajeProximaMantencion !== expected.objetivo ||
      stored.resultado !== expected.resultado || stored.exceso !== expected.exceso ||
      stored.aceite !== expected.aceite || stored.refrigerante !== expected.refrigerante) {
    throw new Error("Evidencia de tolerancia inconsistente.");
  }
}
