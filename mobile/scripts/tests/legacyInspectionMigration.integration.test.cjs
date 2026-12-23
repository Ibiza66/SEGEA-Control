
const assert = require("node:assert/strict");

const {
  installTestEnvironment,
  restoreTestEnvironment,
} = require("./setupTestEnvironment.cjs");

const {
  mockAsyncStorage,
  failNextWrite,
  resetStorage,
  getStorageSnapshot,
  getOperationCounts,
} = require("./mockAsyncStorage.cjs");

const {
  VEHICLE_ID,
  createWorkflowInspection,
  seedWorkflowStorage,
} = require("./inspectionWorkflowFixtures.cjs");

installTestEnvironment();

const {
  loadInspections,
  getInspections,
  getInspectionById,
} = require("../../src/services/inspection.service.ts");

const {
  loadVehicleInspections,
  getVehicleInspections,
  getVehicleInspectionById,
  getVehicleInspectionsByVehicleId,
  addVehicleInspection,
  updateVehicleInspection,
  deleteVehicleInspection,
} = require("../../src/services/vehicleInspection.service.ts");

// ==========================================
// CONSTANTES
// ==========================================

const KEYS = {
  legacy: "vehicleInspections",
  inspections: "inspections",
  migrationV1: "inspections_migration_v1",
  migrationV2: "inspections_migration_v2",
  backupV1: "vehicleInspections_backup_v1",
  backupV2: "vehicleInspections_backup_v2",
};

let passed = 0;
let failed = 0;

// ==========================================
// FUNCIONES AUXILIARES
// ==========================================

function normalize(value) {
  return JSON.parse(JSON.stringify(value));
}

function createLegacyInspection(overrides = {}) {
  return {
    id: "LEGACY-TEST-001",
    vehicleId: VEHICLE_ID,
    inspector: "Inspector histórico",
    fecha: "15-10-2026",
    estado: "Aprobada",

    checklist: [
      {
        id: "0",
        descripcion: "Neumáticos",
        realizado: true,
      },
      {
        id: "1",
        descripcion: "Frenos",
        realizado: false,
      },
    ],

    observaciones: "Registro histórico de prueba.",

    fotos: [
      "file:///test/historical-photo.jpg",
    ],

    ...overrides,
  };
}

function createCurrentInspection() {
  return normalize(
    createWorkflowInspection({
      id: "2",
      nombre: "Trabajador",
      apellido: "Prueba",
    })
  );
}

function createMigratedInspection(legacy) {
  return {
    id: `LEGACY-${legacy.id}`,
    vehicleId: legacy.vehicleId,
    inspector: legacy.inspector,
    fecha: legacy.fecha,
    estado: legacy.estado,
    resultadoAutomatico: "Por evaluar",

    observaciones:
      legacy.observaciones ?? "",

    fotos: legacy.fotos ?? [],

    checklist: (legacy.checklist ?? []).map(
      (item) => ({
        item: item.descripcion,
        cumple: null,
        observacion: "",
        realizadoOriginal: item.realizado,
      })
    ),

    origen: "legacy",
    legacyId: legacy.id,
  };
}

async function prepareTest(options = {}) {
  resetStorage();

  await seedWorkflowStorage({
    inspections: options.inspections ?? [],
  });

  if (options.migratedV1 !== true) {
    await mockAsyncStorage.removeItem(
      KEYS.migrationV1
    );
  } else {
    await mockAsyncStorage.setItem(
      KEYS.migrationV1,
      "true"
    );
  }

  await mockAsyncStorage.removeItem(
    KEYS.migrationV2
  );

  await mockAsyncStorage.removeItem(
    KEYS.backupV1
  );

  await mockAsyncStorage.removeItem(
    KEYS.backupV2
  );

  if (options.legacy !== undefined) {
    await mockAsyncStorage.setItem(
      KEYS.legacy,
      JSON.stringify(options.legacy)
    );
  }

  if (options.backupV1 !== undefined) {
    await mockAsyncStorage.setItem(
      KEYS.backupV1,
      JSON.stringify(options.backupV1)
    );
  }

  if (options.backupV2 !== undefined) {
    await mockAsyncStorage.setItem(
      KEYS.backupV2,
      JSON.stringify(options.backupV2)
    );
  }
}

function readStored(key) {
  const snapshot = getStorageSnapshot();

  return snapshot[key] === undefined
    ? null
    : JSON.parse(snapshot[key]);
}

