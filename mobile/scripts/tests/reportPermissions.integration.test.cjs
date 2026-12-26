
const assert = require("node:assert/strict");

const {
  installTestEnvironment,
  restoreTestEnvironment,
} = require("./setupTestEnvironment.cjs");

const {
  mockAsyncStorage,
  failNextRead,
  clearPendingFailure,
  getOperationCounts,
} = require("./mockAsyncStorage.cjs");

installTestEnvironment();

const {
  REPORT_WORKER,
  REPORT_INSPECTOR,
  REPORT_SUPERVISOR,
  REPORT_ADMIN,
  REPORT_IDS,
  seedReportStorage,
} = require("./reportFixtures.cjs");

const {
  login,
  logout,
  getCurrentUser,
} = require("../../src/services/auth.service.ts");

const {
  requireReportSession,
  verifyReportSession,
  isReportSessionValid,
  loadReportSnapshot,
} = require("../../src/services/report.service.ts");

const {
  getReportScope,
  getReportTitle,
  canAccessReports,
  canExportReports,
  canExportGeneralReport,
  canIncludeVehicleInventory,
  canIncludeTasks,
  canIncludeMembers,
} = require("../../src/utils/reportPermissions.ts");

const {
  isLegacyInspection,
} = require("../../src/utils/inspectionPermissions.ts");

const {
  buildReportHTML,
} = require("../../src/templates/reportTemplate.ts");

const {
  getMembers,
} = require("../../src/services/member.service.ts");

// ==========================================
// CONFIGURACIÓN
// ==========================================

const PASSWORD = "123456";

const tests = [];

function test(name, execute) {
  tests.push({
    name,
    execute,
  });
}

async function prepareTest(user = null) {
  clearPendingFailure();

  await logout();

  const fixtures =
    await seedReportStorage();

  if (user) {
    await login(
      user.correo,
      PASSWORD
    );

    assert.equal(
      getCurrentUser()?.id,
      user.id
    );
  }

  return fixtures;
}

function assertNoGeneralData(snapshot) {
  assert.deepEqual(
    snapshot.vehicles,
    []
  );

  assert.deepEqual(
    snapshot.tasks,
    []
  );

  assert.deepEqual(
    snapshot.members,
    []
  );
}

function assertDeniedPermissions(user) {
  assert.equal(
    getReportScope(user),
    null
  );

  assert.equal(
    canAccessReports(user),
    false
  );

  assert.equal(
    canExportReports(user),
    false
  );

  assert.equal(
    canExportGeneralReport(user),
    false
  );

  assert.equal(
    canIncludeVehicleInventory(user),
    false
  );

  assert.equal(
    canIncludeTasks(user),
    false
  );

  assert.equal(
    canIncludeMembers(user),
    false
  );
}

function assertInspectionIds(
  snapshot,
  expectedIds
) {
  assert.deepEqual(
    snapshot.inspections
      .map((inspection) => inspection.id)
      .sort(),

    [...expectedIds].sort()
  );
}

function createHTML(snapshot) {
  return buildReportHTML(
    snapshot.vehicles,
    snapshot.tasks,
    snapshot.inspections,
    snapshot.members,
    snapshot.scope,
    snapshot.vehicleIdentities
  );
}

const OWN_IDS = [
  REPORT_IDS.ownPending,
  REPORT_IDS.ownApproved,
];

const CURRENT_IDS = [
  ...OWN_IDS,
  REPORT_IDS.otherPending,
  REPORT_IDS.otherRejected,
];

const LEGACY_IDS = [
  REPORT_IDS.legacyPending,
  REPORT_IDS.legacyApproved,
  REPORT_IDS.legacyRejected,
];

const ALL_IDS = [
  ...CURRENT_IDS,
  ...LEGACY_IDS,
];

// ==========================================
// R01 — SIN SESIÓN
// ==========================================

test(
  "R01 - Usuario sin sesión no puede acceder",
  async () => {
    await prepareTest();

    assertDeniedPermissions(null);
    assertDeniedPermissions(undefined);

    assert.throws(
      () => requireReportSession(),
      /No tienes permisos/
    );

    const before =
      getOperationCounts();

    await assert.rejects(
      () => loadReportSnapshot(),
      /No tienes permisos/
    );

    assert.deepEqual(
      getOperationCounts(),
      before
    );
  }
);

