const assert = require("node:assert/strict");

const {
  installTestEnvironment,
  restoreTestEnvironment,
} = require("./setupTestEnvironment.cjs");

const {
  mockAsyncStorage,
  failNextWrite,
  failNextRead,
  failNextRemove,
  failOnWrite,
  getStorageSnapshot,
  getOperationCounts,
} = require("./mockAsyncStorage.cjs");

const {
  WORKFLOW_STORAGE_KEY,

  VEHICLE_ID,
  WORKER_ID,
  OTHER_WORKER_ID,

  INSPECTION_ID,
  INITIAL_MILEAGE,
  INSPECTION_MILEAGE,
  TARGET_MILEAGE,

  createWorkflowChecklist,
  createWorkflowInspection,
  createWorkflowVehicle,
  createPendingWorkflow,

  createManualTask,
  createPreventiveTask,

  seedWorkflowStorage,

  readStoredWorkflow,
  readStoredInspections,
  readStoredVehicles,
  readStoredTasks,

  getPreventiveTasks,
  getCorrectiveTasks,
} = require("./inspectionWorkflowFixtures.cjs");

// ==========================================
// INSTALAR ENTORNO DE PRUEBAS
// ==========================================

installTestEnvironment();

const auth = require(
  "../../src/services/auth.service.ts"
);

const workflowService = require(
  "../../src/services/inspectionWorkflow.service.ts"
);

const inspectionService = require(
  "../../src/services/inspection.service.ts"
);

const vehicleService = require(
  "../../src/services/vehicle.service.ts"
);

const taskService = require(
  "../../src/services/task.service.ts"
);


// ==========================================
// CONTADORES
// ==========================================

let passed = 0;
let failed = 0;

// ==========================================
// EJECUTOR DE PRUEBAS
// ==========================================

async function test(name, operation) {
  try {
    await operation();

    passed++;

    console.log(`[OK] ${name}`);
  } catch (error) {
    failed++;

    console.error(`[ERROR] ${name}`);

    console.error(error);
  }
}

// ==========================================
// AUTENTICACIÓN
// ==========================================

async function loginWorker() {
  await auth.login(
    "trabajador@segea.cl",
    "123456"
  );

  const user = auth.getCurrentUser();

  assert.ok(user);

  assert.equal(
    user.rol,
    "trabajador"
  );

  assert.equal(
    user.id,
    WORKER_ID
  );

  assert.equal(
    user.activo,
    true
  );

  return user;
}

// ==========================================
// PREPARAR ESCENARIO INDEPENDIENTE
// ==========================================

async function prepareTest(options = {}) {
  await auth.logout();

  await seedWorkflowStorage(options);

  const user = await loginWorker();

  await vehicleService.loadVehicles();

  await inspectionService.loadInspections();

  await taskService.loadTasks();

  const inspection =
    createWorkflowInspection(user);

  return {
    user,
    inspection,
  };
}

// ==========================================
// EJECUTAR FLUJO COMPLETO
// ==========================================

async function executeCompleteWorkflow(
  inspection
) {
  await workflowService
    .prepareInspectionWorkflow(
      inspection
    );

  return workflowService
    .executeInspectionWorkflow(
      inspection.id
    );
}

// ==========================================
// GRUPO A
// EJECUCIÓN COMPLETA
// ==========================================

async function runGroupA() {
  console.log("\nGRUPO A");

  console.log(
    "Ejecución completa del coordinador\n"
  );

  // ========================================
  // A1
  // ========================================

  await test(
    "A1 - Preparar y persistir marcador pendiente",

    async () => {
      const {
        user,
        inspection,
      } = await prepareTest();

      const workflow =
        await workflowService
          .prepareInspectionWorkflow(
            inspection
          );

      assert.equal(
        workflow.version,
        1
      );

      assert.equal(
        workflow.etapa,
        "pendiente"
      );

      assert.equal(
        workflow.intentos,
        0
      );

      assert.equal(
        workflow.iniciadoPorId,
        user.id
      );

      assert.equal(
        workflow.inspection.id,
        INSPECTION_ID
      );

      const stored =
        await readStoredWorkflow();

      assert.ok(stored);

      assert.equal(
        stored.inspection.id,
        INSPECTION_ID
      );

      assert.equal(
        stored.etapa,
        "pendiente"
      );

      assert.equal(
        stored.inspection.checklist.length,
        inspection.checklist.length
      );

      const pending =
        await workflowService
          .getPendingInspectionWorkflow();

      assert.deepEqual(
        pending,
        stored
      );

      // Preparar no debe ejecutar
      // las operaciones de negocio.

      const inspections =
        await readStoredInspections();

      assert.equal(
        inspections.length,
        0
      );

      const vehicles =
        await readStoredVehicles();

      assert.equal(
        vehicles[0].kilometraje,
        INITIAL_MILEAGE
      );

      const tasks =
        await readStoredTasks();

      assert.equal(
        tasks.length,
        1
      );
    }
  );

  // ========================================
  // A2
  // ========================================

  await test(
    "A2 - Ejecutar inspección completa",

    async () => {
      const {
        user,
        inspection,
      } = await prepareTest();

      const result =
        await executeCompleteWorkflow(
          inspection
        );

      assert.equal(
        result.etapa,
        "correctiva_sincronizada"
      );

      assert.equal(
        result.intentos,
        1
      );

      assert.equal(
        result.resultadoKilometraje,
        "actualizado"
      );

      const inspections =
        await readStoredInspections();

      assert.equal(
        inspections.length,
        1
      );

      const stored = inspections[0];

      assert.equal(
        stored.id,
        inspection.id
      );

      assert.equal(
        stored.vehicleId,
        VEHICLE_ID
      );

      assert.equal(
        stored.trabajadorId,
        user.id
      );

      assert.equal(
        stored.trabajadorNombre,
        inspection.trabajadorNombre
      );

      assert.equal(
        stored.estado,
        "Pendiente"
      );

      assert.equal(
        stored.estadoRevision,
        "Pendiente"
      );

      assert.equal(
        stored.resultadoAutomatico,
        "Rechazada"
      );

      assert.equal(
        stored.checklist.length,
        inspection.checklist.length
      );

      assert.equal(
        stored.kilometrajeActual,
        INSPECTION_MILEAGE
      );

      assert.equal(
        stored.origen,
        "check-in"
      );

      assert.equal(
        await readStoredWorkflow(),
        null
      );
    }
  );

  // ========================================
  // A3
  // ========================================

  await test(
    "A3 - Actualizar kilometraje y trazabilidad",

    async () => {
      const {
        user,
        inspection,
      } = await prepareTest();

      await executeCompleteWorkflow(
        inspection
      );

      const vehicles =
        await readStoredVehicles();

      const vehicle = vehicles.find(
        (item) =>
          item.id === VEHICLE_ID
      );

      assert.ok(vehicle);

      assert.equal(
        vehicle.kilometraje,
        INSPECTION_MILEAGE
      );

      assert.equal(
        vehicle.fechaActualizacionKilometraje,
        inspection.fecha
      );

      assert.equal(
        vehicle.kilometrajeActualizadoPorId,
        user.id
      );

      assert.equal(
        vehicle.kilometrajeActualizadoPorNombre,
        inspection.trabajadorNombre
      );

      assert.equal(
        vehicle.ultimaInspeccionKilometrajeId,
        inspection.id
      );

      // No alterar el ciclo preventivo.

      assert.equal(
        vehicle.kilometrajeUltimaMantencion,
        90000
      );

      assert.equal(
        vehicle.kilometrajeProximaMantencion,
        TARGET_MILEAGE
      );

      // No modificar automáticamente
      // el estado operacional.

      assert.equal(
        vehicle.estado,
        "Activo"
      );
    }
  );

  // ========================================
  // A4
  // ========================================

  await test(
    "A4 - Sincronizar tarea preventiva",

    async () => {
      const {
        inspection,
      } = await prepareTest();

      const result =
        await executeCompleteWorkflow(
          inspection
        );

      const tasks =
        await readStoredTasks();

      const preventiveTasks =
        getPreventiveTasks(tasks);

      assert.equal(
        preventiveTasks.length,
        1
      );

      const task = preventiveTasks[0];

      assert.equal(
        task.vehicleId,
        VEHICLE_ID
      );

      assert.equal(
        task.estado,
        "pendiente"
      );

      assert.equal(
        task.prioridad,
        "media"
      );

      assert.equal(
        task.kilometrajeActual,
        INSPECTION_MILEAGE
      );

      assert.equal(
        task.kilometrajeObjetivo,
        TARGET_MILEAGE
      );

      assert.equal(
        task.kilometrosRestantes,
        TARGET_MILEAGE -
          INSPECTION_MILEAGE
      );

      assert.equal(
        result.tareaPreventivaId,
        task.id
      );

      assert.equal(
        task.claveAutomatica,
        `mantencion-preventiva-${VEHICLE_ID}-${TARGET_MILEAGE}`
      );

      // Conservar la tarea manual.

      const manualTask = tasks.find(
        (item) =>
          item.id ===
          "TASK-MANUAL-INTEGRATION-001"
      );

      assert.ok(manualTask);

      assert.equal(
        manualTask.origen,
        "manual"
      );
    }
  );

  // ========================================
  // A5
  // ========================================

  await test(
    "A5 - Generar tarea correctiva y eliminar marcador",

    async () => {
      const {
        user,
        inspection,
      } = await prepareTest();

      const result =
        await executeCompleteWorkflow(
          inspection
        );

      const tasks =
        await readStoredTasks();

      const correctiveTasks =
        getCorrectiveTasks(tasks);

      assert.equal(
        correctiveTasks.length,
        1
      );

      const task = correctiveTasks[0];

      assert.equal(
        task.vehicleId,
        VEHICLE_ID
      );

      assert.equal(
        task.inspectionId,
        inspection.id
      );

      assert.equal(
        task.checklistItemId,
        "frenos"
      );

      assert.equal(
        task.prioridad,
        "alta"
      );

      assert.equal(
        task.estado,
        "pendiente"
      );

      assert.ok(
        Array.isArray(
          task.deteccionesCorrectivas
        )
      );

      assert.equal(
        task.deteccionesCorrectivas.length,
        1
      );

      const detection =
        task.deteccionesCorrectivas[0];

      assert.equal(
        detection.inspectionId,
        inspection.id
      );

      assert.equal(
        detection.trabajadorId,
        user.id
      );

      assert.equal(
        detection.itemId,
        "frenos"
      );

      assert.equal(
        detection.kilometrajeActual,
        INSPECTION_MILEAGE
      );

      assert.ok(
        detection.evidencias.includes(
          "file:///test/frenos.jpg"
        )
      );

      assert.ok(
        result.resumenCorrectivo
      );

      assert.equal(
        result.resumenCorrectivo.incidencias,
        1
      );

      assert.equal(
        result.resumenCorrectivo.creadas,
        1
      );

      assert.equal(
        result.resumenCorrectivo.actualizadas,
        0
      );

      assert.equal(
        result.resumenCorrectivo.omitidas,
        0
      );

      assert.deepEqual(
        result.resumenCorrectivo.taskIds,
        [task.id]
      );

      assert.equal(
        await readStoredWorkflow(),
        null
      );

      assert.equal(
        await workflowService
          .getPendingInspectionWorkflow(),
        null
      );

      // Una tarea manual,
      // una preventiva y una correctiva.

      assert.equal(
        tasks.length,
        3
      );
    }
  );
}
// ==========================================
// VERIFICAR RECUPERACIÓN COMPLETA
// ==========================================

