import { Ionicons } from "@expo/vector-icons";
import {
  Image,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";

import { VehicleStatus } from "../../types/Vehicle";
import type { MaintenanceInfo } from "../../services/preventiveMaintenance.service";
import TechnicalInspectionStatus from "../vehicles/TechnicalInspectionStatus";
import { Theme } from "@/src/theme/theme";

type Props = {
  patente: string;
  marca: string;
  modelo: string;
  anio: number;
  kilometraje: number;
  estado: VehicleStatus;
  foto?: string;
  checkInVehicleId?: string;
  variant?: "fleet";
  plan?: MaintenanceInfo;
  onPress: () => void;
};

export default function VehicleCard({
  patente,
  marca,
  modelo,
  anio,
  kilometraje,
  estado,
  foto,
  checkInVehicleId,
  variant,
  plan,
  onPress,
}: Props) {
  const estadoColor =
    estado === "Activo"
      ? Theme.colors.success
      : estado === "Mantenimiento"
      ? Theme.colors.warning
      : Theme.colors.danger;

  const kilometrajeTexto =
    typeof kilometraje === "number" &&
    Number.isFinite(kilometraje)
      ? `${kilometraje.toLocaleString("es-CL")} km`
      : "Km sin registrar";

  if (variant === "fleet") {
    const badge = stateColors[estado] ?? gray;
    const notice = plan && noticeColors[plan.estado];
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityHint="Abre el detalle del vehículo"
        onPress={onPress}
        style={({ pressed }) => [fleet.card, pressed && fleet.pressed]}
      >
        <View style={fleet.heading}>
          <View style={fleet.thumbnail}>
            {foto ? (
              <Image source={{ uri: foto }} resizeMode="cover" style={StyleSheet.absoluteFill} accessible={false} />
            ) : (
              <Ionicons name="car-sport-outline" size={36} color="#287DB5" accessible={false} />
            )}
          </View>
          <View style={styles.info}>
            <Text style={fleet.plate}>{patente}</Text>
            <Text style={fleet.model}>{marca} {modelo}</Text>
            <View style={fleet.year}>
              <Ionicons name="calendar-outline" size={15} color="#287DB5" accessible={false} />
              <Text style={fleet.yearText}>Año {anio ?? "—"}</Text>
            </View>
          </View>
          <Ionicons name="chevron-forward" size={22} color={Theme.colors.primary} accessible={false} />
        </View>
        <View style={fleet.metrics}>
          <View style={fleet.mileage}>
            <Ionicons name="speedometer-outline" size={18} color={Theme.colors.primary} accessible={false} />
            <Text style={fleet.reading}>{kilometrajeTexto}</Text>
          </View>
          <View style={[fleet.badge, { backgroundColor: badge.background }]}>
            <Text style={[fleet.label, { color: badge.text }]}>{estado}</Text>
          </View>
        </View>
        {plan && notice && (
          <View style={[fleet.notice, { backgroundColor: notice.background }]}>
            <Ionicons name={notice.icon} size={18} color={notice.text} accessible={false} />
            <Text style={[fleet.message, { color: notice.text }]}>
              <Text style={fleet.label}>Preventiva · </Text>
              {plan.estado === "Sin configurar" && `Programación ${plan.cobertura.toLowerCase()}. `}
              {plan.mensaje}
            </Text>
          </View>
        )}
      </Pressable>
    );
  }

  return (
    <Pressable
      style={styles.card}
      onPress={onPress}
      android_ripple={{ color: "#E3F2FD" }}
    >
      <View style={styles.left}>
        {foto ? (
          <Image
            source={{ uri: foto }}
            style={styles.image}
          />
        ) : (
          <Ionicons
            name="car-sport"
            size={34}
            color={Theme.colors.primary}
            style={styles.icon}
          />
        )}

        <View style={styles.info}>
          <Text style={styles.patente}>
            {patente}
          </Text>

          <Text style={styles.modelo}>
            {marca} {modelo}
          </Text>

          <Text style={styles.anio}>
            Año {anio ?? "—"} • {kilometrajeTexto}
          </Text>
        </View>
      </View>

      {checkInVehicleId && <TechnicalInspectionStatus vehicleId={checkInVehicleId} />}
      <View style={styles.footer}>
        <View
          style={[
            styles.badge,
            { backgroundColor: estadoColor },
          ]}
        >
          <Text style={styles.badgeText}>
            {estado}
          </Text>
        </View>
      </View>
    </Pressable>
  );
}

