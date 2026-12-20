
import { PropsWithChildren, useState } from "react";
import {
  StyleSheet,
  TouchableOpacity,
  Text,
} from "react-native";

import { ThemedView } from "@/components/themed-view";
import { IconSymbol } from "@/components/ui/icon-symbol";
import { Colors } from "@/constants/theme";
import { useColorScheme } from "@/hooks/use-color-scheme";

export function Collapsible({
  children,
  title,
}: PropsWithChildren & { title: string }) {
  const [isOpen, setIsOpen] = useState(false);
  const theme = useColorScheme() ?? "light";

  return (
    <ThemedView>
      <TouchableOpacity
        style={styles.heading}
        onPress={() => setIsOpen((value) => !value)}
        activeOpacity={0.8}
        accessibilityRole="button"
        accessibilityState={{ expanded: isOpen }}
      >
        <IconSymbol
          name="chevron.right"
          size={18}
          weight="medium"
          color={Colors[theme].icon}
          style={{
            transform: [
              { rotate: isOpen ? "90deg" : "0deg" },
            ],
          }}
        />

        <Text
          style={[
            styles.title,
            { color: Colors[theme].text },
          ]}
        >
          {title}
        </Text>
      </TouchableOpacity>

      {isOpen && (
        <ThemedView style={styles.content}>
          {children}
        </ThemedView>
      )}
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  heading: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  title: {
    fontSize: 16,
    fontWeight: "600",
    lineHeight: 24,
  },
  content: {
    marginTop: 6,
    marginLeft: 24,
  },
});