// ==========================================
// R02 — USUARIO INACTIVO
// ==========================================

test(
  "R02 - Usuario inactivo no tiene permisos",
  async () => {
    await prepareTest();

    for (const user of [
      REPORT_WORKER,
      REPORT_INSPECTOR,
      REPORT_SUPERVISOR,
      REPORT_ADMIN,
    ]) {
      assertDeniedPermissions({
        ...user,
        activo: false,
      });
    }
  }
);

// ==========================================
// R03 — ROL DESCONOCIDO
// ==========================================

test(
  "R03 - Rol desconocido no tiene permisos",
  async () => {
    await prepareTest();

    assertDeniedPermissions({
      ...REPORT_WORKER,
      rol: "rol-desconocido",
    });
  }
);

// ==========================================
// R04 — TRABAJADOR
// ==========================================

test(
  "R04 - Trabajador recibe reporte personal",
  async () => {
    await prepareTest(
      REPORT_WORKER
    );

    const snapshot =
      await loadReportSnapshot();

    assert.equal(
      snapshot.scope,
      "personal"
    );

    assert.equal(
      snapshot.user.id,
      REPORT_WORKER.id
    );

    assert.equal(
      snapshot.title,
      "Reporte personal de inspecciones"
    );

    assert.equal(
      canAccessReports(snapshot.user),
      true
    );

    assert.equal(
      canExportReports(snapshot.user),
      true
    );

    assertInspectionIds(
      snapshot,
      OWN_IDS
    );

    assertNoGeneralData(snapshot);
  }
);

// ==========================================
// R05 — INSPECTOR
// ==========================================

test(
  "R05 - Inspector recibe inspecciones actuales e históricas",
  async () => {
    await prepareTest(
      REPORT_INSPECTOR
    );

    const snapshot =
      await loadReportSnapshot();

    assert.equal(
      snapshot.scope,
      "inspections"
    );

    assert.equal(
      snapshot.user.id,
      REPORT_INSPECTOR.id
    );

    assert.equal(
      snapshot.title,
      "Reporte de inspecciones"
    );

    assert.equal(
      canAccessReports(snapshot.user),
      true
    );

    assert.equal(
      canExportReports(snapshot.user),
      true
    );

    assertInspectionIds(
      snapshot,
      ALL_IDS
    );

    assertNoGeneralData(snapshot);
  }
);

// ==========================================
// R06 — SUPERVISOR
// ==========================================

test(
  "R06 - Supervisor recibe reporte operacional",
  async () => {
    await prepareTest(
      REPORT_SUPERVISOR
    );

    const snapshot =
      await loadReportSnapshot();

    assert.equal(
      snapshot.scope,
      "operational"
    );

    assert.equal(
      snapshot.user.id,
      REPORT_SUPERVISOR.id
    );

    assert.equal(
      snapshot.title,
      "Reporte operacional de inspecciones"
    );

    assert.equal(
      canAccessReports(snapshot.user),
      true
    );

    assert.equal(
      canExportReports(snapshot.user),
      true
    );

    assertInspectionIds(
      snapshot,
      CURRENT_IDS
    );

    assertNoGeneralData(snapshot);
  }
);

// ==========================================
// R07 — ADMINISTRADOR
// ==========================================

test(
  "R07 - Administrador recibe reporte general",
  async () => {
    const fixtures =
      await prepareTest(
        REPORT_ADMIN
      );

    const snapshot =
      await loadReportSnapshot();

    assert.equal(
      snapshot.scope,
      "general"
    );

    assert.equal(
      snapshot.user.id,
      REPORT_ADMIN.id
    );

    assert.equal(
      snapshot.title,
      "Reporte general"
    );

    assert.equal(
      canAccessReports(snapshot.user),
      true
    );

    assert.equal(
      canExportReports(snapshot.user),
      true
    );

    assert.equal(
      canExportGeneralReport(snapshot.user),
      true
    );

    assertInspectionIds(
      snapshot,
      ALL_IDS
    );

    assert.equal(
      snapshot.vehicles.length,
      fixtures.vehicles.length
    );

    assert.equal(
      snapshot.tasks.length,
      fixtures.tasks.length
    );

    assert.equal(
      snapshot.members.length,
      fixtures.members.length
    );

    assert.equal(
      snapshot.members[0].id,
      REPORT_IDS.member
    );

    assert.equal(
      Number.isNaN(
        Date.parse(snapshot.generatedAt)
      ),
      false
    );
  }
);

