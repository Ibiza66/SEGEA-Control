import { Ionicons } from "@expo/vector-icons";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { ActivityIndicator, Alert, Image, Pressable, StyleSheet, Text, View } from "react-native";
import ScreenContainer from "../../src/components/layout/ScreenContainer";
import { Theme } from "../../src/theme/theme";
import { getCurrentUser } from "../../src/services/auth.service";
import { getMaintenanceById, loadMaintenances } from "../../src/services/maintenance.service";
import { formatDocumentSize, getMaintenanceDocumentMime, maintenanceDocumentExists, openMaintenancePdf, shareMaintenanceDocument } from "../../src/services/maintenanceDocument.service";
import type { MaintenanceDocument, MaintenanceDocumentType } from "../../src/types/Maintenance";

const labels: Record<MaintenanceDocumentType, string> = { certificado: "Certificado de mantención", factura: "Factura", orden_trabajo: "Orden de trabajo", otro: "Otro documento" };
export default function MaintenanceDocumentScreen() {
  const { id, documentId } = useLocalSearchParams<{ id: string; documentId: string }>();
  const [doc, setDoc] = useState<MaintenanceDocument | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [imageError, setImageError] = useState(false);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const user = getCurrentUser();
  const allowed = !!user?.activo && user.rol === "administrador";
  useFocusEffect(useCallback(() => {
    let active = true;
    setDoc(null); setError(""); setImageError(false); setLoading(true);
    async function load() {
      try {
        if (!allowed || !id || !documentId) return;
        await loadMaintenances();
        const current = getCurrentUser();
        if (active && current?.activo && current.rol === "administrador") {
          setDoc(getMaintenanceById(id)?.documentos.find(item => item.id === documentId) ?? null);
        }
      } catch (e) { console.error(e); if (active) setError("No se pudo cargar el documento."); }
      finally { if (active) setLoading(false); }
    }
    void load();
    return () => { active = false; };
  }, [id, documentId, allowed]));
  const available = !!doc && maintenanceDocumentExists(doc);
  const mime = doc ? getMaintenanceDocumentMime(doc) : "";
  const isImage = mime === "image/jpeg" || mime === "image/png";
  async function perform(action: "open" | "share") {
    if (!doc || busyRef.current) return;
    busyRef.current = true; setBusy(true);
    try {
      if (action === "open") await openMaintenancePdf(doc);
      else await shareMaintenanceDocument(doc);
    } catch (e) {
      console.error(e);
      Alert.alert("No se pudo acceder al documento", action === "open" ? "Comprueba que el archivo esté disponible y que tengas un visor PDF instalado. También puedes intentar compartirlo." : e instanceof Error ? e.message : "No se pudo compartir el archivo.");
    } finally { busyRef.current = false; setBusy(false); }
  }
  return <ScreenContainer>
    <Pressable accessibilityRole="button" disabled={busy} style={styles.back} onPress={() => router.canGoBack() ? router.back() : router.replace({ pathname: "/maintenance/details", params: { id } })}>
      <Ionicons name="arrow-back" size={22} color={Theme.colors.primary}/><Text style={styles.backText}>Volver</Text>
    </Pressable>
    <Text style={styles.title}>Detalle de documento</Text>
    {!allowed ? <Text style={styles.value}>No tienes permisos para consultar este documento.</Text> : loading ? <ActivityIndicator color={Theme.colors.primary}/> : error ? <Text style={styles.value}>{error}</Text> : !doc ? <Text style={styles.value}>Documento no encontrado.</Text> : <>
      <View style={styles.card}>
        <View style={styles.row}><Ionicons name="document-text-outline" size={30} color={Theme.colors.primary}/><View style={styles.flex}><Text style={styles.value}>{labels[doc.tipo] || "Documento"}</Text><Text style={styles.label}>{doc.nombre}</Text><Text style={styles.label}>{formatDocumentSize(doc.tamanoBytes)} · {mime === "application/pdf" ? "PDF" : mime === "image/png" ? "PNG" : mime === "image/jpeg" ? "JPG" : "Formato desconocido"}</Text></View></View>
        <Text style={[styles.label, {marginTop:12,color:available ? Theme.colors.success : Theme.colors.danger}]}>{available ? "Archivo disponible" : "Archivo no encontrado"}</Text>
      </View>
      {available && <>
        <View style={styles.card}>
          <Text style={styles.section}>Vista previa</Text>
          {isImage ? imageError ? <Text style={styles.label}>No se pudo mostrar la imagen.</Text> : <Image source={{uri:doc.uri}} style={styles.image} resizeMode="contain" accessibilityLabel={doc.nombre} onError={() => setImageError(true)}/> : <Text style={styles.label}>{mime === "application/pdf" ? "Abre el PDF con un visor compatible del dispositivo." : "Este formato no admite vista previa."}</Text>}
        </View>
        {mime === "application/pdf" && <Pressable accessibilityRole="button" disabled={busy} style={[styles.button,busy && styles.disabled]} onPress={() => void perform("open")}><Ionicons name="open-outline" size={22} color="white"/><Text style={styles.buttonText}>Abrir PDF</Text></Pressable>}
        {(isImage || mime === "application/pdf") && <Pressable accessibilityRole="button" disabled={busy} style={[styles.button,busy && styles.disabled]} onPress={() => void perform("share")}><Ionicons name="share-social-outline" size={22} color="white"/><Text style={styles.buttonText}>Compartir documento</Text></Pressable>}
        {busy && <ActivityIndicator color={Theme.colors.primary}/>}
      </>}
    </>}
  </ScreenContainer>;
}
const styles = StyleSheet.create({
  back:{flexDirection:"row",alignItems:"center",gap:8,marginBottom:16}, backText:{color:Theme.colors.primary,fontSize:16,fontWeight:"600"},
  title:{fontSize:28,fontWeight:"700",color:Theme.colors.text,marginBottom:20}, section:{fontSize:20,fontWeight:"700",color:Theme.colors.text,marginBottom:12},
  card:{backgroundColor:Theme.colors.surface,borderRadius:18,padding:20,marginBottom:20,...Theme.shadows.md}, row:{flexDirection:"row",alignItems:"flex-start",gap:12}, flex:{flex:1,minWidth:0},
  label:{fontSize:14,color:Theme.colors.textSecondary,marginTop:4}, value:{fontSize:16,color:Theme.colors.text,fontWeight:"600",lineHeight:23},
  image:{width:"100%",height:320,backgroundColor:"#F1F5F9",borderRadius:12}, button:{backgroundColor:Theme.colors.primary,borderRadius:14,padding:16,flexDirection:"row",alignItems:"center",justifyContent:"center",gap:10,marginBottom:12}, buttonText:{color:"white",fontSize:16,fontWeight:"600",flexShrink:1}, disabled:{opacity:0.5}
});
