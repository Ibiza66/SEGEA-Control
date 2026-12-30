import { useEffect, useReducer, useRef, useState } from "react";
import { Alert, AppState, Text, View } from "react-native";
import { Button, VehicleChecklistView } from "../components/checklist/VehicleChecklistView";
import { getCurrentUser } from "../services/auth.service";
import type { Vehicle } from "../types/Vehicle";
import { trialVehicle } from "./trialVehicle";
import { TrialFields } from "./TrialFieldsPanel";
import { openTrial, options, physicalControls, sections } from "./trialDraft";

type Trial = Awaited<ReturnType<typeof openTrial>>;

export default function TrialEntry({ vehicle }: { vehicle: Vehicle }) {
  const [loading, setLoading] = useState(false);
  const [, refresh] = useReducer(n => n + 1, 0);
  const current = useRef<Trial | null>(null);
  const mounted = useRef(false);
  const trial = current.current;

  function close() {
    current.current?.close();
    current.current = null;
    if (mounted.current) refresh();
  }
  useEffect(() => {
    mounted.current = true;
    const listener = AppState.addEventListener("change", () => {
      try { current.current?.check(); } catch { close(); }
    });
    return () => {
      mounted.current = false;
      listener.remove();
      close();
    };
  }, []);

  const user = getCurrentUser();
  if (!__DEV__ || !user?.activo || user.rol !== "trabajador" || !trialVehicle(vehicle, user.id)) return null;

  async function start() {
    if (loading) return;
    setLoading(true);
    try {
      const opened = await openTrial(vehicle.id, () => {
        if (!mounted.current) return;
        try { current.current?.check(); refresh(); } catch { close(); }
      });
      opened.check();
      if (!mounted.current) return opened.close();
      current.current = opened;
    } catch {
      if (mounted.current) Alert.alert("No se pudo abrir el ensayo",
        "Comprueba sesión, ficha, almacenamiento y fotos. No se reemplazaron los registros existentes.");
    } finally {
      if (mounted.current) setLoading(false);
    }
  }
  if (!trial) return (
    <View style={{ marginTop: 12 }}>
      <Button icon="flask-outline" label={loading ? "Abriendo…" : "Ensayo · Borrador local v.7"}
        disabled={loading} onPress={start} />
    </View>
  );
  function exit() {
    if (trial?.status === "saving") return Alert.alert("Espera a que termine el guardado.");
    if (trial?.status === "error") {
      Alert.alert("Cambios sin confirmar", "Al salir se perderán los cambios locales no guardados.", [
        { text: "Volver" }, { text: "Salir y releer después", onPress: close },
      ]);
    } else close();
  }
  const form = {
    header: <TrialFields trial={trial} close={close} />,
    footer: <TrialFields trial={trial} close={close} footer />,
    options, sections, physicalControls, storePhoto: trial.storePhoto,
    title: "ENSAYO · " + vehicle.patente, reviewTitle: "ENSAYO · Revisión",
    exit: "Salir del ensayo", progress: "Progreso del borrador", special: "¿Aplica en este ensayo?",
    change: "Se quitarán las verificaciones, observaciones y fotos de esta respuesta.",
    done: "Borrador", incomplete: "Reglas pendientes de definición",
    hint: "Modo de prueba · Sin envío de inspecciones",
  };
  return <VehicleChecklistView state={trial.state} form={form} close={exit}
    resetDisabled={trial.status !== "saved"}
    send={action => {
      try { trial.send(action); } catch { close(); }
    }}
    status={trial.status === "error"
      ? <Button label="Sin confirmar · Reintentar" onPress={trial.retry} />
      : <Text accessibilityLiveRegion="polite">{trial.status === "saving" ? "Guardando…" : "Guardado local"}</Text>} />;
}