// ==========================================
// R08 — AISLAMIENTO ENTRE TRABAJADORES
// ==========================================

test(
  "R08 - Trabajador no recibe inspecciones ajenas",
  async () => {
    await prepareTest(
      REPORT_WORKER
    );

    const snapshot =
      await loadReportSnapshot();

    assert.ok(
      snapshot.inspections.every(
        (inspection) =>
          inspection.trabajadorId ===
          REPORT_WORKER.id
      )
    );

    assert.ok(
      !snapshot.inspections.some(
        (inspection) =>
          inspection.id ===
            REPORT_IDS.otherPending ||
          inspection.id ===
            REPORT_IDS.otherRejected
      )
    );

    const html =
      createHTML(snapshot);

    assert.ok(
      !html.includes(
        "Otro Trabajador"
      )
    );
  }
);

// ==========================================
// R09 — INSPECCIONES HISTÓRICAS
// ==========================================

test(
  "R09 - Históricas visibles solo para roles autorizados",
  async () => {
    const cases = [
      [REPORT_WORKER, 0],
      [REPORT_SUPERVISOR, 0],
      [REPORT_INSPECTOR, 3],
      [REPORT_ADMIN, 3],
    ];

    for (const [
      user,
      expectedCount,
    ] of cases) {
      await prepareTest(user);

      const snapshot =
        await loadReportSnapshot();

      const historical =
        snapshot.inspections.filter(
          isLegacyInspection
        );

      assert.equal(
        historical.length,
        expectedCount
      );

      const html =
        createHTML(snapshot);

      assert.equal(
        html.includes(
          "Inspector histórico de prueba"
        ),
        expectedCount > 0
      );
    }
  }
);

// ==========================================
// R10 — INVENTARIO DE VEHÍCULOS
// ==========================================

test(
  "R10 - Inventario reservado al administrador",
  async () => {
    for (const user of [
      REPORT_WORKER,
      REPORT_INSPECTOR,
      REPORT_SUPERVISOR,
      REPORT_ADMIN,
    ]) {
      await prepareTest(user);

      const isAdmin =
        user.rol === "administrador";

      assert.equal(
        canIncludeVehicleInventory(user),
        isAdmin
      );

      if (!isAdmin) {
        // F09.3 permite una lectura contextual, nunca entregar el inventario.
        failNextRead("vehicles", "Fallo de lectura contextual");
        await assert.rejects(loadReportSnapshot, /Fallo de lectura contextual/);
      }

      const snapshot =
        await loadReportSnapshot();

      assert.equal(
        snapshot.vehicles.length,
        isAdmin ? 2 : 0
      );
      if (!isAdmin) assertNoGeneralData(snapshot);
      assert.ok(createHTML(snapshot).includes("REPORT-CONTEXT"));

      assert.equal(
        createHTML(snapshot).includes(
          "REPORT-PRIVATE-BRAND"
        ),
        isAdmin
      );

      clearPendingFailure();
    }
  }
);

// ==========================================
// R11 — INFORMACIÓN DE TAREAS
// ==========================================

test(
  "R11 - Tareas reservadas al administrador",
  async () => {
    for (const user of [
      REPORT_WORKER,
      REPORT_INSPECTOR,
      REPORT_SUPERVISOR,
      REPORT_ADMIN,
    ]) {
      await prepareTest(user);

      const isAdmin =
        user.rol === "administrador";

      assert.equal(
        canIncludeTasks(user),
        isAdmin
      );

      if (!isAdmin) {
        failNextRead(
          "tasks",
          "Lectura de tareas no autorizada."
        );
      }

      const snapshot =
        await loadReportSnapshot();

      assert.equal(
        snapshot.tasks.length,
        isAdmin ? 1 : 0
      );

      assert.equal(
        createHTML(snapshot).includes(
          "REPORT-PRIVATE-TASK"
        ),
        isAdmin
      );

      clearPendingFailure();
    }
  }
);