function assertMigrationCompleted() {
  const snapshot = getStorageSnapshot();

  assert.equal(
    snapshot[KEYS.migrationV1],
    "true"
  );

  assert.equal(
    snapshot[KEYS.migrationV2],
    "true"
  );
}

function assertMigrationIncomplete() {
  const snapshot = getStorageSnapshot();

  assert.notEqual(
    snapshot[KEYS.migrationV2],
    "true"
  );
}

function assertMemoryMatchesStorage() {
  assert.deepEqual(
    normalize(getInspections()),
    readStored(KEYS.inspections)
  );
}

function assertLegacyUnchanged(original) {
  assert.deepEqual(
    readStored(KEYS.legacy),
    original
  );
}

function assertMigrated(legacy) {
  const migrated = getInspectionById(
    `LEGACY-${legacy.id}`
  );

  assert.ok(
    migrated,
    "La inspección histórica no fue migrada."
  );

  assert.deepEqual(
    migrated,
    createMigratedInspection(legacy)
  );

  return migrated;
}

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
// GRUPO A
// MIGRACIÓN Y RECUPERACIÓN
// ==========================================

async function runGroupA() {
  console.log("\nGRUPO A");
  console.log("Migración y recuperación\n");

  await test(
    "L1 - Migración sin registros históricos",
    async () => {
      await prepareTest();

      await loadInspections();

      assertMigrationCompleted();

      assert.deepEqual(
        getInspections(),
        []
      );

      assert.deepEqual(
        readStored(KEYS.backupV1),
        []
      );

      assert.deepEqual(
        readStored(KEYS.backupV2),
        []
      );

      assert.equal(
        readStored(KEYS.legacy),
        null
      );

      assertMemoryMatchesStorage();
    }
  );

  await test(
    "L2 - Migración inicial de registros históricos",
    async () => {
      const first = createLegacyInspection();

      const second = createLegacyInspection({
        id: "LEGACY-TEST-002",
        estado: "Pendiente",
      });

      const legacy = [first, second];

      await prepareTest({ legacy });

      await loadInspections();

      assertMigrationCompleted();

      assert.equal(
        getInspections().length,
        2
      );

      assertMigrated(first);
      assertMigrated(second);

      assertLegacyUnchanged(legacy);
      assertMemoryMatchesStorage();
    }
  );

  await test(
    "L3 - Recuperación de registros posteriores a V1",
    async () => {
      const first = createLegacyInspection();

      const second = createLegacyInspection({
        id: "LEGACY-TEST-002",
      });

      const previouslyMigrated =
        createMigratedInspection(first);

      const legacy = [first, second];

      await prepareTest({
        legacy,
        migratedV1: true,
        backupV1: [first],
        inspections: [previouslyMigrated],
      });

      await loadInspections();

      assertMigrationCompleted();

      assert.equal(
        getInspections().length,
        2
      );

      assert.deepEqual(
        getInspectionById(
          previouslyMigrated.id
        ),
        previouslyMigrated
      );

      assertMigrated(second);

      assert.deepEqual(
        readStored(KEYS.backupV1),
        [first]
      );

      assert.deepEqual(
        readStored(KEYS.backupV2),
        legacy
      );

      assertLegacyUnchanged(legacy);
      assertMemoryMatchesStorage();
    }
  );

  await test(
    "L4 - Prevención de duplicados",
    async () => {
      const legacy = createLegacyInspection();

      await prepareTest({
        legacy: [legacy],
        migratedV1: true,

        inspections: [
          createMigratedInspection(legacy),
        ],
      });

      await loadInspections();

      assert.equal(
        getInspections().length,
        1
      );

      assertMigrationCompleted();

      const before =
        getStorageSnapshot();

      const operationsBefore =
        getOperationCounts();

      await loadInspections();
      await loadInspections();
      await loadInspections();

      assert.deepEqual(
        getStorageSnapshot(),
        before
      );

      assert.equal(
        getOperationCounts().setItem,
        operationsBefore.setItem
      );

      assert.equal(
        getInspections().length,
        1
      );

      assertMigrated(legacy);
    }
  );
}

// ==========================================
// GRUPO B
// CONSERVACIÓN DE INFORMACIÓN
// ==========================================

