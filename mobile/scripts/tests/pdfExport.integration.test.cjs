
const assert = require("node:assert/strict");

const {
  installTestEnvironment,
  restoreTestEnvironment,
} = require("./setupTestEnvironment.cjs");

const {
  installPdfNativeMocks,
  restorePdfNativeMocks,
  configurePdfMock,
  resetPdfMock,
  getPdfCalls,
  getTemporaryFiles,
  hasTemporaryFile,
  createDeferred,
} = require("./mockPdfNativeModules.cjs");

const {
  failNextRead,
  clearPendingFailure,
  getOperationCounts,
} = require("./mockAsyncStorage.cjs");

// ==========================================
// INSTALAR ENTORNO DE PRUEBAS
// ==========================================

installTestEnvironment();
installPdfNativeMocks();

const {
  REPORT_WORKER,
  REPORT_INSPECTOR,
  REPORT_SUPERVISOR,
  REPORT_ADMIN,
  seedReportStorage,
} = require("./reportFixtures.cjs");

const {
  login,
  logout,
  captureSessionCheck,
  getCurrentUser,
} = require("../../src/services/auth.service.ts");

const {
  generateReportPDF,
} = require("../../src/services/pdf.service.ts");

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

  resetPdfMock();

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
}

// ==========================================
// FUNCIONES DE VERIFICACIÓN
// ==========================================

function assertCallCount(
  method,
  expectedCount
) {
  assert.equal(
    getPdfCalls(method).length,
    expectedCount,
    `Cantidad incorrecta de llamadas a ${method}`
  );
}

function assertCallSequence(expected) {
  assert.deepEqual(
    getPdfCalls().map(
      (call) => call.method
    ),
    expected
  );
}

function assertNoGeneratedPDF() {
  assertCallCount(
    "printToFileAsync",
    0
  );

  assertCallCount(
    "shareAsync",
    0
  );

  assertCallCount(
    "deleteAsync",
    0
  );

  assert.deepEqual(
    getTemporaryFiles(),
    []
  );
}

function getGeneratedHTML() {
  const printCalls =
    getPdfCalls("printToFileAsync");

  assert.equal(
    printCalls.length,
    1
  );

  const html =
    printCalls[0].options.html;

  assert.equal(
    typeof html,
    "string"
  );

  assert.ok(html.trim());

  return html;
}

function assertHTMLContent(
  html,
  value,
  expected
) {
  assert.equal(
    html.includes(value),
    expected,
    `Presencia incorrecta de contenido: ${value}`
  );
}


function assertSuccessfulExport(title) {
  const expectedHtmlTitles = {
    "Reporte personal de inspecciones":
      "REPORTE PERSONAL DE INSPECCIONES",

    "Reporte de inspecciones":
      "REPORTE DE INSPECCIONES",

    "Reporte operacional de inspecciones":
      "REPORTE OPERACIONAL",

    "Reporte general":
      "REPORTE GENERAL",
  };

  const expectedHtmlTitle =
    expectedHtmlTitles[title];

  assert.ok(
    expectedHtmlTitle,
    `Título de reporte desconocido: ${title}`
  );

  // Verificar secuencia de operaciones.
  assertCallSequence([
    "isAvailableAsync",
    "printToFileAsync",
    "shareAsync",
  ]);

  const share =
    getPdfCalls("shareAsync")[0];

  // Verificar formato del archivo.
  assert.equal(
    share.options.mimeType,
    "application/pdf"
  );

  // Verificar título de compartición.
  assert.equal(
    share.options.dialogTitle,
    title
  );

  assert.equal(
    share.options.UTI,
    "com.adobe.pdf"
  );

  // Verificar conservación del PDF.
  assert.equal(
    hasTemporaryFile(share.uri),
    true
  );

  assert.deepEqual(
    getTemporaryFiles(),
    [share.uri]
  );

  // Obtener HTML generado.
  const html = getGeneratedHTML();

  // Extraer exactamente el título
  // principal de la plantilla.
  const titleMatches = [
    ...html.matchAll(
      /<div\s+class="logo"\s*>\s*([^<]+?)\s*<\/div>/g
    ),
  ];

  assert.equal(
    titleMatches.length,
    1,
    "El PDF debe contener un único título principal."
  );

  const actualHtmlTitle =
    titleMatches[0][1].trim();

  // Verificar título real del documento.
  assert.equal(
    actualHtmlTitle,
    expectedHtmlTitle,
    "El título HTML no corresponde al reporte autorizado."
  );

  return html;
}


