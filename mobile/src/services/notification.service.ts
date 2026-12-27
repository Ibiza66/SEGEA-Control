import { getEquipments, loadEquipments } from "./equipment.service";
import { getVehicles, getVehicleTechnicalInspectionValidity, loadVehicles } from "./vehicle.service";
import { inspectionNotice, INSPECTION_NOTICE_DAYS, localCalendarDate } from "./technicalInspection.service";
import { Notification } from "../types/notification";
import { formatCivilDate } from "../utils/dateFormatting";

function daysBetween(date: Date) {
  const today = new Date();

  today.setHours(0, 0, 0, 0);

  const target = new Date(date);

  target.setHours(0, 0, 0, 0);

  return Math.floor(
    (target.getTime() - today.getTime()) /
      (1000 * 60 * 60 * 24)
  );
}

// La referencia del mecanismo anterior se presenta aparte de los vencimientos.
export type LocalNotification = Notification & { fechaReferencia?: string };

export async function getNotifications(): Promise<LocalNotification[]> {
  await loadVehicles();
  await loadEquipments();

  const notifications: LocalNotification[] = [];
  const today = localCalendarDate(new Date());

  // ==========================
  // VEHÍCULOS
  // ==========================

  for (const vehicle of getVehicles()) {
    // Revisión técnica
    const { diasRestantes } = getVehicleTechnicalInspectionValidity(vehicle.id, today);

    if (diasRestantes === null || diasRestantes <= INSPECTION_NOTICE_DAYS) {
      const notice = inspectionNotice(diasRestantes);
      const revision = {
        id: `${vehicle.id}-revision`,
        title: "Revisión técnica",
        description: notice ? `${vehicle.patente} · ${notice}` : vehicle.patente,
        icon: "🚗",
      };
      if (diasRestantes === null) {
        notifications.push({
          ...revision,
          type: "warning",
          daysRemaining: null,
          message: "Verificación documental pendiente",
        });
      } else {
        notifications.push({
          ...revision,
          type: diasRestantes <= 0 ? "critical" : diasRestantes <= 7 ? "urgent" : "warning",
          daysRemaining: diasRestantes,
        });
      }
    }

    if (vehicle.mantencion) {
      const date = localCalendarDate(vehicle.mantencion);
      // Comparar días civiles evita que el cambio de hora adelante el aviso.
      const days = (Date.parse(date + "T00:00:00Z") - Date.parse(today + "T00:00:00Z")) / 86400000;
      if (days <= 30) {
        notifications.push({
          id: `${vehicle.id}-maintenance`,
          title: "Mantención · aviso heredado por fecha",
          description: vehicle.patente,
          fechaReferencia: formatCivilDate(date),
          daysRemaining: days,
          // Conservar la prioridad de recordatorios futuros por compatibilidad con F05.
          type: days <= 0 ? "info" : days <= 7 ? "urgent" : "warning",
          icon: "📅",
        });
      }
    }
  }

  // ==========================
  // EQUIPOS
  // ==========================

  for (const equipment of getEquipments()) {
    const calibrationDays = daysBetween(
      equipment.vencimientoCertificacion
    );

    if (calibrationDays <= 30) {
      notifications.push({
  id: `${equipment.id}-calibration`,
  title: "Calibración",
  description: equipment.nombre,
  daysRemaining: calibrationDays,
  type:
    calibrationDays <= 0
      ? "critical"
      : calibrationDays <= 7
        ? "urgent"
        : "warning",
  icon: "🧪",
});
    }
  }

  // Los avisos sin plazo se muestran después de los vencimientos conocidos.
  return notifications.sort((a, b) => {
    if (a.daysRemaining === null) return b.daysRemaining === null ? 0 : 1;
    if (b.daysRemaining === null) return -1;
    return a.daysRemaining - b.daysRemaining;
  });
}

export function groupNotifications(notifications: LocalNotification[]) {
  const references: LocalNotification[] = [];
  const deadlines: Notification[] = [];
  for (const item of notifications) {
    if (item.fechaReferencia) references.push(item);
    else deadlines.push(item);
  }
  return { references, deadlines };
}
