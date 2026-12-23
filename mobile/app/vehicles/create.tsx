
import { useCallback, useState } from "react";
import { Redirect, useFocusEffect } from "expo-router";
import { ActivityIndicator, View } from "react-native";

import VehicleForm from "../../src/components/vehicles/VehicleForm";
import GradientBackground from "../../src/components/layout/GradientBackground";
import { getCurrentUser } from "../../src/services/auth.service";
import { Theme } from "../../src/theme/theme";

export default function CreateVehicleScreen() {
  const [authorized, setAuthorized] =
    useState<boolean | null>(null);

  useFocusEffect(
    useCallback(() => {
      const user = getCurrentUser();

      setAuthorized(
        !!user?.activo &&
          user.rol === "administrador"
      );

      return () => {
        setAuthorized(null);
      };
    }, [])
  );

  if (authorized === null) {
    return (
      <GradientBackground>
        <View
          style={{
            flex: 1,
            justifyContent: "center",
            alignItems: "center",
          }}
        >
          <ActivityIndicator
            size="large"
            color={Theme.colors.primary}
          />
        </View>
      </GradientBackground>
    );
  }

  const currentUser = getCurrentUser();

  if (
    !authorized ||
    !currentUser?.activo ||
    currentUser.rol !== "administrador"
  ) {
    return <Redirect href="/vehicles" />;
  }

  return <VehicleForm mode="create" />;
}
