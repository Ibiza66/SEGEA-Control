
const assert = require("node:assert/strict");

const {
  installTestEnvironment,
  restoreTestEnvironment,
} = require("./setupTestEnvironment.cjs");

const {
  resetStorage,
  getStorageSnapshot,
  getOperationCounts,
} = require("./mockAsyncStorage.cjs");

installTestEnvironment();

const {
  login,
  loadSession,
  getCurrentUser,
  isAuthenticated,
  logout,
} = require("../../src/services/auth.service.ts");

const SESSION_KEY = "segea_user_session";

const WORKER_EMAIL = "trabajador@segea.cl";
const ADMIN_EMAIL = "admin@segea.cl";
const PASSWORD = "123456";

let passed = 0;
let failed = 0;

// Ejecutar una prueba independiente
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

// Preparar almacenamiento y sesión
async function prepareTest(
  email = WORKER_EMAIL
) {
  await logout();

  resetStorage();

  const user = await login(
    email,
    PASSWORD
  );

  assert.ok(user);
  assert.equal(user.activo, true);
  assert.equal(isAuthenticated(), true);

  return user;
}

// Capturar el estado de autenticación
function captureAuthState() {
  return {
    user: structuredClone(
      getCurrentUser()
    ),

    authenticated: isAuthenticated(),

    storage: getStorageSnapshot(),

    operations: getOperationCounts(),
  };
}

// Comprobar que el estado no cambió
function assertAuthStateUnchanged(before) {
  assert.deepEqual(
    captureAuthState(),
    before
  );
}

// Intentar modificar todos los campos
function mutateUser(user) {
  user.id = "USUARIO-ALTERADO";
  user.nombre = "Nombre alterado";
  user.apellido = "Apellido alterado";
  user.correo = "alterado@example.com";
  user.rol = "administrador";
  user.activo = false;
}

// ==========================================
// GRUPO A: AISLAMIENTO DE RETORNOS
// ==========================================

async function testReturnIsolation() {
  console.log("\nGRUPO A");
  console.log("Aislamiento de retornos\n");

  await test(
    "AU1 - Aislamiento del retorno de login",
    async () => {
      const user = await prepareTest();

      const before = captureAuthState();

      mutateUser(user);

      assertAuthStateUnchanged(before);
    }
  );

  await test(
    "AU2 - Aislamiento del retorno de loadSession",
    async () => {
      await prepareTest();

      const restoredUser =
        await loadSession();

      assert.ok(restoredUser);

      const before = captureAuthState();

      mutateUser(restoredUser);

      assertAuthStateUnchanged(before);
    }
  );

  await test(
    "AU3 - Aislamiento del retorno de getCurrentUser",
    async () => {
      await prepareTest();

      const user = getCurrentUser();

      assert.ok(user);

      const before = captureAuthState();

      mutateUser(user);

      assertAuthStateUnchanged(before);
    }
  );
}

// ==========================================
// GRUPO B: INTEGRIDAD DE IDENTIDAD Y ROL
// ==========================================

async function testIdentityProtection() {
  console.log("\nGRUPO B");
  console.log("Integridad de identidad y rol\n");

  await test(
    "AU4 - Impedir modificación externa del rol",
    async () => {
      await prepareTest();

      const user = getCurrentUser();

      assert.equal(
        user.rol,
        "trabajador"
      );

      const before = captureAuthState();

      user.rol = "administrador";

      assert.equal(
        getCurrentUser().rol,
        "trabajador"
      );

      assertAuthStateUnchanged(before);
    }
  );

  await test(
    "AU5 - Proteger identificador y estado activo",
    async () => {
      await prepareTest();

      const user = getCurrentUser();

      const before = captureAuthState();

      user.id = "1";
      user.activo = false;

      assert.equal(
        getCurrentUser().id,
        "2"
      );

      assert.equal(
        getCurrentUser().activo,
        true
      );

      assert.equal(
        isAuthenticated(),
        true
      );

      assertAuthStateUnchanged(before);
    }
  );

  await test(
    "AU6 - Independencia entre consultas",
    async () => {
      await prepareTest();

      const first = getCurrentUser();
      const second = getCurrentUser();

      assert.notStrictEqual(
        first,
        second
      );

      assert.deepEqual(
        first,
        second
      );

      const expected =
        structuredClone(second);

      mutateUser(first);

      assert.deepEqual(
        second,
        expected
      );

      assert.deepEqual(
        getCurrentUser(),
        expected
      );
    }
  );
}

