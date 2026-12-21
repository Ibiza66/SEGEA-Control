import {
  generateCorrectiveTasks,
} from "./correctiveTaskGenerator";

import type {
  CorrectiveIncident,
} from "./correctiveMaintenance.service";

import type { Task } from "../types/Task";
import type { Vehicle } from "../types/Vehicle";

const NOW = new Date("2026-12-21T16:00:00.000Z");

const vehicle: Vehicle = {
  id: "VEH-TEST-001",
  nfcId: "NFC-TEST-001",
  patente: "CC-DD-22",
  marca: "Ford",
  modelo: "Ranger",
  anio: 2022,
  color: "Blanco",
  kilometraje: 98500,
  estado: "Activo",
  revisionTecnica: new Date("2027-01-01"),
  mantencion: new Date("2027-01-01"),
  observaciones: "",
};

function createIncident(
  overrides: Partial<CorrectiveIncident> = {}
): CorrectiveIncident {
  return {
    inspectionId: "INSP-TEST-001",
    vehicleId: vehicle.id,
    proyectoId: "PROY-TEST-001",
    itemId: "frenos",
    itemNombre: "Frenos",
    condicion: "Malo",
    descripcion: "Pérdida de eficiencia de frenado.",
    prioridad: "alta",
    kilometrajeActual: 98500,
    fechaDeteccion: "2026-12-21T12:00:00.000Z",
    trabajadorId: "WORKER-001",
    trabajadorNombre: "Trabajador Prueba",
    evidencias: ["file:///foto1.jpg"],
    versionReglas: "1.0-provisional",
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

  throw new Error("Se esperaba un error.");
}

function createInitialTask(): Task {
  return generateCorrectiveTasks(
    [],
    [createIncident()],
    vehicle,
    NOW
  ).created[0];
}

function createCompletedTask(): Task {
  return {
    ...createInitialTask(),
    estado: "completada",
    fechaCompletada: "2026-12-21T16:30:00.000Z",
    mantencionId: "MANT-TEST-001",
  };
}

export function runCorrectiveTaskGeneratorTests() {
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
  test("Creación de tarea correctiva", () => {
    const result = generateCorrectiveTasks(
      [],
      [createIncident()],
      vehicle,
      NOW
    );

    assert(result.tasks.length === 1, "Debe existir una tarea.");
    assert(result.created.length === 1, "Debe crear una tarea.");
    assert(result.updated.length === 0, "No debe actualizar tareas.");

    const task = result.created[0];

    assert(
      task.origen === "automatica" &&
        task.categoria === "mantencion_correctiva" &&
        task.estado === "pendiente" &&
        task.prioridad === "alta" &&
        task.asignadoA === "Por asignar",
      "La clasificación de la tarea no es correcta."
    );
  });

  // PRUEBA 2
  test("Trazabilidad de la primera detección", () => {
    const task = createInitialTask();

    assert(
      task.inspectionId === "INSP-TEST-001" &&
        task.checklistItemId === "frenos" &&
        task.vehicleId === vehicle.id &&
        task.deteccionesCorrectivas?.length === 1 &&
        task.historial?.length === 1 &&
        task.historial[0].accion === "creacion",
      "La trazabilidad inicial no es correcta."
    );
  });

  // PRUEBA 3
  test("Reintento de la misma inspección", () => {
    const task = createInitialTask();

    const result = generateCorrectiveTasks(
      [task],
      [createIncident()],
      vehicle,
      NOW
    );

    assert(
      result.tasks.length === 1 &&
        result.created.length === 0 &&
        result.updated.length === 0 &&
        result.skipped === 1,
      "La detección duplicada debe omitirse."
    );

    assert(
      JSON.stringify(result.tasks[0]) ===
        JSON.stringify(task),
      "La tarea no debe modificarse."
    );
  });

  // PRUEBA 4
  test("Nueva detección con tarea abierta", () => {
    const task = createInitialTask();

    const result = generateCorrectiveTasks(
      [task],
      [
        createIncident({
          inspectionId: "INSP-TEST-002",
          descripcion: "Persiste la falla.",
        }),
      ],
      vehicle,
      NOW
    );

    const updated = result.tasks[0];

    assert(
      result.created.length === 0 &&
        result.updated.length === 1 &&
        result.tasks.length === 1,
      "Debe actualizar sin crear otra tarea."
    );

    assert(
      updated.id === task.id &&
        updated.inspectionId === task.inspectionId &&
        updated.deteccionesCorrectivas?.length === 2 &&
        updated.historial?.length === 2,
      "Debe conservar la identidad y agregar la detección."
    );
  });

  // PRUEBA 5
  test("Conservar responsable y gestión", () => {
    const task: Task = {
      ...createInitialTask(),
      estado: "en_proceso",
      responsableId: "MEMBER-001",
      responsableNombre: "Juan Pérez",
      asignadoA: "Juan Pérez",
      fechaInicio: NOW.toISOString(),
      observacionesSeguimiento: "Vehículo enviado al taller.",
    };

    const result = generateCorrectiveTasks(
      [task],
      [
        createIncident({
          inspectionId: "INSP-TEST-002",
        }),
      ],
      vehicle,
      NOW
    );

    const updated = result.tasks[0];

    assert(
      updated.estado === task.estado &&
        updated.responsableId === task.responsableId &&
        updated.responsableNombre === task.responsableNombre &&
        updated.asignadoA === task.asignadoA &&
        updated.fechaInicio === task.fechaInicio &&
        updated.observacionesSeguimiento ===
          task.observacionesSeguimiento,
      "No debe perderse la gestión existente."
    );
  });

  // PRUEBA 6
  test("No disminuir la prioridad", () => {
    const task = createInitialTask();

    const result = generateCorrectiveTasks(
      [task],
      [
        createIncident({
          inspectionId: "INSP-TEST-002",
          prioridad: "media",
        }),
      ],
      vehicle,
      NOW
    );

    assert(
      result.tasks[0].prioridad === "alta",
      "La prioridad alta debe conservarse."
    );
  });

  // PRUEBA 7
  test("Aumentar prioridad cuando corresponde", () => {
    const task: Task = {
      ...createInitialTask(),
      prioridad: "media",
    };

    const result = generateCorrectiveTasks(
      [task],
      [
        createIncident({
          inspectionId: "INSP-TEST-002",
          prioridad: "alta",
        }),
      ],
      vehicle,
      NOW
    );

    assert(
      result.tasks[0].prioridad === "alta",
      "La prioridad debe aumentar."
    );
  });

  // PRUEBA 8
  test("Consolidar evidencias sin duplicados", () => {
    const task = createInitialTask();

    const result = generateCorrectiveTasks(
      [task],
      [
        createIncident({
          inspectionId: "INSP-TEST-002",
          evidencias: [
            "file:///foto1.jpg",
            "file:///foto2.jpg",
          ],
        }),
      ],
      vehicle,
      NOW
    );

    assert(
      result.tasks[0].evidencias?.length === 2,
      "Deben quedar dos evidencias únicas."
    );
  });

  // PRUEBA 9
  test("Nueva falla después de completar reparación", () => {
    const completed = createCompletedTask();

    const result = generateCorrectiveTasks(
      [completed],
      [
        createIncident({
          inspectionId: "INSP-TEST-003",
          fechaDeteccion: "2026-12-22T12:00:00.000Z",
        }),
      ],
      vehicle,
      new Date("2026-12-22T13:00:00.000Z")
    );

    assert(
      result.tasks.length === 2 &&
        result.created.length === 1 &&
        result.created[0].id !== completed.id,
      "Debe crear una tarea nueva."
    );

    assert(
      JSON.stringify(result.tasks[0]) ===
        JSON.stringify(completed),
      "La tarea completada debe permanecer intacta."
    );
  });

  // PRUEBA 10
  test("Reintento de inspección con tarea completada", () => {
    const completed = createCompletedTask();

    const result = generateCorrectiveTasks(
      [completed],
      [createIncident()],
      vehicle,
      new Date("2026-12-22T13:00:00.000Z")
    );

    assert(
      result.skipped === 1 &&
        result.created.length === 0 &&
        result.updated.length === 0,
      "No debe reabrir ni duplicar una tarea completada."
    );
  });

  // PRUEBA 11
  test("Detección histórica anterior al cierre", () => {
    expectError(
      () =>
        generateCorrectiveTasks(
          [createCompletedTask()],
          [
            createIncident({
              inspectionId: "INSP-HISTORICA",
            }),
          ],
          vehicle,
          new Date("2026-12-22T13:00:00.000Z")
        ),
      "detección histórica"
    );
  });

  // PRUEBA 12
  test("Varias tareas correctivas abiertas", () => {
    const first = createInitialTask();

    const second: Task = {
      ...first,
      id: "AUTO-DUPLICATE-001",
    };

    expectError(
      () =>
        generateCorrectiveTasks(
          [first, second],
          [
            createIncident({
              inspectionId: "INSP-TEST-002",
            }),
          ],
          vehicle,
          NOW
        ),
      "varias tareas correctivas abiertas"
    );
  });

  // PRUEBA 13
  test("No modificar tareas manuales ni preventivas", () => {
    const manual: Task = {
      ...createInitialTask(),
      id: "MANUAL-001",
      origen: "manual",
    };

    const preventive: Task = {
      ...createInitialTask(),
      id: "PREVENTIVE-001",
      categoria: "mantencion_preventiva",
    };

    const result = generateCorrectiveTasks(
      [manual, preventive],
      [createIncident()],
      vehicle,
      NOW
    );

    assert(
      result.tasks.length === 3 &&
        result.created.length === 1,
      "Debe crear una tarea correctiva independiente."
    );

    assert(
      JSON.stringify(result.tasks[0]) === JSON.stringify(manual) &&
        JSON.stringify(result.tasks[1]) === JSON.stringify(preventive),
      "Las otras tareas deben permanecer intactas."
    );
  });

  // PRUEBA 14
  test("Rechazar incidencia de otro vehículo", () => {
    expectError(
      () =>
        generateCorrectiveTasks(
          [],
          [
            createIncident({
              vehicleId: "VEH-DIFERENTE",
            }),
          ],
          vehicle,
          NOW
        ),
      "no corresponde al vehículo"
    );
  });

  // PRUEBA 15
  test("Rechazar incidencia incompleta", () => {
    expectError(
      () =>
        generateCorrectiveTasks(
          [],
          [
            createIncident({
              descripcion: " ",
            }),
          ],
          vehicle,
          NOW
        ),
      "incidencia correctiva está incompleta"
    );
  });

  // PRUEBA 16
  test("Rechazar fecha futura", () => {
    expectError(
      () =>
        generateCorrectiveTasks(
          [],
          [
            createIncident({
              fechaDeteccion: "2027-01-01T12:00:00.000Z",
            }),
          ],
          vehicle,
          NOW
        ),
      "fecha de detección no es válida"
    );
  });

  // PRUEBA 17
  test("No modificar los datos originales", () => {
    const tasks = [createInitialTask()];

    const incidents = [
      createIncident({
        inspectionId: "INSP-TEST-002",
      }),
    ];

    const originalTasks = JSON.stringify(tasks);
    const originalIncidents = JSON.stringify(incidents);

    generateCorrectiveTasks(
      tasks,
      incidents,
      vehicle,
      NOW
    );

    assert(
      JSON.stringify(tasks) === originalTasks &&
        JSON.stringify(incidents) === originalIncidents,
      "Los datos de entrada no deben modificarse."
    );
  });

  // PRUEBA 18
  test("Inspección sin incidencias", () => {
    const task = createInitialTask();

    const result = generateCorrectiveTasks(
      [task],
      [],
      vehicle,
      NOW
    );

    assert(
      result.created.length === 0 &&
        result.updated.length === 0 &&
        result.skipped === 0 &&
        JSON.stringify(result.tasks) === JSON.stringify([task]),
      "No deben producirse cambios."
    );
  });

  console.log("----------------------------");
  console.log(`Pruebas aprobadas: ${passed}/18`);
  console.log(`Pruebas fallidas: ${failed}`);
  console.log("----------------------------");

  if (failed > 0) {
    throw new Error(
      "Existen pruebas del generador fallidas."
    );
  }
}

runCorrectiveTaskGeneratorTests();