import { Ionicons } from "@expo/vector-icons";
import { useSyncExternalStore } from "react";
import { AppState, StyleSheet, Text, View } from "react-native";
import { inspectionNotice, localCalendarDate } from "../../services/technicalInspection.service";
import { captureTechnicalInspectionEvidence } from "../../services/vehicle.service";
import { Theme } from "../../theme/theme";
import type { TechnicalInspectionEvidence } from "../../types/Inspection";
import { evidenceDetails, technicalInspectionSummary } from "../../utils/technicalInspectionSummary";

const tones = {
  valid: { color: "#15803D", icon: "checkmark-circle-outline" },
  today: { color: "#92400E", icon: "time-outline" },
  expired: { color: Theme.colors.danger, icon: "alert-circle-outline" },
  pending: { color: Theme.colors.primaryDark, icon: "help-circle-outline" },
  neutral: { color: Theme.colors.textSecondary, icon: "document-outline" },
} as const;

type Props =
  | { vehicleId: string }
  | { evidence: TechnicalInspectionEvidence | undefined };

// Todas las tarjetas de la selección manual comparten un único reloj.
const listeners = new Set<() => void>();
let stopClock: (() => void) | undefined;

function subscribeToDayChange(listener: () => void) {
  listeners.add(listener);
  if (!stopClock) {
    let timer: ReturnType<typeof setTimeout>;
    function schedule() {
      clearTimeout(timer);
      const next = new Date();
      next.setHours(24, 0, 0, 0);
      timer = setTimeout(refresh, Math.max(1, next.getTime() - Date.now()));
    }
    function refresh() {
      schedule();
      listeners.forEach(notify => notify());
    }
    schedule();
    const subscription = AppState.addEventListener("change", state => {
      if (state === "active") refresh();
    });
    stopClock = () => {
      clearTimeout(timer);
      subscription.remove();
    };
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) {
      stopClock?.();
      stopClock = undefined;
    }
  };
}

const today = () => localCalendarDate(new Date());

function CurrentStatus({ vehicleId }: { vehicleId: string }) {
  useSyncExternalStore(subscribeToDayChange, today, today);
  return <StatusPanel evidence={captureTechnicalInspectionEvidence(vehicleId)} historical={false} />;
}

export default function TechnicalInspectionStatus(props: Props) {
  return "evidence" in props
    ? <StatusPanel evidence={props.evidence} historical />
    : <CurrentStatus vehicleId={props.vehicleId} />;
}

function StatusPanel({ evidence, historical }: {
  evidence?: TechnicalInspectionEvidence;
  historical: boolean;
}) {
  const summary = technicalInspectionSummary(evidence);
  const notice = historical ? undefined : inspectionNotice(evidence?.diasRestantes);
  const { color, icon } = tones[summary.tone];
  return (
    <View style={[styles.panel, { borderLeftColor: color }]}>
      <Text style={styles.caption}>
        {historical ? "Revisión técnica al enviar" : "Revisión técnica"}
      </Text>
      <View style={styles.row}>
        <Ionicons name={icon} size={20} color={color} />
        <Text style={[styles.label, { color }]}>{summary.label}</Text>
      </View>
      <Text style={styles.description}>{summary.message}</Text>
      {notice && <Text style={styles.notice}>{notice}</Text>}
      {historical && evidence && (
        <Text style={styles.caption}>{evidenceDetails(evidence)}</Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: {
    backgroundColor: Theme.colors.background,
    borderLeftWidth: 3,
    borderRadius: Theme.radius.md,
    padding: Theme.spacing.md,
    marginVertical: Theme.spacing.sm,
    gap: Theme.spacing.xs,
  },
  row: { flexDirection: "row", alignItems: "center", gap: Theme.spacing.xs },
  caption: { color: Theme.colors.textSecondary, fontSize: Theme.typography.bodySmall },
  label: { flex: 1, fontWeight: "700", fontSize: Theme.typography.body },
  description: { color: Theme.colors.text, fontSize: Theme.typography.bodySmall },
  notice: { color: tones.today.color, fontWeight: "700", fontSize: Theme.typography.body },
});
