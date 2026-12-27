
const assert = require("node:assert/strict");

const {
  installTestEnvironment,
  restoreTestEnvironment,
} = require("./setupTestEnvironment.cjs");

const {
  mockAsyncStorage,
  getStorageSnapshot,
  getOperationCounts,
} = require("./mockAsyncStorage.cjs");

const {
  VEHICLE_ID,
  INITIAL_MILEAGE,
  INSPECTION_MILEAGE,
  TARGET_MILEAGE,

  createWorkflowVehicle,
  createWorkflowInspection,

  seedWorkflowStorage,
  readStoredVehicles,
} = require("./inspectionWorkflowFixtures.cjs");

installTestEnvironment();

const authService = require(
  "../../src/services/auth.service.ts"
);

const vehicleService = require(
  "../../src/services/vehicle.service.ts"
);

const {
  vehicles: initialVehicles,
} = require("../../src/data/vehicles.ts");

// ==========================================
// CONTADORES DE PRUEBAS
// ==========================================

let passed = 0;
let failed = 0;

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
// PREPARACIÓN DEL ENTORNO
// ==========================================

async function prepareTest(
  options = {},
  role = "trabajador"
) {
  await authService.logout();

  await seedWorkflowStorage(options);

  const email =
    role === "administrador"
      ? "admin@segea.cl"
      : "trabajador@segea.cl";

  await authService.login(email, "123456");

  const user = authService.getCurrentUser();

  assert.ok(user);
  assert.equal(user.activo, true);
  assert.equal(user.rol, role);

  await vehicleService.loadVehicles();

  return user;
}

// Convertir un fixture persistido a un objeto
// compatible con la interfaz Vehicle.
function createRuntimeVehicle(overrides = {}) {
  const vehicle = createWorkflowVehicle(overrides);

  return {
    ...vehicle,

    revisionTecnica: new Date(
      vehicle.revisionTecnica
    ),

    mantencion: new Date(
      vehicle.mantencion
    ),
  };
}

function getTestVehicle(id = VEHICLE_ID) {
  const vehicle =
    vehicleService.getVehicleById(id);

  assert.ok(
    vehicle,
    `No se encontró el vehículo ${id}.`
  );

  return vehicle;
}

// ==========================================
// CAPTURAR ESTADO INDEPENDIENTE
// ==========================================

function captureVehicleState() {
  return {
    memory: structuredClone(
      vehicleService.getVehicles()
    ),

    storage: getStorageSnapshot(),

    operations: getOperationCounts(),
  };
}

function assertVehicleStateUnchanged(before) {
  assert.deepEqual(
    vehicleService.getVehicles(),
    before.memory,
    "Los vehículos en memoria fueron modificados."
  );

  assert.deepEqual(
    getStorageSnapshot(),
    before.storage,
    "El almacenamiento fue modificado."
  );

  assert.deepEqual(
    getOperationCounts(),
    before.operations,
    "Se realizaron operaciones inesperadas de almacenamiento."
  );
}

// Comprobar que los vehículos en memoria
// coinciden con los vehículos persistidos.
async function assertMemoryMatchesStorage() {
  const memory = JSON.parse(
    JSON.stringify(
      vehicleService.getVehicles()
    )
  );

  const stored = await readStoredVehicles();

  assert.deepEqual(memory, stored);
}

// Intentar modificar una referencia externa.
function mutateVehicle(vehicle) {
  assert.ok(vehicle);

  assert.ok(
    vehicle.revisionTecnica instanceof Date
  );

  assert.ok(
    vehicle.mantencion instanceof Date
  );

  vehicle.kilometraje = 1;

  vehicle.patente = "ALTERADA";

  vehicle.observaciones =
    "Modificación externa no autorizada.";

  vehicle.kilometrajeProximaMantencion = 1;

  vehicle.revisionTecnica.setUTCFullYear(2050);

  vehicle.mantencion.setUTCFullYear(2051);
}

// ==========================================
// FIXTURE DE ACTUALIZACIÓN DE KILOMETRAJE
// ==========================================

function createMileageUpdate(user, overrides = {}) {
  return {
    vehicleId: VEHICLE_ID,

    kilometraje: INSPECTION_MILEAGE,

    trabajadorId: user.id,

    trabajadorNombre:
      `${user.nombre} ${user.apellido}`.trim(),

    inspeccionId: "INSP-ISOLATION-001",

    fecha: new Date(
      Date.now() - 60000
    ).toISOString(),

    ...overrides,
  };
}

