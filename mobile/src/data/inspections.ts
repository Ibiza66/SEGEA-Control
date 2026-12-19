import { Inspection } from "../types/Inspection";

export const inspections: Inspection[] = [
  {
    id: "1",
    vehicleId: "1",
    inspector: "Juan Pérez",
    fecha: "2026-07-18T10:30:00.000Z",
    estado: "Aprobada",
    observaciones: "Vehículo en buenas condiciones.",

    checklist: [
      { item: "Neumáticos", cumple: true, observacion: "", foto: "" },
      { item: "Luces", cumple: true, observacion: "", foto: "" },
      { item: "Frenos", cumple: true, observacion: "", foto: "" },
      { item: "Espejos", cumple: true, observacion: "", foto: "" },
      { item: "Bocina", cumple: true, observacion: "", foto: "" },
      { item: "Cinturones", cumple: true, observacion: "", foto: "" },
      { item: "Extintor", cumple: true, observacion: "", foto: "" },
      { item: "Botiquín", cumple: true, observacion: "", foto: "" },
      { item: "Documentación", cumple: true, observacion: "", foto: "" },
    ],
  },

  {
    id: "2",
    vehicleId: "2",
    inspector: "María González",
    fecha: "2026-07-19T09:15:00.000Z",
    estado: "Pendiente",
    observaciones: "Falta revisar sistema de frenos.",

    checklist: [
      { item: "Neumáticos", cumple: true, observacion: "", foto: "" },
      { item: "Luces", cumple: true, observacion: "", foto: "" },
      {
        item: "Frenos",
        cumple: false,
        observacion: "Pastillas de freno desgastadas.",
        foto: "",
      },
      { item: "Espejos", cumple: true, observacion: "", foto: "" },
      { item: "Bocina", cumple: true, observacion: "", foto: "" },
      { item: "Cinturones", cumple: true, observacion: "", foto: "" },
      { item: "Extintor", cumple: true, observacion: "", foto: "" },
      { item: "Botiquín", cumple: true, observacion: "", foto: "" },
      { item: "Documentación", cumple: true, observacion: "", foto: "" },
    ],
  },
];