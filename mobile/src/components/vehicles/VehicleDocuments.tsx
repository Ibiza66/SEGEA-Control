import { Pressable, Switch, Text, View } from "react-native";
import { documentFields, documentStatus, uniqueUnit, santiagoDay, validDocumentLink,
  type VehicleDocuments } from "../../services/vehicleDocuments";
import type { Inspection } from "../../types/Inspection";
import { formatCivilDate } from "../../utils/dateFormatting";
import { isCivilDate } from "../../services/technicalInspection.service";
import { Theme } from "../../theme/theme";
import AppInput from "../ui/AppInput";

const action = { color: Theme.colors.primaryDark, paddingVertical: 12 };
const reverse = (date: string) => date.split("-").reverse().join("-");

function DateField({ label, value, change }: {
  label: string; value?: string; change: (value?: string) => void;
}) {
  return <>
    <AppInput label={label} placeholder="DD-MM-AAAA" value={value ? reverse(value) : ""}
      onChangeText={input => change(input ? reverse(input) : undefined)} />
    <Text>{documentStatus(value, santiagoDay(new Date().toISOString()))}</Text>
  </>;
}

export function DocumentEditor({ data, change }: {
  data: VehicleDocuments; change: (data: VehicleDocuments) => void;
}) {
  const units = data.extintores;
  return <View style={{ gap: 8 }}>
    <Text>Último día de vigencia (DD-MM-AAAA). Deje vacío si desconoce la fecha.</Text>
    <DateField label="Permiso de circulación" value={data.permisoVigenteHasta}
      change={day => change({ ...data, permisoVigenteHasta: day })} />
    <DateField label="SOAP" value={data.soapVigenteHasta}
      change={day => change({ ...data, soapVigenteHasta: day })} />
    {units.map((unit, index) => {
      const update = (fields: Partial<typeof unit>) => change({ ...data,
        completos: fields.vigenteHasta !== undefined ? data.completos : false,
        extintores: units.map((item, i) => index === i ? { ...item, ...fields } : item) });
      return <View key={index}>
        <AppInput label={`Identificador del extintor ${index + 1}`} value={unit.id}
          onChangeText={id => update({ id })} />
        <AppInput label="Ubicación" placeholder="Cabina, pick-up u otra" value={unit.ubicacion}
          onChangeText={ubicacion => update({ ubicacion })} />
        <DateField label="Vencimiento" value={unit.vigenteHasta}
          change={vigenteHasta => update({ vigenteHasta })} />
        <Pressable accessibilityRole="button" onPress={() => change({ ...data, completos: false,
          extintores: units.filter((_, i) => i !== index) })}>
          <Text style={action}>Quitar extintor de esta ficha</Text>
        </Pressable>
      </View>;
    })}
    <Pressable accessibilityRole="button" onPress={() => change({ ...data, completos: false,
      extintores: [...units, { id: "", ubicacion: "" }] })}>
      <Text style={action}>+ Agregar extintor</Text>
    </Pressable>
    {units.length > 0 && <>
      <Text>Confirmo que se registraron todos los extintores del vehículo</Text>
      <Switch accessibilityLabel="Listado completo de extintores" value={data.completos}
        onValueChange={completos => change({ ...data, completos })} />
    </>}
  </View>;
}

export function DocumentSummary(props: { inspection: Inspection } | { current?: VehicleDocuments }) {
  const row = "inspection" in props ? props.inspection : undefined;
  const saved = row?.evidenciaDocumental;
  if (row && !validDocumentLink(row)) {
    return <Text>{saved ? "Referencia documental inconsistente" : "Sin evidencia histórica de permiso, SOAP y extintores"}</Text>;
  }
  const data = documentFields("current" in props ? props.current : saved?.registro);
  const day = saved?.diaEvaluacion ?? santiagoDay(new Date().toISOString());
  const describe = (date?: string) => documentStatus(date, day) +
    (isCivilDate(date) ? " · " + formatCivilDate(date) : "");
  return <View style={{ paddingVertical: 12, gap: 5 }}>
    <Text style={{ color: Theme.colors.primaryDark, fontWeight: "700" }}>
      {saved ? "Documentos al " + formatCivilDate(day) : "Vencimientos documentales"}
    </Text>
    <Text>Permiso de circulación · {describe(data.permisoVigenteHasta)}</Text>
    <Text>SOAP · {describe(data.soapVigenteHasta)}</Text>
    <Text>Extintores · {data.completos && data.extintores.every(u => uniqueUnit(u, data.extintores)) ? "Listado confirmado" : "Cobertura sin confirmar"}</Text>
    {data.extintores.map((unit, i) => !uniqueUnit(unit, data.extintores) ?
      <Text key={i}>Referencia de extintor inconsistente</Text> : <Text key={i}>
      {unit.id} · {unit.ubicacion} · {describe(unit.vigenteHasta)}
    </Text>)}
  </View>;
}
