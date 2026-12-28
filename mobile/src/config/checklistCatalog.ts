import { createChecklistCatalog } from "../utils/checklistTemplate";
import { createRPrev05V7 } from "./rPrev05V7";
import {
  VEHICLE_CHECKLIST_CONDITIONS, VEHICLE_CHECKLIST_ITEMS, VEHICLE_CHECKLIST_VERSION,
} from "./vehicleChecklist";

// Referencia técnica explícita. No asigna una plantilla a ninguna inspección.
export const PROVISIONAL_REFERENCE = Object.freeze({
  codigo: "vehiculo", version: VEHICLE_CHECKLIST_VERSION,
});

export const checklistCatalog = createChecklistCatalog([{
  referencia: PROVISIONAL_REFERENCE,
  opciones: VEHICLE_CHECKLIST_CONDITIONS.map(condicion => ({
    condicion,
    cumple: condicion === "Bueno" ? true : condicion === "Malo" ? false : null,
    requiereObservacion: condicion !== "Bueno",
    requiereMotivo: condicion === "No aplica",
  })),
  secciones: [{
    id: "general",
    nombre: "Checklist vehicular provisional",
    aplicabilidad: "fija",
    preguntas: VEHICLE_CHECKLIST_ITEMS.map((item, index) => ({ ...item, numero: index + 1 })),
  }],
}, createRPrev05V7()]);