// ==========================================
// GRUPO C: PERSISTENCIA Y CUENTAS INICIALES
// ==========================================

async function testPersistence() {
  console.log("\nGRUPO C");
  console.log("Persistencia y cuentas iniciales\n");

  await test(
    "AU7 - Conservar la sesión persistida",
    async () => {
      const user = await prepareTest();

      const before =
        getStorageSnapshot();

      mutateUser(user);

      assert.deepEqual(
        getStorageSnapshot(),
        before
      );

      const storedSession = JSON.parse(
        before[SESSION_KEY]
      );

      assert.equal(
        storedSession.userId,
        "2"
      );

      const restoredUser =
        await loadSession();

      assert.equal(
        restoredUser.id,
        "2"
      );

      assert.equal(
        restoredUser.rol,
        "trabajador"
      );

      assert.equal(
        restoredUser.activo,
        true
      );

      assert.deepEqual(
        getStorageSnapshot(),
        before
      );
    }
  );

  await test(
    "AU8 - Aislamiento de cuentas iniciales",
    async () => {
      const user = await prepareTest();

      const expected =
        structuredClone(user);

      mutateUser(user);

      await logout();

      const newUser = await login(
        WORKER_EMAIL,
        PASSWORD
      );

      assert.deepEqual(
        newUser,
        expected
      );

      await logout();

      const admin = await login(
        ADMIN_EMAIL,
        PASSWORD
      );

      assert.equal(admin.id, "1");

      assert.equal(
        admin.rol,
        "administrador"
      );

      assert.equal(
        admin.activo,
        true
      );
    }
  );
}

// ==========================================
// GRUPO D: CICLO DE SESIÓN
// ==========================================

async function testSessionLifecycle() {
  console.log("\nGRUPO D");
  console.log("Ciclo de sesión\n");

  await test(
    "AU9 - Comportamiento después de cerrar sesión",
    async () => {
      const previousUser =
        await prepareTest();

      await logout();

      assert.equal(
        getCurrentUser(),
        null
      );

      assert.equal(
        isAuthenticated(),
        false
      );

      assert.equal(
        getStorageSnapshot()[SESSION_KEY],
        undefined
      );

      mutateUser(previousUser);

      assert.equal(
        getCurrentUser(),
        null
      );

      assert.equal(
        isAuthenticated(),
        false
      );

      assert.equal(
        await loadSession(),
        null
      );
    }
  );

  await test(
    "AU10 - Comportamiento con credenciales inválidas",
    async () => {
      await logout();

      resetStorage();

      const before = captureAuthState();

      const invalidUser = await login(
        WORKER_EMAIL,
        "password-invalida"
      );

      assert.equal(
        invalidUser,
        null
      );

      assertAuthStateUnchanged(before);

      await prepareTest();

      const activeSession =
        captureAuthState();

      const invalidAdmin = await login(
        ADMIN_EMAIL,
        "password-invalida"
      );

      assert.equal(
        invalidAdmin,
        null
      );

      assertAuthStateUnchanged(
        activeSession
      );
    }
  );
}

// ==========================================
// EJECUCIÓN GENERAL
// ==========================================

async function runTests() {
  try {
    await testReturnIsolation();

    await testIdentityProtection();

    await testPersistence();

    await testSessionLifecycle();

    console.log("\n==============================");

    console.log(`Aprobadas: ${passed}`);

    console.log(`Fallidas: ${failed}`);

    console.log(
      `Total: ${passed + failed}`
    );

    console.log("==============================\n");

    if (failed > 0) {
      process.exitCode = 1;
    }
  } catch (error) {
    console.error(error);

    process.exitCode = 1;
  } finally {
    restoreTestEnvironment();
  }
}

runTests();