// ==========================================
// R12 — INFORMACIÓN DE PERSONAL
// ==========================================

test(
  "R12 - Personal reservado al administrador",
  async () => {
    for (const user of [
      REPORT_WORKER,
      REPORT_INSPECTOR,
      REPORT_SUPERVISOR,
      REPORT_ADMIN,
    ]) {
      await prepareTest(user);

      const isAdmin =
        user.rol === "administrador";

      assert.equal(
        canIncludeMembers(user),
        isAdmin
      );

      if (!isAdmin) {
        failNextRead(
          "members",
          "Lectura de personal no autorizada."
        );
      }

      const snapshot =
        await loadReportSnapshot();

      assert.equal(
        snapshot.members.length,
        isAdmin ? 1 : 0
      );

      assert.equal(
        createHTML(snapshot).includes(
          "REPORT-PRIVATE-MEMBER"
        ),
        isAdmin
      );

      clearPendingFailure();
    }
  }
);

// ==========================================
// CONTROL DE INTERRUPCIONES ASÍNCRONAS
// ==========================================

async function interruptStorageRead(
  key,
  action,
  execute
) {
  const originalGetItem =
    mockAsyncStorage.getItem;

  let interrupted = false;

  mockAsyncStorage.getItem =
    async function (requestedKey) {
      if (
        requestedKey === key &&
        !interrupted
      ) {
        interrupted = true;

        await action();
      }

      return originalGetItem.call(
        mockAsyncStorage,
        requestedKey
      );
    };

  try {
    await execute();

    assert.equal(
      interrupted,
      true,
      "La interrupción no fue ejecutada."
    );
  } finally {
    mockAsyncStorage.getItem =
      originalGetItem;
  }
}

// ==========================================
// R13 — CAMBIO DE SESIÓN
// ==========================================

test(
  "R13 - Cambio de sesión invalida reporte en carga",
  async () => {
    await prepareTest(
      REPORT_ADMIN
    );

    const initialUser =
      requireReportSession();

    assert.equal(
      isReportSessionValid(initialUser),
      true
    );

    await interruptStorageRead(
      "inspections",

      async () => {
        await login(
          REPORT_WORKER.correo,
          PASSWORD
        );
      },

      async () => {
        await assert.rejects(
          () => loadReportSnapshot(),
          /La sesión cambió/
        );
      }
    );

    assert.equal(
      isReportSessionValid(initialUser),
      false
    );

    assert.throws(
      () => verifyReportSession(initialUser),
      /La sesión cambió/
    );

    const recovered =
      await loadReportSnapshot();

    assert.equal(
      recovered.scope,
      "personal"
    );

    assertInspectionIds(
      recovered,
      OWN_IDS
    );

    assertNoGeneralData(recovered);
  }
);

// ==========================================
// R14 — CIERRE DE SESIÓN
// ==========================================

test(
  "R14 - Cierre de sesión invalida reporte en carga",
  async () => {
    await prepareTest(
      REPORT_ADMIN
    );

    const initialUser =
      requireReportSession();

    await interruptStorageRead(
      "inspections",

      async () => {
        await logout();
      },

      async () => {
        await assert.rejects(
          () => loadReportSnapshot(),
          /No tienes permisos/
        );
      }
    );

    assert.equal(
      getCurrentUser(),
      null
    );

    assert.equal(
      isReportSessionValid(initialUser),
      false
    );
  }
);

// ==========================================
// R15 — AISLAMIENTO DE REFERENCIAS
// ==========================================

test(
  "R15 - Modificar snapshot no modifica datos originales",
  async () => {
    await prepareTest(
      REPORT_ADMIN
    );

    const snapshot =
      await loadReportSnapshot();

    const original =
      JSON.parse(
        JSON.stringify(snapshot)
      );

    snapshot.user.nombre =
      "USUARIO ALTERADO";

    snapshot.vehicles[0].marca =
      "VEHÍCULO ALTERADO";

    snapshot.tasks[0].titulo =
      "TAREA ALTERADA";

    snapshot.members[0].nombre =
      "PERSONAL ALTERADO";

    snapshot.inspections[0]
      .checklist[0].item =
        "CHECKLIST ALTERADO";

    assert.equal(
      getCurrentUser().nombre,
      original.user.nombre
    );

    assert.equal(
      getMembers()[0].nombre,
      original.members[0].nombre
    );

    const recovered =
      await loadReportSnapshot();

    for (const key of [
      "user",
      "vehicles",
      "tasks",
      "members",
      "inspections",
    ]) {
      assert.deepEqual(
        recovered[key],
        original[key]
      );
    }
  }
);