async function assertRecoveredWorkflow(
  inspection
) {
  const result =
    await workflowService
      .recoverInspectionWorkflow();

  assert.ok(result);

  assert.equal(
    result.etapa,
    "correctiva_sincronizada"
  );

  assert.equal(
    result.intentos,
    2
  );

  assert.equal(
    result.inspection.id,
    inspection.id
  );

  assert.equal(
    result.ultimoError,
    undefined
  );

  // Verificar inspección persistida.

  const inspections =
    await readStoredInspections();

  assert.equal(
    inspections.length,
    1
  );

  assert.equal(
    inspections[0].id,
    inspection.id
  );

  assert.equal(
    inspections[0].trabajadorId,
    inspection.trabajadorId
  );

  assert.equal(
    inspections[0].trabajadorNombre,
    inspection.trabajadorNombre
  );

  assert.equal(
    inspections[0].resultadoAutomatico,
    "Rechazada"
  );

  // Verificar kilometraje.

  const vehicles =
    await readStoredVehicles();

  const vehicle = vehicles.find(
    (item) => item.id === VEHICLE_ID
  );

  assert.ok(vehicle);

  assert.equal(
    vehicle.kilometraje,
    INSPECTION_MILEAGE
  );

  assert.equal(
    vehicle.ultimaInspeccionKilometrajeId,
    inspection.id
  );

  assert.equal(
    vehicle.kilometrajeActualizadoPorId,
    inspection.trabajadorId
  );

  assert.equal(
    vehicle.fechaActualizacionKilometraje,
    inspection.fecha
  );

  // Verificar tareas.

  const tasks =
    await readStoredTasks();

  const preventiveTasks =
    getPreventiveTasks(tasks);

  const correctiveTasks =
    getCorrectiveTasks(tasks);

  assert.equal(
    preventiveTasks.length,
    1
  );

  assert.equal(
    correctiveTasks.length,
    1
  );

  assert.equal(
    preventiveTasks[0].kilometrajeActual,
    INSPECTION_MILEAGE
  );

  assert.equal(
    preventiveTasks[0].kilometrosRestantes,
    TARGET_MILEAGE -
      INSPECTION_MILEAGE
  );

  assert.equal(
    correctiveTasks[0]
      .deteccionesCorrectivas.length,
    1
  );

  assert.equal(
    correctiveTasks[0]
      .deteccionesCorrectivas[0]
      .inspectionId,
    inspection.id
  );

  // Conservar tarea manual.

  assert.ok(
    tasks.some(
      (task) =>
        task.id ===
        "TASK-MANUAL-INTEGRATION-001"
    )
  );

  assert.equal(
    tasks.length,
    3
  );

  // Verificar eliminación del marcador.

  assert.equal(
    await readStoredWorkflow(),
    null
  );

  assert.equal(
    await workflowService
      .getPendingInspectionWorkflow(),
    null
  );

  return result;
}
// ==========================================
// GRUPO B
// FALLOS Y RECUPERACIÓN
// ==========================================

