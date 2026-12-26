import type { Vehicle } from "../types/Vehicle";
import type { Task } from "../types/Task";
import type { Inspection } from "../types/Inspection";
import type { Member } from "../types/Member";

import type { ReportScope } from "../utils/reportPermissions";
import { isLegacyInspection } from "../utils/inspectionPermissions";
import { formatInspectionDate, formatInstantDateTime } from "../utils/dateFormatting";

function escapeHTML(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

// Conservar los plazos de tareas hasta aclarar el calendario de origen.
function formatTaskDeadline(value: string | Date): string {
  if (typeof value === "string") {
    const local = /^(\d{2})-(\d{2})-(\d{4})$/.exec(value);
    if (local) return escapeHTML(value);
    const isoDay = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
    if (isoDay) return escapeHTML(`${isoDay[3]}-${isoDay[2]}-${isoDay[1]}`);
  }

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return escapeHTML(value || "No registrada");
  }

  const day = new Intl.DateTimeFormat("es-CL", {
    timeZone: "America/Santiago",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).formatToParts(date);
  const part = (type: string) => day.find((p) => p.type === type)?.value ?? "";
  const label = `${part("day")}-${part("month")}-${part("year")}`;
  return escapeHTML(label);
}

function inspectionDateCell(value: Inspection["fecha"], historical: boolean): string {
  if (value == null || (typeof value === "string" && !value.trim())) {
    return "No registrada";
  }
  // R21 conserva el literal con guiones. En el historial, conservar también
  // los días con barras sin delegar su interpretación al motor JavaScript.
  if (typeof value === "string" && (
    /^\d{2}-\d{2}-\d{4}$/.test(value) ||
    (historical && /^\d{2}\/\d{2}\/\d{4}$/.test(value))
  )) {
    return escapeHTML(value);
  }
  const label = formatInspectionDate(value);
  // R22 conserva el texto inválido como evidencia, escapado una sola vez.
  return escapeHTML(label === "Fecha inválida" && typeof value === "string" ? value : label);
}

function getInspectorLabel(i: Inspection): string {
  if (isLegacyInspection(i)) return i.inspector || "No registrado";

  if (i.inspectorId?.trim() && i.fechaRevision &&
      !Number.isNaN(new Date(i.fechaRevision).getTime())) {
    return i.inspectorNombre || i.inspector || "Inspector no identificado";
  }

  if (i.estado !== "Pendiente" || i.estadoRevision === "Revisada") {
    return "Revisión sin trazabilidad";
  }

  return "Pendiente de revisión";
}

function getPriorityLabel(priority: Task["prioridad"]): string {
  const labels: Record<Task["prioridad"], string> = {
    alta: "Alta", media: "Media", baja: "Baja",
  };
  return escapeHTML(labels[priority] ?? priority);
}

function getStatusHTML(status: string): string {
  let className = "badge-neutral";
  const labels: Record<string, string> = {
    pendiente: "Pendiente",
    en_proceso: "En proceso",
    completada: "Completada",
  };
  const label = labels[status] ?? status;

  switch (status) {
    case "completada":
    case "Activo":
    case "Aprobada":
      className = "badge-success";
      break;

    case "pendiente":
    case "Mantenimiento":
    case "Pendiente":
      className = "badge-warning";
      break;

    case "en_proceso":
      className = "badge-info";
      break;

    case "Fuera de servicio":
    case "Rechazada":
      className = "badge-danger";
      break;
  }

  return `
    <span class="badge ${className}">
      ${escapeHTML(label)}
    </span>
  `;
}

function summaryCard(
  title: string,
  value: number
): string {
  return `
    <div class="card">
      <div class="card-title">
        ${escapeHTML(title)}
      </div>
      <div class="card-value">
        ${value}
      </div>
    </div>
  `;
}

function emptyRow(columns: number): string {
  return `
    <tr>
      <td colspan="${columns}" class="empty">
        No hay registros disponibles.
      </td>
    </tr>
  `;
}

export function buildReportHTML(
  vehicles: Vehicle[],
  tasks: Task[],
  inspections: Inspection[],
  members: Member[],
  scope: ReportScope
): string {
  const isGeneral = scope === "general";

  const titles: Record<ReportScope, string> = {
    personal: "REPORTE PERSONAL DE INSPECCIONES",
    inspections: "REPORTE DE INSPECCIONES",
    operational: "REPORTE OPERACIONAL",
    general: "REPORTE GENERAL",
  };

  const descriptions: Record<ReportScope, string> = {
    personal:
      "Este informe contiene las inspecciones propias disponibles para el usuario.",

    inspections:
      "Este informe contiene las inspecciones actuales e históricas autorizadas.",

    operational:
      "Este informe contiene las inspecciones operacionales actuales autorizadas.",

    general:
      "Este informe presenta los registros disponibles de vehículos, tareas, inspecciones y personal.",
  };

  const currentInspections = inspections.filter(
    (i) => !isLegacyInspection(i)
  );

  const pendientes = currentInspections.filter(
    (i) => i.estado === "Pendiente"
  ).length;

  const aprobadas = currentInspections.filter(
    (i) => i.estado === "Aprobada"
  ).length;

  const rechazadas = currentInspections.filter(
    (i) => i.estado === "Rechazada"
  ).length;

  const historicas = inspections.filter(
    isLegacyInspection
  ).length;

  const actuales =
    inspections.length - historicas;

  const activos = vehicles.filter(
    (v) => v.estado === "Activo"
  ).length;

  const enMantencion = vehicles.filter(
    (v) => v.estado === "Mantenimiento"
  ).length;

  const fueraServicio = vehicles.filter(
    (v) => v.estado === "Fuera de servicio"
  ).length;

  function percentage(value: number): string {
    return vehicles.length
      ? ((value / vehicles.length) * 100).toFixed(1)
      : "0";
  }

  function getVehicleLabel(
    inspection: Inspection
  ): string {
    if (isGeneral) {
      const vehicle = vehicles.find(
        (v) => v.id === inspection.vehicleId
      );

      if (vehicle) {
        return `
          ${escapeHTML(vehicle.marca)}
          ${escapeHTML(vehicle.modelo)}
          <br/>
          ${escapeHTML(vehicle.patente)}
        `;
      }
    }

    return escapeHTML(inspection.vehicleId);
  }

  const generatedAt = escapeHTML(formatInstantDateTime(new Date()));

  return `
<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="UTF-8"/>

<style>
  * {
    box-sizing: border-box;
  }

  body {
    font-family: Arial, sans-serif;
    padding: 20px;
    color: #1E293B;
    font-size: 13px;
  }

  .header {
    text-align: center;
    margin-bottom: 18px;
  }

  .top-bar {
    background: #0B5FA5;
    height: 8px;
    border-radius: 10px;
    margin-bottom: 24px;
  }

  .logo {
    font-size: 28px;
    font-weight: bold;
    color: #0B5FA5;
  }

  .subtitle {
    color: #64748B;
    margin-top: 8px;
  }

  .company {
    color: #0B5FA5;
    font-size: 20px;
    font-weight: bold;
    margin-top: 12px;
  }

  .date {
    color: #64748B;
    font-size: 12px;
    margin-top: 12px;
  }

  .intro {
    background: #EEF6FD;
    border-left: 6px solid #0B5FA5;
    padding: 16px;
    border-radius: 8px;
    margin-bottom: 24px;
    line-height: 1.6;
  }

  h2 {
    background: #0B5FA5;
    color: white;
    padding: 12px 16px;
    margin-top: 18px;
    border-radius: 6px;
    font-size: 20px;
    page-break-after: avoid;
  }

  table {
    width: 100%;
    border-collapse: collapse;
    margin-top: 14px;
    margin-bottom: 20px;
  }

  thead {
    display: table-header-group;
  }

  tr {
    page-break-inside: avoid;
  }

  th {
    background: #0B5FA5;
    color: white;
    padding: 10px;
    border: 1px solid #E5E7EB;
    font-size: 12px;
    text-align: left;
  }

  td {
    padding: 7px;
    border: 1px solid #DDE4EB;
    font-size: 12px;
    vertical-align: middle;
    overflow-wrap: anywhere;
  }

  tbody tr:nth-child(even) {
    background: #F8FAFC;
  }

  .summary {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin-bottom: 24px;
  }

  .card {
    width: 31%;
    background: #F5F9FC;
    border: 1px solid #D6E4F0;
    border-left: 6px solid #0B5FA5;
    border-radius: 8px;
    padding: 10px;
    page-break-inside: avoid;
  }

  .card-title {
    color: #64748B;
    font-size: 12px;
    margin-bottom: 6px;
  }

  .card-value {
    color: #0B5FA5;
    font-size: 25px;
    font-weight: bold;
  }

  .badge {
    display: inline-block;
    padding: 5px 8px;
    border-radius: 12px;
    font-size: 11px;
    font-weight: bold;
  }

  .badge-success {
    background: #D4EDDA;
    color: #155724;
  }

  .badge-warning {
    background: #FFF3CD;
    color: #856404;
  }

  .badge-danger {
    background: #F8D7DA;
    color: #721C24;
  }

  .badge-info {
    background: #DBEAFE;
    color: #1D4ED8;
  }

  .badge-neutral {
    background: #E2E8F0;
    color: #475569;
  }

  .center {
    text-align: center;
  }

  .empty {
    text-align: center;
    color: #64748B;
    padding: 20px;
  }

  .historical-note {
    background: #FFF7E6;
    border-left: 4px solid #D97706;
    padding: 12px;
    margin-bottom: 16px;
    line-height: 1.5;
  }


  .footer {
    border-top: 1px solid #DDE4EB;
    margin-top: 35px;
    padding-top: 16px;
    text-align: center;
    color: #64748B;
    font-size: 11px;
    line-height: 1.6;
  }
</style>
</head>

<body>

<div class="header">
  <div class="top-bar"></div>

  <div class="logo">
    ${escapeHTML(titles[scope])}
  </div>

  <div class="subtitle">
    Sistema de Gestión de Flota
  </div>

  <div class="company">SEGEA</div>

  <div class="date">
    Generado el ${generatedAt}
  </div>
</div>

<div class="intro">
  <strong>Resumen del informe</strong>
  <br/><br/>
  ${escapeHTML(descriptions[scope])}
</div>

<h2>Resumen</h2>

<div class="summary">

  ${
    isGeneral
      ? `
        ${summaryCard("Vehículos", vehicles.length)}
        ${summaryCard("Tareas", tasks.length)}
        ${summaryCard("Personal", members.length)}
      `
      : ""
  }

  ${summaryCard("Inspecciones", inspections.length)}
  ${summaryCard("Inspecciones actuales", actuales)}
  ${summaryCard("Actuales pendientes", pendientes)}
  ${summaryCard("Actuales aprobadas", aprobadas)}
  ${summaryCard("Actuales rechazadas", rechazadas)}

  ${
    scope === "general" || scope === "inspections"
      ? summaryCard("Inspecciones históricas", historicas)
      : ""
  }

</div>

${
  isGeneral
    ? `
<h2>Estado de la flota</h2>

<table>
  <thead>
    <tr>
      <th>Estado</th>
      <th>Cantidad</th>
      <th>Porcentaje</th>
    </tr>
  </thead>

  <tbody>
    <tr>
      <td>Activos</td>
      <td class="center">${activos}</td>
      <td class="center">${percentage(activos)}%</td>
    </tr>

    <tr>
      <td>En mantenimiento</td>
      <td class="center">${enMantencion}</td>
      <td class="center">${percentage(enMantencion)}%</td>
    </tr>

    <tr>
      <td>Fuera de servicio</td>
      <td class="center">${fueraServicio}</td>
      <td class="center">${percentage(fueraServicio)}%</td>
    </tr>
  </tbody>
</table>

<h2>Vehículos</h2>

<table>
  <thead>
    <tr>
      <th>Patente</th>
      <th>Marca</th>
      <th>Modelo</th>
      <th>Año</th>
      <th>Estado</th>
      <th>Km</th>
    </tr>
  </thead>

  <tbody>
    ${
      vehicles.length
        ? vehicles.map((v) => `
          <tr>
            <td>${escapeHTML(v.patente)}</td>
            <td>${escapeHTML(v.marca)}</td>
            <td>${escapeHTML(v.modelo)}</td>
            <td>${escapeHTML(v.anio)}</td>
            <td>${getStatusHTML(v.estado)}</td>
            <td>
              ${escapeHTML(
                Number(v.kilometraje).toLocaleString("es-CL")
              )} km
            </td>
          </tr>
        `).join("")
        : emptyRow(6)
    }
  </tbody>
</table>


<h2>Tareas</h2>

<table>
  <thead>
    <tr>
      <th>Título</th>
      <th>Asignado a</th>
      <th>Fecha límite</th>
      <th>Prioridad</th>
      <th>Estado</th>
    </tr>
  </thead>

  <tbody>
    ${
      tasks.length
        ? tasks.map((t) => `
          <tr>
            <td>${escapeHTML(t.titulo)}</td>
            <td>${escapeHTML(t.asignadoA)}</td>
            <td>${formatTaskDeadline(t.fechaLimite)}</td>
            <td>${getPriorityLabel(t.prioridad)}</td>
            <td>${getStatusHTML(t.estado)}</td>
          </tr>
        `).join("")
        : emptyRow(5)
    }
  </tbody>
</table>

`
    : ""
}

<h2>Inspecciones</h2>

${
  historicas > 0
    ? `
<div class="historical-note">
  <strong>Registros históricos:</strong>
  las inspecciones provenientes del sistema anterior
  se conservan para consulta. Sus estados originales
  no equivalen a una validación de las reglas actuales.
</div>
`
    : ""
}

<table>
  <thead>
    <tr>
      <th>Vehículo</th>
      <th>Trabajador</th>
      <th>Inspector</th>
      <th>Fecha</th>
      <th>Estado</th>
      <th>Origen</th>
    </tr>
  </thead>

  <tbody>
    ${
      inspections.length
        ? inspections.map((i) => {
          const historical = isLegacyInspection(i);

          return `
            <tr>
              <td>${getVehicleLabel(i)}</td>

              <td>
                ${escapeHTML(
                  i.trabajadorNombre ||
                  (historical
                    ? "No registrado"
                    : "Sin identificar")
                )}
              </td>

              <td>
  ${escapeHTML(getInspectorLabel(i))}
</td>

              <td>${inspectionDateCell(i.fecha, historical)}</td>

              <td>${getStatusHTML(i.estado)}</td>

              <td>
                ${
                  historical
                    ? "Histórica"
                    : "Actual"
                }
              </td>
            </tr>
          `;
        }).join("")
        : emptyRow(6)
    }
  </tbody>
</table>

${
  isGeneral
    ? `

<h2>Personal</h2>

<table>
  <thead>
    <tr>
      <th>Nombre</th>
      <th>Cargo</th>
      <th>Teléfono</th>
      <th>Correo</th>
    </tr>
  </thead>

  <tbody>
    ${
      members.length
        ? members.map((m) => `
          <tr>
            <td>${escapeHTML(m.nombre)}</td>
            <td>${escapeHTML(m.cargo)}</td>
            <td>${escapeHTML(m.telefono)}</td>
            <td>${escapeHTML(m.correo)}</td>
          </tr>
        `).join("")
        : emptyRow(4)
    }
  </tbody>
</table>
`
    : ""
}

<div class="footer">
  <strong>SEGEA CONTROL</strong>
  <br/>
  Sistema de Gestión de Flota
  <br/>
  Reporte generado automáticamente
  <br/>
  ${generatedAt}
</div>

</body>
</html>
`;
}
