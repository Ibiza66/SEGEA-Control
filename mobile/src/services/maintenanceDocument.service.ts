import * as DocumentPicker from "expo-document-picker";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { uniquePreventiveIndex } from "./preventiveMaintenance.service";
import { File, Directory, Paths } from "expo-file-system";
import { getContentUriAsync } from "expo-file-system/legacy";
import * as Sharing from "expo-sharing";
import * as IntentLauncher from "expo-intent-launcher";
import { Platform } from "react-native";
import { captureSessionCheck, getCurrentUser } from "./auth.service";
import type { Maintenance, MaintenanceDocument, MaintenanceDocumentType } from "../types/Maintenance";

const MAX_FILE_SIZE = 20 * 1024 * 1024;
const ALLOWED_TYPES = ["application/pdf", "image/jpeg", "image/png"];
function sanitizeName(value: string): string {
  return value.replace(/[^a-zA-Z0-9._-]/g, "_");
}
function validateId(value: string): string {
  if (typeof value !== "string" || !/^[a-zA-Z0-9_-]+$/.test(value)) throw new Error("Identificador inválido.");
  return value;
}
function requireAdmin() {
  const user = getCurrentUser();
  if (!user?.activo || user.rol !== "administrador") throw new Error("Sin permisos para acceder a documentos.");
  return user;
}

// Comprobación acotada de cabecera y terminación. No carga los 20 MB en memoria.
function checkFile(file: File, mime: string, size?: number) {
  if (!file.exists || !Number.isSafeInteger(file.size) || file.size < 12 ||
      file.size > MAX_FILE_SIZE || (size !== undefined && size !== file.size)) {
    throw new Error("Archivo ausente, incompleto o de tamaño inválido.");
  }
  const handle = file.open();
  try {
    const head = handle.readBytes(8);
    const length = Math.min(1024, file.size);
    handle.offset = file.size - length;
    const tail = handle.readBytes(length);
    const valid = mime === "application/pdf"
      ? /^%PDF-\d\.\d/.test(String.fromCharCode(...head)) && /%%EOF\s*$/.test(String.fromCharCode(...tail))
      : mime === "image/jpeg"
        ? head[0] === 255 && head[1] === 216 && head[2] === 255 && tail[length-2] === 255 && tail[length-1] === 217
        : mime === "image/png" && head.join() === "137,80,78,71,13,10,26,10" &&
          tail.slice(-8).join() === "73,69,78,68,174,66,96,130";
    if (!valid || tail.length !== length) throw new Error("El contenido no corresponde a un PDF, JPG o PNG válido.");
  } finally {
    handle.close();
  }
}

function documentFile(vehicleId: string, id: string, doc: MaintenanceDocument) {
  const directory = new Directory(Paths.document, "maintenances", validateId(vehicleId), validateId(id));
  return new File(directory, `${validateId(doc.id)}-${sanitizeName(doc.nombre)}`);
}

export function validateDocuments(record: Maintenance) {
  requireAdmin();
  const ids = new Set<string>();
  for (const doc of record.documentos) {
    if (ids.has(doc.id) || !["certificado", "factura", "orden_trabajo", "otro"].includes(doc.tipo) ||
        !maintenanceDocumentExists(doc, record.vehicleId, record.id)) {
      throw new Error("Documento duplicado, ilegible o ajeno a esta intervención.");
    }
    ids.add(doc.id);
  }
}

