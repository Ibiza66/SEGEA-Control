
const Module = require("node:module");

// ==========================================
// ESTADO DEL MOCK
// ==========================================

let installed = false;
let previousLoad = null;

let nextPdfId = 1;

const temporaryFiles = new Set();

const calls = [];

const defaultBehavior = {
  sharingAvailable: true,

  availabilityError: null,
  printError: null,
  shareError: null,
  deleteError: null,

  beforeAvailability: null,
  beforePrint: null,
  afterPrint: null,
  beforeShare: null,
  beforeDelete: null,
};

let behavior = {
  ...defaultBehavior,
};

// ==========================================
// REGISTRO DE OPERACIONES
// ==========================================

function clone(value) {
  return JSON.parse(
    JSON.stringify(value)
  );
}

function recordCall(method, args = {}) {
  calls.push({
    method,
    ...clone(args),
  });
}

function getPdfCalls(method) {
  const selected = method
    ? calls.filter(
        (call) =>
          call.method === method
      )
    : calls;

  return clone(selected);
}

function getTemporaryFiles() {
  return Array.from(
    temporaryFiles
  );
}

function hasTemporaryFile(uri) {
  return temporaryFiles.has(uri);
}

// ==========================================
// CONFIGURACIÓN DE COMPORTAMIENTO
// ==========================================

function configurePdfMock(options = {}) {
  for (const key of Object.keys(options)) {
    if (
      !Object.prototype.hasOwnProperty.call(
        defaultBehavior,
        key
      )
    ) {
      throw new Error(
        `Configuración PDF desconocida: ${key}`
      );
    }
  }

  behavior = {
    ...behavior,
    ...options,
  };
}

function resetPdfMock() {
  behavior = {
    ...defaultBehavior,
  };

  calls.length = 0;

  temporaryFiles.clear();

  nextPdfId = 1;
}

// ==========================================
// EXPO PRINT
// ==========================================

const mockPrint = {
  async printToFileAsync(options) {
    recordCall(
      "printToFileAsync",
      {
        options,
      }
    );

    if (
      typeof options?.html !== "string" ||
      !options.html.trim()
    ) {
      throw new Error(
        "El contenido HTML del PDF no es válido."
      );
    }

    if (behavior.beforePrint) {
      await behavior.beforePrint(
        options
      );
    }

    if (behavior.printError) {
      throw behavior.printError;
    }

    const uri =
      `file:///test/cache/report-${nextPdfId++}.pdf`;

    temporaryFiles.add(uri);

    const result = {
      uri,
      numberOfPages: 1,
    };

    if (behavior.afterPrint) {
      await behavior.afterPrint(
        result
      );
    }

    return result;
  },
};

// ==========================================
// EXPO SHARING
// ==========================================

const mockSharing = {
  async isAvailableAsync() {
    recordCall(
      "isAvailableAsync"
    );

    if (behavior.beforeAvailability) {
      await behavior.beforeAvailability();
    }

    if (behavior.availabilityError) {
      throw behavior.availabilityError;
    }

    return behavior.sharingAvailable;
  },

  async shareAsync(uri, options) {
    recordCall(
      "shareAsync",
      {
        uri,
        options,
      }
    );

    if (!temporaryFiles.has(uri)) {
      throw new Error(
        "El PDF que se intenta compartir no existe."
      );
    }

    if (behavior.beforeShare) {
      await behavior.beforeShare(
        uri,
        options
      );
    }

    if (behavior.shareError) {
      throw behavior.shareError;
    }
  },
};

// ==========================================
// EXPO FILE SYSTEM LEGACY
// ==========================================

const mockFileSystem = {
  async deleteAsync(uri, options = {}) {
    recordCall(
      "deleteAsync",
      {
        uri,
        options,
      }
    );

    if (behavior.beforeDelete) {
      await behavior.beforeDelete(
        uri,
        options
      );
    }

    if (behavior.deleteError) {
      throw behavior.deleteError;
    }

    if (
      !temporaryFiles.has(uri) &&
      !options.idempotent
    ) {
      throw new Error(
        "El archivo temporal no existe."
      );
    }

    temporaryFiles.delete(uri);
  },
};

// ==========================================
// INTERRUPCIONES ASÍNCRONAS CONTROLADAS
// ==========================================

function createDeferred() {
  let resolve;
  let reject;

  const promise = new Promise(
    (resolvePromise, rejectPromise) => {
      resolve = resolvePromise;
      reject = rejectPromise;
    }
  );

  return {
    promise,
    resolve,
    reject,
  };
}

// ==========================================
// INSTALACIÓN DE MOCKS NATIVOS
// ==========================================

function installPdfNativeMocks() {
  if (installed) {
    return;
  }

  previousLoad = Module._load;

  Module._load = function (
    request,
    parent,
    isMain
  ) {
    switch (request) {
      case "expo-print":
        return mockPrint;

      case "expo-sharing":
        return mockSharing;

      case "expo-file-system/legacy":
        return mockFileSystem;

      default:
        return previousLoad.call(
          this,
          request,
          parent,
          isMain
        );
    }
  };

  installed = true;
}

function restorePdfNativeMocks() {
  if (!installed) {
    return;
  }

  Module._load = previousLoad;

  previousLoad = null;

  installed = false;
}

// ==========================================
// EXPORTACIONES
// ==========================================

module.exports = {
  installPdfNativeMocks,
  restorePdfNativeMocks,

  configurePdfMock,
  resetPdfMock,

  getPdfCalls,
  getTemporaryFiles,
  hasTemporaryFile,

  createDeferred,
};
