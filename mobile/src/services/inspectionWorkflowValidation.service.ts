import type { Inspection } from "../types/Inspection";
import type { PendingInspectionWorkflow } from "../types/InspectionWorkflow";
import { isStoredInstant } from "../utils/dateFormatting";
import { assertChecklistContract } from "./inspectionChecklist";

import {
  VEHICLE_CHECKLIST_ITEMS,
  VEHICLE_CHECKLIST_VERSION,
  isVehicleChecklistCondition,
} from "../config/vehicleChecklist";

function isNonEmptyString(
  value: unknown
): value is string {
  return (
    typeof value === "string" &&
    value.trim().length > 0
  );
}

// Solo para operaciones ya persistidas. El inicio corroborado por la captura
// documental permite verificar el instante original tras un retroceso del reloj.
// La fecha de actualización del marcador nunca sirve de referencia.
export function workflowTime(pending?: PendingInspectionWorkflow): number {
  const now = Date.now();
  if (!pending || !isStoredInstant(pending.fechaInicio) || !Number.isFinite(Date.parse(pending.fechaInicio)) ||
      pending.inspection.evidenciaRevisionTecnica?.fechaEvaluacion !== pending.fechaInicio) return now;
  return Math.max(now, Date.parse(pending.fechaInicio));
}

export function validateInspectionWorkflowInput(
  inspection: Inspection, pending?: PendingInspectionWorkflow
): void {
  if (!inspection || typeof inspection !== "object") {
    throw new Error(
      "La inspección no tiene un formato válido."
    );
  }

  if (!isNonEmptyString(inspection.id)) {
    throw new Error(
      "El identificador de la inspección no es válido."
    );
  }

  if (!isNonEmptyString(inspection.vehicleId)) {
    throw new Error(
      "El identificador del vehículo no es válido."
    );
  }

  if (inspection.origen !== "check-in") {
    throw new Error(
      "Solo se permiten inspecciones realizadas mediante Check-in."
    );
  }

  if (
    !isNonEmptyString(inspection.trabajadorId) ||
    !isNonEmptyString(inspection.trabajadorNombre)
  ) {
    throw new Error(
      "La inspección debe identificar al trabajador responsable."
    );
  }

  if (inspection.estado !== "Pendiente") {
    throw new Error(
      "Una nueva inspección debe estar pendiente de revisión."
    );
  }

  if (
    inspection.estadoRevision !== undefined &&
    inspection.estadoRevision !== "Pendiente"
  ) {
    throw new Error(
      "Una nueva inspección no puede estar revisada."
    );
  }

  if (
    inspection.inspectorId ||
    inspection.fechaRevision
  ) {
    throw new Error(
      "Una nueva inspección no puede contener una revisión previa."
    );
  }

  const inspectionDate = Date.parse(
    inspection.fecha
  );

  if (
    !Number.isFinite(inspectionDate) ||
    inspectionDate > workflowTime(pending)
  ) {
    throw new Error(
      "La fecha de la inspección no es válida."
    );
  }

  if (
    typeof inspection.kilometrajeActual !== "number" ||
    !Number.isSafeInteger(
      inspection.kilometrajeActual
    ) ||
    inspection.kilometrajeActual < 0
  ) {
    throw new Error(
      "El kilometraje actual debe ser un número entero válido."
    );
  }

  if (
    inspection.kilometrajeAnterior !== undefined
  ) {
    if (
      !Number.isSafeInteger(
        inspection.kilometrajeAnterior
      ) ||
      inspection.kilometrajeAnterior < 0
    ) {
      throw new Error(
        "El kilometraje anterior no es válido."
      );
    }

    if (
      inspection.kilometrajeActual <
      inspection.kilometrajeAnterior
    ) {
      throw new Error(
        "El kilometraje actual no puede ser inferior al anterior."
      );
    }
  }

  if (
    inspection.versionChecklist !==
    VEHICLE_CHECKLIST_VERSION
  ) {
    throw new Error(
      "La versión del checklist no es compatible."
    );
  }

  if (
    !Array.isArray(inspection.checklist) ||
    inspection.checklist.length !==
      VEHICLE_CHECKLIST_ITEMS.length
  ) {
    throw new Error(
      "El checklist debe contener todos los puntos obligatorios."
    );
  }

  assertChecklistContract(inspection);
  const processedItems = new Set<string>();

  for (const item of inspection.checklist) {
    if (!item || typeof item !== "object") {
      throw new Error(
        "El checklist contiene un elemento inválido."
      );
    }

    if (!isNonEmptyString(item.itemId)) {
      throw new Error(
        "Existe un punto del checklist sin identificador."
      );
    }

    if (processedItems.has(item.itemId)) {
      throw new Error(
        `El punto ${item.itemId} está duplicado.`
      );
    }

    const expectedItem =
      VEHICLE_CHECKLIST_ITEMS.find(
        (configItem) =>
          configItem.id === item.itemId
      );

    if (!expectedItem) {
      throw new Error(
        `El punto ${item.itemId} no pertenece al checklist.`
      );
    }

    if (item.item !== expectedItem.nombre) {
      throw new Error(
        `El nombre del punto ${item.itemId} no coincide con la configuración.`
      );
    }

    if (
      item.criticidad !== expectedItem.criticidad
    ) {
      throw new Error(
        `La criticidad de ${item.item} no coincide con la configuración.`
      );
    }

    if (
      !isVehicleChecklistCondition(
        item.condicion
      )
    ) {
      throw new Error(
        `La condición de ${item.item} no es válida.`
      );
    }

    if (
      item.condicion !== "Bueno" &&
      !isNonEmptyString(item.observacion)
    ) {
      throw new Error(
        `Debes ingresar una observación para ${item.item}.`
      );
    }

    if (
      item.condicion === "No aplica" &&
      !isNonEmptyString(item.motivoNoAplica)
    ) {
      throw new Error(
        `Debes justificar por qué ${item.item} no aplica.`
      );
    }

    const expectedCompliance =
      item.condicion === "Bueno"
        ? true
        : item.condicion === "Malo"
          ? false
          : null;

    if (item.cumple !== expectedCompliance) {
      throw new Error(
        `El cumplimiento de ${item.item} no coincide con su condición.`
      );
    }

    processedItems.add(item.itemId);
  }

  for (const expectedItem of VEHICLE_CHECKLIST_ITEMS) {
    if (!processedItems.has(expectedItem.id)) {
      throw new Error(
        `Falta completar el punto ${expectedItem.nombre}.`
      );
    }
  }
}
