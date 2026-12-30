import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import * as ImagePicker from "expo-image-picker";
import { Fragment, memo, useEffect, useLayoutEffect, useRef, useState, type Dispatch } from "react";
import {
  AccessibilityInfo, Alert, Image, Keyboard, KeyboardAvoidingView, Modal, Platform,
  Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, useWindowDimensions, View,
} from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import GradientBackground from "../layout/GradientBackground";
import { Theme } from "../../theme/theme";
import type { Applicability, ChecklistAnswer, ChecklistQuestion, ChecklistSection } from "../../types/ChecklistTemplate";
import { applicabilityLabels, needsInput, type ChecklistViewState, type ChecklistAction,
  type PhysicalDetails, type presentPhysicalControls } from "./checklistPresentation";

type Form = Readonly<{
  header?: React.ReactNode;
  footer?: React.ReactNode;
  sections: readonly ChecklistSection[];
  options: readonly string[];
  physicalControls: (answer: ChecklistAnswer, details?: PhysicalDetails) => ReturnType<typeof presentPhysicalControls>;
  change: string;
  title: string;
  reviewTitle: string;
  exit: string;
  progress: string;
  special: string;
  done: string;
  incomplete: string;
  hint: string;
  storePhoto?: (answer: ChecklistAnswer, uri: string) => string;
}>;

const { colors: c, typography: type, spacing } = Theme;
type Icon = keyof typeof Ionicons.glyphMap;
const tones = [
  { icon: "checkmark-circle", ink: "#09613C", fill: "#DEF6EA" },
  { icon: "close-circle", ink: "#AB202B", fill: "#FDE6E8" },
  { icon: "remove-circle", ink: "#414B59", fill: "#E6EBF0" },
  { icon: "alert-circle", ink: "#804300", fill: "#FFEDBE" },
] as const;
const reasons: Record<string, string> = {
  regla: "Definición empresarial", respuesta: "Sin responder", observacion: "Observación", fotografia: "Fotografía",
  justificacion: "Justificación", "campo:detalle": "Detalle",
};

export function Button({ label, onPress, icon, primary, selected, context, disabled = false }: {
  label: string; onPress: () => void; icon?: Icon; primary?: boolean; selected?: boolean; context?: string;
  disabled?: boolean;
}) {
  const color = disabled ? c.textSecondary : primary || selected ? c.surface : c.primaryDark;
  return (
    <Pressable accessibilityRole="button" disabled={disabled} accessibilityState={{ selected, disabled }}
      accessibilityLabel={context ? context + ", " + label : label}
      onPress={onPress} style={({ pressed }) => [styles.button, (primary || selected) && styles.solid,
        disabled && { backgroundColor: "#E9EDF2" }, pressed && { opacity: 0.7 }]}>
      {icon && <Ionicons accessible={false} name={icon} size={20} color={color} />}
      <Text style={[styles.label, { color }]}>{label}</Text>
      {selected && <Ionicons accessible={false} name="checkmark" size={18} color={color} />}
    </Pressable>
  );
}

const choices = [
  { label: "Sí", value: true }, { label: "No", value: false }, { label: "No verificado", value: undefined },
] as const;

