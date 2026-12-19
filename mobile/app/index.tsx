import { router } from "expo-router";
import { Image, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import PrimaryButton from "../src/components/ui/PrimaryButton";
import GradientBackground from "../src/components/layout/GradientBackground";
import { Theme } from "../src/theme/theme";

export default function Home() {
  const insets = useSafeAreaInsets();

  return (
    <GradientBackground>
      <View
        style={[
          styles.container,
          {
            paddingTop: insets.top,
            paddingBottom: insets.bottom,
          },
        ]}
      >
        <Image
          source={require("../assets/logo/logo-segea.png")}
          style={styles.logo}
          resizeMode="contain"
        />

        <Text style={styles.title}>
          SEGEA Control
        </Text>

        <Text style={styles.subtitle}>
          Sistema de Gestión de Inspecciones
        </Text>

        <View style={styles.buttonContainer}>
          <PrimaryButton
            title="Iniciar sesión"
            onPress={() => router.push("/login")}
          />
        </View>
      </View>
    </GradientBackground>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: "transparent",
    paddingHorizontal: Theme.spacing.lg,
  },

  logo: {
    width: 280,
    height: 120,
    maxWidth: "100%",
    marginBottom: 30,
  },

  title: {
    fontSize: 30,
    fontWeight: "700",
    color: "#005A9C",
    textAlign: "center",
  },

  subtitle: {
    marginTop: 10,
    fontSize: 17,
    color: Theme.colors.textSecondary,
    textAlign: "center",
    marginBottom: 40,
  },

  buttonContainer: {
    width: "100%",
  },
});