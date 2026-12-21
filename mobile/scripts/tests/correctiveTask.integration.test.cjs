const assert = require("node:assert/strict");

const {
  installTestEnvironment,
  restoreTestEnvironment,
} = require("./setupTestEnvironment.cjs");

const {
  mockAsyncStorage,
} = require("./mockAsyncStorage.cjs");

const {
  VEHICLE_ID,
  WORKER_ID,
  createInspection,
  seedTestStorage,
} = require("./correctiveTaskFixtures.cjs");

installTestEnvironment();

const auth = require("../../src/services/auth.service.ts");

const taskService = require("../../src/services/task.service.ts");

const inspectionService = require("../../src/services/inspection.service.ts");

const vehicleService = require("../../src/services/vehicle.service.ts");

let passed = 0;
let failed = 0;

async function test(name, callback) {
  try {
    await callback();

    passed++;

    console.log(`[OK] ${name}`);
  } catch (error) {
    failed++;

    console.error(`[ERROR] ${name}`);
    console.error(error);
  }
}

async function loginWorker() {
  const user = await auth.login(
    "trabajador@segea.cl",
    "123456"
  );

  assert.ok(user);
  assert.equal(user.rol, "trabajador");

  assert.equal(
    user.id,
    WORKER_ID,
    "El identificador del trabajador no coincide."
  );

  return user;
}

async function prepareTest(options = {}) {
  await auth.logout();

  await seedTestStorage(options);

  await loginWorker();

  await taskService.loadTasks();
  await inspectionService.loadInspections();
  await vehicleService.loadVehicles();
}

async function readStoredTasks() {
  const raw = await mockAsyncStorage.getItem("tasks");

  assert.ok(raw, "No existen tareas almacenadas.");

  return JSON.parse(raw);
}

function getCorrectiveTasks(tasks) {
  return tasks.filter(
    task =>
      task.origen === "automatica" &&
      task.categoria === "mantencion_correctiva"
  );
}