function Evidence({ answer, send, physical, form, question }: {
  form: Form; question: ChecklistQuestion;
  answer: ChecklistAnswer; send: Dispatch<ChecklistAction>; physical?: PhysicalDetails;
}) {
  const { options, physicalControls } = form;
  const rule = question.requisitos?.find(r => r.condicion === answer.condicion);
  const requirements = rule?.estado === "permitida" ? rule : undefined;
  const id = answer.itemId;
  const photos = answer.fotos ?? [];
  const busy = useRef(false);
  const [error, setError] = useState("");
  async function attach(camera: boolean) {
    if (busy.current) return;
    busy.current = true;
    setError("");
    try {
      if (camera && !(await ImagePicker.requestCameraPermissionsAsync()).granted) {
        setError("Cámara sin permiso. Puedes elegir una imagen de la galería.");
        return;
      }
      const pick = camera ? ImagePicker.launchCameraAsync : ImagePicker.launchImageLibraryAsync;
      const result = await pick({ mediaTypes: ["images"], quality: 0.65 });
      if (result.canceled) return;
      const uri = result.assets[0]?.uri;
      if (!uri) throw new Error();
      send({ type: "photos", id, original: answer, values: [...photos, form.storePhoto ? form.storePhoto(answer, uri) : uri] });
    } catch {
      setError("No se pudo obtener la imagen. Intenta nuevamente.");
    } finally {
      busy.current = false;
    }
  }
  function field(key: "observacion" | "justificacion" | "detalle", label: string, value = "") {
    return (
      <View style={{ gap: 6 }}>
        <Text style={styles.label}>{label}</Text>
        <TextInput multiline style={styles.input} accessibilityLabel={answer.item + ", " + label}
          value={value} placeholder="Escribe aquí" placeholderTextColor={c.textSecondary}
          onChangeText={text => send({ type: "edit", id, field: key, value: text })} />
      </View>
    );
  }
  const controls = physicalControls(answer, physical);
  const panel = controls.length > 0 && (
    <View style={styles.physical}>
      <Text style={styles.kicker}>Verificación física · Opcional</Text>
      {controls.map(control => (
        <View key={control.key} style={{ gap: 6 }}>
          <Text style={styles.label}>{control.label}</Text>
          <View style={styles.wrap}>
            {choices.map(({ label, value }) => (
              <Button key={label} label={label} context={answer.item + ", " + control.label}
                selected={control.value === value} disabled={answer.condicion === options[0] && value === true}
                onPress={() => send({ type: "physical", id, original: answer, key: control.key, value })} />
            ))}
          </View>
        </View>
      ))}
      {answer.condicion === options[0] && <Text style={styles.small}>Para indicar una falla, cambia la respuesta «Bueno».</Text>}
    </View>
  );
  return (
    <View style={styles.stack}>
      {requirements?.justificacion && field("justificacion", "Justificación obligatoria", answer.justificacion)}
      {requirements?.campos.some(field => field.id === "detalle") && field("detalle", "Detalle obligatorio", String(answer.complementos?.find(field => field.id === "detalle")?.valor ?? ""))}
      {!requirements?.fotografia && panel}
      {field("observacion", requirements?.observacion ? "Observación obligatoria" : "Observación opcional", answer.observacion)}
      <Text style={styles.label}>{requirements?.fotografia ? "Fotografía obligatoria" : "Fotografías opcionales"}</Text>
      <View style={styles.wrap}>
        <Button label="Cámara" icon="camera-outline" onPress={() => attach(true)} />
        <Button label="Galería" icon="images-outline" onPress={() => attach(false)} />
      </View>
      {!!error && <Text accessibilityRole="alert" style={styles.warning}>{error}</Text>}
      {photos.map((uri, i) => (
        <View key={i} style={styles.row}>
          <Image accessible accessibilityLabel={"Foto " + (i + 1)} source={{ uri }} style={styles.photo} />
          <Button label={"Quitar foto " + (i + 1)} icon="trash-outline"
            onPress={() => send({ type: "photos", id, original: answer, values: photos.filter((_, n) => n !== i) })} />
        </View>
      ))}
      {requirements?.fotografia && panel}
    </View>
  );
}

type CardProps = {
  form: Form;
  physical?: PhysicalDetails;
  question: ChecklistQuestion; answer?: ChecklistAnswer; gap: string; send: Dispatch<ChecklistAction>;
  review: boolean; optionWidth: number;
};