function assertGeneralContent(
  html,
  expected
) {
  for (const value of [
    "REPORT-PRIVATE-BRAND",
    "REPORT-PRIVATE-MODEL",
    "REPORT-PRIVATE-TASK",
    "REPORT-PRIVATE-MEMBER",
  ]) {
    assertHTMLContent(
      html,
      value,
      expected
    );
  }
}

// ==========================================
// P01 — SIN SESIÓN
// ==========================================

test(
  "P01 - Exportación sin sesión bloqueada",
  async () => {
    await prepareTest();

    const before =
      getOperationCounts();

    await assert.rejects(
      () => generateReportPDF(),
      /No tienes permisos/
    );

    assert.deepEqual(
      getPdfCalls(),
      []
    );

    assertNoGeneratedPDF();

    assert.deepEqual(
      getOperationCounts(),
      before
    );
  }
);

// ==========================================
// P02 — TRABAJADOR
// ==========================================

test(
  "P02 - Exportación personal del trabajador",
  async () => {
    await prepareTest(REPORT_WORKER);

    await generateReportPDF();

    const html =
      assertSuccessfulExport(
        "Reporte personal de inspecciones"
      );

    assertHTMLContent(
      html,
      "Trabajador Prueba",
      true
    );

    assertHTMLContent(
      html,
      "Otro Trabajador",
      false
    );

    assertHTMLContent(
      html,
      "Inspector histórico de prueba",
      false
    );

    assertGeneralContent(
      html,
      false
    );
  }
);

// ==========================================
// P03 — INSPECTOR
// ==========================================

test(
  "P03 - Exportación del inspector",
  async () => {
    await prepareTest(REPORT_INSPECTOR);

    await generateReportPDF();

    const html =
      assertSuccessfulExport(
        "Reporte de inspecciones"
      );

    assertHTMLContent(
      html,
      "Trabajador Prueba",
      true
    );

    assertHTMLContent(
      html,
      "Otro Trabajador",
      true
    );

    assertHTMLContent(
      html,
      "Inspector histórico de prueba",
      true
    );

    assertGeneralContent(
      html,
      false
    );
  }
);

// ==========================================
// P04 — SUPERVISOR
// ==========================================

test(
  "P04 - Exportación operacional del supervisor",
  async () => {
    await prepareTest(REPORT_SUPERVISOR);

    await generateReportPDF();

    const html =
      assertSuccessfulExport(
        "Reporte operacional de inspecciones"
      );

    assertHTMLContent(
      html,
      "Trabajador Prueba",
      true
    );

    assertHTMLContent(
      html,
      "Otro Trabajador",
      true
    );

    assertHTMLContent(
      html,
      "Inspector histórico de prueba",
      false
    );

    assertGeneralContent(
      html,
      false
    );
  }
);

// ==========================================
// P05 — ADMINISTRADOR
// ==========================================

test(
  "P05 - Exportación general del administrador",
  async () => {
    await prepareTest(REPORT_ADMIN);

    await generateReportPDF();

    const html =
      assertSuccessfulExport(
        "Reporte general"
      );

    assertGeneralContent(
      html,
      true
    );

    assertHTMLContent(
      html,
      "Trabajador Prueba",
      true
    );

    assertHTMLContent(
      html,
      "Otro Trabajador",
      true
    );

    assertHTMLContent(
      html,
      "Inspector histórico de prueba",
      true
    );
  }
);

