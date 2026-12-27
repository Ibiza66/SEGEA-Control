
import AsyncStorage from "@react-native-async-storage/async-storage";
import { isLegacyInspection } from "../utils/inspectionPermissions";
import { validStoredIdentity } from "../utils/inspectionVehicleIdentity";
import type { ReportVehicleIdentity } from "../types/ReportVehicleIdentity";
import {
  captureSessionCheck,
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
  readonly vehicleIdentities: Readonly<Partial<Record<string, ReportVehicleIdentity>>>;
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

function validReference(id: unknown): id is string {
  return typeof id === "string" && id.length > 0 && id.trim() === id;
}

type Descriptor = Partial<Pick<Vehicle, "patente" | "marca" | "modelo">>;

function resolveIdentity(
  inspection: Inspection,
  matches: Map<string, Descriptor | null>
): ReportVehicleIdentity {
  const { vehicleId } = inspection;
  if (!validReference(vehicleId)) return { status: "unidentified" };
  const inconsistent = { status: "inconsistent", vehicleId } as const;
  const stored = inspection.identidadVehicular;
  if (stored !== undefined && !validStoredIdentity(inspection)) return inconsistent;
  if (!stored && isLegacyInspection(inspection)) return { status: "historical_incomplete", vehicleId };

  const match = stored ?? matches.get(vehicleId);
  if (match === undefined) return { status: "unavailable", vehicleId };
  if (!match) return inconsistent;
  const { patente, marca, modelo } = match;
  if ([patente, marca, modelo].some(field => field != null && typeof field !== "string")) {
    return inconsistent;
  }
  const plate = patente?.trim();
  const brand = marca?.trim();
  const model = modelo?.trim();
  const fields = plate
    ? { patente: plate, ...(brand && { marca: brand }), ...(model && { modelo: model }) }
    : brand ? { marca: brand, ...(model && { modelo: model }) }
    : model ? { modelo: model } : null;
  if (!fields) return inconsistent;
  return {
    status: "resolved",
    vehicleId,
    identity: Object.freeze({
      source: stored ? "inspection_snapshot" as const : "current_vehicle" as const,
      vehicleId, ...fields,
    }),
  };
}

// Privado de este servicio. Solo recibe copias de getVisibleInspections().
// AsyncStorage no filtra filas. Nunca inicializar ni poblar el inventario global aquí.
async function projectIdentities(
  inspections: readonly Inspection[],
  inventory: readonly Vehicle[] | undefined,
  verify: () => void
): Promise<ReportSnapshot["vehicleIdentities"]> {
  const allowed = new Set(inspections.filter(i =>
    i.identidadVehicular === undefined && !isLegacyInspection(i))
    .map(i => i.vehicleId).filter(validReference));
  const matches = new Map<string, Descriptor | null>();
  if (allowed.size) {
    let rows: unknown = inventory;
    if (!inventory) {
      const raw = await AsyncStorage.getItem("vehicles");
      verify();
      try {
        rows = raw === null ? [] : JSON.parse(raw);
      } catch {
        // El diagnóstico del analizador puede contener parte del inventario.
        throw new Error("El almacenamiento de vehículos no es válido.");
      }
    }
    if (!Array.isArray(rows)) throw new Error("El almacenamiento de vehículos no es válido.");
    for (const row of rows) {
      if (!validReference(row?.id) || !allowed.has(row.id)) continue;
      // null marca una asociación no única, incluso ante tres o más coincidencias.
      matches.set(row.id, matches.has(row.id) ? null : {
        patente: row.patente, marca: row.marca, modelo: row.modelo,
      });
    }
  }

  const projection: Record<string, ReportVehicleIdentity> = Object.create(null);
  for (const inspection of inspections) {
    if (!validReference(inspection.id) || inspection.id in projection) {
      throw new Error("Referencia de inspección inválida o duplicada en el reporte.");
    }
    projection[inspection.id] = Object.freeze(resolveIdentity(inspection, matches));
  }
  return Object.freeze(projection);
}

export async function loadReportSnapshot(): Promise<ReportSnapshot> {
  const initialUser = requireReportSession();
  const checkContinuity = captureSessionCheck();
  function verify() {
    const user = verifyReportSession(initialUser);
    checkContinuity();
    return user;
  }

  await loadInspections();

  verify();

  if (canIncludeVehicleInventory(initialUser)) {
    await loadVehicles();

    verify();
  }

  if (canIncludeTasks(initialUser)) {
    await loadTasks();

    verify();
  }

  if (canIncludeMembers(initialUser)) {
    await loadMembers();

    verify();
  }

  const currentUser =
    verify();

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

  const vehicleIdentities = await projectIdentities(
    inspections, canIncludeVehicleInventory(currentUser) ? vehicles : undefined, verify
  );
  // El reporte solo entrega la proyección autorizada, nunca el objeto persistente crudo.
  const reportInspections = cloneReportData(inspections);
  for (const row of reportInspections) {
    delete row.identidadVehicular;
    delete row.evidenciaDocumental;
  }
  verify();

  return {
    user: currentUser,
    scope,
    title: getReportTitle(currentUser),
    generatedAt: new Date().toISOString(),

    vehicles: cloneReportData(vehicles),
    tasks: cloneReportData(tasks),
    inspections: reportInspections,
    vehicleIdentities,
    members: cloneReportData(members),
  };
}
