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

  const title = isWorker
    ? "Realizar check-in"
    : isInspector
      ? "Revisar inspecciones"
      : "Consultar inspecciones";

  const description = isWorker
    ? "Registra el checklist de un vehículo o equipo para su revisión."
    : isInspector
      ? "Revisa los checklists y determina su aprobación o rechazo."
      : "Consulta el estado y el historial de las inspecciones.";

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
      style={styles.container}
      onPress={handlePress}
      accessibilityRole="button"
      accessibilityLabel={title}
    >
      <View style={styles.iconContainer}>
        <Ionicons
          name={iconName}
          size={34}
          color={Theme.colors.primary}
        />
      </View>

      <View style={styles.content}>
        <Text style={styles.title}>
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