// ==========================================
// P06 — COMPARTICIÓN NO DISPONIBLE
// ==========================================

test(
  "P06 - Dispositivo sin capacidad de compartir",
  async () => {
    await prepareTest(REPORT_ADMIN);

    configurePdfMock({
      sharingAvailable: false,
    });

    const before =
      getOperationCounts();

    await assert.rejects(
      () => generateReportPDF(),
      /no permite compartir archivos PDF/
    );

    assertCallSequence([
      "isAvailableAsync",
    ]);

    assertNoGeneratedPDF();

    assert.deepEqual(
      getOperationCounts(),
      before
    );
  }
);

// ==========================================
// P07 — EXPORTACIONES SIMULTÁNEAS
// ==========================================

test(
  "P07 - Exportaciones simultáneas bloqueadas",
  async () => {
    await prepareTest(REPORT_ADMIN);

    const entered =
      createDeferred();

    const release =
      createDeferred();

    configurePdfMock({
      beforePrint: async () => {
        entered.resolve();

        await release.promise;
      },
    });

    const firstExport =
      generateReportPDF();

    // Evita esperar indefinidamente si
    // la primera exportación falla antes
    // de alcanzar la generación del PDF.
    try {
      await Promise.race([
        entered.promise,
        firstExport.then(() => {
          throw new Error(
            "La exportación terminó sin alcanzar la pausa."
          );
        }),
      ]);

      await assert.rejects(
        () => generateReportPDF(),
        /Ya existe un reporte en proceso/
      );

      assertCallCount(
        "printToFileAsync",
        1
      );

      assertCallCount(
        "shareAsync",
        0
      );
    } finally {
      release.resolve();

      await firstExport;
    }

    assertSuccessfulExport(
      "Reporte general"
    );
  }
);

// ==========================================
// P08 — FALLOS DE CARGA
// ==========================================

test(
  "P08 - Fallos durante la carga de datos",
  async () => {
    for (const key of [
      "inspections",
      "vehicles",
      "tasks",
      "members",
    ]) {
      await prepareTest(REPORT_ADMIN);

      failNextRead(
        key,
        `Fallo PDF en ${key}`
      );

      await assert.rejects(
        () => generateReportPDF(),
        new RegExp(
          `Fallo PDF en ${key}`
        )
      );

      assertCallSequence([
        "isAvailableAsync",
      ]);

      assertNoGeneratedPDF();
    }
  }
);

// ==========================================
// P09 — FALLO DE GENERACIÓN
// ==========================================

test(
  "P09 - Fallo durante la generación del PDF",
  async () => {
    await prepareTest(REPORT_ADMIN);

    const expectedError =
      new Error(
        "Fallo de generación simulado."
      );

    configurePdfMock({
      printError: expectedError,
    });

    await assert.rejects(
      () => generateReportPDF(),
      (error) =>
        error === expectedError
    );

    assertCallSequence([
      "isAvailableAsync",
      "printToFileAsync",
    ]);

    assertCallCount(
      "shareAsync",
      0
    );

    assertCallCount(
      "deleteAsync",
      0
    );

    assert.deepEqual(
      getTemporaryFiles(),
      []
    );
  }
);

// ==========================================
// P10 — CAMBIO DE SESIÓN
// ==========================================

test(
  "P10 - Cambio de sesión durante la generación",
  async () => {
    await prepareTest(REPORT_ADMIN);

    configurePdfMock({
      beforePrint: async () => {
        await login(
          REPORT_WORKER.correo,
          PASSWORD
        );
      },
    });

    await assert.rejects(
      () => generateReportPDF(),
      /La sesión cambió/
    );

    assert.equal(
      getCurrentUser()?.id,
      REPORT_WORKER.id
    );

    assertCallSequence([
      "isAvailableAsync",
      "printToFileAsync",
      "deleteAsync",
    ]);

    assertCallCount(
      "shareAsync",
      0
    );

    assert.deepEqual(
      getTemporaryFiles(),
      []
    );
  }
);

