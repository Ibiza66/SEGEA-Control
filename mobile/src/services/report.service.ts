
import {
  getCurrentUser,
} from "./auth.service";

import {
  getVisibleInspections,
  loadInspections,
} from "./inspection.service";

import {
  getVehicles,
  loadVehicles,
} from "./vehicle.service";

import {
  getTasks,
  loadTasks,
} from "./task.service";

import {
  getMembers,
  loadMembers,
} from "./member.service";

import {
  canAccessReports,
  canIncludeVehicleInventory,
  canIncludeTasks,
  canIncludeMembers,
  getReportScope,
  getReportTitle,
} from "../utils/reportPermissions";

import type {
  ReportScope,
} from "../utils/reportPermissions";

import type { User } from "../types/User";
import type { Vehicle } from "../types/Vehicle";
import type { Task } from "../types/Task";
import type { Inspection } from "../types/Inspection";
import type { Member } from "../types/Member";

export interface ReportSnapshot {
  user: User;
  scope: ReportScope;
  title: string;
  generatedAt: string;

  vehicles: Vehicle[];
  tasks: Task[];
  inspections: Inspection[];
  members: Member[];
}

export function requireReportSession(): User {
  const user = getCurrentUser();

  if (!user || !canAccessReports(user)) {
    throw new Error(
      "No tienes permisos para acceder a los reportes."
    );
  }

  return user;
}

export function isReportSessionValid(
  initialUser: User
): boolean {
  const currentUser = getCurrentUser();

  return (
    !!currentUser?.activo &&
    canAccessReports(currentUser) &&
    currentUser.id === initialUser.id &&
    currentUser.rol === initialUser.rol
  );
}

export function verifyReportSession(
  initialUser: User
): User {
  const currentUser = requireReportSession();

  if (
    currentUser.id !== initialUser.id ||
    currentUser.rol !== initialUser.rol
  ) {
    throw new Error(
      "La sesión cambió durante la carga del reporte."
    );
  }

  return currentUser;
}

function cloneReportData<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

export async function loadReportSnapshot(): Promise<ReportSnapshot> {
  const initialUser = requireReportSession();

  await loadInspections();

  verifyReportSession(initialUser);

  if (canIncludeVehicleInventory(initialUser)) {
    await loadVehicles();

    verifyReportSession(initialUser);
  }

  if (canIncludeTasks(initialUser)) {
    await loadTasks();

    verifyReportSession(initialUser);
  }

  if (canIncludeMembers(initialUser)) {
    await loadMembers();

    verifyReportSession(initialUser);
  }

  const currentUser =
    verifyReportSession(initialUser);

  const scope = getReportScope(currentUser);

  if (!scope) {
    throw new Error(
      "No se pudo determinar el alcance del reporte."
    );
  }

  const inspections =
    getVisibleInspections();

  const vehicles =
    canIncludeVehicleInventory(currentUser)
      ? getVehicles()
      : [];

  const tasks =
    canIncludeTasks(currentUser)
      ? getTasks()
      : [];

  const members =
    canIncludeMembers(currentUser)
      ? getMembers()
      : [];

  verifyReportSession(initialUser);

  return {
    user: currentUser,
    scope,
    title: getReportTitle(currentUser),
    generatedAt: new Date().toISOString(),

    vehicles: cloneReportData(vehicles),
    tasks: cloneReportData(tasks),
    inspections: cloneReportData(inspections),
    members: cloneReportData(members),
  };
}