// ==========================================
// R16 — RECUPERACIÓN DE FALLOS
// ==========================================

test(
  "R16 - Reporte se recupera después de fallos de lectura",
  async () => {
    for (const key of [
      "inspections",
      "vehicles",
      "tasks",
      "members",
    ]) {
      await prepareTest(
        REPORT_ADMIN
      );

      failNextRead(
        key,
        `Fallo de reporte en ${key}`
      );

      await assert.rejects(
        () => loadReportSnapshot(),
        new RegExp(
          `Fallo de reporte en ${key}`
        )
      );

      const recovered =
        await loadReportSnapshot();

      assert.equal(
        recovered.scope,
        "general"
      );

      assertInspectionIds(
        recovered,
        ALL_IDS
      );

      assert.equal(
        recovered.vehicles.length,
        2
      );

      assert.equal(
        recovered.tasks.length,
        1
      );

      assert.equal(
        recovered.members.length,
        1
      );
    }
  }
);


// ==========================================
// R17 — INDICADORES OPERACIONALES
// ==========================================

function extractSummaryCards(html) {
  const pattern =
    /<div class="card">\s*<div class="card-title">\s*([^<]+?)\s*<\/div>\s*<div class="card-value">\s*(\d+)\s*<\/div>\s*<\/div>/g;

  const cards = new Map();

  for (const match of html.matchAll(pattern)) {
    const label = match[1].trim();
    const value = Number(match[2]);

    assert.equal(
      cards.has(label),
      false,
      `Indicador duplicado: ${label}`
    );

    cards.set(label, value);
  }

  assert.ok(
    cards.size > 0,
    "No se encontraron tarjetas de resumen."
  );

  return cards;
}

function assertSummaryValue(
  cards,
  label,
  expectedValue
) {
  assert.equal(
    cards.has(label),
    true,
    `Indicador no encontrado: ${label}`
  );

  assert.equal(
    cards.get(label),
    expectedValue,
    `Valor incorrecto para ${label}`
  );
}

test(
  "R17 - Indicadores exactos y autorizados por rol",
  async () => {
    const cases = [
      {
        user: REPORT_WORKER,
        total: 2,
        current: 2,
        pending: 1,
        approved: 1,
        rejected: 0,
        historical: null,
        general: false,
      },
      {
        user: REPORT_INSPECTOR,
        total: 7,
        current: 4,
        pending: 2,
        approved: 1,
        rejected: 1,
        historical: 3,
        general: false,
      },
      {
        user: REPORT_SUPERVISOR,
        total: 4,
        current: 4,
        pending: 2,
        approved: 1,
        rejected: 1,
        historical: null,
        general: false,
      },
      {
        user: REPORT_ADMIN,
        total: 7,
        current: 4,
        pending: 2,
        approved: 1,
        rejected: 1,
        historical: 3,
        general: true,
      },
    ];

    for (const expected of cases) {
      await prepareTest(expected.user);

      const snapshot =
        await loadReportSnapshot();

      const html =
        createHTML(snapshot);

      const cards =
        extractSummaryCards(html);

      assertSummaryValue(
        cards,
        "Inspecciones",
        expected.total
      );

      assertSummaryValue(
        cards,
        "Inspecciones actuales",
        expected.current
      );

      assertSummaryValue(
        cards,
        "Actuales pendientes",
        expected.pending
      );

      assertSummaryValue(
        cards,
        "Actuales aprobadas",
        expected.approved
      );

      assertSummaryValue(
        cards,
        "Actuales rechazadas",
        expected.rejected
      );

      if (expected.historical !== null) {
        assertSummaryValue(
          cards,
          "Inspecciones históricas",
          expected.historical
        );
      } else {
        assert.equal(
          cards.has("Inspecciones históricas"),
          false
        );
      }

      for (const label of [
        "Vehículos",
        "Tareas",
        "Personal",
      ]) {
        if (expected.general) {
          assertSummaryValue(
            cards,
            label,
            label === "Vehículos" ? 2 : 1
          );
        } else {
          assert.equal(
            cards.has(label),
            false,
            `Indicador no autorizado: ${label}`
          );
        }
      }

      const expectedCardCount =
        5 +
        (expected.historical !== null ? 1 : 0) +
        (expected.general ? 3 : 0);

      assert.equal(
        cards.size,
        expectedCardCount,
        `Cantidad incorrecta de tarjetas para ${expected.user.rol}`
      );
    }
  }
);