async function runGroupB() {
  console.log("\nGRUPO B");
  console.log("Conservación de información\n");

  await test(
    "L5 - Conservar inspecciones actuales",
    async () => {
      const current =
        createCurrentInspection();

      const legacy =
        createLegacyInspection();

      await prepareTest({
        inspections: [current],
        legacy: [legacy],
      });

      await loadInspections();

      assert.deepEqual(
        getInspectionById(current.id),
        current
      );

      assert.equal(
        getInspections().length,
        2
      );

      assertMigrated(legacy);
      assertMemoryMatchesStorage();
    }
  );

  await test(
    "L6 - Conservar respaldo V1",
    async () => {
      const first =
        createLegacyInspection();

      const second =
        createLegacyInspection({
          id: "LEGACY-TEST-002",
        });

      await prepareTest({
        legacy: [first, second],
        migratedV1: true,
        backupV1: [first],

        inspections: [
          createMigratedInspection(first),
        ],
      });

      const originalBackup =
        getStorageSnapshot()[KEYS.backupV1];

      await loadInspections();

      assert.equal(
        getStorageSnapshot()[KEYS.backupV1],
        originalBackup
      );

      assertMigrated(second);
      assertMigrationCompleted();
    }
  );

  await test(
    "L7 - Crear y conservar respaldo V2",
    async () => {
      const legacy = [
        createLegacyInspection(),
      ];

      await prepareTest({ legacy });

      await loadInspections();

      assert.deepEqual(
        readStored(KEYS.backupV2),
        legacy
      );

      const originalBackup =
        getStorageSnapshot()[KEYS.backupV2];

      // Simular un nuevo intento de migración.
      await mockAsyncStorage.removeItem(
        KEYS.migrationV2
      );

      await loadInspections();

      assert.equal(
        getStorageSnapshot()[KEYS.backupV2],
        originalBackup
      );

      assertMigrationCompleted();

      assert.equal(
        getInspections().length,
        1
      );
    }
  );
}

// ==========================================
// GRUPO C
// FALLOS DE ALMACENAMIENTO
// ==========================================

async function runGroupC() {
  console.log("\nGRUPO C");
  console.log("Fallos de almacenamiento\n");

  await test(
    "L8 - Fallo durante el respaldo V2",
    async () => {
      const legacy =
        createLegacyInspection();

      const current =
        createCurrentInspection();

      await prepareTest({
        legacy: [legacy],
        inspections: [current],
        migratedV1: true,
      });

      failNextWrite(
        KEYS.backupV2,
        "Fallo simulado respaldo V2"
      );

      await assert.rejects(
        () => loadInspections(),
        /Fallo simulado respaldo V2/
      );

      assertMigrationIncomplete();

      assert.deepEqual(
        readStored(KEYS.inspections),
        [current]
      );

      assert.equal(
        readStored(KEYS.backupV2),
        null
      );

      assertLegacyUnchanged([legacy]);
      assertMemoryMatchesStorage();

      await loadInspections();

      assertMigrationCompleted();
      assertMigrated(legacy);
      assertMemoryMatchesStorage();
    }
  );

  await test(
    "L9 - Fallo durante el guardado de inspecciones",
    async () => {
      const legacy =
        createLegacyInspection();

      const current =
        createCurrentInspection();

      await prepareTest({
        legacy: [legacy],
        inspections: [current],
        migratedV1: true,
      });

      failNextWrite(
        KEYS.inspections,
        "Fallo simulado guardado histórico"
      );

      await assert.rejects(
        () => loadInspections(),
        /Fallo simulado guardado histórico/
      );

      assertMigrationIncomplete();

      assert.deepEqual(
        getInspections(),
        [current]
      );

      assert.deepEqual(
        readStored(KEYS.inspections),
        [current]
      );

      assert.deepEqual(
        readStored(KEYS.backupV2),
        [legacy]
      );

      assertLegacyUnchanged([legacy]);

      await loadInspections();

      assertMigrationCompleted();
      assertMigrated(legacy);
      assertMemoryMatchesStorage();
    }
  );

  await test(
    "L10 - Fallo al guardar indicador V2",
    async () => {
      const legacy =
        createLegacyInspection();

      await prepareTest({
        legacy: [legacy],
        migratedV1: true,
      });

      failNextWrite(
        KEYS.migrationV2,
        "Fallo simulado indicador V2"
      );

      await assert.rejects(
        () => loadInspections(),
        /Fallo simulado indicador V2/
      );

      assertMigrationIncomplete();

      assertMigrated(legacy);
      assertMemoryMatchesStorage();

      const persistedBefore =
        getStorageSnapshot()[KEYS.inspections];

      await loadInspections();

      assertMigrationCompleted();

      assert.equal(
        getStorageSnapshot()[KEYS.inspections],
        persistedBefore
      );

      assert.equal(
        getInspections().length,
        1
      );
    }
  );

  await test(
    "L11 - Reintentos y concurrencia sin duplicados",
    async () => {
      const first =
        createLegacyInspection();

      const second =
        createLegacyInspection({
          id: "LEGACY-TEST-002",
        });

      await prepareTest({
        legacy: [first, second],
        migratedV1: true,
      });

      for (let attempt = 0; attempt < 2; attempt++) {
        failNextWrite(
          KEYS.migrationV2,
          "Fallo repetido indicador V2"
        );

        await assert.rejects(
          () => loadInspections(),
          /Fallo repetido indicador V2/
        );

        assertMigrationIncomplete();

        assert.equal(
          getInspections().length,
          2
        );

        assertMemoryMatchesStorage();
      }

      await Promise.all(
        Array.from(
          { length: 5 },
          () => loadInspections()
        )
      );

      assertMigrationCompleted();

      assert.equal(
        getInspections().length,
        2
      );

      assert.equal(
        new Set(
          getInspections().map(
            (inspection) => inspection.id
          )
        ).size,
        2
      );

      assertMigrated(first);
      assertMigrated(second);
      assertMemoryMatchesStorage();
    }
  );
}