// ==========================================
// P11 — CIERRE DE SESIÓN
// ==========================================

test(
  "P11 - Cierre de sesión durante la generación",
  async () => {
    await prepareTest(REPORT_ADMIN);

    configurePdfMock({
      beforePrint: async () => {
        await logout();
      },
    });

    await assert.rejects(
      () => generateReportPDF(),
      /No tienes permisos/
    );

    assert.equal(
      getCurrentUser(),
      null
    );

    assertCallSequence([
      "isAvailableAsync",
      "printToFileAsync",
      "deleteAsync",
    ]);

    assertCallCount(
      "shareAsync",
      0
    );

    assert.deepEqual(
      getTemporaryFiles(),
      []
    );
  }
);

// ==========================================
// P12 — ELIMINACIÓN DE PDF TEMPORAL
// ==========================================

test(
  "P12 - PDF no compartido se elimina correctamente",
  async () => {
    await prepareTest(REPORT_ADMIN);

    let generatedUri = null;

    configurePdfMock({
      afterPrint: async (result) => {
        generatedUri = result.uri;

        assert.equal(
          hasTemporaryFile(generatedUri),
          true
        );

        await logout();
      },
    });

    await assert.rejects(
      () => generateReportPDF(),
      /No tienes permisos/
    );

    assert.ok(generatedUri);

    assertCallCount(
      "deleteAsync",
      1
    );

    const deletion =
      getPdfCalls("deleteAsync")[0];

    assert.equal(
      deletion.uri,
      generatedUri
    );

    assert.deepEqual(
      deletion.options,
      {
        idempotent: true,
      }
    );

    assert.equal(
      hasTemporaryFile(generatedUri),
      false
    );

    assertCallCount(
      "shareAsync",
      0
    );
  }
);

// ==========================================
// P13 — FALLO DE LIMPIEZA
// ==========================================

test(
  "P13 - Fallo de limpieza conserva el error original",
  async () => {
    await prepareTest(REPORT_ADMIN);

    const cleanupError =
      new Error(
        "Fallo de eliminación simulado."
      );

    const warnings = [];

    const originalWarn =
      console.warn;

    configurePdfMock({
      afterPrint: async () => {
        await logout();
      },

      deleteError: cleanupError,
    });

    console.warn = (...args) => {
      warnings.push(args);
    };

    try {
      await assert.rejects(
        () => generateReportPDF(),
        /No tienes permisos/
      );
    } finally {
      console.warn =
        originalWarn;
    }

    assertCallCount(
      "deleteAsync",
      1
    );

    assertCallCount(
      "shareAsync",
      0
    );

    assert.equal(
      getTemporaryFiles().length,
      1
    );

    assert.equal(
      warnings.length,
      1
    );

    assert.match(
      String(warnings[0][0]),
      /No se pudo eliminar el PDF temporal/
    );

    assert.equal(
      warnings[0][1],
      cleanupError
    );
  }
);

// ==========================================
// P14 — FALLO DE COMPARTICIÓN
// ==========================================

test(
  "P14 - Fallo durante la compartición",
  async () => {
    await prepareTest(REPORT_ADMIN);

    const expectedError =
      new Error(
        "Fallo de compartición simulado."
      );

    configurePdfMock({
      shareError: expectedError,
    });

    await assert.rejects(
      () => generateReportPDF(),
      (error) =>
        error === expectedError
    );

    assertCallSequence([
      "isAvailableAsync",
      "printToFileAsync",
      "shareAsync",
    ]);

    assertCallCount(
      "deleteAsync",
      0
    );

    const share =
      getPdfCalls("shareAsync")[0];

    assert.equal(
      hasTemporaryFile(share.uri),
      true
    );
  }
);

// ==========================================
// P15 — CONSERVACIÓN DE PDF
// ==========================================