async function runTests() {
  console.log("\nGRUPO A");
  console.log("Generación y persistencia\n");

  // A1: Generación desde una inspección almacenada.

  await test(
    "A1 - Generar tarea correctiva desde una inspección",
    async () => {
      await prepareTest();

      const inspection =
        inspectionService.getInspectionById(
          "INSP-INTEGRATION-001"
        );

      assert.ok(inspection);

      const vehicle =
        vehicleService.getVehicleById(VEHICLE_ID);

      assert.ok(vehicle);

      const result =
        await taskService.syncInspectionCorrectiveTasks(
          inspection.id
        );

      assert.equal(result.incidencias, 1);
      assert.equal(result.creadas, 1);
      assert.equal(result.actualizadas, 0);
      assert.equal(result.omitidas, 0);

      const tasks = await readStoredTasks();

      const corrective = getCorrectiveTasks(tasks);

      assert.equal(tasks.length, 3);
      assert.equal(corrective.length, 1);

      const task = corrective[0];

      assert.equal(task.vehicleId, VEHICLE_ID);
      assert.equal(task.inspectionId, inspection.id);
      assert.equal(task.checklistItemId, "frenos");
      assert.equal(task.prioridad, "alta");
      assert.equal(task.estado, "pendiente");
      assert.equal(task.asignadoA, "Por asignar");

      assert.equal(
        task.deteccionesCorrectivas.length,
        1
      );

      assert.equal(
        task.deteccionesCorrectivas[0].trabajadorId,
        WORKER_ID
      );

      assert.ok(
        task.evidencias.includes(
          "file:///test/frenos.jpg"
        )
      );

      assert.ok(
        task.historial.some(
          entry => entry.accion === "creacion"
        )
      );
    }
  );

  // A2: Recuperar la tarea desde el almacenamiento.

  await test(
    "A2 - Recuperar tarea correctiva almacenada",
    async () => {
      await prepareTest();

      await taskService.syncInspectionCorrectiveTasks(
        "INSP-INTEGRATION-001"
      );

      const storedTasks = await readStoredTasks();

      const original =
        getCorrectiveTasks(storedTasks)[0];

      assert.ok(original);

      await auth.logout();
      await loginWorker();

      await taskService.loadTasks();

      const recovered =
        taskService.getTaskById(original.id);

      assert.ok(recovered);

      assert.equal(
        recovered.inspectionId,
        original.inspectionId
      );

      assert.deepEqual(
        recovered.deteccionesCorrectivas,
        original.deteccionesCorrectivas
      );

      assert.deepEqual(
        recovered.historial,
        original.historial
      );

      assert.deepEqual(
        recovered.evidencias,
        original.evidencias
      );

      assert.ok(
        recovered.fechaCreacion instanceof Date
      );

      assert.ok(
        recovered.fechaLimite instanceof Date
      );
    }
  );

  // A3: Reintentar la misma inspección.

  await test(
    "A3 - Reintento sin duplicar tareas ni historial",
    async () => {
      await prepareTest();

      await taskService.syncInspectionCorrectiveTasks(
        "INSP-INTEGRATION-001"
      );

      const before =
        await mockAsyncStorage.getItem("tasks");

      const result =
        await taskService.syncInspectionCorrectiveTasks(
          "INSP-INTEGRATION-001"
        );

      const after =
        await mockAsyncStorage.getItem("tasks");

      assert.equal(result.creadas, 0);
      assert.equal(result.actualizadas, 0);
      assert.equal(result.omitidas, 1);

      assert.equal(after, before);

      const tasks = await readStoredTasks();

      assert.equal(
        getCorrectiveTasks(tasks).length,
        1
      );
    }
  );

  // A4: Nueva detección de la misma falla.

  await test(
    "A4 - Segunda inspección actualiza la tarea existente",
    async () => {
      const firstInspection = createInspection();

      const secondInspection = createInspection({
        id: "INSP-INTEGRATION-002",

        fecha: new Date(
          Date.now() - 30000
        ).toISOString(),

        checklist: [
          {
            ...firstInspection.checklist[0],

            observacion:
              "Persiste la falla del sistema de frenos.",

            foto: "file:///test/frenos-segunda.jpg",
          },
        ],
      });

      await prepareTest({
        inspections: [
          firstInspection,
          secondInspection,
        ],
      });

      await taskService.syncInspectionCorrectiveTasks(
        firstInspection.id
      );

      const initialTasks = await readStoredTasks();

      const initialTask =
        getCorrectiveTasks(initialTasks)[0];

      const result =
        await taskService.syncInspectionCorrectiveTasks(
          secondInspection.id
        );

      assert.equal(result.creadas, 0);
      assert.equal(result.actualizadas, 1);
      assert.equal(result.omitidas, 0);

      const finalTasks = await readStoredTasks();

      const corrective =
        getCorrectiveTasks(finalTasks);

      assert.equal(finalTasks.length, 3);
      assert.equal(corrective.length, 1);

      const updated = corrective[0];

      assert.equal(updated.id, initialTask.id);

      assert.equal(
        updated.inspectionId,
        firstInspection.id
      );

      assert.equal(
        updated.deteccionesCorrectivas.length,
        2
      );

      assert.deepEqual(
        updated.deteccionesCorrectivas.map(
          detection => detection.inspectionId
        ),
        [
          firstInspection.id,
          secondInspection.id,
        ]
      );

      assert.ok(
        updated.evidencias.includes(
          "file:///test/frenos.jpg"
        )
      );

      assert.ok(
        updated.evidencias.includes(
          "file:///test/frenos-segunda.jpg"
        )
      );

      assert.equal(
        updated.historial.length,
        initialTask.historial.length + 1
      );

      assert.equal(
        updated.historial.at(-1).accion,
        "actualizacion_automatica"
      );
    }
  );
  console.log("\nGRUPO B");
  console.log("Permisos y validaciones\n");

  // B1: Trabajador sincroniza su propia inspección.

  await test(
    "B1 - Trabajador autorizado para su inspección",
    async () => {
      await prepareTest();

      const user = auth.getCurrentUser();

      assert.ok(user);
      assert.equal(user.rol, "trabajador");

      const inspection =
        inspectionService.getInspectionById(
          "INSP-INTEGRATION-001"
        );

      assert.ok(inspection);

      assert.equal(
        inspection.trabajadorId,
        user.id
      );

      const result =
        await taskService.syncInspectionCorrectiveTasks(
          inspection.id
        );

      assert.equal(result.creadas, 1);

      const tasks = await readStoredTasks();

      assert.equal(
        getCorrectiveTasks(tasks).length,
        1
      );
    }
  );

  // B2: Trabajador intenta sincronizar
  // una inspección de otro trabajador.

  await test(
    "B2 - Rechazar inspección de otro trabajador",
    async () => {
      const inspection = createInspection({
        trabajadorId: "WORKER-OTHER-001",
        trabajadorNombre: "Otro trabajador",
      });

      await prepareTest({
        inspections: [inspection],
      });

      const before =
        await mockAsyncStorage.getItem("tasks");

      await assert.rejects(
        () =>
          taskService.syncInspectionCorrectiveTasks(
            inspection.id
          ),
        /No puedes sincronizar inspecciones de otro trabajador/
      );

      const after =
        await mockAsyncStorage.getItem("tasks");

      assert.equal(after, before);

      const tasks = await readStoredTasks();

      assert.equal(
        getCorrectiveTasks(tasks).length,
        0
      );
    }
  );

  // B3: Inspector sin permiso de sincronización.

  await test(
    "B3 - Inspector sin permiso de sincronización",
    async () => {
      await prepareTest();

      await auth.logout();

      const user = await auth.login(
        "inspector@segea.cl",
        "123456"
      );

      assert.ok(user);
      assert.equal(user.rol, "inspector");

      const before =
        await mockAsyncStorage.getItem("tasks");

      await assert.rejects(
        () =>
          taskService.syncInspectionCorrectiveTasks(
            "INSP-INTEGRATION-001"
          ),
        /No tienes permisos para sincronizar tareas correctivas/
      );

      const after =
        await mockAsyncStorage.getItem("tasks");

      assert.equal(after, before);

      const tasks = await readStoredTasks();

      assert.equal(
        getCorrectiveTasks(tasks).length,
        0
      );
    }
  );

  // B4: Administrador sincroniza una
  // inspección de otro trabajador.

  await test(
    "B4 - Administrador autorizado para inspecciones ajenas",
    async () => {
      const inspection = createInspection({
        trabajadorId: "WORKER-OTHER-001",
        trabajadorNombre: "Otro trabajador",
      });

      await prepareTest({
        inspections: [inspection],
      });

      await auth.logout();

      const user = await auth.login(
        "admin@segea.cl",
        "123456"
      );

      assert.ok(user);
      assert.equal(user.rol, "administrador");

      const result =
        await taskService.syncInspectionCorrectiveTasks(
          inspection.id
        );

      assert.equal(result.creadas, 1);

      const tasks = await readStoredTasks();

      const corrective =
        getCorrectiveTasks(tasks);

      assert.equal(corrective.length, 1);

      const task = corrective[0];

      assert.equal(
        task.inspectionId,
        inspection.id
      );

      assert.equal(
        task.deteccionesCorrectivas[0].trabajadorId,
        "WORKER-OTHER-001"
      );

      assert.equal(
        task.deteccionesCorrectivas[0].trabajadorNombre,
        "Otro trabajador"
      );
    }
  );

  // B5: Inspección inexistente.

  await test(
    "B5 - Rechazar inspección inexistente",
    async () => {
      await prepareTest();

      const before =
        await mockAsyncStorage.getItem("tasks");

      await assert.rejects(
        () =>
          taskService.syncInspectionCorrectiveTasks(
            "INSP-NO-EXISTE"
          ),
        /La inspección no existe en el almacenamiento/
      );

      const after =
        await mockAsyncStorage.getItem("tasks");

      assert.equal(after, before);

      const tasks = await readStoredTasks();

      assert.equal(
        getCorrectiveTasks(tasks).length,
        0
      );
    }
  );

  // B6: Inspección antigua o migrada.

  await test(
    "B6 - Rechazar inspección legacy",
    async () => {
      const inspection = createInspection({
        id: "LEGACY-INTEGRATION-001",
        origen: "legacy",
        legacyId: "OLD-001",
      });

      await prepareTest({
        inspections: [inspection],
      });

      const before =
        await mockAsyncStorage.getItem("tasks");

      await assert.rejects(
        () =>
          taskService.syncInspectionCorrectiveTasks(
            inspection.id
          ),
        /Solo se pueden sincronizar inspecciones de Check-in/
      );

      const after =
        await mockAsyncStorage.getItem("tasks");

      assert.equal(after, before);

      const tasks = await readStoredTasks();

      assert.equal(
        getCorrectiveTasks(tasks).length,
        0
      );
    }
  );
    console.log("\nGRUPO C");
  console.log("Fallos, recuperación y concurrencia\n");

  const {
    failNextWrite,
    getOperationCounts,
  } = require("./mockAsyncStorage.cjs");

  // C1: Fallo de escritura y reversión de cambios.

  await test(
    "C1 - Revertir cambios ante fallo de almacenamiento",
    async () => {
      await prepareTest();

      const beforeStorage =
        await mockAsyncStorage.getItem("tasks");

      const beforeMemory = JSON.stringify(
        taskService.getTasks()
      );

      failNextWrite("tasks");

      await assert.rejects(
        () =>
          taskService.syncInspectionCorrectiveTasks(
            "INSP-INTEGRATION-001"
          ),
        /Fallo de almacenamiento simulado/
      );

      const afterStorage =
        await mockAsyncStorage.getItem("tasks");

      const afterMemory = JSON.stringify(
        taskService.getTasks()
      );

      assert.equal(
        afterStorage,
        beforeStorage,
        "El almacenamiento fue modificado."
      );

      assert.equal(
        afterMemory,
        beforeMemory,
        "Los cambios en memoria no fueron revertidos."
      );

      assert.equal(
        getCorrectiveTasks(
          taskService.getTasks()
        ).length,
        0
      );

      assert.equal(
        taskService.getTasks().length,
        2
      );

      const inspection =
        inspectionService.getInspectionById(
          "INSP-INTEGRATION-001"
        );

      assert.ok(
        inspection,
        "La inspección original debe conservarse."
      );
    }
  );

  // C2: Reintento después de un fallo.

  await test(
    "C2 - Recuperar generación después de un fallo",
    async () => {
      await prepareTest();

      failNextWrite("tasks");

      await assert.rejects(
        () =>
          taskService.syncInspectionCorrectiveTasks(
            "INSP-INTEGRATION-001"
          ),
        /Fallo de almacenamiento simulado/
      );

      const result =
        await taskService.syncInspectionCorrectiveTasks(
          "INSP-INTEGRATION-001"
        );

      assert.equal(result.incidencias, 1);
      assert.equal(result.creadas, 1);
      assert.equal(result.actualizadas, 0);
      assert.equal(result.omitidas, 0);

      const tasks = await readStoredTasks();

      const corrective =
        getCorrectiveTasks(tasks);

      assert.equal(tasks.length, 3);
      assert.equal(corrective.length, 1);

      assert.equal(
        corrective[0].deteccionesCorrectivas.length,
        1
      );

      assert.equal(
        corrective[0].historial.length,
        1
      );

      const beforeRetry =
        await mockAsyncStorage.getItem("tasks");

      const retry =
        await taskService.syncInspectionCorrectiveTasks(
          "INSP-INTEGRATION-001"
        );

      assert.equal(retry.creadas, 0);
      assert.equal(retry.actualizadas, 0);
      assert.equal(retry.omitidas, 1);

      assert.equal(
        await mockAsyncStorage.getItem("tasks"),
        beforeRetry
      );
    }
  );

  // C3: Conservar las tareas manuales y preventivas.

  await test(
    "C3 - Conservar tareas manuales y preventivas",
    async () => {
      await prepareTest();

      const before = await readStoredTasks();

      const manualBefore = before.find(
        task => task.origen === "manual"
      );

      const preventiveBefore = before.find(
        task =>
          task.categoria === "mantencion_preventiva"
      );

      assert.ok(manualBefore);
      assert.ok(preventiveBefore);

      await taskService.syncInspectionCorrectiveTasks(
        "INSP-INTEGRATION-001"
      );

      const after = await readStoredTasks();

      const manualAfter = after.find(
        task => task.id === manualBefore.id
      );

      const preventiveAfter = after.find(
        task => task.id === preventiveBefore.id
      );

      assert.ok(manualAfter);
      assert.ok(preventiveAfter);

      assert.deepEqual(
        manualAfter,
        manualBefore,
        "La tarea manual fue modificada."
      );

      assert.deepEqual(
        preventiveAfter,
        preventiveBefore,
        "La tarea preventiva fue modificada."
      );

      assert.equal(after.length, 3);

      assert.equal(
        getCorrectiveTasks(after).length,
        1
      );
    }
  );

  // C4: Solicitudes simultáneas.

  await test(
    "C4 - Procesar solicitudes concurrentes sin duplicados",
    async () => {
      await prepareTest();

      const beforeOperations =
        getOperationCounts();

      const results = await Promise.all(
        Array.from(
          { length: 5 },
          () =>
            taskService.syncInspectionCorrectiveTasks(
              "INSP-INTEGRATION-001"
            )
        )
      );

      const totalCreated = results.reduce(
        (sum, result) =>
          sum + result.creadas,
        0
      );

      const totalUpdated = results.reduce(
        (sum, result) =>
          sum + result.actualizadas,
        0
      );

      const totalSkipped = results.reduce(
        (sum, result) =>
          sum + result.omitidas,
        0
      );

      assert.equal(totalCreated, 1);
      assert.equal(totalUpdated, 0);
      assert.equal(totalSkipped, 4);

      const tasks = await readStoredTasks();

      const corrective =
        getCorrectiveTasks(tasks);

      assert.equal(tasks.length, 3);
      assert.equal(corrective.length, 1);

      assert.equal(
        corrective[0].deteccionesCorrectivas.length,
        1
      );

      assert.equal(
        corrective[0].historial.length,
        1
      );

      const afterOperations =
        getOperationCounts();

      assert.equal(
        afterOperations.setItem -
          beforeOperations.setItem,
        1,
        "Solo debe realizarse una escritura."
      );
    }
  );
  console.log("\n==============================");
  console.log(`Aprobadas: ${passed}`);
  console.log(`Fallidas: ${failed}`);
  console.log(`Total: ${passed + failed}`);
  console.log("==============================\n");

  if (failed > 0) {
    process.exitCode = 1;
  }
}

runTests()
  .catch(error => {
    console.error("Error general:", error);

    process.exitCode = 1;
  })
  .finally(() => {
    restoreTestEnvironment();
  });