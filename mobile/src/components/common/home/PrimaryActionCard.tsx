import {
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import * as Haptics from "expo-haptics";

import { Theme } from "@/src/theme/theme";
import { UserRole } from "@/src/types/User";

interface PrimaryActionCardProps {
  role?: UserRole;
}

export default function PrimaryActionCard({
  role,
}: PrimaryActionCardProps) {
  if (!role) {
    return null;
  }

  const isWorker = role === "trabajador";
  const isInspector = role === "inspector";
  const isConsultation = role === "administrador" || role === "supervisor";

  const title = isWorker
    ? "Realizar check-in"
    : isInspector
      ? "Revisar inspecciones"
      : "Consultar inspecciones";

  const description = isWorker
    ? "Registra el checklist de un vehículo o equipo para su revisión."
    : isInspector
      ? "Revisa los checklists y determina su aprobación o rechazo."
      : "Estado e historial";

  const iconName: keyof typeof Ionicons.glyphMap =
    isWorker
      ? "scan-circle"
      : isInspector
        ? "clipboard-outline"
        : "document-text-outline";

  async function handlePress() {
    try {
      await Haptics.selectionAsync();
    } catch (error) {
      console.warn(
        "No se pudo activar la vibración:",
        error
      );
    }

    if (isWorker) {
      router.push("/check-in");
    } else {
      router.push("/inspections");
    }
  }

  return (
    <Pressable
      style={[styles.container, isConsultation && styles.compact]}
      onPress={handlePress}
      accessibilityRole="button"
      accessibilityLabel={title}
    >
      <View style={[styles.iconContainer, isConsultation && styles.compactIcon]}>
        <Ionicons
          name={iconName}
          size={isConsultation ? 26 : 34}
          color={Theme.colors.primary}
        />
      </View>

      <View style={styles.content}>
        <Text style={[styles.title, isConsultation && styles.compactTitle]}>
          {title}
        </Text>

        <Text style={styles.description}>
          {description}
        </Text>
      </View>

      <Ionicons
        name="chevron-forward"
        size={26}
        color={Theme.colors.primary}
      />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: Theme.colors.surface,

    borderRadius: Theme.radius.lg,

    paddingVertical: Theme.spacing.md,
    paddingHorizontal: Theme.spacing.lg,

    flexDirection: "row",
    alignItems: "center",

    marginBottom: Theme.spacing.lg,

    ...Theme.shadows.md,
  },

  compact: {
    paddingVertical: 12,
    paddingHorizontal: Theme.spacing.md,
    marginBottom: Theme.spacing.md,
    ...Theme.shadows.sm,
  },

  compactIcon: {
    width: 44,
    height: 44,
    marginRight: 10,
    backgroundColor: "#DCECF8",
  },

  compactTitle: {
    fontSize: 17,
    color: "#203447",
    marginBottom: 2,
  },

  iconContainer: {
    width: 56,
    height: 56,
    borderRadius: 28,

    backgroundColor: Theme.colors.primaryLight,

    justifyContent: "center",
    alignItems: "center",

    marginRight: Theme.spacing.md,
  },

  content: {
    flex: 1,
  },

  title: {
    fontSize: Theme.typography.cardTitle,
    fontWeight: "700",
    color: Theme.colors.text,
    marginBottom: Theme.spacing.xs,
  },

  description: {
    fontSize: Theme.typography.bodySmall,
    color: Theme.colors.textSecondary,
    lineHeight: 20,
  },
});