// ==========================================
// FIXTURE DE MANTENCIÓN
// ==========================================

function createMaintenance(user, overrides = {}) {
  const vehicle = getTestVehicle();

  return {
    id: "MAINT-ISOLATION-001",

    vehicleId: vehicle.id,

    patente: vehicle.patente,

    marca: vehicle.marca,

    modelo: vehicle.modelo,

    tipo: "preventiva",

    fechaMantencion: new Date(
      Date.now() - 60000
    ).toISOString(),

    taller: "Taller de pruebas",

    trabajosRealizados:
      "Mantención de integración.",

    kilometrajeMantencion: 100000,

    kilometrajeUltimaMantencionAnterior:
      vehicle.kilometrajeUltimaMantencion,

    kilometrajeProximaMantencionAnterior:
      vehicle.kilometrajeProximaMantencion,

    kilometrajeProximaMantencion: 110000,

    intervaloMantencionKm: 10000,

    fechaProximaMantencion: new Date(
      Date.now() + 90 * 86400000
    ).toISOString(),

    documentos: [
      {
        id: "DOC-ISOLATION-001",

        tipo: "certificado",

        nombre: "Certificado de prueba.pdf",

        uri: "file:///test/certificado.pdf",

        fechaCarga: new Date().toISOString(),
      },
    ],

    registradoPorId: user.id,

    registradoPorNombre:
      `${user.nombre} ${user.apellido}`.trim(),

    fechaRegistro: new Date().toISOString(),

    ...overrides,
  };
}

// ==========================================
// GRUPO A
// AISLAMIENTO DE CONSULTAS
// ==========================================

async function runGroupA() {
  console.log("\nGRUPO A");
  console.log("Aislamiento de consultas\n");

  await test(
    "V1 - Aislamiento del arreglo getVehicles",
    async () => {
      await prepareTest();

      const before = captureVehicleState();

      const vehicles =
        vehicleService.getVehicles();

      assert.equal(vehicles.length, 1);

      vehicles.push(
        createRuntimeVehicle({
          id: "VEH-EXTERNO",
        })
      );

      vehicles.splice(0, vehicles.length);

      assertVehicleStateUnchanged(before);
    }
  );

  await test(
    "V2 - Aislamiento de elementos de getVehicles",
    async () => {
      await prepareTest();

      const before = captureVehicleState();

      const vehicles =
        vehicleService.getVehicles();

      mutateVehicle(vehicles[0]);

      assertVehicleStateUnchanged(before);
    }
  );

  await test(
    "V3 - Aislamiento de getVehicleById",
    async () => {
      await prepareTest();

      const before = captureVehicleState();

      const vehicle = getTestVehicle();

      mutateVehicle(vehicle);

      assertVehicleStateUnchanged(before);
    }
  );

  await test(
    "V4 - Aislamiento de propiedades Date",
    async () => {
      await prepareTest();

      const before = captureVehicleState();

      const first = getTestVehicle();

      const second = getTestVehicle();

      assert.notStrictEqual(first, second);

      assert.notStrictEqual(
        first.revisionTecnica,
        second.revisionTecnica
      );

      assert.notStrictEqual(
        first.mantencion,
        second.mantencion
      );

      first.revisionTecnica.setUTCFullYear(2050);

      first.mantencion.setUTCFullYear(2051);

      assert.deepEqual(
        second,
        before.memory[0]
      );

      assertVehicleStateUnchanged(before);
    }
  );
}

// ==========================================
// GRUPO B
// AISLAMIENTO DE CREACIÓN Y EDICIÓN
// ==========================================