const green = { background: "#E0F3E8", text: "#166534", icon: "checkmark-circle-outline" } as const;
const amber = { background: "#FFF1CD", text: "#92400E", icon: "time-outline" } as const;
const red = { background: "#FDE4E4", text: "#991B1B", icon: "alert-circle-outline" } as const;
const gray = { background: "#E9EDF2", text: "#475569", icon: "information-circle-outline" } as const;

const stateColors = { Activo: green, Mantenimiento: amber, "Fuera de servicio": red };
const noticeColors = {
  "Al dia": green, "Por vencer": amber, Requerida: red, Vencida: red, "Sin configurar": gray,
};

const fleet = StyleSheet.create({
  card: {
    backgroundColor: Theme.colors.surface,
    borderRadius: Theme.radius.lg,
    padding: Theme.spacing.md,
    marginBottom: Theme.spacing.md,
    gap: 12,
    elevation: 3,
    shadowColor: "#203447",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 5,
  },
  pressed: { opacity: 0.8 },
  heading: { flexDirection: "row", alignItems: "center", gap: 10 },
  thumbnail: {
    width: 80, height: 80, borderRadius: Theme.radius.md, overflow: "hidden",
    backgroundColor: "#DCECF8", alignItems: "center", justifyContent: "center",
  },
  plate: { color: Theme.colors.primary, fontSize: 21, fontWeight: "800", letterSpacing: 0.4 },
  model: { color: "#203447", fontSize: Theme.typography.body, fontWeight: "600", marginTop: 2 },
  year: { flexDirection: "row", alignItems: "center", gap: 5, marginTop: 5 },
  yearText: { flexShrink: 1, color: "#475569", fontSize: Theme.typography.bodySmall },
  metrics: {
    flexDirection: "row", alignItems: "center", justifyContent: "space-between",
    flexWrap: "wrap", gap: Theme.spacing.sm,
  },
  mileage: {
    flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: "#F0F5FA", maxWidth: "100%",
    borderRadius: Theme.radius.sm, paddingHorizontal: 10, paddingVertical: 7,
  },
  reading: { flexShrink: 1, color: "#203447", fontSize: Theme.typography.bodySmall, fontWeight: "600" },
  badge: { maxWidth: "100%", borderRadius: Theme.radius.full, paddingHorizontal: 12, paddingVertical: 6 },
  label: { fontWeight: "700", fontSize: Theme.typography.bodySmall },
  notice: {
    flexDirection: "row", alignItems: "flex-start", gap: Theme.spacing.sm,
    paddingHorizontal: 10, paddingVertical: Theme.spacing.sm, borderRadius: Theme.radius.sm,
  },
  message: { flex: 1, fontSize: Theme.typography.bodySmall, lineHeight: 19 },
});

const styles = StyleSheet.create({
  card: {
    backgroundColor: Theme.colors.surface,
    borderRadius: 18,
    padding: 16,
    marginBottom: 15,
    ...Theme.shadows.md,
  },

  left: {
    flexDirection: "row",
    alignItems: "center",
  },

  icon: {
    marginRight: 16,
  },

  info: {
    flex: 1,
    minWidth: 0,
  },

  patente: {
    fontSize: Theme.typography.cardTitle,
    fontWeight: "700",
    color: Theme.colors.text,
  },

  modelo: {
    marginTop: 4,
    fontSize: Theme.typography.body,
    color: Theme.colors.textSecondary,
  },

  anio: {
    marginTop: 3,
    fontSize: Theme.typography.bodySmall,
    color: Theme.colors.textSecondary,
  },

  footer: {
    flexDirection: "row",
    justifyContent: "flex-end",
    marginTop: 10,
  },

  badge: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
    alignItems: "center",
  },

  badgeText: {
    color: "#FFF",
    fontWeight: "600",
    fontSize: Theme.typography.overline,
  },

  image: {
    width: 70,
    height: 70,
    borderRadius: 12,
    marginRight: 16,
    resizeMode: "cover",
  },
});
