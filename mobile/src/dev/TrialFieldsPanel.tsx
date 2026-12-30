import { Ionicons } from "@expo/vector-icons";
import { useState, type ReactNode } from "react";
import { Alert, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { Button } from "../components/checklist/VehicleChecklistView";
import { documentStatus, santiagoDay, uniqueUnit } from "../services/vehicleDocuments";
import { Theme } from "../theme/theme";
import { formatCivilDate, formatInspectionDate, formatInstantDateTime } from "../utils/dateFormatting";
import type { openTrial } from "./trialDraft";
import { dates, formatEntry, fuelLevels, labels, warning, type Driver, type Field } from "./trialFields";

type Trial = Awaited<ReturnType<typeof openTrial>>;
const drivers = { pendiente: "Por indicar", trabajador: "Soy el conductor", otro: "Otra persona" } as const;

function Panel({ title, children, expanded = false }: { title: string; children: ReactNode; expanded?: boolean }) {
  const [open, toggle] = useState(expanded);
  return <View style={styles.panel}>
    <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }}
      style={styles.row} onPress={() => toggle(!open)}>
      <Text style={styles.title}>{title}</Text>
      <Ionicons size={20} name={open ? "chevron-up" : "chevron-down"} color="#005A9C" />
    </Pressable>
    {open && <View style={styles.body}>{children}</View>}
  </View>;
}

function line(label: string, value?: string) {
  return <Text style={styles.text}><Text style={styles.label}>{label} · </Text>{value || "Sin registrar"}</Text>;
}

export function TrialFields({ trial, footer = false, close }: { trial: Trial; footer?: boolean; close: () => void }) {
  const { fields, reference, identity, state } = trial;
  const { worker, vehicle } = identity;
  const { revision, documentos, lectura, objetivo, cobertura, ultima } = reference;
  const day = santiagoDay(revision.fechaEvaluacion);
  const expiry = (date?: string) => date ? formatCivilDate(date) + " · " + documentStatus(date, day) : "Sin registrar";
  const km = (n: number | null) => n === null ? "Sin verificar" : n.toLocaleString("es-CL") + " km";
  const driver = fields.conductor === "trabajador" ? worker : fields.nombre;
  function edit(key: Field | "conductor", value: string) {
    try { trial.setField(key, value); } catch { close(); }
  }
  function field(key: Field) {
    const value = fields[key] ?? "";
    const message = warning(key, value);
    const multiline = key === "observaciones";
    return <View key={key}>
      {state.review ? line(labels[key], value.trim()) : <>
        <Text style={styles.label}>{labels[key]}</Text>
        <TextInput accessibilityLabel={labels[key]} style={[styles.input, multiline && { minHeight: 88 }]}
          keyboardType={key === "kilometraje" || key === "hora" || dates.has(key) ? "number-pad" : "default"}
          autoCorrect={false} multiline={multiline} editable={trial.status !== "error"}
          placeholder={dates.has(key) ? "DD-MM-AAAA" : key === "hora" ? "HH:mm" : "Opcional"} placeholderTextColor="#526578"
          value={value} onChangeText={text => edit(key, formatEntry(key, value, text))} />
      </>}
      {!!message && <Text style={styles.warning}>{message}</Text>}
    </View>;
  }
  function choose(value: Driver) {
    if (value === fields.conductor) return;
    const apply = () => {
      if (trial.fields === fields) edit("conductor", value);
    };
    if (fields.nombre || fields.licencia || fields.municipal || fields.interna) {
      Alert.alert("¿Cambiar conductor?", "Se retirarán su nombre y los datos de licencias de este borrador.", [
        { text: "Cancelar", style: "cancel" }, { text: "Cambiar", onPress: apply },
      ]);
    } else apply();
  }
  const level = fuelLevels.findIndex(value => value === fields.nivelCombustible);
  if (footer) return <>
    <Panel title="Daños, combustible y observaciones" expanded>
      <Text style={styles.text}>Describe la zona del vehículo si corresponde. Usa solo datos ficticios.</Text>
      {field("abolladura")}{field("rotura")}{field("rayon")}
      <View style={styles.fuel}>
        {line(labels.nivelCombustible, fields.nivelCombustible ?? "Sin indicar")}
        <View style={styles.gauge} accessible={false}>
          {fuelLevels.slice(1).map((part, i) => <View key={part} style={[styles.segment,
            { backgroundColor: level < 0 ? "#E9EDF2" : i < level ? "#005A9C" : "#DCECF8" }]} />)}
        </View>
        {!state.review && <View style={styles.levels}>
          {[...fuelLevels, ""].map(value => {
            const selected = (fields.nivelCombustible ?? "") === value;
            return <Pressable key={value} accessibilityRole="radio"
              accessibilityLabel={"Combustible · " + (value || "Sin indicar")}
              accessibilityState={{ checked: selected }} disabled={trial.status === "error"}
              style={[styles.choice, selected && styles.chosen]}
              onPress={() => edit("nivelCombustible", value)}>
              <Text style={[styles.label, selected && { color: "#FFFFFF" }]}>{value || "Sin indicar"}</Text>
            </Pressable>;
          })}
        </View>}
        {!!fields.combustible && line(labels.combustible, fields.combustible)}
      </View>
      {field("observaciones")}
    </Panel>
    <Panel title="Responsable y validación" expanded>
      {line("Trabajador autenticado", worker)}
      {line("Conductor declarado", driver)}
      {line("Responsable de la inspección", "Sin acreditar")}
      {line("Persona que valida", "Sin validación registrada")}
      <Text style={styles.text}>El ensayo no registra firmas ni acredita una revisión.</Text>
    </Panel>
  </>;

  return <View style={{ gap: 6 }}>
    <Panel title={vehicle.patente + " · R-PREV-05 v.7"} expanded={!state.review}>
      {line("Trabajador autenticado", worker)}
      {line("Creación del borrador · Santiago", formatInstantDateTime(vehicle.capturedAt))}
      {line("Última lectura de ficha", km(lectura))}
      {field("kilometraje")}
      <Text style={styles.text}>Solo datos ficticios. La lectura declarada no modifica el odómetro.</Text>
    </Panel>
    <Panel title="Fecha y hora de inspección">
      <Text style={styles.text}>Solo si se conocen. La creación del borrador no acredita la realización de la inspección.</Text>
      {field("fecha")}{field("hora")}
    </Panel>
    <Panel title="Mantención y documentación">
      {line("Ficha consultada al abrir", formatInstantDateTime(revision.fechaEvaluacion))}
      <Text style={styles.text}>Referencia actual, sin valor de evidencia histórica.</Text>
      {line("Última mantención", formatInspectionDate(ultima))}
      {line("Próxima mantención", objetivo === null ? "Sin verificar" : km(objetivo))}
      {cobertura !== "Válida" && line("Programación", cobertura)}
      {line("Permiso de circulación", expiry(documentos.permisoVigenteHasta))}
      {line("Seguro obligatorio (SOAP)", expiry(documentos.soapVigenteHasta))}
      {line("Revisión técnica", revision.precision ? (revision.mesDocumental ?
        revision.mesDocumental.split("-").reverse().join("-") + " · hasta " : "") +
        formatCivilDate(revision.fechaDocumental) : "Verificación pendiente")}
      {line("Extintores", documentos.completos && documentos.extintores.every(u => uniqueUnit(u, documentos.extintores))
        ? "Listado registrado" : "Listado por verificar")}
      {documentos.extintores.map((unit, i) => <View key={i}>
        {uniqueUnit(unit, documentos.extintores) ? line(unit.ubicacion + " · " + unit.id, expiry(unit.vigenteHasta))
          : line("Unidad " + (i + 1), "Referencia por verificar")}
      </View>)}
      {field("gases")}
    </Panel>
    <Panel title="Acreditaciones por faena">
      <Text style={styles.text}>Cambiar la faena retira el vencimiento asociado.</Text>
      {field("faena1")}{field("vence1")}{field("faena2")}{field("vence2")}
    </Panel>
    <Panel title="Conductor y licencias">
      <Text style={styles.text}>Usa solo nombres y licencias ficticios. Cambiar el nombre retira los datos de licencias.</Text>
      {state.review ? line("Conductor declarado", driver) : <>
        {(Object.keys(drivers) as Driver[]).map(value => <Button key={value} selected={value === fields.conductor}
          disabled={trial.status === "error"} label={drivers[value]} onPress={() => choose(value)} />)}
        {fields.conductor === "otro" && field("nombre")}
        {fields.conductor === "trabajador" && line("Conductor declarado", worker)}
      </>}
      {fields.conductor !== "pendiente" && <>{field("licencia")}{field("municipal")}{field("interna")}</>}
    </Panel>
  </View>;
}

