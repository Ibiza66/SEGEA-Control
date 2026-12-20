import * as DocumentPicker from "expo-document-picker";
import { File, Directory, Paths } from "expo-file-system";
import { getContentUriAsync } from "expo-file-system/legacy";
import * as Sharing from "expo-sharing";
import * as IntentLauncher from "expo-intent-launcher";
import { Platform } from "react-native";
import { getCurrentUser } from "./auth.service";
import { MaintenanceDocument, MaintenanceDocumentType } from "../types/Maintenance";

const MAX_FILE_SIZE = 20 * 1024 * 1024;
const ALLOWED_TYPES = ["application/pdf", "image/jpeg", "image/png"];
function sanitizeName(value: string): string {
  return value.replace(/[^a-zA-Z0-9._-]/g, "_");
}
function validateId(value: string): string {
  if (!/^[a-zA-Z0-9_-]+$/.test(value)) throw new Error("Identificador inválido.");
  return value;
}
export async function pickMaintenanceDocument(vehicleId: string, maintenanceId: string, tipo: MaintenanceDocumentType): Promise<MaintenanceDocument | null> {
  const result = await DocumentPicker.getDocumentAsync({ type: ALLOWED_TYPES, copyToCacheDirectory: true, multiple: false });
  if (result.canceled) return null;
  const asset = result.assets[0];
  if (!asset) return null;
  const sourceFile = new File(asset.uri);
  const mimeType = asset.mimeType || sourceFile.type;
  if (!ALLOWED_TYPES.includes(mimeType)) throw new Error("Solo se permiten documentos PDF e imágenes JPG o PNG.");
  const fileSize = asset.size ?? sourceFile.size;
  if (typeof fileSize !== "number" || !Number.isFinite(fileSize) || fileSize <= 0) throw new Error("No se pudo verificar el tamaño del archivo.");
  if (fileSize > MAX_FILE_SIZE) throw new Error("El documento supera el límite de 20 MB.");
  const directory = new Directory(Paths.document, "maintenances", validateId(vehicleId), validateId(maintenanceId));
  directory.create({ intermediates: true, idempotent: true });
  const documentId = `DOC-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  const destination = new File(directory, `${documentId}-${sanitizeName(asset.name)}`);
  try {
    sourceFile.copy(destination);
    if (!destination.exists || destination.size !== fileSize) throw new Error("No se pudo verificar la copia del documento.");
  } catch (error) {
    if (destination.exists) destination.delete();
    throw error;
  }
  return { id: documentId, tipo, nombre: asset.name, uri: destination.uri, mimeType, tamanoBytes: fileSize, fechaCarga: new Date().toISOString() };
}
export function maintenanceDocumentExists(document: MaintenanceDocument): boolean {
  try { return new File(document.uri).exists; } catch { return false; }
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
function requireReadable(document: MaintenanceDocument) {
  const user = getCurrentUser();
  if (!user?.activo || user.rol !== "administrador") throw new Error("No tienes permisos para consultar este documento.");
  if (!maintenanceDocumentExists(document)) throw new Error("El archivo no está disponible.");
  const root = new Directory(Paths.document, "maintenances").uri.replace(/\/$/, "") + "/";
  if (!document.uri.startsWith(root) || /(?:^|\/)\.\.(?:\/|$)/.test(document.uri) || /%2e|%2f|%5c/i.test(document.uri)) throw new Error("Ruta de documento inválida.");
  const mime = getMaintenanceDocumentMime(document);
  if (!ALLOWED_TYPES.includes(mime)) throw new Error("Formato no compatible.");
  return mime;
}
export async function shareMaintenanceDocument(document: MaintenanceDocument): Promise<void> {
  requireReadable(document);
  if (!(await Sharing.isAvailableAsync())) throw new Error("Compartir no está disponible en este dispositivo.");
  const mimeType = requireReadable(document);
  await Sharing.shareAsync(document.uri, { mimeType, dialogTitle: "Compartir documento" });
}
export async function openMaintenancePdf(document: MaintenanceDocument): Promise<void> {
  if (requireReadable(document) !== "application/pdf") throw new Error("El documento no es un PDF.");
  if (Platform.OS !== "android") { await shareMaintenanceDocument(document); return; }
  const uri = await getContentUriAsync(document.uri);
  requireReadable(document);
  await IntentLauncher.startActivityAsync("android.intent.action.VIEW", { data: uri, type: "application/pdf", flags: 1 });
}