async function runGroupB() {
  console.log("\nGRUPO B");

  console.log(
    "Fallos de almacenamiento y recuperación\n"
  );

  // ========================================
  // B1
  // ========================================

  await test(
    "B1 - Recuperar fallo al guardar inspección",

    async () => {
      const {
        inspection,
      } = await prepareTest();

      await workflowService
        .prepareInspectionWorkflow(
          inspection
        );

      failNextWrite(
        "inspections",
        "Fallo simulado en inspecciones."
      );

      await assert.rejects(
        () =>
          workflowService
            .executeInspectionWorkflow(
              inspection.id
            ),
        /Fallo simulado en inspecciones/
      );

      const pending =
        await readStoredWorkflow();

      assert.ok(pending);

      assert.equal(
        pending.etapa,
        "pendiente"
      );

      assert.equal(
        pending.intentos,
        1
      );

      assert.ok(
        pending.ultimoError
      );

      const inspections =
        await readStoredInspections();

      assert.equal(
        inspections.length,
        0
      );

      const vehicles =
        await readStoredVehicles();

      assert.equal(
        vehicles[0].kilometraje,
        INITIAL_MILEAGE
      );

      const tasks =
        await readStoredTasks();

      assert.equal(
        tasks.length,
        1
      );

      await assertRecoveredWorkflow(
        inspection
      );
    }
  );

  // ========================================
  // B2
  // ========================================

  await test(
    "B2 - Recuperar fallo al guardar kilometraje",

    async () => {
      const {
        inspection,
      } = await prepareTest();

      await workflowService
        .prepareInspectionWorkflow(
          inspection
        );

      failNextWrite(
        "vehicles",
        "Fallo simulado en vehículos."
      );

      await assert.rejects(
        () =>
          workflowService
            .executeInspectionWorkflow(
              inspection.id
            ),
        /Fallo simulado en vehículos/
      );

      const pending =
        await readStoredWorkflow();

      assert.ok(pending);

      assert.equal(
        pending.etapa,
        "inspeccion_guardada"
      );

      assert.equal(
        pending.intentos,
        1
      );

      assert.ok(
        pending.ultimoError
      );

      const inspections =
        await readStoredInspections();

      assert.equal(
        inspections.length,
        1
      );

      const vehicles =
        await readStoredVehicles();

      assert.equal(
        vehicles[0].kilometraje,
        INITIAL_MILEAGE
      );

      const tasks =
        await readStoredTasks();

      assert.equal(
        tasks.length,
        1
      );

      await assertRecoveredWorkflow(
        inspection
      );
    }
  );

  // ========================================
  // B3
  // ========================================

  await test(
    "B3 - Recuperar fallo en sincronización preventiva",

    async () => {
      const {
        inspection,
      } = await prepareTest();

      await workflowService
        .prepareInspectionWorkflow(
          inspection
        );

      failNextWrite(
        "tasks",
        "Fallo simulado en preventiva."
      );

      await assert.rejects(
        () =>
          workflowService
            .executeInspectionWorkflow(
              inspection.id
            ),
        /Fallo simulado en preventiva/
      );

      const pending =
        await readStoredWorkflow();

      assert.ok(pending);

      assert.equal(
        pending.etapa,
        "kilometraje_procesado"
      );

      assert.equal(
        pending.resultadoKilometraje,
        "actualizado"
      );

      assert.ok(
        pending.ultimoError
      );

      const inspections =
        await readStoredInspections();

      assert.equal(
        inspections.length,
        1
      );

      const vehicles =
        await readStoredVehicles();

      assert.equal(
        vehicles[0].kilometraje,
        INSPECTION_MILEAGE
      );

      const tasks =
        await readStoredTasks();

      assert.equal(
        getPreventiveTasks(tasks).length,
        0
      );

      assert.equal(
        getCorrectiveTasks(tasks).length,
        0
      );

      await assertRecoveredWorkflow(
        inspection
      );
    }
  );

  // ========================================
  // B4
  // ========================================

  await test(
    "B4 - Recuperar fallo en sincronización correctiva",

    async () => {
      const {
        inspection,
      } = await prepareTest();

      await workflowService
        .prepareInspectionWorkflow(
          inspection
        );

      // Primera escritura: preventiva.
      // Segunda escritura: correctiva.

      failOnWrite(
        "tasks",
        2,
        "Fallo simulado en correctiva."
      );

      await assert.rejects(
        () =>
          workflowService
            .executeInspectionWorkflow(
              inspection.id
            ),
        /Fallo simulado en correctiva/
      );

      const pending =
        await readStoredWorkflow();

      assert.ok(pending);

      assert.equal(
        pending.etapa,
        "preventiva_sincronizada"
      );

      assert.ok(
        pending.tareaPreventivaId
      );

      assert.ok(
        pending.ultimoError
      );

      const tasks =
        await readStoredTasks();

      const preventiveTasks =
        getPreventiveTasks(tasks);

      assert.equal(
        preventiveTasks.length,
        1
      );

      assert.equal(
        getCorrectiveTasks(tasks).length,
        0
      );

      const preventiveBefore =
        preventiveTasks[0];

      await assertRecoveredWorkflow(
        inspection
      );

      const recoveredTasks =
        await readStoredTasks();

      const preventiveAfter =
        getPreventiveTasks(
          recoveredTasks
        )[0];

      // La recuperación no debe duplicar
      // ni modificar una preventiva
      // que ya estaba sincronizada.

      assert.deepEqual(
        preventiveAfter,
        preventiveBefore
      );
    }
  );

  // ========================================
  // B5
  // ========================================

  await test(
    "B5 - Recuperar fallo al guardar checkpoint",

    async () => {
      const {
        inspection,
      } = await prepareTest();

      await workflowService
        .prepareInspectionWorkflow(
          inspection
        );

      // Primera escritura del marcador:
      // incrementar intentos.
      //
      // Segunda escritura del marcador:
      // confirmar inspeccion_guardada.

      failOnWrite(
        WORKFLOW_STORAGE_KEY,
        2,
        "Fallo simulado en checkpoint."
      );

      await assert.rejects(
        () =>
          workflowService
            .executeInspectionWorkflow(
              inspection.id
            ),
        /Fallo simulado en checkpoint/
      );

      const pending =
        await readStoredWorkflow();

      assert.ok(pending);

      assert.equal(
        pending.etapa,
        "pendiente"
      );

      assert.equal(
        pending.intentos,
        1
      );

      assert.ok(
        pending.ultimoError
      );

      // La inspección sí quedó guardada,
      // aunque su checkpoint falló.

      const inspections =
        await readStoredInspections();

      assert.equal(
        inspections.length,
        1
      );

      assert.equal(
        inspections[0].id,
        inspection.id
      );

      const originalInspection =
        inspections[0];

      await assertRecoveredWorkflow(
        inspection
      );

      const recoveredInspections =
        await readStoredInspections();

      // No duplicar ni alterar
      // la inspección original.

      assert.deepEqual(
        recoveredInspections[0],
        originalInspection
      );
    }
  );

  // ========================================
  // B6
  // ========================================

  await test(
    "B6 - Recuperar fallo al eliminar marcador",

    async () => {
      const {
        inspection,
      } = await prepareTest();

      await workflowService
        .prepareInspectionWorkflow(
          inspection
        );

      failNextRemove(
        WORKFLOW_STORAGE_KEY,
        "Fallo simulado al eliminar marcador."
      );

      await assert.rejects(
        () =>
          workflowService
            .executeInspectionWorkflow(
              inspection.id
            ),
        /Fallo simulado al eliminar marcador/
      );

      const pending =
        await readStoredWorkflow();

      assert.ok(pending);

      assert.equal(
        pending.etapa,
        "correctiva_sincronizada"
      );

      assert.equal(
        pending.intentos,
        1
      );

      assert.ok(
        pending.resumenCorrectivo
      );

      const inspectionsBefore =
        await readStoredInspections();

      const vehiclesBefore =
        await readStoredVehicles();

      const tasksBefore =
        await readStoredTasks();

      assert.equal(
        inspectionsBefore.length,
        1
      );

      assert.equal(
        getPreventiveTasks(
          tasksBefore
        ).length,
        1
      );

      assert.equal(
        getCorrectiveTasks(
          tasksBefore
        ).length,
        1
      );

      const result =
        await assertRecoveredWorkflow(
          inspection
        );

      // Conservar los resultados
      // previamente confirmados.

      assert.deepEqual(
        result.resumenCorrectivo,
        pending.resumenCorrectivo
      );

      assert.equal(
        result.resultadoKilometraje,
        pending.resultadoKilometraje
      );

      assert.equal(
        result.tareaPreventivaId,
        pending.tareaPreventivaId
      );

      // La recuperación no debe alterar
      // las operaciones ya completadas.

      assert.deepEqual(
        await readStoredInspections(),
        inspectionsBefore
      );

      assert.deepEqual(
        await readStoredVehicles(),
        vehiclesBefore
      );

      assert.deepEqual(
        await readStoredTasks(),
        tasksBefore
      );
    }
  );
}
// ==========================================
// GRUPO C
// IDEMPOTENCIA Y CONCURRENCIA
// ==========================================