// ==========================================
// GRUPO D
// INTEGRIDAD Y SEGURIDAD
// ==========================================

async function runGroupD() {
  console.log("\nGRUPO D");
  console.log("Integridad y seguridad\n");

  await test(
    "L12 - Conservar datos históricos originales",
    async () => {
      const legacy =
        createLegacyInspection({
          inspector: "Constanza",
          fecha: "15-10-2026",
          estado: "Rechazada",
        });

      await prepareTest({
        legacy: [legacy],
      });

      await loadInspections();

      const migrated =
        assertMigrated(legacy);

      assert.equal(
        migrated.inspector,
        legacy.inspector
      );

      assert.equal(
        migrated.fecha,
        legacy.fecha
      );

      assert.equal(
        migrated.estado,
        legacy.estado
      );

      assert.equal(
        migrated.resultadoAutomatico,
        "Por evaluar"
      );

      assert.equal(
        migrated.trabajadorId,
        undefined
      );

      assert.equal(
        migrated.inspectorId,
        undefined
      );

      assert.equal(
        migrated.kilometrajeActual,
        undefined
      );

      assert.equal(
        migrated.estadoRevision,
        undefined
      );

      assert.equal(
        migrated.checklist[0].cumple,
        null
      );

      assert.equal(
        migrated.checklist[1].cumple,
        null
      );

      assert.equal(
        migrated.checklist[0].realizadoOriginal,
        true
      );

      assert.equal(
        migrated.checklist[1].realizadoOriginal,
        false
      );

      assertLegacyUnchanged([legacy]);
      assertMemoryMatchesStorage();
    }
  );

  await test(
    "L13 - Rechazar registros inválidos y conflictos",
    async () => {
      const valid =
        createLegacyInspection();

      const current =
        createCurrentInspection();

      const invalidCases = [
        [null],

        [
          createLegacyInspection({
            id: "",
          }),
        ],

        [
          createLegacyInspection({
            vehicleId: "",
          }),
        ],

        [
          createLegacyInspection({
            inspector: 123,
          }),
        ],

        [
          createLegacyInspection({
            fecha: "",
          }),
        ],

        [
          createLegacyInspection({
            estado: "Desconocido",
          }),
        ],

        [
          createLegacyInspection({
            checklist: null,
          }),
        ],

        [
          createLegacyInspection({
            checklist: [
              {
                id: "0",
                descripcion: "Frenos",
                realizado: "true",
              },
            ],
          }),
        ],

        [
          createLegacyInspection({
            observaciones: 123,
          }),
        ],

        [
          createLegacyInspection({
            fotos: [123],
          }),
        ],

        [valid, normalize(valid)],
      ];

      for (const legacy of invalidCases) {
        await prepareTest({
          legacy,
          inspections: [current],
          migratedV1: true,
        });

        await assert.rejects(
          () => loadInspections(),
          /histórica|histórico/i
        );

        assertMigrationIncomplete();

        assert.deepEqual(
          readStored(KEYS.inspections),
          [current]
        );

        assert.deepEqual(
          getInspections(),
          [current]
        );

        assertLegacyUnchanged(legacy);

        assert.deepEqual(
          readStored(KEYS.backupV2),
          legacy
        );
      }

      // Conflicto con una inspección actual
      // que utiliza el identificador histórico.
      const conflictingInspection = {
        ...current,
        id: `LEGACY-${valid.id}`,
      };

      await prepareTest({
        legacy: [valid],
        inspections: [conflictingInspection],
        migratedV1: true,
      });

      await assert.rejects(
        () => loadInspections(),
        /Conflicto de identidad/
      );

      assertMigrationIncomplete();

      assert.deepEqual(
        readStored(KEYS.inspections),
        [conflictingInspection]
      );

      assertLegacyUnchanged([valid]);
    }
  );

  await test(
    "L14 - Bloquear operaciones históricas antiguas",
    async () => {
      const legacy =
        createLegacyInspection();

      await prepareTest({
        legacy: [legacy],
      });

      await loadVehicleInspections();

      const before =
        getStorageSnapshot();

      const operationsBefore =
        getOperationCounts();

      await assert.rejects(
        () =>
          addVehicleInspection(
            createLegacyInspection({
              id: "NEW-LEGACY",
            })
          ),
        /deshabilitada/
      );

      await assert.rejects(
        () =>
          updateVehicleInspection({
            ...legacy,
            estado: "Rechazada",
          }),
        /No se permite modificar/
      );

      await assert.rejects(
        () =>
          deleteVehicleInspection(
            legacy.id
          ),
        /No se permite eliminar/
      );

      assert.deepEqual(
        getStorageSnapshot(),
        before
      );

      assert.deepEqual(
        getOperationCounts(),
        operationsBefore
      );

      assert.deepEqual(
        getVehicleInspections(),
        [legacy]
      );
    }
  );

  await test(
    "L15 - Aislamiento de referencias históricas",
    async () => {
      const legacy =
        createLegacyInspection();

      await prepareTest({
        legacy: [legacy],
      });

      await loadVehicleInspections();

      const before =
        getStorageSnapshot();

      const operationsBefore =
        getOperationCounts();

      const all =
        getVehicleInspections();

      assert.equal(all.length, 1);

      all[0].inspector = "ALTERADO";
      all[0].checklist[0].realizado = false;
      all[0].fotos.push("file:///alterado.jpg");
      all.push(createLegacyInspection());
      all.splice(0, 1);

      const byId =
        getVehicleInspectionById(legacy.id);

      assert.ok(byId);

      byId.estado = "Rechazada";
      byId.checklist[0].descripcion = "ALTERADO";
      byId.fotos.length = 0;

      const byVehicle =
        getVehicleInspectionsByVehicleId(
          legacy.vehicleId
        );

      assert.equal(
        byVehicle.length,
        1
      );

      byVehicle[0].observaciones = "ALTERADO";
      byVehicle[0].checklist.length = 0;

      assert.deepEqual(
        getVehicleInspections(),
        [legacy]
      );

      assert.deepEqual(
        getVehicleInspectionById(legacy.id),
        legacy
      );

      assert.deepEqual(
        getStorageSnapshot(),
        before
      );

      assert.deepEqual(
        getOperationCounts(),
        operationsBefore
      );
    }
  );

  await test(
    "L16 - No modificar vehículos ni tareas",
    async () => {
      const legacy =
        createLegacyInspection();

      await prepareTest({
        legacy: [legacy],
        inspections: [
          createCurrentInspection(),
        ],
      });

      const before =
        getStorageSnapshot();

      await loadInspections();

      const after =
        getStorageSnapshot();

      assert.equal(
        after.vehicles,
        before.vehicles
      );

      assert.equal(
        after.tasks,
        before.tasks
      );

      assert.equal(
        after.maintenances,
        before.maintenances
      );

      assert.equal(
        after.pending_inspection_workflow_v1,
        before.pending_inspection_workflow_v1
      );

      assert.equal(
        after.pending_maintenance_workflow_v1,
        before.pending_maintenance_workflow_v1
      );

      assert.equal(
        after[KEYS.legacy],
        before[KEYS.legacy]
      );

      assertMigrated(legacy);
      assertMigrationCompleted();
      assertMemoryMatchesStorage();
    }
  );
}

// ==========================================
// EJECUCIÓN GENERAL
// ==========================================

async function runTests() {
  try {
    await runGroupA();
    await runGroupB();
    await runGroupC();
    await runGroupD();

    console.log("\n==============================");
    console.log(`Aprobadas: ${passed}`);
    console.log(`Fallidas: ${failed}`);
    console.log(`Total: ${passed + failed}`);
    console.log("==============================\n");

    if (failed > 0) {
      process.exitCode = 1;
    }
  } finally {
    restoreTestEnvironment();
  }
}

runTests().catch((error) => {
  console.error(
    "Error general de pruebas:",
    error
  );

  process.exitCode = 1;
});
