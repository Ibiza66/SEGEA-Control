import { ReactNode } from "react";
import { ScrollView, StyleSheet } from "react-native";

import GradientBackground from "./GradientBackground";
import { Theme } from "../../theme/theme";

type Props = {
  children: ReactNode;
};

export default function ScreenContainer({
  children,
}: Props) {
  return (
    <GradientBackground>
      <ScrollView
        style={styles.container}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {children}
      </ScrollView>
    </GradientBackground>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "transparent",
  },

  content: {
    flexGrow: 1,
    paddingTop: Theme.spacing.xxl,
    paddingHorizontal: Theme.spacing.lg,
    paddingBottom:
      Theme.layout.bottomBarHeight + Theme.spacing.md,
  },
});