async function runGroupC() {
  console.log("\nGRUPO C");

  console.log(
    "Idempotencia y concurrencia\n"
  );

  // ========================================
  // C1
  // ========================================

  await test(
    "C1 - Reintentos sin duplicar inspecciones",

    async () => {
      const {
        inspection,
      } = await prepareTest();

      await workflowService
        .prepareInspectionWorkflow(
          inspection
        );

      // Fallar después de persistir
      // la inspección.

      failOnWrite(
        WORKFLOW_STORAGE_KEY,
        2,
        "Primer fallo de checkpoint."
      );

      await assert.rejects(
        () =>
          workflowService
            .executeInspectionWorkflow(
              inspection.id
            ),
        /Primer fallo de checkpoint/
      );

      const inspectionsBefore =
        await readStoredInspections();

      assert.equal(
        inspectionsBefore.length,
        1
      );

      // Repetir el mismo fallo durante
      // una segunda ejecución.

      failOnWrite(
        WORKFLOW_STORAGE_KEY,
        2,
        "Segundo fallo de checkpoint."
      );

      await assert.rejects(
        () =>
          workflowService
            .recoverInspectionWorkflow(),
        /Segundo fallo de checkpoint/
      );

      const pending =
        await readStoredWorkflow();

      assert.ok(pending);

      assert.equal(
        pending.intentos,
        2
      );

      assert.equal(
        pending.etapa,
        "pendiente"
      );

      assert.deepEqual(
        await readStoredInspections(),
        inspectionsBefore
      );

      // Tercer intento exitoso.

      const result =
        await workflowService
          .recoverInspectionWorkflow();

      assert.ok(result);

      assert.equal(
        result.intentos,
        3
      );

      assert.equal(
        result.etapa,
        "correctiva_sincronizada"
      );

      assert.deepEqual(
        await readStoredInspections(),
        inspectionsBefore
      );

      const tasks =
        await readStoredTasks();

      assert.equal(
        getPreventiveTasks(tasks).length,
        1
      );

      assert.equal(
        getCorrectiveTasks(tasks).length,
        1
      );

      assert.equal(
        await readStoredWorkflow(),
        null
      );

      // No debe existir otra operación
      // pendiente de recuperar.

      assert.equal(
        await workflowService
          .recoverInspectionWorkflow(),
        null
      );
    }
  );

  // ========================================
  // C2
  // ========================================

  await test(
    "C2 - Recuperar sin duplicar tareas preventivas",

    async () => {
      const {
        inspection,
      } = await prepareTest();

      await workflowService
        .prepareInspectionWorkflow(
          inspection
        );

      // Escrituras del marcador:
      //
      // 1. Incrementar intentos.
      // 2. Inspección guardada.
      // 3. Kilometraje procesado.
      // 4. Preventiva sincronizada.

      failOnWrite(
        WORKFLOW_STORAGE_KEY,
        4,
        "Fallo de checkpoint preventivo."
      );

      await assert.rejects(
        () =>
          workflowService
            .executeInspectionWorkflow(
              inspection.id
            ),
        /Fallo de checkpoint preventivo/
      );

      const pending =
        await readStoredWorkflow();

      assert.ok(pending);

      assert.equal(
        pending.etapa,
        "kilometraje_procesado"
      );

      const tasksBefore =
        await readStoredTasks();

      const preventiveBefore =
        getPreventiveTasks(
          tasksBefore
        );

      assert.equal(
        preventiveBefore.length,
        1
      );

      assert.equal(
        getCorrectiveTasks(
          tasksBefore
        ).length,
        0
      );

      const originalTask =
        preventiveBefore[0];

      const result =
        await assertRecoveredWorkflow(
          inspection
        );

      const tasksAfter =
        await readStoredTasks();

      const preventiveAfter =
        getPreventiveTasks(
          tasksAfter
        );

      assert.equal(
        preventiveAfter.length,
        1
      );

      // Conservar ID, fechas,
      // kilometraje e historial.

      assert.deepEqual(
        preventiveAfter[0],
        originalTask
      );

      assert.equal(
        result.tareaPreventivaId,
        originalTask.id
      );
    }
  );

  // ========================================
  // C3
  // ========================================

  await test(
    "C3 - Recuperar sin duplicar detecciones correctivas",

    async () => {
      const {
        inspection,
      } = await prepareTest();

      await workflowService
        .prepareInspectionWorkflow(
          inspection
        );

      // La quinta escritura confirma
      // la sincronización correctiva.

      failOnWrite(
        WORKFLOW_STORAGE_KEY,
        5,
        "Fallo de checkpoint correctivo."
      );

      await assert.rejects(
        () =>
          workflowService
            .executeInspectionWorkflow(
              inspection.id
            ),
        /Fallo de checkpoint correctivo/
      );

      const pending =
        await readStoredWorkflow();

      assert.ok(pending);

      assert.equal(
        pending.etapa,
        "preventiva_sincronizada"
      );

      const tasksBefore =
        await readStoredTasks();

      const correctiveBefore =
        getCorrectiveTasks(
          tasksBefore
        );

      assert.equal(
        correctiveBefore.length,
        1
      );

      const originalTask =
        correctiveBefore[0];

      assert.equal(
        originalTask
          .deteccionesCorrectivas.length,
        1
      );

      const result =
        await assertRecoveredWorkflow(
          inspection
        );

      const tasksAfter =
        await readStoredTasks();

      const correctiveAfter =
        getCorrectiveTasks(
          tasksAfter
        );

      assert.equal(
        correctiveAfter.length,
        1
      );

      assert.equal(
        correctiveAfter[0]
          .deteccionesCorrectivas.length,
        1
      );

      // No modificar la tarea,
      // las evidencias ni su historial.

      assert.deepEqual(
        correctiveAfter[0],
        originalTask
      );

      assert.ok(
        result.resumenCorrectivo
      );

      assert.equal(
        result.resumenCorrectivo.incidencias,
        1
      );

      assert.equal(
        result.resumenCorrectivo.creadas,
        0
      );

      assert.equal(
        result.resumenCorrectivo.actualizadas,
        0
      );

      assert.equal(
        result.resumenCorrectivo.omitidas,
        1
      );
    }
  );

  // ========================================
  // C4
  // ========================================

  await test(
    "C4 - Cinco ejecuciones concurrentes sin duplicados",

    async () => {
      const {
        inspection,
      } = await prepareTest();

      await workflowService
        .prepareInspectionWorkflow(
          inspection
        );

      // Lanzar cinco solicitudes
      // sin esperar entre ellas.

      const results =
        await Promise.allSettled(
          Array.from(
            { length: 5 },

            () =>
              workflowService
                .executeInspectionWorkflow(
                  inspection.id
                )
          )
        );

      const fulfilled =
        results.filter(
          (result) =>
            result.status ===
            "fulfilled"
        );

      const rejected =
        results.filter(
          (result) =>
            result.status ===
            "rejected"
        );

      // Una ejecución completa.
      // Cuatro solicitudes posteriores
      // sin marcador pendiente.

      assert.equal(
        fulfilled.length,
        1
      );

      assert.equal(
        rejected.length,
        4
      );

      assert.equal(
        fulfilled[0].value.etapa,
        "correctiva_sincronizada"
      );

      assert.equal(
        fulfilled[0].value.intentos,
        1
      );

      for (const result of rejected) {
        assert.match(
          result.reason.message,
          /No existe una inspección pendiente/
        );
      }

      const inspections =
        await readStoredInspections();

      assert.equal(
        inspections.length,
        1
      );

      assert.equal(
        inspections[0].id,
        inspection.id
      );

      const vehicles =
        await readStoredVehicles();

      const vehicle = vehicles.find(
        (item) =>
          item.id === VEHICLE_ID
      );

      assert.ok(vehicle);

      assert.equal(
        vehicle.kilometraje,
        INSPECTION_MILEAGE
      );

      assert.equal(
        vehicle.ultimaInspeccionKilometrajeId,
        inspection.id
      );

      const tasks =
        await readStoredTasks();

      assert.equal(
        tasks.length,
        3
      );

      assert.equal(
        getPreventiveTasks(tasks).length,
        1
      );

      const correctiveTasks =
        getCorrectiveTasks(tasks);

      assert.equal(
        correctiveTasks.length,
        1
      );

      assert.equal(
        correctiveTasks[0]
          .deteccionesCorrectivas.length,
        1
      );

      assert.equal(
        await readStoredWorkflow(),
        null
      );

      assert.equal(
        await workflowService
          .recoverInspectionWorkflow(),
        null
      );
    }
  );
}
// ==========================================
// AUTENTICACIÓN POR ROL
// ==========================================