async function runGroupB() {
  console.log("\nGRUPO B");
  console.log("Aislamiento de creación y edición\n");

  await test(
    "V5 - Protección de entrada de addVehicle",
    async () => {
      await prepareTest({}, "administrador");

      const input = createRuntimeVehicle({
        id: "VEH-NEW-ISOLATION",

        nfcId: "NFC-NEW-ISOLATION",

        patente: "AB-CD-12",
      });

      const expected = structuredClone(input);

      const operation =
        vehicleService.addVehicle(input);

      // Modificar el objeto antes de que
      // termine la operación asíncrona.
      mutateVehicle(input);

      await operation;

      assert.deepEqual(
        getTestVehicle(expected.id),
        expected
      );

      const before = captureVehicleState();

      // Modificar nuevamente después de guardar.
      input.color = "Rojo";

      input.mantencion.setUTCFullYear(2060);

      assertVehicleStateUnchanged(before);

      await assertMemoryMatchesStorage();
    }
  );

  await test(
    "V6 - Protección de entrada de updateVehicle",
    async () => {
      await prepareTest({}, "administrador");

      const input = getTestVehicle();

      input.color = "Azul";

      input.observaciones =
        "Edición administrativa válida.";

      const expected = structuredClone(input);

      const operation =
        vehicleService.updateVehicle(input);

      mutateVehicle(input);

      input.color = "Rojo";

      await operation;

      const updated = getTestVehicle();

      assert.equal(
        updated.color,
        expected.color
      );

      assert.equal(
        updated.observaciones,
        expected.observaciones
      );

      assert.equal(
        updated.patente,
        expected.patente
      );

      assert.equal(
        updated.kilometraje,
        INITIAL_MILEAGE
      );

      assert.deepEqual(
        updated.revisionTecnica,
        expected.revisionTecnica
      );

      assert.deepEqual(
        updated.mantencion,
        expected.mantencion
      );

      const before = captureVehicleState();

      input.color = "Verde";

      input.revisionTecnica.setUTCFullYear(2060);

      assertVehicleStateUnchanged(before);

      await assertMemoryMatchesStorage();
    }
  );
}

// ==========================================
// GRUPO C
// ACTUALIZACIÓN DIRECTA DE KILOMETRAJE
// ==========================================

async function runGroupC() {
  console.log("\nGRUPO C");
  console.log("Aislamiento de kilometraje directo\n");

  await test(
    "V7 - Protección de entrada de updateVehicleMileage",
    async () => {
      const user = await prepareTest();

      const input = createMileageUpdate(user);

      const expected = { ...input };

      const operation =
        vehicleService.updateVehicleMileage(input);

      input.kilometraje = 1;

      input.trabajadorId = "USUARIO-ALTERADO";

      input.trabajadorNombre = "Nombre alterado";

      input.inspeccionId = "INSP-ALTERADA";

      input.fecha = "fecha-invalida";

      await operation;

      const vehicle = getTestVehicle();

      assert.equal(
        vehicle.kilometraje,
        expected.kilometraje
      );

      assert.equal(
        vehicle.kilometrajeActualizadoPorId,
        expected.trabajadorId
      );

      assert.equal(
        vehicle.kilometrajeActualizadoPorNombre,
        expected.trabajadorNombre
      );

      assert.equal(
        vehicle.ultimaInspeccionKilometrajeId,
        expected.inspeccionId
      );

      assert.equal(
        vehicle.fechaActualizacionKilometraje,
        expected.fecha
      );

      await assertMemoryMatchesStorage();
    }
  );

  await test(
    "V8 - Aislamiento de kilometraje actualizado",
    async () => {
      const user = await prepareTest();

      const result =
        await vehicleService.updateVehicleMileage(
          createMileageUpdate(user)
        );

      assert.equal(
        result.kilometraje,
        INSPECTION_MILEAGE
      );

      await assertMemoryMatchesStorage();

      const before = captureVehicleState();

      mutateVehicle(result);

      assertVehicleStateUnchanged(before);
    }
  );

  await test(
    "V9 - Aislamiento de kilometraje previamente registrado",
    async () => {
      const user = await prepareTest();

      const input = createMileageUpdate(user);

      await vehicleService.updateVehicleMileage(
        input
      );

      const before = captureVehicleState();

      const result =
        await vehicleService.updateVehicleMileage(
          input
        );

      assert.equal(
        result.kilometraje,
        INSPECTION_MILEAGE
      );

      mutateVehicle(result);

      assertVehicleStateUnchanged(before);
    }
  );
}

// ==========================================
// GRUPO D
// KILOMETRAJE DESDE INSPECCIONES
// ==========================================

async function prepareInspectionTest(
  vehicleOverrides = {}
) {
  const user = await prepareTest();

  const inspection =
    createWorkflowInspection(user);

  const vehicle =
    createWorkflowVehicle(vehicleOverrides);

  await mockAsyncStorage.setItem(
    "inspections",
    JSON.stringify([inspection])
  );

  await mockAsyncStorage.setItem(
    "vehicles",
    JSON.stringify([vehicle])
  );

  await vehicleService.loadVehicles();

  return {
    user,
    inspection,
  };
}

