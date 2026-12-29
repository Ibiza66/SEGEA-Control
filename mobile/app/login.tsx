import { router } from "expo-router";
import { useRef, useState } from "react";
import {
  Alert,
  Image,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableWithoutFeedback,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import AppInput from "../src/components/ui/AppInput";
import PrimaryButton from "../src/components/ui/PrimaryButton";
import GradientBackground from "../src/components/layout/GradientBackground";
import { Theme } from "../src/theme/theme";
import { login } from "../src/services/auth.service";

// Sin ruta pública ni importación del catálogo de prueba en producción.
const DemoEntry = __DEV__
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  ? (require("../src/dev/ChecklistDemoScreen") as typeof import("../src/dev/ChecklistDemoScreen")).default
  : null;

export default function Login() {
  const insets = useSafeAreaInsets();

  const [correo, setCorreo] = useState("");
  const [password, setPassword] = useState("");
  const [mostrarPassword, setMostrarPassword] =
    useState(false);

  const [loading, setLoading] = useState(false);

  const passwordRef = useRef<TextInput>(null);
  const loginInProgress = useRef(false);

  async function iniciarSesion() {
    if (loginInProgress.current) return;

    if (!correo.trim() || !password) {
      Alert.alert(
        "Campos incompletos",
        "Ingresa tu correo electrónico y contraseña."
      );
      return;
    }

    loginInProgress.current = true;
    setLoading(true);
    Keyboard.dismiss();

    try {
      const usuario = await login(
        correo.trim().toLowerCase(),
        password
      );

      if (!usuario) {
        Alert.alert(
          "Acceso denegado",
          "Correo o contraseña incorrectos."
        );
        return;
      }

      setPassword("");

      router.replace("/(tabs)");
    } catch (error) {
      console.error(
        "Error al iniciar sesión:",
        error
      );

      Alert.alert(
        "Error",
        "No se pudo iniciar sesión. Inténtalo nuevamente."
      );
    } finally {
      loginInProgress.current = false;
      setLoading(false);
    }
  }

  return (
    <GradientBackground>
      <KeyboardAvoidingView
        style={[
          styles.keyboardContainer,
          {
            paddingTop: insets.top,
            paddingBottom: insets.bottom,
          },
        ]}
        behavior={
          Platform.OS === "ios"
            ? "padding"
            : "height"
        }
      >
        <TouchableWithoutFeedback
          onPress={Keyboard.dismiss}
          accessible={false}
        >
          <ScrollView
            contentContainerStyle={styles.scrollContent}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            <View style={styles.container}>
              <Image
                source={require("../assets/logo/logo-segea.png")}
                style={styles.logo}
                resizeMode="contain"
              />

              <Text style={styles.title}>
                Bienvenido
              </Text>

              <Text style={styles.subtitle}>
                Inicia sesión para continuar
              </Text>

              <AppInput
                label="Correo electrónico"
                placeholder="correo@segea.cl"
                value={correo}
                onChangeText={setCorreo}
                returnKeyType="next"
                onSubmitEditing={() =>
                  passwordRef.current?.focus()
                }
                blurOnSubmit={false}
              />

              <AppInput
                ref={passwordRef}
                label="Contraseña"
                placeholder="********"
                secureTextEntry={!mostrarPassword}
                value={password}
                onChangeText={setPassword}
                returnKeyType="done"
                showPasswordToggle
                passwordVisible={mostrarPassword}
                onTogglePassword={() =>
                  setMostrarPassword(
                    !mostrarPassword
                  )
                }
                onSubmitEditing={iniciarSesion}
              />

              <View style={styles.buttonContainer}>
                <PrimaryButton
                  title={
                    loading
                      ? "Iniciando sesión..."
                      : "Iniciar sesión"
                  }
                  onPress={iniciarSesion}
                />
              </View>
              {__DEV__ && DemoEntry && !loading && <DemoEntry />}
            </View>
          </ScrollView>
        </TouchableWithoutFeedback>
      </KeyboardAvoidingView>
    </GradientBackground>
  );
}

const styles = StyleSheet.create({
  keyboardContainer: {
    flex: 1,
  },

  scrollContent: {
    flexGrow: 1,
    justifyContent: "center",
  },

  container: {
    flex: 1,
    backgroundColor: "transparent",
    justifyContent: "center",
    paddingHorizontal: Theme.spacing.lg,
    paddingVertical: Theme.spacing.xl,
  },

  logo: {
    width: 250,
    height: 100,
    alignSelf: "center",
    marginBottom: 30,
  },

  title: {
    fontSize: 30,
    fontWeight: "700",
    textAlign: "center",
    color: Theme.colors.text,
    marginBottom: 10,
  },

  subtitle: {
    textAlign: "center",
    fontSize: 16,
    color: Theme.colors.textSecondary,
    marginBottom: 35,
  },

  buttonContainer: {
    marginTop: Theme.spacing.md,
  },
});