async function loginAs(email, expectedRole) {
  await auth.logout();

  await auth.login(
    email,
    "123456"
  );

  const user = auth.getCurrentUser();

  assert.ok(user);

  assert.equal(
    user.rol,
    expectedRole
  );

  assert.equal(
    user.activo,
    true
  );

  return user;
}

// ==========================================
// PREPARAR INSPECCIÓN DE OTRO TRABAJADOR
// ==========================================

async function prepareForeignWorkflow() {
  const {
    inspection,
  } = await prepareTest();

  const foreignInspection = {
    ...inspection,

    trabajadorId:
      OTHER_WORKER_ID,

    trabajadorNombre:
      "Otro Trabajador",
  };

  const pending =
    createPendingWorkflow(
      foreignInspection
    );

  // El marcador ajeno ya existía antes de la sesión simulada.
  await mockAsyncStorage.setItem(WORKFLOW_STORAGE_KEY, JSON.stringify(pending));

  return {
    inspection: foreignInspection,
    pending,
  };
}

// ==========================================
// VERIFICAR AUSENCIA DE CAMBIOS
// ==========================================

function getBusinessStorageSnapshot() {
  const snapshot =
    getStorageSnapshot();

  return {
    inspections:
      snapshot.inspections,

    vehicles:
      snapshot.vehicles,

    tasks:
      snapshot.tasks,

    workflow:
      snapshot[WORKFLOW_STORAGE_KEY],
  };
}
// ==========================================
// GRUPO E
// INTEGRIDAD DE DATOS
// ==========================================