async function runGroupD() {
  console.log("\nGRUPO D");
  console.log("Aislamiento de kilometraje procesado\n");

  await test(
    "V10 - Aislamiento de kilometraje nuevo",
    async () => {
      const { inspection } =
        await prepareInspectionTest();

      const result =
        await vehicleService.processInspectionMileage(
          inspection.id
        );

      assert.equal(
        result.resultado,
        "actualizado"
      );

      assert.equal(
        result.vehicle.kilometraje,
        INSPECTION_MILEAGE
      );

      await assertMemoryMatchesStorage();

      const before = captureVehicleState();

      mutateVehicle(result.vehicle);

      assertVehicleStateUnchanged(before);
    }
  );

  await test(
    "V11 - Aislamiento de kilometraje ya registrado",
    async () => {
      const { inspection } =
        await prepareInspectionTest();

      await vehicleService.processInspectionMileage(
        inspection.id
      );

      const result =
        await vehicleService.processInspectionMileage(
          inspection.id
        );

      assert.equal(
        result.resultado,
        "ya_registrado"
      );

      const before = captureVehicleState();

      mutateVehicle(result.vehicle);

      assertVehicleStateUnchanged(before);
    }
  );

  await test(
    "V12 - Aislamiento de kilometraje histórico",
    async () => {
      const { inspection } =
        await prepareInspectionTest();

      const newerVehicle =
        createWorkflowVehicle({
          kilometraje: 99500,

          fechaActualizacionKilometraje:
            new Date(
              Date.parse(inspection.fecha) + 30000
            ).toISOString(),

          kilometrajeActualizadoPorId:
            "WORKER-NEWER",

          kilometrajeActualizadoPorNombre:
            "Trabajador posterior",

          ultimaInspeccionKilometrajeId:
            "INSP-NEWER-ISOLATION",
        });

      await mockAsyncStorage.setItem(
        "vehicles",
        JSON.stringify([newerVehicle])
      );

      await vehicleService.loadVehicles();

      const result =
        await vehicleService.processInspectionMileage(
          inspection.id
        );

      assert.equal(
        result.resultado,
        "historico_conservado"
      );

      assert.equal(
        result.vehicle.kilometraje,
        99500
      );

      const before = captureVehicleState();

      mutateVehicle(result.vehicle);

      assertVehicleStateUnchanged(before);
    }
  );
}

// ==========================================
// GRUPO E
// AISLAMIENTO DE MANTENCIONES
// ==========================================