export async function pickMaintenanceDocument(vehicleId: string, maintenanceId: string, tipo: MaintenanceDocumentType): Promise<MaintenanceDocument | null> {
  const verify = captureSessionCheck();
  const user = requireAdmin();
  validateId(vehicleId);
  validateId(maintenanceId);
  const result = await DocumentPicker.getDocumentAsync({ type: ALLOWED_TYPES, copyToCacheDirectory: true, multiple: false });
  verify();
  if (result.canceled) return null;
  const asset = result.assets[0];
  if (!asset?.name?.trim()) throw new Error("No se pudo leer el archivo seleccionado.");
  const sourceFile = new File(asset.uri);
  const mimeType = asset.mimeType || sourceFile.type;
  if (!ALLOWED_TYPES.includes(mimeType)) throw new Error("Solo se permiten documentos PDF e imágenes JPG o PNG.");
  const fileSize = asset.size ?? sourceFile.size;
  if (typeof fileSize !== "number" || !Number.isFinite(fileSize) || fileSize <= 0) throw new Error("No se pudo verificar el tamaño del archivo.");
  if (fileSize > MAX_FILE_SIZE) throw new Error("El documento supera el límite de 20 MB.");
  checkFile(sourceFile, mimeType, fileSize);
  const directory = new Directory(Paths.document, "maintenances", validateId(vehicleId), validateId(maintenanceId));
  directory.create({ intermediates: true, idempotent: true });
  const documentId = `DOC-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  const destination = new File(directory, `${documentId}-${sanitizeName(asset.name)}`);
  if (destination.exists) throw new Error("Ya existe otro documento con este identificador.");
  try {
    sourceFile.copy(destination);
    checkFile(destination, mimeType, fileSize);
  } catch (error) {
    if (destination.exists) destination.delete();
    throw error;
  }
  return { id: documentId, tipo, nombre: asset.name, uri: destination.uri, mimeType, tamanoBytes: fileSize, fechaCarga: new Date().toISOString(), cargadoPorId: user.id };
}
export function maintenanceDocumentExists(document: MaintenanceDocument, vehicleId: string, id: string): boolean {
  try {
    requireAdmin();
    const file = documentFile(vehicleId, id, document);
    if (file.uri !== document.uri || (document.mimeType && !ALLOWED_TYPES.includes(document.mimeType))) return false;
    checkFile(file, getMaintenanceDocumentMime(document), document.tamanoBytes);
    return true;
  } catch { return false; }
}

export function certificateStatus(record: Maintenance) {
  requireAdmin();
  const docs = record.documentos.filter(d => d.tipo === "certificado");
  return docs.some(d => maintenanceDocumentExists(d, record.vehicleId, record.id))
    ? "Certificado adjunto" : docs.length ? "Certificado no disponible" : "Certificado pendiente";
}
export function formatDocumentSize(bytes?: number): string {
  if (typeof bytes !== "number" || !Number.isFinite(bytes) || bytes < 0) return "Tamaño desconocido";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
export function getMaintenanceDocumentMime(document: MaintenanceDocument): string {
  if (document.mimeType && ALLOWED_TYPES.includes(document.mimeType)) return document.mimeType;
  const name = document.nombre.toLowerCase();
  if (name.endsWith(".pdf")) return "application/pdf";
  if (/\.jpe?g$/.test(name)) return "image/jpeg";
  if (name.endsWith(".png")) return "image/png";
  return "application/octet-stream";
}
function requireReadable(document: MaintenanceDocument, vehicleId: string, id: string) {
  requireAdmin();
  if (!maintenanceDocumentExists(document, vehicleId, id)) throw new Error("El archivo no está disponible.");
  const root = new Directory(Paths.document, "maintenances").uri.replace(/\/$/, "") + "/";
  if (!document.uri.startsWith(root) || /(?:^|\/)\.\.(?:\/|$)/.test(document.uri) || /%2e|%2f|%5c/i.test(document.uri)) throw new Error("Ruta de documento inválida.");
  const mime = getMaintenanceDocumentMime(document);
  if (!ALLOWED_TYPES.includes(mime)) throw new Error("Formato no compatible.");
  return mime;
}
function unique<T extends { id: string }>(rows: T[], id: string): T {
  const index = Array.isArray(rows) ? uniquePreventiveIndex(rows, validateId(id)) : -1;
  if (index < 0) throw new Error("Referencia documental ausente o ambigua.");
  return rows[index];
}

function sameDocument(a: MaintenanceDocument, b: MaintenanceDocument) {
  return a.id === b.id && a.tipo === b.tipo && a.nombre === b.nombre && a.uri === b.uri &&
    a.mimeType === b.mimeType && a.tamanoBytes === b.tamanoBytes &&
    a.fechaCarga === b.fechaCarga && a.cargadoPorId === b.cargadoPorId;
}

// La existencia de una copia de borrador nunca autoriza su consulta.
// Leer sin inicializar colecciones ni depender de la caché del formulario.
async function readAssociation(id: string, documentId: string) {
  const verify = captureSessionCheck();
  requireAdmin();
  const vehicles = await AsyncStorage.getItem("vehicles");
  verify();
  const raw = await AsyncStorage.getItem("maintenances");
  verify();
  requireAdmin();
  const rows: Maintenance[] = JSON.parse(raw ?? "[]");
  const record = unique(rows, id);
  unique(JSON.parse(vehicles ?? "[]"), record.vehicleId);
  const doc = unique(record.documentos, documentId);
  if (typeof doc.nombre !== "string" || !doc.nombre.trim() ||
      typeof doc.fechaCarga !== "string" || !Number.isFinite(Date.parse(doc.fechaCarga)) ||
      (doc.cargadoPorId !== undefined && (typeof doc.cargadoPorId !== "string" || !doc.cargadoPorId.trim())) ||
      !["certificado", "factura", "orden_trabajo", "otro"].includes(doc.tipo) ||
      rows.some(row => row.documentos?.some(other => other !== doc &&
        (other?.uri === doc.uri || String(other?.id).trim() === doc.id)))) {
    throw new Error("Metadatos o vínculo documental inválidos.");
  }
  const mimeType = requireReadable(doc, record.vehicleId, id);
  // Una intervención sustituida puede conservar los mismos identificadores.
  // Adjuntar otro documento legítimo no cambia el registro original.
  const original = JSON.stringify({ ...record, documentos: undefined });
  return { document: Object.freeze(doc), vehicleId: record.vehicleId, mimeType, original };
}

export async function resolveMaintenanceDocument(id: string, documentId: string) {
  const verify = captureSessionCheck();
  const { document, vehicleId, mimeType } = await readAssociation(id, documentId);
  verify();
  return { document, vehicleId, mimeType };
}

async function deliver(document: MaintenanceDocument, vehicleId: string, id: string, open: boolean) {
  const verify = captureSessionCheck();
  const expected = { ...document };
  async function resolve(original?: string) {
    verify();
    const current = await readAssociation(id, expected.id);
    verify();
    if (current.vehicleId !== vehicleId || !sameDocument(current.document, expected) ||
        (original !== undefined && current.original !== original)) {
      throw new Error("El documento cambió. Vuelve a consultar la mantención.");
    }
    return current;
  }

  const initial = await resolve();
  verify();
  if (open && initial.mimeType !== "application/pdf") throw new Error("El documento no es un PDF.");
  if (open && Platform.OS === "android") {
    const uri = await getContentUriAsync(initial.document.uri);
    verify();
    const current = await resolve(initial.original);
    verify();
    await IntentLauncher.startActivityAsync("android.intent.action.VIEW", {
      data: uri, type: current.mimeType, flags: 1,
    });
  } else {
    const available = await Sharing.isAvailableAsync();
    verify();
    if (!available) throw new Error("Compartir no está disponible en este dispositivo.");
    const current = await resolve(initial.original);
    verify();
    await Sharing.shareAsync(current.document.uri, { mimeType: current.mimeType, dialogTitle: "Compartir documento" });
  }
  // Descartar una confirmación obsoleta. La entrega al sistema ya no es revocable.
  verify();
  await resolve(initial.original);
  verify();
}

export function shareMaintenanceDocument(document: MaintenanceDocument, vehicleId: string, id: string) {
  return deliver(document, vehicleId, id, false);
}

export function openMaintenancePdf(document: MaintenanceDocument, vehicleId: string, id: string) {
  return deliver(document, vehicleId, id, true);
}
