import { Ionicons } from "@expo/vector-icons";
import { router, usePathname } from "expo-router";
import { View, Text, Pressable, StyleSheet } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

const tabs = [
  {
    label: "Inicio",
    icon: "home",
    route: "/(tabs)",
    path: "/",
  },
  {
    label: "Avisos",
    icon: "notifications",
    route: "/(tabs)/notifications",
    path: "/notifications",
  },
  {
    label: "Tareas",
    icon: "clipboard-outline",
    route: "/(tabs)/tasks",
    path: "/tasks",
  },
  {
    label: "Perfil",
    icon: "person",
    route: "/(tabs)/profile",
    path: "/profile",
  },
] as const;

export default function BottomNavigation() {
  const pathname = usePathname();
  const insets = useSafeAreaInsets();

  const activeTab =
    tabs.find(
      (tab) =>
        tab.path !== "/" &&
        pathname === tab.path
    )?.path ?? "/";

  return (
    <View
      style={[
        styles.container,
        {
          paddingBottom: Math.max(insets.bottom, 25),
        },
      ]}
    >
      {tabs.map((tab) => {
        const active = activeTab === tab.path;
        const color = active ? "#005A9C" : "#94A3B8";

        return (
          <Pressable
            key={tab.label}
            style={styles.tab}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            onPress={() => router.navigate(tab.route)}
          >
            <Ionicons
              name={tab.icon}
              size={24}
              color={color}
            />

            <Text style={[styles.label, { color }]}>
              {tab.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: "row",
    minHeight: 85,
    paddingTop: 8,
    backgroundColor: "#FFFFFF",
    borderTopWidth: 1,
    borderTopColor: "#E5E7EB",
    elevation: 0,
    shadowOpacity: 0,
  },

  tab: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
  },

  label: {
    fontSize: 12,
    fontWeight: "600",
  },
});