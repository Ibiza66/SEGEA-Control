import { useReducer, useState } from "react";
import { Alert, Keyboard, View } from "react-native";
import { Theme } from "../theme/theme";
import { Button, VehicleChecklistView } from "../components/checklist/VehicleChecklistView";
import { interact, options, physicalControls, sections, startDemo } from "./checklistDemo";

const form = {
  options, sections, physicalControls,
  change: "Se quitarán las verificaciones, los datos y las fotos de esta respuesta de prueba.",
  title: "DEMO · R-PREV-05 v.7",
  reviewTitle: "DEMO · Revisión final",
  exit: "Salir de la demo",
  progress: "Progreso de prueba",
  special: "¿Aplica esta sección en la prueba?",
  done: "Prueba completa",
  incomplete: "Prueba incompleta",
  hint: "Modo de prueba · Sin envío de inspecciones",
};

export default function DemoEntry() {
  const [open, setOpen] = useState(false);
  if (!__DEV__) return null;
  return (
    <View style={{ marginTop: Theme.spacing.md }}>
      <Button icon="flask-outline" label="Demo · Checklist vehicular" onPress={() => {
        Keyboard.dismiss();
        setOpen(true);
      }} />
      {open && <Demo close={() => setOpen(false)} />}
    </View>
  );
}

function Demo({ close }: { close: () => void }) {
  const [state, send] = useReducer(interact, undefined, startDemo);
  function confirmExit() {
    Alert.alert("¿Salir de la demo?", "Se descartarán las respuestas y los adjuntos de prueba.", [
      { text: "Volver", style: "cancel" }, { text: "Salir", onPress: close },
    ]);
  }
  return <VehicleChecklistView form={form} state={state} send={send} close={confirmExit} />;
}