async function runGroupE() {
  console.log("\nGRUPO E");

  console.log(
    "Integridad y consistencia de datos\n"
  );

  // ========================================
  // E1
  // ========================================

  await test(
    "E1 - Conservar kilometraje actualizado posteriormente",

    async () => {
      const {
        user,
        inspection,
      } = await prepareTest();

      await workflowService
        .prepareInspectionWorkflow(
          inspection
        );

      // Simular una actualización posterior
      // a la fecha de la inspección pendiente.

      const newerMileage = 99500;

      const newerDate = new Date(
        Date.parse(inspection.fecha) + 30000
      ).toISOString();

      const newerInspectionId =
        "INSP-NEWER-001";

      const source = createWorkflowInspection(
        { id: OTHER_WORKER_ID, nombre: "Otro", apellido: "Trabajador" },
        { id: newerInspectionId, fecha: newerDate, kilometrajeActual: newerMileage }
      );
      await mockAsyncStorage.setItem("inspections", JSON.stringify([source]));

      const vehicles =
        await readStoredVehicles();

      const updatedVehicles =
        vehicles.map((vehicle) => {
          if (vehicle.id !== VEHICLE_ID) {
            return vehicle;
          }

          return {
            ...vehicle,

            kilometraje:
              newerMileage,

            fechaActualizacionKilometraje:
              newerDate,

            kilometrajeActualizadoPorId:
              OTHER_WORKER_ID,

            kilometrajeActualizadoPorNombre:
              "Otro Trabajador",

            ultimaInspeccionKilometrajeId:
              newerInspectionId,
          };
        });

      await mockAsyncStorage.setItem(
        "vehicles",
        JSON.stringify(updatedVehicles)
      );

      // Recuperar la inspección anterior.

      const result =
        await workflowService
          .recoverInspectionWorkflow();

      assert.ok(result);

      assert.equal(
        result.etapa,
        "correctiva_sincronizada"
      );

      assert.equal(
        result.resultadoKilometraje,
        "historico_conservado"
      );

      // La inspección histórica
      // debe quedar registrada.

      const stored = await readStoredInspections();
      assert.equal(stored.length, 2);
      assert.deepEqual(stored.find(row => row.id === newerInspectionId), JSON.parse(JSON.stringify(source)));
      const inspections = stored.filter(row => row.id === inspection.id);

      assert.equal(
        inspections.length,
        1
      );

      assert.equal(
        inspections[0].id,
        inspection.id
      );

      assert.equal(
        inspections[0].trabajadorId,
        user.id
      );

      assert.equal(
        inspections[0].kilometrajeActual,
        INSPECTION_MILEAGE
      );

      // No sobrescribir el kilometraje
      // actualizado posteriormente.

      const storedVehicles =
        await readStoredVehicles();

      assert.deepEqual(
        storedVehicles,
        updatedVehicles
      );

      const vehicle =
        storedVehicles.find(
          (item) =>
            item.id === VEHICLE_ID
        );

      assert.ok(vehicle);

      assert.equal(
        vehicle.kilometraje,
        newerMileage
      );

      assert.equal(
        vehicle.fechaActualizacionKilometraje,
        newerDate
      );

      assert.equal(
        vehicle.ultimaInspeccionKilometrajeId,
        newerInspectionId
      );

      assert.equal(
        vehicle.kilometrajeActualizadoPorId,
        OTHER_WORKER_ID
      );

      // La preventiva debe utilizar
      // el kilometraje más reciente.

      const tasks =
        await readStoredTasks();

      const preventiveTasks =
        getPreventiveTasks(tasks);

      assert.equal(
        preventiveTasks.length,
        1
      );

      assert.equal(
        preventiveTasks[0].kilometrajeActual,
        newerMileage
      );

      assert.equal(
        preventiveTasks[0].kilometrosRestantes,
        TARGET_MILEAGE - newerMileage
      );

      // La correctiva debe conservar
      // el kilometraje de su detección.

      const correctiveTasks =
        getCorrectiveTasks(tasks);

      assert.equal(
        correctiveTasks.length,
        1
      );

      const detection =
        correctiveTasks[0]
          .deteccionesCorrectivas[0];

      assert.equal(
        detection.kilometrajeActual,
        INSPECTION_MILEAGE
      );

      assert.equal(
        detection.inspectionId,
        inspection.id
      );

      assert.equal(
        await readStoredWorkflow(),
        null
      );
    }
  );

  // ========================================
  // E2
  // ========================================

  await test(
    "E2 - Rechazar inspecciones con datos inválidos",

    async () => {
      const {
        inspection,
      } = await prepareTest();

      const before =
        getBusinessStorageSnapshot();

      const invalidCases = [
        {
          name: "Kilometraje negativo",

          inspection: {
            ...inspection,
            kilometrajeActual: -100,
          },
        },

        {
          name: "Kilometraje decimal",

          inspection: {
            ...inspection,
            kilometrajeActual: 99000.5,
          },
        },

        {
          name: "Kilometraje inferior al registrado",

          inspection: {
            ...inspection,
            kilometrajeActual:
              INITIAL_MILEAGE - 100,
            kilometrajeAnterior:
              INITIAL_MILEAGE - 200,
          },
        },

        {
          name: "Kilometraje ausente",

          inspection: {
            ...inspection,
            kilometrajeActual: undefined,
          },
        },

        {
          name: "Checklist vacío",

          inspection: {
            ...inspection,
            checklist: [],
          },
        },

        {
          name: "Checklist incompleto",

          inspection: {
            ...inspection,

            checklist:
              inspection.checklist.slice(1),
          },
        },

        {
          name: "Checklist con ítems duplicados",

          inspection: {
            ...inspection,

            checklist: [
              inspection.checklist[0],
              ...inspection.checklist.slice(0, -1),
            ],
          },
        },

        {
          name: "Falla sin observación",

          inspection: {
            ...inspection,

            checklist:
              inspection.checklist.map(
                (item) =>
                  item.itemId === "frenos"
                    ? {
                        ...item,
                        observacion: "",
                      }
                    : item
              ),
          },
        },

        {
          name: "Fecha futura",

          inspection: {
            ...inspection,

            fecha: new Date(
              Date.now() + 86400000
            ).toISOString(),
          },
        },

        {
          name: "Versión de checklist inválida",

          inspection: {
            ...inspection,

            versionChecklist:
              "version-invalida",
          },
        },

        {
          name: "Vehículo inexistente",

          inspection: {
            ...inspection,

            vehicleId:
              "VEH-INEXISTENTE",
          },
        },

        {
          name: "Trabajador diferente",

          inspection: {
            ...inspection,

            trabajadorId:
              OTHER_WORKER_ID,
          },
        },

        {
          name: "Nombre de trabajador incorrecto",

          inspection: {
            ...inspection,

            trabajadorNombre:
              "Nombre Incorrecto",
          },
        },

        {
          name: "Inspección previamente aprobada",

          inspection: {
            ...inspection,

            estado:
              "Aprobada",
          },
        },

        {
          name: "Origen legacy",

          inspection: {
            ...inspection,

            origen:
              "legacy",
          },
        },
      ];

      for (
        const invalidCase of invalidCases
      ) {
        await assert.rejects(
          () =>
            workflowService
              .prepareInspectionWorkflow(
                invalidCase.inspection
              ),

          `Debió rechazar: ${invalidCase.name}`
        );

        assert.deepEqual(
          getBusinessStorageSnapshot(),
          before,

          `Modificó datos: ${invalidCase.name}`
        );

        assert.equal(
          await readStoredWorkflow(),
          null
        );
      }

      assert.equal(
        (await readStoredInspections())
          .length,
        0
      );

      assert.equal(
        (await readStoredTasks())
          .length,
        1
      );

      // Después de rechazar datos inválidos,
      // debe aceptar una inspección válida.

      const result =
        await executeCompleteWorkflow(
          inspection
        );

      assert.equal(
        result.etapa,
        "correctiva_sincronizada"
      );

      assert.equal(
        await readStoredWorkflow(),
        null
      );
    }
  );

  // ========================================
  // E3
  // ========================================

  await test(
    "E3 - Impedir nuevas inspecciones mientras exista una pendiente",

    async () => {
      const {
        user,
        inspection,
      } = await prepareTest();

      await workflowService
        .prepareInspectionWorkflow(
          inspection
        );

      const originalPending =
        await readStoredWorkflow();

      assert.ok(originalPending);

      const before =
        getBusinessStorageSnapshot();

      const secondInspection =
        createWorkflowInspection(
          user,
          {
            id: "INSP-WORKFLOW-002",

            kilometrajeActual:
              INSPECTION_MILEAGE + 100,
          }
        );

      // No permitir una segunda inspección
      // mientras exista una pendiente.

      await assert.rejects(
        () =>
          workflowService
            .prepareInspectionWorkflow(
              secondInspection
            ),

        /Existe una inspección pendiente/
      );

      // Tampoco permitir preparar
      // nuevamente la misma inspección.

      await assert.rejects(
        () =>
          workflowService
            .prepareInspectionWorkflow(
              inspection
            ),

        /Existe una inspección pendiente/
      );

      // Ejecutar un ID diferente
      // tampoco debe estar permitido.

      await assert.rejects(
        () =>
          workflowService
            .executeInspectionWorkflow(
              secondInspection.id
            ),

        /no coincide/
      );

      assert.deepEqual(
        getBusinessStorageSnapshot(),
        before
      );

      assert.deepEqual(
        await readStoredWorkflow(),
        originalPending
      );

      // Finalizar la inspección original.

      const result =
        await workflowService
          .recoverInspectionWorkflow();

      assert.ok(result);

      assert.equal(
        result.inspection.id,
        inspection.id
      );

      assert.equal(
        await readStoredWorkflow(),
        null
      );

      // Una inspección ya persistida
      // no debe volver a prepararse.

      await assert.rejects(
        () =>
          workflowService
            .prepareInspectionWorkflow(
              inspection
            ),

        /Ya existe una inspección/
      );

      // Ahora sí debe permitir preparar
      // una nueva inspección.

      const nextWorkflow =
        await workflowService
          .prepareInspectionWorkflow(
            secondInspection
          );

      assert.equal(
        nextWorkflow.inspection.id,
        secondInspection.id
      );

      assert.equal(
        nextWorkflow.etapa,
        "pendiente"
      );

      assert.equal(
        nextWorkflow.intentos,
        0
      );

      const stored =
        await readStoredWorkflow();

      assert.ok(stored);

      assert.equal(
        stored.inspection.id,
        secondInspection.id
      );

      // La segunda inspección todavía
      // no debe estar persistida.

      assert.equal(
        (await readStoredInspections())
          .length,
        1
      );
    }
  );

  // ========================================
  // E4
  // ========================================

  await test(
    "E4 - Detectar marcadores corruptos sin eliminarlos",

    async () => {
      const {
        inspection,
      } = await prepareTest();

      const validPending =
        createPendingWorkflow(
          inspection
        );

      const corruptCases = [
        {
          name: "JSON inválido",

          raw:
            "{ marcador-incompleto",
        },

        {
          name: "Versión incompatible",

          raw: JSON.stringify({
            ...validPending,
            version: 999,
          }),
        },

        {
          name: "Etapa inválida",

          raw: JSON.stringify({
            ...validPending,
            etapa: "etapa-inexistente",
          }),
        },

        {
          name: "Intentos negativos",

          raw: JSON.stringify({
            ...validPending,
            intentos: -1,
          }),
        },

        {
          name: "Fecha inválida",

          raw: JSON.stringify({
            ...validPending,
            fechaInicio: "fecha-invalida",
          }),
        },

        {
          name: "Responsable inconsistente",

          raw: JSON.stringify({
            ...validPending,
            iniciadoPorId:
              OTHER_WORKER_ID,
          }),
        },
      ];

      for (
        const corruptCase of corruptCases
      ) {
        await mockAsyncStorage.setItem(
          WORKFLOW_STORAGE_KEY,
          corruptCase.raw
        );

        const before =
          getBusinessStorageSnapshot();

        // No aceptar marcadores corruptos.

        await assert.rejects(
          () =>
            workflowService
              .getPendingInspectionWorkflow(),

          `Consulta: ${corruptCase.name}`
        );

        await assert.rejects(
          () =>
            workflowService
              .recoverInspectionWorkflow(),

          `Recuperación: ${corruptCase.name}`
        );

        await assert.rejects(
          () =>
            workflowService
              .executeInspectionWorkflow(
                inspection.id
              ),

          `Ejecución: ${corruptCase.name}`
        );

        // No sobrescribir el marcador
        // con una nueva inspección.

        await assert.rejects(
          () =>
            workflowService
              .prepareInspectionWorkflow(
                inspection
              ),

          `Preparación: ${corruptCase.name}`
        );

        // Conservar el contenido original
        // para diagnóstico y recuperación.

        assert.equal(
          await mockAsyncStorage.getItem(
            WORKFLOW_STORAGE_KEY
          ),
          corruptCase.raw
        );

        assert.deepEqual(
          getBusinessStorageSnapshot(),
          before
        );
      }

      // Restauración controlada del escenario.
      // Solo se realiza en el simulador.

      await mockAsyncStorage.setItem(
        WORKFLOW_STORAGE_KEY,
        JSON.stringify(validPending)
      );

      const result =
        await workflowService
          .recoverInspectionWorkflow();

      assert.ok(result);

      assert.equal(
        result.etapa,
        "correctiva_sincronizada"
      );

      assert.equal(
        await readStoredWorkflow(),
        null
      );
    }
  );

  // ========================================
  // E5
  // ========================================

  await test(
    "E5 - Recuperación sin operaciones pendientes",

    async () => {
      const {
        inspection,
      } = await prepareTest();

      const before =
        getBusinessStorageSnapshot();

      assert.equal(
        await readStoredWorkflow(),
        null
      );

      assert.equal(
        await workflowService
          .getPendingInspectionWorkflow(),
        null
      );

      // Recuperar sin marcador
      // debe retornar null.

      assert.equal(
        await workflowService
          .recoverInspectionWorkflow(),
        null
      );

      // Ejecutar una inspección no preparada
      // debe ser rechazado.

      await assert.rejects(
        () =>
          workflowService
            .executeInspectionWorkflow(
              inspection.id
            ),

        /No existe una inspección pendiente/
      );

      // Varias recuperaciones concurrentes
      // tampoco deben generar cambios.

      const results =
        await Promise.all(
          Array.from(
            { length: 5 },

            () =>
              workflowService
                .recoverInspectionWorkflow()
          )
        );

      assert.deepEqual(
        results,
        [
          null,
          null,
          null,
          null,
          null,
        ]
      );

      assert.deepEqual(
        getBusinessStorageSnapshot(),
        before
      );

      assert.equal(
        (await readStoredInspections())
          .length,
        0
      );

      assert.equal(
        (await readStoredTasks())
          .length,
        1
      );

      const vehicles =
        await readStoredVehicles();

      assert.equal(
        vehicles[0].kilometraje,
        INITIAL_MILEAGE
      );

      // El administrador también debe
      // recibir null si no hay pendientes.

      await loginAs(
        "admin@segea.cl",
        "administrador"
      );

      assert.equal(
        await workflowService
          .recoverInspectionWorkflow(),
        null
      );

      assert.deepEqual(
        getBusinessStorageSnapshot(),
        before
      );
    }
  );
}
// ==========================================
// EJECUTAR TODAS LAS PRUEBAS
// ==========================================