const styles = StyleSheet.create({
  fuel: { gap: 6, paddingVertical: 4 },
  gauge: { flexDirection: "row", gap: 3 },
  segment: { flex: 1, height: 7, borderRadius: 4 },
  levels: { flexDirection: "row", flexWrap: "wrap", gap: 4 },
  choice: { flexGrow: 1, minWidth: 48, minHeight: 48, alignItems: "center", justifyContent: "center",
    paddingHorizontal: 6, borderRadius: 10, backgroundColor: "#F0F5FA" },
  chosen: { backgroundColor: "#005A9C" },
  panel: { backgroundColor: "#FFFFFF", borderRadius: 16, paddingHorizontal: 12, ...Theme.shadows.sm },
  row: { flexDirection: "row", alignItems: "center", minHeight: 48, gap: 6 },
  title: { flex: 1, fontSize: Theme.typography.bodySmall, fontWeight: "700", color: "#005A9C" },
  body: { gap: 9, paddingBottom: 12 },
  label: { color: "#203447", fontWeight: "600", fontSize: Theme.typography.bodySmall },
  text: { color: "#475569", fontSize: Theme.typography.bodySmall },
  input: { minHeight: 48, padding: 10, marginTop: 4, borderWidth: 1, borderColor: "#91BFDF",
    backgroundColor: "#F0F5FA", borderRadius: 12, color: "#203447", fontSize: Theme.typography.body },
  warning: { color: "#92400E", backgroundColor: "#FFF1CD", padding: 6, borderRadius: 8 },
});