// ==========================================
// R18 — ESCAPE DE CONTENIDO HTML
// ==========================================

test(
  "R18 - Escape individual de campos dinámicos",
  async () => {
    await prepareTest(REPORT_ADMIN);

    const snapshot =
      await loadReportSnapshot();

    const reviewedInspection =
      snapshot.inspections.find(
        (inspection) =>
          inspection.id ===
          REPORT_IDS.ownApproved
      );

    const historicalInspection =
      snapshot.inspections.find(
        (inspection) =>
          inspection.id ===
          REPORT_IDS.legacyApproved
      );

    assert.ok(reviewedInspection);
    assert.ok(historicalInspection);

    const cases = [
      {
        field: "Nombre del trabajador",
        target: snapshot.inspections[0],
        key: "trabajadorNombre",
        raw: "<script>WORKER_TEST</script>",
        escaped:
          "&lt;script&gt;WORKER_TEST&lt;/script&gt;",
      },
      {
        field: "Nombre del personal",
        target: snapshot.members[0],
        key: "nombre",
        raw: "<b>MEMBER_TEST</b>",
        escaped:
          "&lt;b&gt;MEMBER_TEST&lt;/b&gt;",
      },
      {
        field: "Título de tarea",
        target: snapshot.tasks[0],
        key: "titulo",
        raw: "<img src=x onerror=TASK_TEST>",
        escaped:
          "&lt;img src=x onerror=TASK_TEST&gt;",
      },
      {
        field: "Marca del vehículo",
        target: snapshot.vehicles[0],
        key: "marca",
        raw: "<svg>VEHICLE_TEST</svg>",
        escaped:
          "&lt;svg&gt;VEHICLE_TEST&lt;/svg&gt;",
      },
      {
        field: "Inspector actual",
        target: reviewedInspection,
        key: "inspectorNombre",
        raw: "<i>INSPECTOR_TEST</i>",
        escaped:
          "&lt;i&gt;INSPECTOR_TEST&lt;/i&gt;",
      },
      {
        field: "Inspector histórico",
        target: historicalInspection,
        key: "inspector",
        raw: "<em>LEGACY_TEST</em>",
        escaped:
          "&lt;em&gt;LEGACY_TEST&lt;/em&gt;",
      },
      {
        field: "Caracteres especiales",
        target: snapshot.vehicles[0],
        key: "modelo",
        raw: `SPECIAL_TEST & < > " '`,
        escaped:
          "SPECIAL_TEST &amp; &lt; &gt; &quot; &#39;",
      },
    ];

    for (const entry of cases) {
      entry.target[entry.key] =
        entry.raw;
    }

    const html =
      createHTML(snapshot);

    for (const entry of cases) {
      assert.equal(
        html.includes(entry.raw),
        false,
        `Contenido sin escapar: ${entry.field}`
      );

      assert.equal(
        html.includes(entry.escaped),
        true,
        `Contenido escapado no encontrado: ${entry.field}`
      );
    }

    assert.equal(
      html.includes("<script>"),
      false
    );

    assert.equal(
      html.includes(
        "<img src=x onerror=TASK_TEST>"
      ),
      false
    );
  }
);


// ==========================================
// R19–R28: FORMATO DEL REPORTE
// ==========================================

// Se prueba la plantilla real con copias del snapshot autorizado.
// No se modifican los fixtures ni el almacenamiento persistido.
async function formatSnapshot() {
  await prepareTest(REPORT_ADMIN);
  return loadReportSnapshot();
}