async function runGroupE() {
  console.log("\nGRUPO E");
  console.log("Aislamiento de mantenciones\n");

  await test(
    "V13 - Protección de entrada de mantención",
    async () => {
      const user = await prepareTest(
        {},
        "administrador"
      );

      const input = createMaintenance(user);

      const expected = structuredClone(input);

      const operation =
        vehicleService.applyVehicleMaintenance(
          input
        );

      input.kilometrajeMantencion = 1;

      input.kilometrajeProximaMantencion = 2;

      input.id = "MAINT-ALTERADA";

      input.fechaMantencion = "fecha-invalida";

      input.fechaProximaMantencion =
        "fecha-invalida";

      input.documentos[0].nombre = "Alterado.pdf";

      input.documentos.length = 0;

      await operation;

      const vehicle = getTestVehicle();

      assert.equal(
        vehicle.kilometraje,
        expected.kilometrajeMantencion
      );

      assert.equal(
        vehicle.kilometrajeUltimaMantencion,
        expected.kilometrajeMantencion
      );

      assert.equal(
        vehicle.kilometrajeProximaMantencion,
        expected.kilometrajeProximaMantencion
      );

      assert.equal(
        vehicle.ultimaMantencionId,
        expected.id
      );

      assert.equal(
        vehicle.fechaUltimaMantencion,
        expected.fechaMantencion
      );

      assert.equal(
        vehicle.mantencion.toISOString(),
        expected.fechaProximaMantencion
      );

      await assertMemoryMatchesStorage();
    }
  );

  await test(
    "V14 - Aislamiento de mantención preventiva",
    async () => {
      const user = await prepareTest(
        {},
        "administrador"
      );

      const result =
        await vehicleService.applyVehicleMaintenance(
          createMaintenance(user)
        );

      assert.equal(
        result.kilometraje,
        100000
      );

      assert.equal(
        result.kilometrajeProximaMantencion,
        110000
      );

      await assertMemoryMatchesStorage();

      const before = captureVehicleState();

      mutateVehicle(result);

      assertVehicleStateUnchanged(before);
    }
  );

  await test(
    "V15 - Aislamiento de mantención correctiva",
    async () => {
      const user = await prepareTest(
        {},
        "administrador"
      );

      const result =
        await vehicleService.applyVehicleMaintenance(
          createMaintenance(user, {
            tipo: "correctiva",

            kilometrajeMantencion: 99000,

            kilometrajeProximaMantencion:
              undefined,

            fechaProximaMantencion:
              undefined,
          })
        );

      assert.equal(
        result.kilometraje,
        99000
      );

      assert.equal(
        result.kilometrajeProximaMantencion,
        TARGET_MILEAGE
      );

      await assertMemoryMatchesStorage();

      const before = captureVehicleState();

      mutateVehicle(result);

      assertVehicleStateUnchanged(before);
    }
  );

  await test(
    "V16 - Aislamiento de mantenciones sin actualización",
    async () => {
      const user = await prepareTest(
        {},
        "administrador"
      );

      // CASO A:
      // Mantención preventiva ya procesada.
      const preventive = createMaintenance(user);

      await vehicleService.applyVehicleMaintenance(
        preventive
      );

      const beforePreventive =
        captureVehicleState();

      const repeated =
        await vehicleService.applyVehicleMaintenance(
          preventive
        );

      mutateVehicle(repeated);

      assertVehicleStateUnchanged(
        beforePreventive
      );

      // CASO B:
      // Mantención correctiva histórica.
      const historical =
        createMaintenance(user, {
          id: "MAINT-HISTORICAL-ISOLATION",

          tipo: "correctiva",

          kilometrajeMantencion: 99000,
        });

      const beforeHistorical =
        captureVehicleState();

      const result =
        await vehicleService.applyVehicleMaintenance(
          historical
        );

      assert.equal(
        result.kilometraje,
        100000
      );

      mutateVehicle(result);

      assertVehicleStateUnchanged(
        beforeHistorical
      );
    }
  );
}

// ==========================================
// GRUPO F
// ALERTAS Y DATOS INICIALES
// ==========================================

async function runGroupF() {
  console.log("\nGRUPO F");
  console.log("Aislamiento de alertas y datos iniciales\n");

  await test(
    "V17 - Aislamiento de vehículos con alertas",
    async () => {
      await prepareTest({ vehicles: [createWorkflowVehicle({ kilometraje: TARGET_MILEAGE - 600 })] });

      const before = captureVehicleState();

      const alerts =
        vehicleService.getVehiclesWithMaintenanceAlerts();

      assert.equal(alerts.length, 1);

      assert.equal(
        alerts[0].maintenance.estado,
        "Por vencer"
      );

      assert.equal(
        alerts[0].maintenance.kilometrosRestantes,
        600
      );

      mutateVehicle(alerts[0].vehicle);

      alerts[0].maintenance.estado = "Al dia";

      alerts[0].maintenance.kilometrosRestantes = 0;

      alerts.length = 0;

      assertVehicleStateUnchanged(before);

      const fresh =
        vehicleService.getVehiclesWithMaintenanceAlerts();

      assert.equal(fresh.length, 1);

      assert.equal(
        fresh[0].maintenance.estado,
        "Por vencer"
      );

      assert.equal(
        fresh[0].maintenance.kilometrosRestantes,
        600
      );
    }
  );

  await test(
    "V18 - Separación de datos iniciales y operacionales",
    async () => {
      const originalSeed =
        structuredClone(initialVehicles);

      await prepareTest();

      // Cargar datos operacionales no debe
      // modificar el arreglo de demostración.
      assert.deepEqual(
        initialVehicles,
        originalSeed
      );

      const before = captureVehicleState();

      const originalMileage =
        initialVehicles[0].kilometraje;

      const originalDate =
        initialVehicles[0].revisionTecnica.getTime();

      try {
        initialVehicles[0].kilometraje = 1;

        initialVehicles[0].revisionTecnica
          .setUTCFullYear(2050);

        assertVehicleStateUnchanged(before);
      } finally {
        initialVehicles[0].kilometraje =
          originalMileage;

        initialVehicles[0].revisionTecnica
          .setTime(originalDate);
      }

      assert.deepEqual(
        initialVehicles,
        originalSeed
      );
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

    await runGroupE();

    await runGroupF();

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
  console.error(error);

  process.exitCode = 1;
});