function ReviewRow({ form, question, answer, gap, send, physical }: CardProps) {
  const { options, physicalControls } = form;
  const tone = answer && tones[options.indexOf(answer.condicion)];
  const number = (question.id.startsWith("especial.") ? "E" : "G") + String(question.numero).padStart(2, "0");
  const status = !answer ? "Sin responder" : gap ? "Incompleta · Falta " + gap : "Completa";
  const checks = answer ? physicalControls(answer, physical).map(control =>
    control.label + " " + choices.find(choice => choice.value === control.value)?.label) : [];
  const note = [answer?.justificacion, answer?.complementos?.find(field => field.id === "detalle")?.valor, answer?.observacion, ...checks].filter(Boolean).join(" · ");
  const images = answer?.fotos ?? [];
  return (
    <Pressable accessibilityRole="button" accessibilityHint="Abre esta pregunta en el formulario"
      accessibilityLabel={[number, question.nombre, answer?.condicion, status, note, images.length + " fotos",
        answer ? "Editar" : "Responder"].filter(Boolean).join(", ")}
      style={({ pressed }) => [styles.reviewRow, pressed && { backgroundColor: c.primaryLight }]}
      onPress={() => send({ type: "go", id: question.id })}>
      <Text style={styles.code}>{number}</Text>
      <View style={styles.flex}>
        <Text style={styles.label}>{question.nombre}</Text>
        {tone && <View style={styles.inline}>
          <Ionicons name={tone.icon} size={16} color={tone.ink} />
          <Text style={[styles.small, styles.flex, { color: tone.ink, fontWeight: "600" }]}>{answer?.condicion}</Text>
        </View>}
        <Text style={answer && gap ? styles.warning : styles.small}>{status}</Text>
        {!!note && <Text style={styles.small}>{note}</Text>}
        {!!images.length && <View style={styles.thumbs}>{images.map((uri, i) =>
          <Image key={i} source={{ uri }} style={styles.thumb} />)}</View>}
      </View>
      <Ionicons name="create-outline" size={21} color={c.primary} />
    </Pressable>
  );
}

const Question = memo(function Question(props: CardProps) {
  const { question, answer, gap, send, review, optionWidth, form } = props;
  const { options, physicalControls } = form;
  const { id, nombre, numero } = question;
  const [expanded, setExpanded] = useState(false);
  if (review) return <ReviewRow {...props} />;
  const details = answer && (expanded || answer.condicion !== options[0] || !!answer.observacion || !!answer.fotos?.length || !!props.physical);
  function choose(option: string) {
    if (answer?.condicion === option) return;
    const apply = () => {
      Keyboard.dismiss();
      setExpanded(false);
      send({ type: "answer", id, option });
      if (Platform.OS !== "web") void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    };
    if (answer && (answer.observacion || answer.fotos?.length || answer.justificacion || answer.complementos?.length || props.physical)) {
      Alert.alert("¿Cambiar respuesta?", form.change, [
        { text: "Cancelar", style: "cancel" }, { text: "Cambiar", onPress: apply },
      ]);
    } else apply();
  }
  return (
    <View style={styles.card}>
      <View style={styles.row}>
        <Text style={styles.number}>{String(numero).padStart(2, "0")}</Text>
        <Text accessibilityRole="header" style={[styles.title, styles.flex]}>{nombre}</Text>
        {!gap && <Ionicons name="checkmark-done" size={22} color={c.primary} accessibilityLabel="Comprobación completa" />}
      </View>
      <View style={styles.wrap}>
        {options.map((label, i) => {
          const selected = answer?.condicion === label;
          const tone = tones[i];
          const color = selected ? tone.ink : c.primaryDark;
          return (
            <Pressable key={label} accessibilityRole="button" accessibilityState={{ selected }}
              accessibilityLabel={nombre + ", " + label} onPress={() => choose(label)}
              style={({ pressed }) => [styles.option, { flexBasis: optionWidth },
                selected && { borderColor: tone.ink, backgroundColor: tone.fill }, pressed && { opacity: 0.7 }]}>
              <Ionicons name={selected ? tone.icon : "ellipse-outline"} size={19} color={color} />
              <Text android_hyphenationFrequency="none" style={[styles.optionLabel, { color }]}>{label}</Text>
            </Pressable>
          );
        })}
      </View>
      {answer && (details ? (
        <>
          <Evidence form={form} question={question} key={answer.condicion} answer={answer} send={send} physical={props.physical} />
          {!!gap && <Text accessibilityLiveRegion="polite" style={styles.warning}>Falta · {gap}</Text>}
          {(!gap || gap === reasons.regla) &&
            <Button primary label="Continuar" onPress={() => { Keyboard.dismiss(); send({ type: "next", id }); }} />}
        </>
      ) : <Button label={physicalControls(answer).length ? "Verificación física, nota o foto" : "Añadir nota o foto"}
        icon="attach-outline" onPress={() => setExpanded(true)} />)}
    </View>
  );
});

