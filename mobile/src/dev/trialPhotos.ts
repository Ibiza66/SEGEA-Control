import { Directory, File, Paths } from "expo-file-system";
import type { StoredChecklist } from "../services/checklistStorage.service";

function directory(row: StoredChecklist, question: string) {
  const vehicle = row.vehiculo.vehicleId;
  if (!__DEV__ || row.trabajadorId !== "2" || !/^[12]$/.test(vehicle) || row.id !== "v7-" + vehicle ||
      !/^(general|especial)\.\d{2}$/.test(question)) throw new Error("Referencia de prueba inválida.");
  return new Directory(Paths.document, "f07-trial-photos", row.trabajadorId, vehicle, row.id, question);
}

function inspect(file: File) {
  if (!file.exists || file.size < 16 || file.size > 20 * 1024 * 1024) throw new Error("Tamaño de foto inválido.");
  const stream = file.open();
  try {
    const start = stream.readBytes(8);
    stream.offset = file.size - 8;
    const end = stream.readBytes(8);
    if (start.slice(0, 3).join() === "255,216,255" && end.slice(-2).join() === "255,217") return "jpg";
    if (start.join() === "137,80,78,71,13,10,26,10" && end.join() === "73,69,78,68,174,66,96,130") return "png";
    throw new Error("Se requiere una imagen JPEG o PNG.");
  } finally {
    stream.close();
  }
}

// El selector nativo entrega una copia en la caché privada. Nunca se mueve el original.
export function copyPhoto(row: StoredChecklist, question: string, uri: string) {
  const prefix = Paths.cache.uri.replace(/\/?$/, "/");
  if (!uri.startsWith(prefix) || !/^(?:[\w-]+\/)*[\w-]+\.(?:jpe?g|png)$/i.test(uri.slice(prefix.length))) {
    throw new Error("Origen de fotografía inválido.");
  }
  const source = new File(uri);
  const extension = inspect(source);
  const folder = directory(row, question);
  folder.create({ intermediates: true, idempotent: true });
  const name = Date.now() + "-" + Math.random().toString(36).slice(2) + "-" + source.size + "." + extension;
  const file = new File(folder, name);
  if (file.exists) throw new Error("Referencia repetida.");
  source.copy(file);
  if (file.size !== source.size || inspect(file) !== extension) throw new Error("Copia incompleta.");
  return file.uri;
}

// Verificar antes de entregar cualquier URI a Image, incluso tras reiniciar.
export function checkPhotos(row: StoredChecklist) {
  for (const group of row.copia.envio.secciones) for (const a of group.respuestas) {
    if (a.foto !== undefined || new Set(a.fotos).size !== (a.fotos?.length ?? 0)) throw new Error("Adjunto incompatible.");
    for (const uri of a.fotos ?? []) {
      const name = uri.slice(uri.lastIndexOf("/") + 1);
      const parts = /^\d+-[a-z0-9]+-(\d+)\.(jpg|png)$/.exec(name);
      if (!parts) throw new Error("Nombre de foto inválido.");
      const file = new File(directory(row, a.itemId), name);
      if (file.uri !== uri || file.size !== Number(parts[1]) || inspect(file) !== parts[2]) {
        throw new Error("Foto no disponible o incompatible.");
      }
    }
  }
}
