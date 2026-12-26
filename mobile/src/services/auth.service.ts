
import AsyncStorage from "@react-native-async-storage/async-storage";

import { User } from "../types/User";

const SESSION_KEY = "segea_user_session";

let currentUser: User | null = null;

interface TestAccount {
  user: User;
  password: string;
}

// Cuentas ficticias exclusivamente para desarrollo
const testAccounts: TestAccount[] = [
  {
    user: {
      id: "1",
      nombre: "Administrador",
      apellido: "SEGEA",
      correo: "admin@segea.cl",
      rol: "administrador",
      activo: true,
    },
    password: "123456",
  },
  {
    user: {
      id: "2",
      nombre: "Trabajador",
      apellido: "Prueba",
      correo: "trabajador@segea.cl",
      rol: "trabajador",
      activo: true,
    },
    password: "123456",
  },
  {
    user: {
      id: "3",
      nombre: "Inspector",
      apellido: "Prueba",
      correo: "inspector@segea.cl",
      rol: "inspector",
      activo: true,
    },
    password: "123456",
  },
  {
    user: {
      id: "4",
      nombre: "Supervisor",
      apellido: "Prueba",
      correo: "supervisor@segea.cl",
      rol: "supervisor",
      activo: true,
    },
    password: "123456",
  },
];

// Crear una copia independiente del usuario
function cloneUser(user: User): User {
  return { ...user };
}

// Iniciar sesión
export async function login(
  correo: string,
  password: string
): Promise<User | null> {
  const normalizedEmail = correo.trim().toLowerCase();

  const account = testAccounts.find(
    (account) =>
      account.user.correo === normalizedEmail &&
      account.password === password &&
      account.user.activo
  );

  if (!account) {
    return null;
  }

  const user = cloneUser(account.user);

  await AsyncStorage.setItem(
    SESSION_KEY,
    JSON.stringify({ userId: user.id })
  );

  currentUser = user;

  return cloneUser(currentUser);
}

// Recuperar sesión al iniciar la aplicación
export async function loadSession(): Promise<User | null> {
  currentUser = null;

  const data = await AsyncStorage.getItem(SESSION_KEY);

  if (!data) {
    return null;
  }

  try {
    const session = JSON.parse(data);

    const account = testAccounts.find(
      (account) =>
        account.user.id === session?.userId &&
        account.user.activo
    );

    if (!account) {
      await AsyncStorage.removeItem(SESSION_KEY);
      return null;
    }

    currentUser = cloneUser(account.user);

    return cloneUser(currentUser);
  } catch {
    await AsyncStorage.removeItem(SESSION_KEY);
    return null;
  }
}

// Obtener una copia independiente del usuario actual
export function getCurrentUser(): User | null {
  return currentUser
    ? cloneUser(currentUser)
    : null;
}

// Detecta incluso cerrar y volver a iniciar sesión con la misma cuenta
// mientras una operación espera al almacenamiento. No expone el usuario interno.
export function captureSessionCheck() {
  const session = currentUser;
  return () => {
    if (!session?.activo || currentUser !== session) {
      throw new Error("La sesión cambió durante la operación.");
    }
  };
}

// Comprobar si existe una sesión activa
export function isAuthenticated(): boolean {
  return currentUser !== null && currentUser.activo;
}

// Cerrar sesión
export async function logout(): Promise<void> {
  await AsyncStorage.removeItem(SESSION_KEY);

  currentUser = null;
}