export function VehicleChecklistView({ state, send, form, close, status, resetDisabled = false }: {
  resetDisabled?: boolean;
  status?: React.ReactNode;
  state: ChecklistViewState; send: Dispatch<ChecklistAction>; form: Form; close: () => void;
}) {
  const { sections } = form;
  const { progress, special, review, counts } = state;
  const [auto, setAuto] = useState(true);
  const [reader, setReader] = useState(false);
  const [reduce, setReduce] = useState(false);
  const { fontScale } = useWindowDimensions();
  // Ancho mínimo por columna para «Implementar», el icono y los márgenes.
  // El contenedor decide si caben dos columnas según el espacio real.
  const optionWidth = Math.ceil(44 + 106 * Math.max(1, fontScale));
  const scroll = useRef<ScrollView>(null);
  const offsets = useRef(new Map<string, number>());
  const pending = useRef<string | null>(null);
  const first = state.active.find(q => needsInput(state, q.id));
  const destination = first?.id ?? (special === "pendiente" ? "especial" : "fin");

  useEffect(() => {
    void AccessibilityInfo.isScreenReaderEnabled().then(setReader);
    void AccessibilityInfo.isReduceMotionEnabled().then(setReduce);
    const a = AccessibilityInfo.addEventListener("screenReaderChanged", setReader);
    const b = AccessibilityInfo.addEventListener("reduceMotionChanged", setReduce);
    return () => { a.remove(); b.remove(); };
  }, []);

  const target = state.target;
  const lastTarget = useRef<typeof target>(null);
  const interrupted = useRef(false);
  useLayoutEffect(() => {
    offsets.current.clear();
  }, [review]);
  useEffect(() => {
    if (!target || lastTarget.current === target) return;
    if (target.automatic && (!auto || reader)) {
      lastTarget.current = target;
      return;
    }
    interrupted.current = false;
    const timer = setTimeout(() => {
      lastTarget.current = target;
      if (interrupted.current) return;
      const y = offsets.current.get(target.id);
      if (y === undefined) pending.current = target.id;
      else scroll.current?.scrollTo({ y: Math.max(0, y - 8), animated: !reduce });
    }, target.automatic ? 240 : 40);
    return () => { clearTimeout(timer); pending.current = null; };
  }, [target, auto, reader, reduce]);

  function locate(id: string, y: number) {
    offsets.current.set(id, y);
    if (pending.current === id) {
      pending.current = null;
      scroll.current?.scrollTo({ y: Math.max(0, y - 8), animated: !reduce });
    }
  }
  function exit() {
    if (review) send({ type: "go", id: "inicio" });
    else close();
  }
  function confirmReset() {
    if (!review || resetDisabled) return;
    Alert.alert("¿Reiniciar checklist?",
      "Se quitarán las respuestas, notas, fotos vinculadas y verificaciones de este borrador. El equipamiento especial volverá a estar por decidir. Esta acción no se puede deshacer.",
      [
        { text: "Cancelar", style: "cancel" },
        { text: "Reiniciar", style: "destructive", onPress: () => send({ type: "reset", expected: state }) },
      ]);
  }
  function change(value: Applicability) {
    if (value === special) return;
    const apply = () => send({ type: "special", value });
    if (state.draft.secciones.some(group => group.seccionId === "especial" && group.respuestas.length)) {
      Alert.alert("¿Cambiar aplicabilidad?", "Se quitarán las respuestas y fotos de equipamiento especial.", [
        { text: "Cancelar", style: "cancel" }, { text: "Cambiar", onPress: apply },
      ]);
    } else apply();
  }
  const summary = progress.respondidas + " respondidas · " + progress.completas + "/" + progress.aplicables + " completas";
  return (
    <Modal visible animationType="fade" onRequestClose={exit} statusBarTranslucent navigationBarTranslucent>
      <SafeAreaProvider>
        <GradientBackground>
          <SafeAreaView style={styles.flex}>
            <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === "ios" ? "padding" : "height"}>
              <View style={styles.header}>
                <View style={styles.inline}>
                  <Text accessibilityRole="header" style={[styles.flex, styles.kicker]}>
                    {review ? form.reviewTitle : form.title}
                  </Text>
                  {!review && <Pressable accessibilityRole="button" accessibilityLabel="Abrir revisión final"
                    style={styles.reviewButton} onPress={() => { Keyboard.dismiss(); send({ type: "review" }); }}>
                    <Ionicons name="eye-outline" size={20} color={c.primaryDark} />
                    <Text style={styles.action}>Revisar</Text>
                  </Pressable>}
                  <Pressable accessibilityRole="button" accessibilityLabel={review ? "Volver al formulario" : form.exit}
                    style={styles.quick} onPress={exit}>
                    <Ionicons name={review ? "arrow-back" : "close"} size={25} color={c.primaryDark} />
                  </Pressable>
                </View>
                {status}
                <Text style={styles.small}>{summary}</Text>
                <View style={styles.track} accessibilityRole="progressbar" accessible accessibilityLabel={form.progress}
                  accessibilityValue={{ text: summary }}>
                  <View style={[styles.fill, { width: `${100 * progress.completas / progress.aplicables}%` }]} />
                </View>
              </View>
              <ScrollView key={review ? "review" : "form"} ref={scroll} contentContainerStyle={[styles.content, review && { gap: 0 }]}
                onTouchStart={() => { interrupted.current = true; pending.current = null; }}
                keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
                <View style={styles.intro} onLayout={e => locate("inicio", e.nativeEvent.layout.y)}>
                  {review && (
                    <View style={styles.stats}>
                      {([
                        ["Completas", counts.completas, "#E0F3E8", "#166534"],
                        ["Incompletas", counts.incompletas, "#FFF1CD", "#92400E"],
                        ["Sin responder", counts.sinRespuesta, "#E9EDF2", "#475569"],
                      ] as const).map(([name, value, backgroundColor, color]) => (
                        <View key={name} accessible accessibilityLabel={name + ", " + value}
                          style={[styles.stat, { flexBasis: 90 * fontScale, backgroundColor }]}>
                          <Text style={[styles.statValue, { color }]}>{value}</Text>
                          <Text style={[styles.statLabel, { color }]}>{name}</Text>
                        </View>
                      ))}
                    </View>
                  )}
                  <Text style={styles.small}>{form.hint}</Text>
                  {progress.reglasPendientes && <Text style={styles.warning}>Reglas pendientes de definición</Text>}
                  {form.header}
                  <View style={styles.actions}>
                    <Pressable accessibilityRole="button" style={styles.actionRow}
                      onPress={() => send({ type: "go", id: "especial" })}>
                      <Ionicons name="construct-outline" size={20} color={c.primaryDark} />
                      <View style={styles.flex}>
                        <Text style={styles.label}>Equipamiento especial</Text>
                        <Text style={styles.small}>{sections.find(s => s.id === "especial")?.preguntas.length} comprobaciones adicionales · {applicabilityLabels[special]}</Text>
                      </View>
                      <Ionicons name="chevron-forward" size={18} color={c.primaryDark} />
                    </Pressable>
                    <View style={[styles.actionRow, styles.divider]}>
                      <Ionicons name="play-skip-forward-outline" size={20} color={c.primaryDark} />
                      <Text style={[styles.label, styles.flex]}>{reader ? "Avance manual con lector de pantalla" : "Avance automático"}</Text>
                      <Switch accessibilityLabel="Avance automático" value={auto && !reader} disabled={reader}
                        trackColor={{ false: c.border, true: "#91BFDF" }} thumbColor={auto && !reader ? "#005A9C" : c.surface}
                        onValueChange={setAuto} />
                    </View>
                    {(first || special === "pendiente") && (
                      <Pressable accessibilityRole="button" style={[styles.actionRow, styles.divider]}
                        onPress={() => send({ type: "go", id: destination })}>
                        <Ionicons name="locate-outline" size={20} color={c.primaryDark} />
                        <Text style={[styles.action, styles.flex]}>Ir a primera pendiente</Text>
                        <Ionicons name="chevron-forward" size={18} color={c.primaryDark} />
                      </Pressable>
                    )}
                    {review && (
                      <Pressable accessibilityRole="button" disabled={resetDisabled} accessibilityState={{ disabled: resetDisabled }}
                        style={[styles.actionRow, styles.divider, resetDisabled && { opacity: 0.5 }]} onPress={confirmReset}>
                        <Ionicons name="refresh-outline" size={20} color="#AB202B" />
                        <Text style={[styles.action, styles.flex, { color: "#AB202B" }]}>Reiniciar checklist</Text>
                      </Pressable>
                    )}
                  </View>
                </View>
                {sections.map(section => (
                  <Fragment key={section.id}>
                    <Text accessibilityRole="header" style={styles.section} onLayout={e => locate(section.id, e.nativeEvent.layout.y)}>
                      {section.nombre} · {section.preguntas.length}
                    </Text>
                    {section.id === "especial" && !review && <View style={styles.card}>
                      <Text style={styles.label}>{form.special}</Text>
                      {(Object.keys(applicabilityLabels) as Applicability[]).map(key =>
                          <Button key={key} label={applicabilityLabels[key]} selected={special === key} onPress={() => change(key)} />)}
                    </View>}
                    {(section.id !== "especial" || special === "aplica") && section.preguntas.map(q => (
                      <View key={q.id} onLayout={e => locate(q.id, e.nativeEvent.layout.y)}>
                        <Question form={form} question={q} optionWidth={optionWidth} review={review}
                          gap={state.gaps.get(q.id)?.map(reason => reasons[reason]).join(" · ") ?? ""}
                          answer={state.answers.get(q.id)} physical={state.details.get(q.id)} send={send} />
                      </View>
                    ))}
                  </Fragment>
                ))}
                <View style={[styles.card, review && { marginTop: 10 }]} onLayout={e => locate("fin", e.nativeEvent.layout.y)}>
                  {form.footer}
                  <Text style={styles.title}>{progress.finalizable ? form.done : form.incomplete}</Text>
                  <Text style={styles.body}>{summary}. Equipamiento especial · {applicabilityLabels[special]}.</Text>
                  {!review && (first || special === "pendiente") && <Button label="Ir a primera pendiente" onPress={() => send({ type: "go", id: destination })} />}
                  <Button primary label={review ? "Volver al formulario" : "Revisión final"}
                    onPress={() => send(review ? { type: "go", id: "inicio" } : { type: "review" })} />
                </View>
              </ScrollView>
            </KeyboardAvoidingView>
          </SafeAreaView>
        </GradientBackground>
      </SafeAreaProvider>
    </Modal>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  quick: { width: 48, height: 48, alignItems: "center", justifyContent: "center" },
  reviewButton: {
    flexDirection: "row", alignItems: "center", gap: 4, minHeight: 48, paddingHorizontal: 8,
    borderRadius: 10, backgroundColor: c.primaryLight, maxWidth: "48%",
  },
  action: { color: c.primaryDark, fontWeight: "700", fontSize: type.bodySmall, flexShrink: 1 },
  header: {
    backgroundColor: c.surface, paddingHorizontal: 12, paddingTop: 2, paddingBottom: 7, gap: 4,
    borderBottomColor: c.border, borderBottomWidth: 1,
  },
  row: { flexDirection: "row", alignItems: "center", gap: 10 },
  inline: { flexDirection: "row", alignItems: "center", gap: 5 },
  stack: { gap: 10 },
  wrap: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", gap: 6 },
  content: { gap: 10, padding: 10, paddingBottom: spacing.xl },
  intro: { gap: 5 },
  actions: { backgroundColor: "#FFFFFF", paddingHorizontal: 12, borderRadius: 16, ...Theme.shadows.sm },
  actionRow: { minHeight: 48, paddingVertical: 4, flexDirection: "row", alignItems: "center", gap: 10 },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: "#DCECF8" },
  stats: { flexDirection: "row", flexWrap: "wrap", gap: 4 },
  stat: { flexGrow: 1, maxWidth: "100%", alignItems: "center", justifyContent: "center", paddingVertical: 3, borderRadius: 8 },
  statValue: { fontSize: type.body, fontWeight: "700", fontVariant: ["tabular-nums"] },
  statLabel: { fontSize: type.caption, fontWeight: "600", textAlign: "center" },
  section: { fontSize: type.bodySmall, fontWeight: "700", color: c.primaryDark, paddingVertical: 8 },
  reviewRow: {
    backgroundColor: c.surface, flexDirection: "row", gap: 8, alignItems: "center", minHeight: 48,
    paddingHorizontal: 10, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: c.border,
  },
  code: { color: c.primaryDark, fontWeight: "700", fontSize: type.caption, fontVariant: ["tabular-nums"] },
  thumbs: { flexDirection: "row", gap: 4, flexWrap: "wrap", marginTop: 4 },
  thumb: { width: 38, height: 38, borderRadius: 6 },
  card: {
    backgroundColor: c.surface, borderRadius: 12, padding: 10, gap: 8,
    borderWidth: 1, borderColor: "#D6E4ED",
  },
  physical: { gap: 10, backgroundColor: "#F0F5FA", padding: 10, borderRadius: 12, borderWidth: 1, borderColor: "#DCECF8" },
  track: { backgroundColor: c.divider, height: 6, borderRadius: 4, overflow: "hidden" },
  fill: { backgroundColor: c.secondary, height: 6, borderRadius: 4 },
  number: {
    fontSize: type.body, fontWeight: "700", color: c.primaryDark, backgroundColor: c.primaryLight,
    padding: 6, borderRadius: 8, fontVariant: ["tabular-nums"],
  },
  kicker: { fontSize: type.caption, fontWeight: "700", color: c.primary, letterSpacing: 0.7 },
  title: { color: c.text, fontSize: 18, fontWeight: "700" },
  label: { color: c.text, fontSize: type.body, fontWeight: "600", flexShrink: 1 },
  small: { color: "#465A6B", fontSize: type.bodySmall },
  body: { color: c.text, fontSize: type.body },
  option: {
    flexGrow: 1, minHeight: 48, maxWidth: "100%", flexDirection: "row", alignItems: "center",
    paddingHorizontal: 7, paddingVertical: 5, gap: 5, borderRadius: 10,
    backgroundColor: c.surface, borderColor: "#BDD3E3", borderWidth: 1,
  },
  optionLabel: { flex: 1, fontSize: 15, fontWeight: "600" },
  button: {
    minHeight: 48, paddingVertical: 6, paddingHorizontal: 8, borderRadius: 10, flexGrow: 1, maxWidth: "100%",
    borderWidth: 1, borderColor: "#BDD3E3", backgroundColor: c.surface, gap: 6,
    flexDirection: "row", alignItems: "center", justifyContent: "center",
  },
  solid: { backgroundColor: c.primary, borderColor: c.primary },
  photo: { width: 76, height: 76, borderRadius: 10 },
  warning: { color: "#92400E", fontWeight: "600", fontSize: type.bodySmall },
  input: {
    textAlignVertical: "top", color: c.text, fontSize: type.body, minHeight: 70, padding: 12,
    borderWidth: 1, borderColor: "#9AB2C4", borderRadius: 10, backgroundColor: c.background,
  },
});
