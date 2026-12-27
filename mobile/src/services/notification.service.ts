import { getEquipments, loadEquipments } from "./equipment.service";
import { getVehicles, getVehicleTechnicalInspectionValidity, loadVehicles } from "./vehicle.service";
import { inspectionNotice, INSPECTION_NOTICE_DAYS, localCalendarDate } from "./technicalInspection.service";
import { Notification } from "../types/notification";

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

export async function getNotifications(): Promise<Notification[]> {
  await loadVehicles();
  await loadEquipments();

  const notifications: Notification[] = [];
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

    // Mantención
    const maintenanceDays = daysBetween(vehicle.mantencion);

    if (maintenanceDays <= 30) {
      notifications.push({
  id: `${vehicle.id}-maintenance`,
  title: "Mantención",
  description: vehicle.patente,
  daysRemaining: maintenanceDays,
  type:
    maintenanceDays <= 0
      ? "critical"
      : maintenanceDays <= 7
        ? "urgent"
        : "warning",
  icon: "🔧",
});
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
