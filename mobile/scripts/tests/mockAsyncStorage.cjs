const storage = new Map();

let pendingFailure = null;

const operations = {
  getItem: 0,
  setItem: 0,
  removeItem: 0,
};

// ==========================================
// CONTROL DE FALLOS SIMULADOS
// ==========================================

function checkFailure(operation, key) {
  if (
    !pendingFailure ||
    pendingFailure.operation !== operation ||
    pendingFailure.key !== key
  ) {
    return;
  }

  pendingFailure.remaining--;

  if (pendingFailure.remaining > 0) {
    return;
  }

  const error = pendingFailure.error;

  pendingFailure = null;

  throw error;
}

// ==========================================
// ASYNC STORAGE SIMULADO
// ==========================================

const mockAsyncStorage = {
  async getItem(key) {
    operations.getItem++;

    checkFailure("getItem", key);

    return storage.has(key)
      ? storage.get(key)
      : null;
  },

  async setItem(key, value) {
    operations.setItem++;

    checkFailure("setItem", key);

    if (typeof value !== "string") {
      throw new Error(
        "AsyncStorage requiere valores de tipo string."
      );
    }

    storage.set(key, value);
  },

  async removeItem(key) {
    operations.removeItem++;

    checkFailure("removeItem", key);

    storage.delete(key);
  },

  async clear() {
    storage.clear();
  },

  async getAllKeys() {
    return Array.from(storage.keys());
  },
};

// ==========================================
// CONFIGURAR FALLOS
// ==========================================

function failOnOperation(
  operation,
  key,
  occurrence = 1,
  message = "Fallo de almacenamiento simulado."
) {
  const validOperations = [
    "getItem",
    "setItem",
    "removeItem",
  ];

  if (!validOperations.includes(operation)) {
    throw new Error(
      "La operación de almacenamiento no es válida."
    );
  }

  if (
    typeof key !== "string" ||
    !key.trim()
  ) {
    throw new Error(
      "La clave de almacenamiento no es válida."
    );
  }

  if (
    !Number.isSafeInteger(occurrence) ||
    occurrence < 1
  ) {
    throw new Error(
      "La ocurrencia debe ser un entero positivo."
    );
  }

  pendingFailure = {
    operation,
    key,
    remaining: occurrence,
    error: new Error(message),
  };
}

// ==========================================
// COMPATIBILIDAD CON PRUEBAS EXISTENTES
// ==========================================

function failNextWrite(
  key,
  message = "Fallo de almacenamiento simulado."
) {
  failOnOperation(
    "setItem",
    key,
    1,
    message
  );
}

// ==========================================
// NUEVOS MÉTODOS DE SIMULACIÓN
// ==========================================

function failNextRead(
  key,
  message = "Fallo de lectura simulado."
) {
  failOnOperation(
    "getItem",
    key,
    1,
    message
  );
}

function failNextRemove(
  key,
  message = "Fallo de eliminación simulado."
) {
  failOnOperation(
    "removeItem",
    key,
    1,
    message
  );
}

function failOnWrite(
  key,
  occurrence,
  message = "Fallo de escritura simulado."
) {
  failOnOperation(
    "setItem",
    key,
    occurrence,
    message
  );
}

function clearPendingFailure() {
  pendingFailure = null;
}

// ==========================================
// REINICIO DEL ENTORNO
// ==========================================

function resetStorage() {
  storage.clear();

  pendingFailure = null;

  operations.getItem = 0;
  operations.setItem = 0;
  operations.removeItem = 0;
}

// ==========================================
// INSPECCIÓN DEL ALMACENAMIENTO
// ==========================================

function getStorageSnapshot() {
  return Object.fromEntries(storage);
}

function getOperationCounts() {
  return { ...operations };
}

// ==========================================
// EXPORTACIONES
// ==========================================

module.exports = {
  mockAsyncStorage,

  failOnOperation,
  failNextWrite,
  failNextRead,
  failNextRemove,
  failOnWrite,
  clearPendingFailure,

  resetStorage,
  getStorageSnapshot,
  getOperationCounts,
};