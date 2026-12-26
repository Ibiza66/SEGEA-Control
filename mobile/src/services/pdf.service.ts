
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import * as FileSystem from "expo-file-system/legacy";
import { captureSessionCheck } from "./auth.service";

import {
  loadReportSnapshot,
  requireReportSession,
  verifyReportSession,
} from "./report.service";

import {
  canExportReports,
} from "../utils/reportPermissions";

import {
  buildReportHTML,
} from "../templates/reportTemplate";

let exportInProgress = false;

/**
 * Elimina un PDF temporal que no fue entregado
 * al sistema de compartición.
 *
 * Un error de limpieza no debe ocultar el error
 * original de la exportación.
 */
async function removeTemporaryPDF(
  uri: string
): Promise<void> {
  try {
    await FileSystem.deleteAsync(uri, {
      idempotent: true,
    });
  } catch (error) {
    console.warn(
      "No se pudo eliminar el PDF temporal:",
      error
    );
  }
}

export async function generateReportPDF(): Promise<void> {
  if (exportInProgress) {
    throw new Error(
      "Ya existe un reporte en proceso de generación."
    );
  }

  const initialUser = requireReportSession();
  const checkContinuity = captureSessionCheck();

  function verifyExportSession() {
    const user = verifyReportSession(initialUser);
    checkContinuity();
    return user;
  }

  if (!canExportReports(initialUser)) {
    throw new Error(
      "No tienes permisos para exportar reportes."
    );
  }

  exportInProgress = true;

  let temporaryPdfUri: string | null = null;
  let sharingStarted = false;

  try {
    const sharingAvailable =
      await Sharing.isAvailableAsync();

    verifyExportSession();

    if (!sharingAvailable) {
      throw new Error(
        "Este dispositivo no permite compartir archivos PDF."
      );
    }

    const snapshot =
      await loadReportSnapshot();

    const currentUser =
      verifyExportSession();

    if (
      snapshot.user.id !== currentUser.id ||
      snapshot.user.rol !== currentUser.rol ||
      !canExportReports(currentUser)
    ) {
      throw new Error(
        "Los datos del reporte no corresponden a la sesión autorizada."
      );
    }

    const html = buildReportHTML(
      snapshot.vehicles,
      snapshot.tasks,
      snapshot.inspections,
      snapshot.members,
      snapshot.scope,
      snapshot.vehicleIdentities
    );

    verifyExportSession();

    const pdf = await Print.printToFileAsync({
      html,
    });

    temporaryPdfUri = pdf.uri;

    const exportUser =
      verifyExportSession();

    if (!canExportReports(exportUser)) {
      throw new Error(
        "La sesión actual no permite compartir el reporte."
      );
    }

    checkContinuity();

    // Una vez iniciada la compartición, el archivo
    // puede ser requerido por otra aplicación.
    sharingStarted = true;

    await Sharing.shareAsync(temporaryPdfUri, {
      mimeType: "application/pdf",
      dialogTitle: snapshot.title,
      UTI: "com.adobe.pdf",
    });
  } finally {
    try {
      if (
        temporaryPdfUri &&
        !sharingStarted
      ) {
        await removeTemporaryPDF(
          temporaryPdfUri
        );
      }
    } finally {
      exportInProgress = false;
    }
  }
}