test(
  "P15 - PDF entregado al sistema se conserva",
  async () => {
    await prepareTest(REPORT_ADMIN);

    let sharedUri = null;

    configurePdfMock({
      beforeShare: async (uri) => {
        sharedUri = uri;

        assert.equal(
          hasTemporaryFile(uri),
          true
        );
      },
    });

    await generateReportPDF();

    assertSuccessfulExport(
      "Reporte general"
    );

    assert.ok(sharedUri);

    assert.equal(
      hasTemporaryFile(sharedUri),
      true
    );

    assertCallCount(
      "deleteAsync",
      0
    );
  }
);

// ==========================================
// P16 — RECUPERACIÓN DE EXPORTACIÓN
// ==========================================

test(
  "P16 - Nueva exportación después de distintos fallos",
  async () => {
    const cases = [
      {
        name: "Disponibilidad",

        options: {
          availabilityError:
            new Error(
              "Fallo de disponibilidad."
            ),
        },

        expected:
          /Fallo de disponibilidad/,
      },

      {
        name: "Dispositivo incompatible",

        options: {
          sharingAvailable: false,
        },

        expected:
          /no permite compartir archivos PDF/,
      },

      {
        name: "Generación",

        options: {
          printError:
            new Error(
              "Fallo de impresión."
            ),
        },

        expected:
          /Fallo de impresión/,
      },

      {
        name: "Compartición",

        options: {
          shareError:
            new Error(
              "Fallo de compartición."
            ),
        },

        expected:
          /Fallo de compartición/,
      },

      {
        name: "Cambio de sesión",

        options: {
          afterPrint: async () => {
            await login(
              REPORT_WORKER.correo,
              PASSWORD
            );
          },
        },

        expected:
          /La sesión cambió/,
      },

      {
        name: "Cierre de sesión",

        options: {
          afterPrint: async () => {
            await logout();
          },
        },

        expected:
          /No tienes permisos/,
      },
    ];

    for (const entry of cases) {
      await prepareTest(REPORT_ADMIN);

      configurePdfMock(
        entry.options
      );

      await assert.rejects(
        () => generateReportPDF(),
        entry.expected,
        entry.name
      );

      // Reinicia únicamente el mock.
      // No reinicia el servicio PDF ni
      // su bloqueo interno de exportación.
      resetPdfMock();

      await login(
        REPORT_ADMIN.correo,
        PASSWORD
      );

      await generateReportPDF();

      assertSuccessfulExport(
        "Reporte general"
      );
    }

    // Recuperación adicional después de
    // un fallo de lectura de almacenamiento.
    await prepareTest(REPORT_ADMIN);

    failNextRead(
      "inspections",
      "Fallo de lectura para recuperación."
    );

    await assert.rejects(
      () => generateReportPDF(),
      /Fallo de lectura para recuperación/
    );

    resetPdfMock();

    await generateReportPDF();

    assertSuccessfulExport(
      "Reporte general"
    );
  }
);

// ==========================================
// P17 — CAMBIO DE SESIÓN EN DISPONIBILIDAD
// ==========================================

test(
  "P17 - Cambio de sesión durante consulta de disponibilidad",
  async () => {
    await prepareTest(REPORT_ADMIN);

    configurePdfMock({
      beforeAvailability: async () => {
        await login(
          REPORT_WORKER.correo,
          PASSWORD
        );
      },
    });

    await assert.rejects(
      () => generateReportPDF(),
      /La sesión cambió/
    );

    assert.equal(
      getCurrentUser()?.id,
      REPORT_WORKER.id
    );

    assertCallSequence([
      "isAvailableAsync",
    ]);

    assertNoGeneratedPDF();

    // Comprobar recuperación con el nuevo usuario.
    resetPdfMock();

    await generateReportPDF();

    const html =
      assertSuccessfulExport(
        "Reporte personal de inspecciones"
      );

    assertGeneralContent(
      html,
      false
    );

    assertHTMLContent(
      html,
      "Otro Trabajador",
      false
    );

    assertHTMLContent(
      html,
      "Inspector histórico de prueba",
      false
    );
  }
);