function reportCells(html, heading) {
  const section = html.split(`<h2>${heading}</h2>`)[1];
  assert.ok(section, `Sección ausente: ${heading}`);
  const body = section.match(/<tbody>([\s\S]*?)<\/tbody>/);
  assert.ok(body, `Tabla ausente: ${heading}`);
  return [...body[1].matchAll(/<tr>([\s\S]*?)<\/tr>/g)].map(row =>
    [...row[1].matchAll(/<td(?:\s[^>]*)?>([\s\S]*?)<\/td>/g)]
      .map(cell => cell[1].trim())
  );
}

function assertBadge(cell, label, style) {
  assert.equal(cell.replace(/\s+/g, ' '),
    `<span class="badge ${style}"> ${label} </span>`);
}

function inspectionRows(snapshot, overrides) {
  const base = snapshot.inspections.find(i => i.id === REPORT_IDS.ownPending);
  assert.ok(base);
  return reportCells(createHTML({ ...snapshot, inspections: overrides.map((fields, index) => ({
    ...base, id: `FORMAT-${index}`, ...fields,
  })) }), 'Inspecciones');
}

test('R19 - Fecha ISO en horario chileno', async () => {
  const snapshot = await formatSnapshot();
  const rows = inspectionRows(snapshot, [{ fecha: '2026-07-18T10:30:00.000Z' }]);
  assert.equal(rows[0][3], '18-07-2026 · 06:30 h');
});

test('R20 - Horario de invierno y verano con cambio de día', async () => {
  const snapshot = await formatSnapshot();
  const rows = inspectionRows(snapshot, [
    { fecha: '2026-07-18T03:00:00.000Z' },
    { fecha: '2026-01-18T02:00:00.000Z' },
    { fecha: '2026-01-18T10:30:00.000Z' },
  ]);
  assert.deepEqual(rows.map(r => r[3]), ['17-07-2026 · 23:00 h', '17-01-2026 · 23:00 h', '18-01-2026 · 07:30 h']);
});

test('R21 - Fechas históricas sin hora conservadas', async () => {
  const snapshot = await formatSnapshot();
  const legacy = snapshot.inspections.find(isLegacyInspection);
  assert.ok(legacy);
  const rows = reportCells(createHTML({ ...snapshot, inspections: [
    { ...legacy, fecha: '15-10-2026' },
    { ...legacy, fecha: '2026-10-15' },
  ] }), 'Inspecciones');
  assert.deepEqual(rows.map(r => r[3]), ['15-10-2026', '15-10-2026']);
  assert.deepEqual(rows.map(r => r[5]), ['Histórica', 'Histórica']);
});

test('R22 - Fecha inválida escapada y fecha vacía identificada', async () => {
  const snapshot = await formatSnapshot();
  const rows = inspectionRows(snapshot, [{ fecha: '<script>DATE_TEST</script>' }, { fecha: '' }]);
  assert.equal(rows[0][3], '&lt;script&gt;DATE_TEST&lt;/script&gt;');
  assert.equal(rows[1][3], 'No registrada');
});

test('R23 - Estados de tareas con etiquetas y estilos correctos', async () => {
  const snapshot = await formatSnapshot();
  assert.ok(snapshot.tasks[0]);
  const tasks = ['pendiente', 'en_proceso', 'completada'].map(estado => ({ ...snapshot.tasks[0], estado }));
  const rows = reportCells(createHTML({ ...snapshot, tasks }), 'Tareas');
  assert.equal(rows.length, 3);
  assertBadge(rows[0][4], 'Pendiente', 'badge-warning');
  assertBadge(rows[1][4], 'En proceso', 'badge-info');
  assertBadge(rows[2][4], 'Completada', 'badge-success');
});

test('R24 - Prioridades de tareas normalizadas', async () => {
  const snapshot = await formatSnapshot();
  assert.ok(snapshot.tasks[0]);
  const tasks = ['alta', 'media', 'baja'].map(prioridad => ({ ...snapshot.tasks[0], prioridad, fechaLimite: '2026-07-18' }));
  const rows = reportCells(createHTML({ ...snapshot, tasks }), 'Tareas');
  assert.deepEqual(rows.map(r => r[3]), ['Alta', 'Media', 'Baja']);
  assert.deepEqual(rows.map(r => r[2]), ['18-07-2026', '18-07-2026', '18-07-2026']);
});

