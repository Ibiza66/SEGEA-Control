const Module = require("node:module");
const fs = require("node:fs");
const ts = require("typescript");

const {
  mockAsyncStorage,
} = require("./mockAsyncStorage.cjs");

const originalLoad = Module._load;
const originalTsLoader = require.extensions[".ts"];

let installed = false;

// Dependencias nativas no habilitadas
// en el entorno de pruebas de Node.js.
const blockedNativeModules = [
  "expo-file-system",
  "expo-document-picker",
  "expo-sharing",
  "expo-intent-launcher",
  "react-native",
];

function createNativeModuleMock(moduleName) {
  return new Proxy(
    {},
    {
      get(target, property) {
        if (property === "__esModule") {
          return false;
        }

        throw new Error(
          `Dependencia nativa no habilitada en pruebas: ${moduleName}.${String(property)}`
        );
      },
    }
  );
}

function installTestEnvironment() {
  if (installed) {
    return;
  }

  require.extensions[".ts"] = function (
    module,
    filename
  ) {
    const source = fs.readFileSync(
      filename,
      "utf8"
    );

    const result = ts.transpileModule(source, {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2020,
        esModuleInterop: true,
      },
      fileName: filename,
    });

    module._compile(
      result.outputText,
      filename
    );
  };

  Module._load = function (
    request,
    parent,
    isMain
  ) {
    // Sustituir AsyncStorage nativo.
    if (
      request ===
      "@react-native-async-storage/async-storage"
    ) {
      return mockAsyncStorage;
    }

    // Interceptar dependencias nativas de Expo.
    const blockedModule = blockedNativeModules.find(
      moduleName =>
        request === moduleName ||
        request.startsWith(`${moduleName}/`)
    );

    if (blockedModule) {
      return createNativeModuleMock(request);
    }

    return originalLoad.call(
      this,
      request,
      parent,
      isMain
    );
  };

  installed = true;
}

function restoreTestEnvironment() {
  if (!installed) {
    return;
  }

  Module._load = originalLoad;

  if (originalTsLoader) {
    require.extensions[".ts"] =
      originalTsLoader;
  } else {
    delete require.extensions[".ts"];
  }

  installed = false;
}

module.exports = {
  installTestEnvironment,
  restoreTestEnvironment,
};