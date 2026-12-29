import { MaterialCommunityIcons } from "@expo/vector-icons";
import { Image, StyleSheet, Text, View } from "react-native";
import { Theme } from "@/src/theme/theme";

type Props = {
  greeting: keyof typeof greetingIcons;
  name?: string;
  position: string;
  today: string;
};

const greetingIcons = {
  "Buenos días": { name: "weather-sunset-up", color: "#D98B55" },
  "Buenas tardes": { name: "weather-sunny", color: "#D9A332" },
  "Buenas noches": { name: "weather-night", color: "#7488B8" },
} as const;

export default function HomeHeader({
  greeting,
  name,
  position,
  today,
}: Props) {
  const personalName = name?.trim();
  const showName = personalName &&
    personalName.toLocaleLowerCase("es-CL") !== position.trim().toLocaleLowerCase("es-CL");

  return (
    <View>
      <Image
        source={require("@/assets/logo/logo-segea.png")}
        accessibilityLabel="SEGEA"
        style={styles.logo}
        resizeMode="contain"
      />

      <View style={styles.greetingRow}>
        <Text style={styles.greeting}>{greeting}</Text>
        <MaterialCommunityIcons {...greetingIcons[greeting]} size={20} accessible={false} />
      </View>
      {showName ? <Text style={styles.name}>{personalName}</Text> : null}

      <View style={styles.meta}>
        {position ? <Text style={styles.role}>{position}</Text> : null}
        <Text style={styles.date}>{today}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  logo: {
    width: 120,
    height: 40,
    alignSelf: "center",
    marginBottom: Theme.spacing.sm,
  },

  greetingRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },

  greeting: {
    flexShrink: 1,
    fontSize: Theme.typography.body,
    color: "#475569",
  },

  name: {
    marginTop: Theme.spacing.xs,
    fontSize: 26,
    fontWeight: "700",
    color: "#203447",
  },

  meta: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: Theme.spacing.sm,
    marginTop: Theme.spacing.sm,
    marginBottom: Theme.spacing.md,
  },

  role: {
    backgroundColor: "#C6E1F3",
    color: Theme.colors.primary,
    fontWeight: "600",
    fontSize: Theme.typography.caption,
    paddingHorizontal: 10,
    paddingVertical: Theme.spacing.xs,
    borderRadius: Theme.radius.full,
    overflow: "hidden",
  },

  date: {
    marginLeft: "auto",
    maxWidth: "100%",
    textAlign: "right",
    fontSize: Theme.typography.caption,
    color: "#475569",
  },
});
