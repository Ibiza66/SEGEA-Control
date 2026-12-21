import {
  evaluateCorrectiveIncidents,
} from "./correctiveMaintenance.service";

import type {
  Inspection,
  ChecklistResult,
} from "../types/Inspection";

function createItem(
  overrides: Partial<ChecklistResult> = {}
): ChecklistResult {
  return {
    item: "Frenos",
    itemId: "frenos",
    condicion: "Malo",
    criticidad: "Critico",
    cumple: false,
    observacion: "Pérdida de eficiencia de frenado.",
    ...overrides,
  };
}

function createInspection(
  overrides: Partial<Inspection> = {}
): Inspection {
  return {
    id: "INSP-TEST-001",
    vehicleId: "VEH-TEST-001",
    proyectoId: "PROY-TEST-001",
    trabajadorId: "WORKER-TEST-001",
    trabajadorNombre: "Trabajador Prueba",
    inspector: "",
    fecha: "2026-12-21T12:00:00.000Z",
    estado: "Pendiente",
    origen: "check-in",
    kilometrajeActual: 98500,
    observaciones: "",
    checklist: [createItem()],
    ...overrides,
  };
}

function assert(
  condition: boolean,
  message: string
) {
  if (!condition) {
    throw new Error(message);
  }
}

function expectError(
  operation: () => unknown,
  expectedMessage: string
) {
  try {
    operation();
  } catch (error) {
    assert(
      error instanceof Error &&
        error.message.includes(expectedMessage),
      "El mensaje de error no coincide."
    );

    return;
  }

  throw new Error(
    "Se esperaba un error de validación."
  );
}

export function runCorrectiveMaintenanceTests() {
  let passed = 0;
  let failed = 0;

  function test(
    name: string,
    operation: () => void
  ) {
    try {
      operation();
      passed++;
      console.log(`[OK] ${name}`);
    } catch (error) {
      failed++;
      console.error(`[ERROR] ${name}`, error);
    }
  }

  // PRUEBA 1
  test("Frenos en estado Malo", () => {
    const result = evaluateCorrectiveIncidents(
      createInspection()
    );

    assert(
      result.length === 1,
      "Debe generar una incidencia."
    );

    assert(
      result[0].prioridad === "alta",
      "La prioridad debe ser alta."
    );

    assert(
      result[0].itemId === "frenos",
      "El identificador debe ser frenos."
    );
  });

  // PRUEBA 2
  test("Frenos en estado Bueno", () => {
    const result = evaluateCorrectiveIncidents(
      createInspection({
        checklist: [
          createItem({
            condicion: "Bueno",
            cumple: true,
            observacion: "",
          }),
        ],
      })
    );

    assert(
      result.length === 0,
      "No debe generar incidencias."
    );
  });

  // PRUEBA 3
  test("Frenos con observaciones", () => {
    const result = evaluateCorrectiveIncidents(
      createInspection({
        checklist: [
          createItem({
            condicion: "Con observaciones",
            cumple: null,
          }),
        ],
      })
    );

    assert(
      result.length === 0,
      "No debe generar incidencias automáticas."
    );
  });

  // PRUEBA 4
  test("Frenos en estado No aplica", () => {
    const result = evaluateCorrectiveIncidents(
      createInspection({
        checklist: [
          createItem({
            condicion: "No aplica",
            cumple: null,
            motivoNoAplica: "Prueba simulada",
          }),
        ],
      })
    );

    assert(
      result.length === 0,
      "No debe generar incidencias automáticas."
    );
  });

  // PRUEBA 5
  test("Neumáticos: regla deshabilitada", () => {
    const result = evaluateCorrectiveIncidents(
      createInspection({
        checklist: [
          createItem({
            item: "Neumáticos",
            itemId: "neumaticos",
            observacion: "Desgaste detectado.",
          }),
        ],
      })
    );

    assert(
      result.length === 0,
      "La regla debe permanecer deshabilitada."
    );
  });

  // PRUEBA 6
  test("Inspección antigua", () => {
    const result = evaluateCorrectiveIncidents(
      createInspection({
        origen: "legacy",
      })
    );

    assert(
      result.length === 0,
      "No debe generar incidencias históricas."
    );
  });

  // PRUEBA 7
  test("Falla sin descripción", () => {
    expectError(
      () =>
        evaluateCorrectiveIncidents(
          createInspection({
            checklist: [
              createItem({
                observacion: "   ",
              }),
            ],
          })
        ),
      "Falta describir la falla"
    );
  });

  // PRUEBA 8
  test("Punto correctivo duplicado", () => {
    expectError(
      () =>
        evaluateCorrectiveIncidents(
          createInspection({
            checklist: [
              createItem(),
              createItem(),
            ],
          })
        ),
      "punto correctivo duplicado"
    );
  });

  // PRUEBA 9
  test("Evidencias duplicadas", () => {
    const result = evaluateCorrectiveIncidents(
      createInspection({
        checklist: [
          createItem({
            foto: "file:///foto1.jpg",
            fotos: [
              "file:///foto1.jpg",
              "file:///foto2.jpg",
              "file:///foto2.jpg",
              "",
            ],
          }),
        ],
      })
    );

    assert(
      result.length === 1,
      "Debe existir una incidencia."
    );

    assert(
      result[0].evidencias.length === 2,
      "Deben quedar dos evidencias únicas."
    );

    assert(
      result[0].evidencias.includes(
        "file:///foto1.jpg"
      ) &&
        result[0].evidencias.includes(
          "file:///foto2.jpg"
        ),
      "Las referencias deben conservarse."
    );
  });

  // PRUEBA 10
  test("Trazabilidad de la incidencia", () => {
    const inspection = createInspection();

    const result = evaluateCorrectiveIncidents(
      inspection
    );

    assert(
      result.length === 1,
      "Debe existir una incidencia."
    );

    const incident = result[0];

    assert(
      incident.inspectionId === inspection.id &&
        incident.vehicleId === inspection.vehicleId &&
        incident.proyectoId === inspection.proyectoId &&
        incident.trabajadorId === inspection.trabajadorId &&
        incident.trabajadorNombre ===
          inspection.trabajadorNombre &&
        incident.kilometrajeActual ===
          inspection.kilometrajeActual &&
        incident.fechaDeteccion === inspection.fecha &&
        incident.descripcion ===
          inspection.checklist[0].observacion &&
        incident.versionReglas === "1.0-provisional",
      "La trazabilidad no coincide."
    );
  });

  console.log("----------------------------");
  console.log(`Pruebas aprobadas: ${passed}/10`);
  console.log(`Pruebas fallidas: ${failed}`);
  console.log("----------------------------");

  if (failed > 0) {
    throw new Error(
      "Existen pruebas correctivas fallidas."
    );
  }
}

runCorrectiveMaintenanceTests();