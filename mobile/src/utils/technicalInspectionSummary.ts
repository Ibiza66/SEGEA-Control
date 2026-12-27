import type { TechnicalInspectionEvidence } from "../types/Inspection";

// Las fechas civiles se muestran tal como se registraron, sin convertirlas en instantes.
function formatDay(day: string) {
  return day.split("-").reverse().join("/");
}

export function technicalInspectionSummary(evidence?: TechnicalInspectionEvidence) {
  if (!evidence) {
    return {
      label: "Sin evidencia documental",
      message: "No existe información histórica disponible sobre la revisión técnica.",
      tone: "neutral",
    } as const;
  }

  const day = evidence.fechaDocumental && formatDay(evidence.fechaDocumental);
  const precision = evidence.precision === "mensual" && evidence.mesDocumental
    ? `Mes informado: ${formatDay(evidence.mesDocumental)} · `
    : evidence.precision === "diaria" ? "Fecha diaria · " : "";
  const days = evidence.diasRestantes;
  const period = typeof days !== "number" || !Number.isInteger(days) || days === 0 ? ""
    : days < 0 ? ` · ${-days} ${days === -1 ? "día" : "días"} de atraso`
    : ` · ${days} ${days === 1 ? "día restante" : "días restantes"}`;
  if (day && evidence.estado === "Vigente") {
    return { label: evidence.estado, message: `${precision}Vencimiento: ${day}${period}`, tone: "valid" } as const;
  }
  if (day && evidence.estado === "Vence hoy") {
    return { label: evidence.estado, message: `${precision}Vence el día de la evaluación: ${day}`, tone: "today" } as const;
  }
  if (day && evidence.estado === "Vencida") {
    return { label: evidence.estado, message: `${precision}Venció el ${day}${period}`, tone: "expired" } as const;
  }

  const message = evidence.estado === "Fecha inválida"
    ? "La fecha registrada no es válida."
    : evidence.motivo === "calendario desconocido"
      ? "No se puede confirmar el día de vencimiento del registro original."
      : "No hay fecha de vencimiento registrada.";
  return { label: "Verificación documental pendiente", message, tone: "pending" } as const;
}

export function evidenceDetails(evidence: TechnicalInspectionEvidence) {
  const source = evidence.procedencia === "selector" ? "Selección manual"
    : evidence.procedencia === "semilla-utc" ? "Datos iniciales UTC" : "Origen sin confirmar";
  return `Evaluación: ${formatDay(evidence.diaEvaluacion)} · ${source} · Cálculo v${evidence.versionCalculo}`;
}
