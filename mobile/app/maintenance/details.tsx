import { Ionicons } from "@expo/vector-icons";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useState } from "react";
import { Alert, ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import ScreenContainer from "../../src/components/layout/ScreenContainer";
import { Theme } from "../../src/theme/theme";
import { captureSessionCheck, getCurrentUser } from "../../src/services/auth.service";
import { getPendingMaintenance } from "../../src/services/maintenanceWorkflow.service";
import { appendCertificate, getMaintenanceById, loadMaintenances } from "../../src/services/maintenance.service";
import { certificateStatus, pickMaintenanceDocument, maintenanceDocumentExists, formatDocumentSize } from "../../src/services/maintenanceDocument.service";
import type { Maintenance, MaintenanceDocumentType } from "../../src/types/Maintenance";

const documentLabels: Record<MaintenanceDocumentType, string> = {
  certificado: "Certificado de mantención",
  factura: "Factura",
  orden_trabajo: "Orden de trabajo",
  otro: "Otro documento",
};
function date(value?: string, time = false) {
  if (!value) return "Sin registrar";
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? "Fecha inválida" : time ? d.toLocaleString("es-CL") : d.toLocaleDateString("es-CL");
}
function km(value?: number) {
  return typeof value === "number" && Number.isFinite(value) ? `${value.toLocaleString("es-CL")} km` : "Sin registrar";
}
function Field({ label, value }: { label: string; value?: string }) {
  return <View style={styles.field}><Text style={styles.label}>{label}</Text><Text style={styles.value}>{value || "Sin registrar"}</Text></View>;
}
function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return <><Text style={styles.section}>{title}</Text><View style={styles.card}>{children}</View></>;
}
export default function MaintenanceDetailsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [record, setRecord] = useState<Maintenance | null>(null);
  const [attaching, setAttaching] = useState(false);
  const [pending, setPending] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const user = getCurrentUser();
  const allowed = !!user?.activo && user.rol === "administrador";
  useFocusEffect(useCallback(() => {
    let active = true;
    setRecord(null);
    setError(false);
    setLoading(true);
    async function load() {
      try {
        if (!allowed || !id) return;
        const verify = captureSessionCheck();
        await loadMaintenances();
        verify();
        const unfinished = await getPendingMaintenance();
        verify();
        if (active) setPending(unfinished?.id === id);
        const current = getCurrentUser();
        if (active && current?.activo && current.rol === "administrador") setRecord(getMaintenanceById(id) ?? null);
      } catch (e) {
        console.error("Error al cargar mantención:", e);
        if (active) setError(true);
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => { active = false; };
  }, [id, allowed]));
  async function attach() {
    if (!allowed || attaching || !record || record.id !== id) return;
    const verify = captureSessionCheck();
    setAttaching(true);
    try {
      const doc = await pickMaintenanceDocument(record.vehicleId, id, "certificado");
      verify();
      if (!doc) return;
      const updated = await appendCertificate(record, doc);
      verify();
      setRecord(updated);
    } catch {
      Alert.alert("Certificado sin confirmar", "Vuelve a consultar la mantención antes de reintentar.");
    } finally {
      setAttaching(false);
    }
  }
  return <ScreenContainer>
    <Pressable accessibilityRole="button" style={styles.back} onPress={() => router.canGoBack() ? router.back() : router.replace("/vehicles")}>
      <Ionicons name="arrow-back" size={22} color={Theme.colors.primary}/><Text style={styles.backText}>Volver</Text>
    </Pressable>
    <Text style={styles.title}>Detalle de mantención</Text>
    {!allowed ? <Text style={styles.value}>No tienes permisos para consultar esta mantención.</Text> : loading ? <ActivityIndicator color={Theme.colors.primary}/> : error ? <Text style={styles.value}>No se pudo cargar la mantención.</Text> : !record || record.id !== id ? <Text style={styles.value}>Mantención no encontrada.</Text> : <>
      <View style={styles.card}>
        <View style={styles.row}><Ionicons
  name={
    record.tipo === "preventiva"
      ? "construct-outline"
      : "build-outline"
  }
  size={34}
  color={
    record.tipo === "preventiva"
      ? Theme.colors.primary
      : Theme.colors.warning
  }
/><View style={styles.flex}><Text style={styles.section}>{record.tipo === "preventiva" ? "Mantención preventiva" : "Mantención correctiva"}</Text><Text style={styles.value}>{record.marca} {record.modelo} · {record.patente}</Text><Text style={styles.label}>{date(record.fechaMantencion)}</Text></View></View>
      </View>
      <Section title="Información técnica">
        <View style={styles.row}><View style={styles.flex}><Field label="Kilometraje" value={km(record.kilometrajeMantencion)}/></View>{record.tipo === "preventiva" && <View style={styles.flex}><Field label="Próxima mantención" value={km(record.kilometrajeProximaMantencion)}/></View>}</View>
        {record.tipo === "preventiva" && <><Field label="Intervalo" value={km(record.intervaloMantencionKm)}/><Field label="Fecha próxima mantención" value={date(record.fechaProximaMantencion)}/></>}
        <Field
  label="Taller"
  value={record.taller}
/>

{record.tipo === "correctiva" && (
  <Field
    label="Falla detectada"
    value={record.fallaDetectada}
  />
)}

<Field
  label="Trabajos realizados"
  value={record.trabajosRealizados}
/>

<Field
  label="Observaciones"
  value={record.observaciones || "Sin observaciones"}
/>
      </Section>
      <Section title="Información económica">
        <Field label="Costo de mantención" value={typeof record.costo === "number" ? record.costo.toLocaleString("es-CL", { style: "currency", currency: "CLP" }) : undefined}/><Field label="Número de factura" value={record.numeroFactura}/>
      </Section>
      <Section title="Documentos adjuntos">
        <Text style={styles.value}>{certificateStatus(record)}</Text>
        {pending && <Text style={styles.value}>Cierre pendiente. Recupera el registro desde Tareas.</Text>}
        {!pending && certificateStatus(record) !== "Certificado adjunto" && (
          <Pressable style={styles.document} accessibilityRole="button" disabled={attaching} onPress={attach}>
            <Text style={styles.value}>{attaching ? "Guardando…" : "Adjuntar certificado del taller"}</Text>
          </Pressable>
        )}
        {record.documentos.length === 0 ? <Text style={styles.value}>Sin documentos adjuntos.</Text> : record.documentos.map(doc => {
          const available = maintenanceDocumentExists(doc, record.vehicleId, record.id);
          return <Pressable key={doc.id} style={styles.document} accessibilityRole="button" accessibilityState={{ disabled: !available }} disabled={!available} onPress={() => router.push({ pathname: "/maintenance/document", params: { id: record.id, documentId: doc.id } })}>
            <Ionicons name="document-text-outline" size={25} color={Theme.colors.primary}/>
            <View style={styles.flex}>
              <Text style={styles.value}>{documentLabels[doc.tipo] || "Documento"}</Text>
              <Text style={styles.label}>{doc.nombre}</Text>
              <Text style={styles.label}>{formatDocumentSize(doc.tamanoBytes)}</Text>
              <Text style={[styles.label, {color: available ? Theme.colors.success : Theme.colors.danger}]}>{available ? "Archivo disponible" : "Archivo no encontrado"}</Text>
            </View>
            {available && <Ionicons name="chevron-forward" size={20} color={Theme.colors.primary}/>}
          </Pressable>;
        })}
      </Section>

<Section title="Trazabilidad">
  <Field
    label="Responsable asignado"
    value={record.responsableNombre}
  />

  <Field
    label="Registrado por"
    value={record.registradoPorNombre}
  />

  <Field
    label="Fecha y hora de registro"
    value={date(record.fechaRegistro, true)}
  />

  <Field
    label="ID de mantención"
    value={record.id}
  />

  <Field
    label="ID de tarea asociada"
    value={record.taskId}
  />

  {record.inspectionId && (
    <Field
      label="ID de inspección de origen"
      value={record.inspectionId}
    />
  )}
</Section>
    </>}
  </ScreenContainer>;
}
const styles = StyleSheet.create({
  back: {flexDirection:"row",alignItems:"center",gap:8,marginBottom:16},
  backText:{color:Theme.colors.primary,fontSize:16,fontWeight:"600"},
  title:{fontSize:28,fontWeight:"700",color:Theme.colors.text,marginBottom:20},
  section:{fontSize:20,fontWeight:"700",color:Theme.colors.text,marginBottom:10},
  card:{backgroundColor:Theme.colors.surface,borderRadius:18,padding:20,marginBottom:20,...Theme.shadows.md},
  row:{flexDirection:"row",alignItems:"flex-start",gap:12},
  flex:{flex:1,minWidth:0},
  field:{marginBottom:14},
  label:{fontSize:14,color:Theme.colors.textSecondary},
  value:{fontSize:16,color:Theme.colors.text,lineHeight:23,fontWeight:"600",marginTop:3},
  document:{flexDirection:"row",alignItems:"flex-start",gap:12,paddingVertical:12,borderBottomWidth:1,borderBottomColor:"#E5E7EB"},
});