// ==========================================
// P18 — CIERRE DE SESIÓN EN DISPONIBILIDAD
// ==========================================

test(
  "P18 - Cierre de sesión durante consulta de disponibilidad",
  async () => {
    await prepareTest(REPORT_ADMIN);

    configurePdfMock({
      beforeAvailability: async () => {
        await logout();
      },
    });

    await assert.rejects(
      () => generateReportPDF(),
      /No tienes permisos/
    );

    assert.equal(
      getCurrentUser(),
      null
    );

    assertCallSequence([
      "isAvailableAsync",
    ]);

    assertNoGeneratedPDF();

    // Una nueva exportación sin sesión
    // también debe quedar bloqueada.
    resetPdfMock();

    await assert.rejects(
      () => generateReportPDF(),
      /No tienes permisos/
    );

    assert.deepEqual(
      getPdfCalls(),
      []
    );

    // Recuperar después de iniciar sesión.
    await login(
      REPORT_ADMIN.correo,
      PASSWORD
    );

    await generateReportPDF();

    assertSuccessfulExport(
      "Reporte general"
    );
  }
);

// ==========================================
// P19 — CONCURRENCIA DURANTE COMPARTICIÓN
// ==========================================

test(
  "P19 - Exportación bloqueada durante compartición",
  async () => {
    await prepareTest(REPORT_ADMIN);

    const entered =
      createDeferred();

    const release =
      createDeferred();

    configurePdfMock({
      beforeShare: async () => {
        entered.resolve();

        await release.promise;
      },
    });

    const firstExport =
      generateReportPDF();

    try {
      await Promise.race([
        entered.promise,
        firstExport.then(() => {
          throw new Error(
            "La exportación terminó sin alcanzar la compartición."
          );
        }),
      ]);

      const callsBefore =
        getPdfCalls();

      const filesBefore =
        getTemporaryFiles();

      await assert.rejects(
        () => generateReportPDF(),
        /Ya existe un reporte en proceso/
      );

      assert.deepEqual(
        getPdfCalls(),
        callsBefore
      );

      assert.deepEqual(
        getTemporaryFiles(),
        filesBefore
      );

      assertCallCount(
        "printToFileAsync",
        1
      );

      assertCallCount(
        "shareAsync",
        1
      );

      assertCallCount(
        "deleteAsync",
        0
      );
    } finally {
      release.resolve();

      await firstExport;
    }

    assertSuccessfulExport(
      "Reporte general"
    );
  }
);

// ==========================================
// P20 — RECUPERACIÓN TRAS FALLO DE LIMPIEZA
// ==========================================

test(
  "P20 - Recuperación después de fallo de eliminación",
  async () => {
    await prepareTest(REPORT_ADMIN);

    const cleanupError =
      new Error(
        "Fallo de limpieza para recuperación."
      );

    const warnings = [];

    const originalWarn =
      console.warn;

    configurePdfMock({
      afterPrint: async () => {
        await logout();
      },

      deleteError: cleanupError,
    });

    console.warn = (...args) => {
      warnings.push(args);
    };

    try {
      await assert.rejects(
        () => generateReportPDF(),
        /No tienes permisos/
      );
    } finally {
      console.warn =
        originalWarn;
    }

    assertCallCount(
      "deleteAsync",
      1
    );

    assertCallCount(
      "shareAsync",
      0
    );

    assert.equal(
      warnings.length,
      1
    );

    assert.equal(
      warnings[0][1],
      cleanupError
    );

    const remainingFiles =
      getTemporaryFiles();

    assert.equal(
      remainingFiles.length,
      1
    );

    const orphanUri =
      remainingFiles[0];

    // Restaurar el comportamiento del mock
    // sin eliminar los archivos existentes.
    configurePdfMock({
      afterPrint: null,
      deleteError: null,
    });

    await login(
      REPORT_ADMIN.correo,
      PASSWORD
    );

    // El servicio debe permitir otra exportación.
    await generateReportPDF();

    assertCallSequence([
      "isAvailableAsync",
      "printToFileAsync",
      "deleteAsync",
      "isAvailableAsync",
      "printToFileAsync",
      "shareAsync",
    ]);

    const share =
      getPdfCalls("shareAsync")[0];

    assert.notEqual(
      share.uri,
      orphanUri
    );

    assert.equal(
      hasTemporaryFile(share.uri),
      true
    );

    // El archivo huérfano permanece porque
    // todavía no existe limpieza diferida.
    assert.equal(
      hasTemporaryFile(orphanUri),
      true
    );

    assert.equal(
      getTemporaryFiles().length,
      2
    );

    assert.equal(
      share.options.dialogTitle,
      "Reporte general"
    );
  }
);