const missingReview = { inspectorId: undefined, inspectorNombre: undefined, fechaRevision: undefined, estadoRevision: undefined, inspector: 'Nombre anterior' };

test('R25 - Aprobada sin trazabilidad conserva su estado', async () => {
  const snapshot = await formatSnapshot();
  const rows = inspectionRows(snapshot, [{ ...missingReview, estado: 'Aprobada' }]);
  assert.equal(rows[0][2], 'Revisión sin trazabilidad');
  assertBadge(rows[0][4], 'Aprobada', 'badge-success');
});

test('R26 - Rechazada sin trazabilidad conserva su estado', async () => {
  const snapshot = await formatSnapshot();
  const rows = inspectionRows(snapshot, [{ ...missingReview, estado: 'Rechazada' }]);
  assert.equal(rows[0][2], 'Revisión sin trazabilidad');
  assertBadge(rows[0][4], 'Rechazada', 'badge-danger');
});

test('R27 - Representación de revisiones válidas, pendientes e históricas', async () => {
  const snapshot = await formatSnapshot();
  const rows = inspectionRows(snapshot, [
    { ...missingReview, estado: 'Pendiente' },
    { ...missingReview, estado: 'Aprobada', estadoRevision: 'Revisada', inspectorId: '3', inspectorNombre: 'Inspector Prueba', fechaRevision: '2026-07-18T12:00:00Z' },
    { ...missingReview, estado: 'Pendiente', estadoRevision: 'Revisada' },
    { ...missingReview, estado: 'Aprobada', inspectorId: '3', fechaRevision: 'invalid' },
    { ...missingReview, origen: 'legacy', inspector: 'Inspector histórico' },
    { ...missingReview, origen: 'legacy', inspector: '' },
  ]);
  assert.deepEqual(rows.map(r => r[2]), ['Pendiente de revisión', 'Inspector Prueba', 'Revisión sin trazabilidad', 'Revisión sin trazabilidad', 'Inspector histórico', 'No registrado']);
});

test('R28 - Sin saltos obligatorios y con protección de filas', async () => {
  const snapshot = await formatSnapshot();
  const html = createHTML(snapshot);
  assert.doesNotMatch(html, /(?:page-break-(?:before|after)\s*:\s*always|\bbreak-(?:before|after)\s*:\s*(?:page|always|left|right)|class=["'][^"']*\bpage-break\b)/i);
  assert.match(html, /thead\s*\{[^}]*display\s*:\s*table-header-group/);
  assert.match(html, /\btr\s*\{[^}]*page-break-inside\s*:\s*avoid/);
  for (const heading of ['Resumen', 'Estado de la flota', 'Vehículos', 'Tareas', 'Inspecciones', 'Personal']) {
    assert.ok(html.includes(`<h2>${heading}</h2>`));
  }
});

// ==========================================
// EJECUCIÓN DE PRUEBAS
// ==========================================

async function run() {
  let passed = 0;
  let failed = 0;

  console.log(
    "\n=========================================="
  );

  console.log(
    "FLEETCHECK - PERMISOS DE REPORTES"
  );

  console.log(
    "==========================================\n"
  );

  try {
    for (const entry of tests) {
      try {
        await entry.execute();

        passed++;

        console.log(
          `[OK] ${entry.name}`
        );
      } catch (error) {
        failed++;

        console.error(
          `[ERROR] ${entry.name}`
        );

        console.error(error);
      } finally {
        clearPendingFailure();
      }
    }

    console.log(
      "\n=========================================="
    );

    console.log(
      `Total: ${tests.length}`
    );

    console.log(
      `Aprobadas: ${passed}`
    );

    console.log(
      `Fallidas: ${failed}`
    );

    console.log(
      "==========================================\n"
    );

    if (failed > 0) {
      process.exitCode = 1;
    }
  } finally {
    try {
      await logout();
    } finally {
      restoreTestEnvironment();
    }
  }
}

run().catch((error) => {
  console.error(error);

  process.exitCode = 1;
});