async function runTests() {
  try {
    await runGroupA();
    await runGroupB();
    await runGroupC();
    await runGroupD();
    await runGroupE();
    
    console.log(
      "\n=============================="
    );

    console.log(
      `Aprobadas: ${passed}`
    );

    console.log(
      `Fallidas: ${failed}`
    );

    console.log(
      `Total: ${passed + failed}`
    );

    console.log(
      "==============================\n"
    );

    if (failed > 0) {
      process.exitCode = 1;
    }
  } finally {
    restoreTestEnvironment();
  }
}

runTests().catch((error) => {
  console.error(
    "Error general de integración:",
    error
  );

  process.exitCode = 1;
});
// ==========================================
// GRUPO D
// PERMISOS Y SEGURIDAD
// ==========================================

async function runGroupD() {
  console.log("\nGRUPO D");

  console.log(
    "Permisos y seguridad del coordinador\n"
  );

  // ========================================
  // D1
  // ========================================

  await test(
    "D1 - Trabajador recupera su propia inspección",

    async () => {
      const {
        user,
        inspection,
      } = await prepareTest();

      await workflowService
        .prepareInspectionWorkflow(
          inspection
        );

      // Simular cierre de sesión.

      await auth.logout();

      assert.equal(
        auth.getCurrentUser(),
        null
      );

      // El mismo trabajador vuelve
      // a iniciar sesión.

      const recoveredUser =
        await loginWorker();

      assert.equal(
        recoveredUser.id,
        user.id
      );

      const result =
        await workflowService
          .recoverInspectionWorkflow();

      assert.ok(result);

      assert.equal(
        result.etapa,
        "correctiva_sincronizada"
      );

      assert.equal(
        result.iniciadoPorId,
        user.id
      );

      assert.equal(
        result.intentos,
        1
      );

      const inspections =
        await readStoredInspections();

      assert.equal(
        inspections.length,
        1
      );

      assert.equal(
        inspections[0].trabajadorId,
        user.id
      );

      assert.equal(
        await readStoredWorkflow(),
        null
      );
    }
  );

  // ========================================
  // D2
  // ========================================

  await test(
    "D2 - Trabajador no recupera inspección ajena",

    async () => {
      const {
        inspection,
      } = await prepareForeignWorkflow();

      const before =
        getBusinessStorageSnapshot();

      // No puede consultar el contenido
      // de una operación ajena.

      await assert.rejects(
        () =>
          workflowService
            .getPendingInspectionWorkflow()
      );

      // No puede ejecutarla directamente.

      await assert.rejects(
        () =>
          workflowService
            .executeInspectionWorkflow(
              inspection.id
            )
      );

      // Tampoco puede recuperarla.

      await assert.rejects(
        () =>
          workflowService
            .recoverInspectionWorkflow()
      );

      // Ningún dato debe modificarse.

      assert.deepEqual(
        getBusinessStorageSnapshot(),
        before
      );

      const pending =
        await readStoredWorkflow();

      assert.ok(pending);

      assert.equal(
        pending.iniciadoPorId,
        OTHER_WORKER_ID
      );

      assert.equal(
        pending.intentos,
        0
      );

      assert.equal(
        pending.etapa,
        "pendiente"
      );

      assert.equal(
        (await readStoredInspections())
          .length,
        0
      );
    }
  );

  // ========================================
  // D3
  // ========================================

  await test(
    "D3 - Administrador recupera inspección ajena conservando autoría",

    async () => {
      const {
        inspection,
      } = await prepareForeignWorkflow();

      const administrator =
        await loginAs(
          "admin@segea.cl",
          "administrador"
        );

      assert.notEqual(
        administrator.id,
        inspection.trabajadorId
      );

      const result =
        await workflowService
          .recoverInspectionWorkflow();

      assert.ok(result);

      assert.equal(
        result.etapa,
        "correctiva_sincronizada"
      );

      assert.equal(
        result.iniciadoPorId,
        OTHER_WORKER_ID
      );

      // Verificar autoría de inspección.

      const inspections =
        await readStoredInspections();

      assert.equal(
        inspections.length,
        1
      );

      assert.equal(
        inspections[0].trabajadorId,
        OTHER_WORKER_ID
      );

      assert.equal(
        inspections[0].trabajadorNombre,
        inspection.trabajadorNombre
      );

      // Verificar autoría del kilometraje.

      const vehicles =
        await readStoredVehicles();

      const vehicle = vehicles.find(
        (item) =>
          item.id === VEHICLE_ID
      );

      assert.ok(vehicle);

      assert.equal(
        vehicle.kilometraje,
        INSPECTION_MILEAGE
      );

      assert.equal(
        vehicle.kilometrajeActualizadoPorId,
        OTHER_WORKER_ID
      );

      assert.equal(
        vehicle.kilometrajeActualizadoPorNombre,
        inspection.trabajadorNombre
      );

      // Verificar autoría de la detección.

      const tasks =
        await readStoredTasks();

      const correctiveTasks =
        getCorrectiveTasks(tasks);

      assert.equal(
        correctiveTasks.length,
        1
      );

      const detection =
        correctiveTasks[0]
          .deteccionesCorrectivas[0];

      assert.equal(
        detection.trabajadorId,
        OTHER_WORKER_ID
      );

      assert.equal(
        detection.trabajadorNombre,
        inspection.trabajadorNombre
      );

      assert.equal(
        await readStoredWorkflow(),
        null
      );
    }
  );

  // ========================================
  // D4
  // ========================================

  await test(
    "D4 - Inspector y supervisor sin permisos de ejecución",

    async () => {
      const {
        inspection,
      } = await prepareTest();

      await workflowService
        .prepareInspectionWorkflow(
          inspection
        );

      const before =
        getBusinessStorageSnapshot();

      const restrictedUsers = [
        {
          email: "inspector@segea.cl",
          role: "inspector",
        },
        {
          email: "supervisor@segea.cl",
          role: "supervisor",
        },
      ];

      for (
        const account of restrictedUsers
      ) {
        const user = await loginAs(
          account.email,
          account.role
        );

        const unauthorizedInspection =
          createWorkflowInspection(
            user,
            {
              id: `INSP-${user.rol}`,
            }
          );

        // No puede preparar inspecciones.

        await assert.rejects(
          () =>
            workflowService
              .prepareInspectionWorkflow(
                unauthorizedInspection
              )
        );

        // No puede consultar
        // el marcador del trabajador.

        await assert.rejects(
          () =>
            workflowService
              .getPendingInspectionWorkflow()
        );

        // No puede ejecutar.

        await assert.rejects(
          () =>
            workflowService
              .executeInspectionWorkflow(
                inspection.id
              )
        );

        // No puede recuperar.

        await assert.rejects(
          () =>
            workflowService
              .recoverInspectionWorkflow()
        );

        assert.deepEqual(
          getBusinessStorageSnapshot(),
          before
        );
      }

      // También comprobar ausencia
      // de una sesión activa.

      await auth.logout();

      await assert.rejects(
        () =>
          workflowService
            .prepareInspectionWorkflow(
              inspection
            )
      );

      await assert.rejects(
        () =>
          workflowService
            .getPendingInspectionWorkflow()
      );

      await assert.rejects(
        () =>
          workflowService
            .executeInspectionWorkflow(
              inspection.id
            )
      );

      await assert.rejects(
        () =>
          workflowService
            .recoverInspectionWorkflow()
      );

      assert.deepEqual(
        getBusinessStorageSnapshot(),
        before
      );

      const pending =
        await readStoredWorkflow();

      assert.ok(pending);

      assert.equal(
        pending.intentos,
        0
      );
    }
  );

  // ========================================
  // D5
  // ========================================

  await test(
    "D5 - Interrumpir ejecución ante cambio de sesión",

    async () => {
      const {
        inspection,
      } = await prepareTest();

      await workflowService
        .prepareInspectionWorkflow(
          inspection
        );

      // Conservar implementación original.

      const originalSetItem =
        mockAsyncStorage.setItem;

      let sessionChanged = false;

      // Interceptar la escritura de
      // la inspección para cambiar
      // la sesión durante la ejecución.

      mockAsyncStorage.setItem =
        async function (key, value) {
          await originalSetItem.call(
            mockAsyncStorage,
            key,
            value
          );

          if (
            key === "inspections" &&
            !sessionChanged
          ) {
            sessionChanged = true;

            await auth.logout();

            await auth.login(
              "inspector@segea.cl",
              "123456"
            );
          }
        };

      try {
        await assert.rejects(
          () =>
            workflowService
              .executeInspectionWorkflow(
                inspection.id
              ),
          /sesión cambió/i
        );
      } finally {
        // Restaurar el simulador incluso
        // si falla alguna comprobación.

        mockAsyncStorage.setItem =
          originalSetItem;
      }

      assert.equal(
        sessionChanged,
        true
      );

      assert.equal(
        auth.getCurrentUser()?.rol,
        "inspector"
      );

      // La inspección ya persistida
      // debe conservarse.

      const inspections =
        await readStoredInspections();

      assert.equal(
        inspections.length,
        1
      );

      assert.equal(
        inspections[0].id,
        inspection.id
      );

      // No continuar actualizando
      // kilometraje ni tareas.

      const vehicles =
        await readStoredVehicles();

      assert.equal(
        vehicles[0].kilometraje,
        INITIAL_MILEAGE
      );

      const tasks =
        await readStoredTasks();

      assert.equal(
        tasks.length,
        1
      );

      assert.equal(
        getPreventiveTasks(tasks).length,
        0
      );

      assert.equal(
        getCorrectiveTasks(tasks).length,
        0
      );

      const pending =
        await readStoredWorkflow();

      assert.ok(pending);

      assert.equal(
        pending.etapa,
        "pendiente"
      );

      assert.equal(
        pending.intentos,
        1
      );

      assert.ok(
        pending.ultimoError
      );

      // El inspector no puede recuperar
      // la operación interrumpida.

      await assert.rejects(
        () =>
          workflowService
            .recoverInspectionWorkflow()
      );

      // El trabajador original vuelve
      // a iniciar sesión.

      await loginAs(
        "trabajador@segea.cl",
        "trabajador"
      );

      await assertRecoveredWorkflow(
        inspection
      );

      // La inspección original no debe
      // duplicarse ni modificarse.

      assert.deepEqual(
        await readStoredInspections(),
        inspections
      );
    }
  );
}