// ==========================================
// P21 — EXPORTACIONES CONSECUTIVAS
// ==========================================

test(
  "P21 - Exportaciones consecutivas generan archivos independientes",
  async () => {
    await prepareTest(REPORT_ADMIN);

    await generateReportPDF();

    const firstShare =
      getPdfCalls("shareAsync")[0];

    assert.ok(firstShare.uri);

    assert.equal(
      hasTemporaryFile(firstShare.uri),
      true
    );

    // No reiniciar el mock ni el servicio.
    await generateReportPDF();

    assertCallSequence([
      "isAvailableAsync",
      "printToFileAsync",
      "shareAsync",
      "isAvailableAsync",
      "printToFileAsync",
      "shareAsync",
    ]);

    const shares =
      getPdfCalls("shareAsync");

    assert.equal(
      shares.length,
      2
    );

    const secondShare =
      shares[1];

    assert.notEqual(
      firstShare.uri,
      secondShare.uri
    );

    assert.deepEqual(
      getTemporaryFiles().sort(),
      [
        firstShare.uri,
        secondShare.uri,
      ].sort()
    );

    for (const share of shares) {
      assert.equal(
        hasTemporaryFile(share.uri),
        true
      );

      assert.equal(
        share.options.mimeType,
        "application/pdf"
      );

      assert.equal(
        share.options.dialogTitle,
        "Reporte general"
      );
    }

    assertCallCount(
      "deleteAsync",
      0
    );
  }
);

for (const [name, hook] of [
  ["P22 - Reingreso de la misma cuenta durante disponibilidad", "beforeAvailability"],
  ["P23 - Reingreso de la misma cuenta durante impresión", "beforePrint"],
]) {
  test(name, async () => {
    await prepareTest(REPORT_WORKER);
    const originalSession = captureSessionCheck();
    configurePdfMock({
      [hook]: async () => {
        await logout();
        await login(REPORT_WORKER.correo, PASSWORD);
      },
    });

    await assert.rejects(generateReportPDF(), /La sesión cambió/);
    assert.throws(originalSession, /La sesión cambió/);
    assert.equal(getCurrentUser()?.id, REPORT_WORKER.id);
    assertCallSequence(hook === "beforePrint"
      ? ["isAvailableAsync", "printToFileAsync", "deleteAsync"]
      : ["isAvailableAsync"]);
    assert.deepEqual(getTemporaryFiles(), []);

    // Reintentar en la sesión nueva sin reiniciar el servicio ni el historial.
    configurePdfMock({ [hook]: null });
    await generateReportPDF();
    assertCallCount("shareAsync", 1);
    assertCallCount("printToFileAsync", hook === "beforePrint" ? 2 : 1);
    assert.equal(getTemporaryFiles().length, 1);
  });
}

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
    "FLEETCHECK - EXPORTACIÓN PDF"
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
      restorePdfNativeMocks();

      restoreTestEnvironment();
    }
  }
}

run().catch((error) => {
  console.error(error);

  process.exitCode = 1;
});
