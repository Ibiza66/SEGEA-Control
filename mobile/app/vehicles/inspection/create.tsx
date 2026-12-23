
import {
  Redirect,
  useLocalSearchParams,
} from "expo-router";

import { getCurrentUser } from "../../../src/services/auth.service";

export default function CreateVehicleInspectionScreen() {
  const { vehicleId } = useLocalSearchParams<{
    vehicleId: string;
  }>();

  const user = getCurrentUser();

  if (
    !user?.activo ||
    user.rol !== "trabajador"
  ) {
    return <Redirect href="/vehicles" />;
  }

  if (
    typeof vehicleId !== "string" ||
    !vehicleId.trim()
  ) {
    return <Redirect href="/vehicles" />;
  }

  return (
    <Redirect
      href={{
        pathname: "/check-in/checklist/vehicle",
        params: {
          id: vehicleId,
        },
      }}
    />
  );
}
