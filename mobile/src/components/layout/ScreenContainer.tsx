import ScreenScrollView from "@/src/components/layout/ScreenScrollView";
import { ReactNode } from "react";
import { StyleSheet } from "react-native";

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
      <ScreenScrollView
        androidContentStyle={{ paddingTop: Theme.spacing.md, paddingBottom: Theme.spacing.md }}
        style={styles.container}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {children}
      </ScreenScrollView>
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