
import { useEffect, useRef, useState } from "react";
import {
  Alert,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  ActivityIndicator,
} from "react-native";
import {
  useLocalSearchParams,
  useRouter,
} from "expo-router";
import { Ionicons } from "@expo/vector-icons";

import ScreenContainer from "../../src/components/layout/ScreenContainer";

import {
  getVehicleById,
} from "../../src/services/vehicle.service";

import {
  getTaskById,
} from "../../src/services/task.service";

import {
  getCurrentUser,
} from "../../src/services/auth.service";

import {
  pickMaintenanceDocument,
  formatDocumentSize,
  maintenanceDocumentExists,
} from "../../src/services/maintenanceDocument.service";

import {
  Maintenance,
  MaintenanceDocument,
  MaintenanceDocumentType,
  MaintenanceType,
} from "../../src/types/Maintenance";

import {
  registerMaintenance,
  getPendingMaintenance,
  recoverPendingMaintenance,
} from "../../src/services/maintenanceWorkflow.service";

const COLORS = {
  primary: "#005A9C",
  secondary: "#00A651",
  surface: "#FFFFFF",
  text: "#1F2937",
  muted: "#6B7280",
  border: "#E5E7EB",
  danger: "#DC2626",
  lightBlue: "#EFF6FF",
};

const DOCUMENT_TYPES: {
  tipo: MaintenanceDocumentType;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
}[] = [
  {
    tipo: "certificado",
    label: "Certificado de mantención",
    icon: "shield-checkmark-outline",
  },
  {
    tipo: "factura",
    label: "Factura",
    icon: "receipt-outline",
  },
  {
    tipo: "orden_trabajo",
    label: "Orden de trabajo",
    icon: "clipboard-outline",
  },
  {
    tipo: "otro",
    label: "Otros documentos",
    icon: "document-attach-outline",
  },
];

function getToday(): string {
  const date = new Date();

  const year = date.getFullYear();
  const month = String(
    date.getMonth() + 1
  ).padStart(2, "0");

  const day = String(
    date.getDate()
  ).padStart(2, "0");

  return `${year}-${month}-${day}`;
}
function formatDateInput(value: string): string {
  const digits = value
    .replace(/\D/g, "")
    .slice(0, 8);

  if (digits.length <= 4) {
    return digits;
  }

  if (digits.length <= 6) {
    return `${digits.slice(0, 4)}-${digits.slice(4)}`;
  }

  return `${digits.slice(0, 4)}-${digits.slice(4, 6)}-${digits.slice(6)}`;
}

function parseDate(value: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return null;
  }

  const [year, month, day] = value
    .split("-")
    .map(Number);

  const date = new Date(
    year,
    month - 1,
    day
  );

  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day
  ) {
    return null;
  }

  return date;
}

function formatKm(value: number): string {
  return `${value.toLocaleString("es-CL")} km`;
}

type FieldProps = {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  placeholder?: string;
  numeric?: boolean;
  multiline?: boolean;
  optional?: boolean;
  disabled?: boolean;
};

function Field({
  label,
  value,
  onChangeText,
  placeholder,
  numeric,
  multiline,
  optional,
  disabled,
}: FieldProps) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>
        {label}
        {optional ? " (opcional)" : ""}
      </Text>

      <TextInput
        style={[
          styles.input,
          multiline && styles.multiline,
        ]}
        editable={!disabled}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor="#9CA3AF"
        keyboardType={
          numeric ? "number-pad" : "default"
        }
        multiline={multiline}
        textAlignVertical={
          multiline ? "top" : "center"
        }
      />
    </View>
  );
}

export default function CreateMaintenanceScreen() {
  const router = useRouter();

  const params = useLocalSearchParams<{
    taskId?: string;
    vehicleId?: string;
  }>();

  const taskId =
    typeof params.taskId === "string"
      ? params.taskId
      : undefined;

  const task = taskId
    ? getTaskById(taskId)
    : undefined;

  const vehicleId =
    task?.vehicleId ??
    (
      typeof params.vehicleId === "string"
        ? params.vehicleId
        : undefined
    );

  const vehicle = vehicleId
    ? getVehicleById(vehicleId)
    : undefined;

  const user = getCurrentUser();

  const tipo: MaintenanceType =
    task?.categoria === "mantencion_correctiva"
      ? "correctiva"
      : "preventiva";

  const isPreventive = tipo === "preventiva";

  const maintenanceId = useRef(
    `MANT-${Date.now()}-${Math.random()
      .toString(36)
      .slice(2, 10)}`
  ).current;

  // Conservar el ciclo original del vehículo
  const originalCycle = useRef({
    last: vehicle?.kilometrajeUltimaMantencion,
    next: vehicle?.kilometrajeProximaMantencion,
  }).current;

  const [fecha, setFecha] = useState(
    getToday()
  );

 const [taller, setTaller] = useState("");

const [fallaDetectada, setFallaDetectada] =
  useState("");

const [trabajos, setTrabajos] = useState("");
  const [observaciones, setObservaciones] =
    useState("");

  const [kilometraje, setKilometraje] =
    useState(
      String(vehicle?.kilometraje ?? "")
    );

  const [proximoKm, setProximoKm] = useState(
    vehicle?.intervaloMantencionKm
      ? String(
          vehicle.kilometraje +
          vehicle.intervaloMantencionKm
        )
      : ""
  );

  const [fechaProxima, setFechaProxima] =
    useState("");

  const [costo, setCosto] = useState("");
  const [numeroFactura, setNumeroFactura] =
    useState("");

  const [documentos, setDocumentos] =
    useState<MaintenanceDocument[]>([]);

  const [pickingDocument, setPickingDocument] =
    useState(false);

  const pickingRef = useRef(false);
  const savingRef = useRef(false);
  const [saving, setSaving] = useState(false);
  const [finished, setFinished] = useState(false);
  const [checkingPending, setCheckingPending] = useState(true);
  const [pending, setPending] = useState<Maintenance | null>(null);
  const [pendingError, setPendingError] = useState<string | null>(null);

  async function refreshPending() {
    setCheckingPending(true);
    try {
      setPending(await getPendingMaintenance());
      setPendingError(null);
    } catch (error) {
      setPendingError(error instanceof Error ? error.message : "No se pudo consultar el registro pendiente.");
    } finally {
      setCheckingPending(false);
    }
  }

  useEffect(() => {
    void refreshPending();
  }, []);

  const busy = saving || pickingDocument || checkingPending;
  const locked = busy || !!pending || !!pendingError;

  const intervalo =
    Number(proximoKm) - Number(kilometraje);

  const hasPermission =
    user?.activo &&
    user.rol === "administrador";

  const validTask =
    !!taskId &&
    (
      task &&
      task.estado === "en_proceso" &&
      (
        task.categoria === "mantencion_preventiva" ||
        task.categoria === "mantencion_correctiva"
      )
    );

  async function handlePickDocument(
    documentType: MaintenanceDocumentType
  ) {
    if (
      !vehicle ||
      !hasPermission ||
      pickingRef.current || savingRef.current || locked
    ) {
      return;
    }

    pickingRef.current = true;
    setPickingDocument(true);

    try {
      const document =
        await pickMaintenanceDocument(
          vehicle.id,
          maintenanceId,
          documentType
        );

      if (document) {
        setDocumentos(previous => [
          ...previous,
          document,
        ]);
      }
    } catch (error) {
      Alert.alert(
        "Error",
        error instanceof Error
          ? error.message
          : "No se pudo adjuntar el documento."
      );
    } finally {
      pickingRef.current = false;
      setPickingDocument(false);
    }
  }

  function handleRemoveDocument(
    documentId: string
  ) {
    if (locked || savingRef.current) return;
    Alert.alert(
      "Retirar documento",
      "¿Deseas retirar este documento del registro?",
      [
        {
          text: "Cancelar",
          style: "cancel",
        },
        {
          text: "Retirar",
          style: "destructive",
          onPress: () => {
            setDocumentos(previous =>
              previous.filter(
                item => item.id !== documentId
              )
            );
          },
        },
      ]
    );
  }

  function handleBack() {
    if (savingRef.current || pickingRef.current) return;
    if (
  taller.trim() ||
  fallaDetectada.trim() ||
  trabajos.trim() ||
  observaciones.trim() ||
  costo.trim() ||
  numeroFactura.trim() ||
  documentos.length > 0
) {
      Alert.alert(
        "Salir del formulario",
        "Los datos ingresados todavía no han sido registrados.",
        [
          {
            text: "Continuar editando",
            style: "cancel",
          },
          {
            text: "Salir",
            style: "destructive",
            onPress: () => router.back(),
          },
        ]
      );

      return;
    }

    router.back();
  }

  function buildMaintenance(): Maintenance {
    const currentUser = getCurrentUser();

    if (
      !currentUser?.activo ||
      currentUser.rol !== "administrador"
    ) {
      throw new Error(
        "No tienes permisos para registrar mantenciones."
      );
    }

    if (!vehicle) {
      throw new Error("Vehículo no encontrado.");
    }

    if (!validTask) {
      throw new Error(
        "La tarea no está disponible para registrar una mantención."
      );
    }

    const maintenanceDate = parseDate(fecha);

    if (
      !maintenanceDate ||
      maintenanceDate.getTime() > Date.now()
    ) {
      throw new Error(
        "Ingresa una fecha de mantención válida."
      );
    }

    if (!taller.trim()) {
      throw new Error(
        "Debes ingresar el taller o proveedor."
      );
    }
if (!isPreventive && !fallaDetectada.trim()) {
  throw new Error(
    "Debes describir la falla que originó la mantención correctiva."
  );
}
    if (!trabajos.trim()) {
      throw new Error(
        "Debes describir los trabajos realizados."
      );
    }

    const maintenanceKm = Number(kilometraje);

    if (
      !/^\d+$/.test(kilometraje) ||
      !Number.isSafeInteger(maintenanceKm) ||
      maintenanceKm < 0
    ) {
      throw new Error(
        "Ingresa un kilometraje válido."
      );
    }

    let nextKm: number | undefined;

if (isPreventive) {
  const parsedNextKm = Number(proximoKm);

  if (
    !/^\d+$/.test(proximoKm) ||
    !Number.isSafeInteger(parsedNextKm) ||
    parsedNextKm <= maintenanceKm
  ) {
    throw new Error(
      "El kilometraje de próxima mantención debe ser superior al kilometraje de la mantención realizada."
    );
  }

  nextKm = parsedNextKm;
}

    let nextDate: Date | null = null;

    if (
      isPreventive &&
      fechaProxima.trim()
    ) {
      nextDate = parseDate(fechaProxima);

      if (
        !nextDate ||
        nextDate.getTime() <=
          maintenanceDate.getTime()
      ) {
        throw new Error(
          "La próxima fecha debe ser posterior a la fecha de mantención."
        );
      }
    }

    const maintenanceCost = costo.trim()
      ? Number(costo)
      : undefined;

    if (
      maintenanceCost !== undefined &&
      (
        !/^\d+$/.test(costo) ||
        !Number.isSafeInteger(maintenanceCost) ||
        maintenanceCost < 0
      )
    ) {
      throw new Error(
        "El costo de mantención no es válido."
      );
    }

    if (
      documentos.some(
        document =>
          !maintenanceDocumentExists(document)
      )
    ) {
      throw new Error(
        "Uno de los documentos adjuntos ya no está disponible."
      );
    }

    return {
      id: maintenanceId,

     vehicleId: vehicle.id,
taskId,
proyectoId: vehicle.proyectoId,

inspectionId: task?.inspectionId,
      patente: vehicle.patente,
      marca: vehicle.marca,
      modelo: vehicle.modelo,

      tipo,

      fechaMantencion:
        maintenanceDate.toISOString(),

      taller: taller.trim(),

fallaDetectada: isPreventive
  ? undefined
  : fallaDetectada.trim(),

trabajosRealizados: trabajos.trim(),

      observaciones:
        observaciones.trim() || undefined,

      kilometrajeMantencion: maintenanceKm,

      kilometrajeUltimaMantencionAnterior:
  isPreventive ? originalCycle.last : undefined,

kilometrajeProximaMantencionAnterior:
  isPreventive ? originalCycle.next : undefined,

kilometrajeProximaMantencion: nextKm,

intervaloMantencionKm:
  isPreventive && nextKm !== undefined
    ? nextKm - maintenanceKm
    : undefined,

fechaProximaMantencion:
  isPreventive
    ? nextDate?.toISOString()
    : undefined,

      costo: maintenanceCost,

      moneda:
        maintenanceCost !== undefined
          ? "CLP"
          : undefined,

      numeroFactura:
        numeroFactura.trim() || undefined,

      responsableId: task?.responsableId,
      responsableNombre: task?.responsableNombre,

      documentos,

      registradoPorId: currentUser.id,

      registradoPorNombre:
        `${currentUser.nombre} ${currentUser.apellido}`.trim(),

      fechaRegistro: new Date().toISOString(),
    };
  }

  async function saveRegistration(maintenance?: Maintenance) {
    if (savingRef.current || pickingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    try {
      const saved = maintenance
        ? await registerMaintenance(maintenance)
        : await recoverPendingMaintenance();
      if (!saved) throw new Error("No existe una operación pendiente.");
      setPending(null);
      setFinished(true);
      Alert.alert(
        "Mantención registrada",
        `Vehículo: ${saved.patente}\nKilometraje: ${formatKm(saved.kilometrajeMantencion)}\nTarea completada correctamente.`,
        [{ text: "Aceptar", onPress: () => router.back() }],
        { cancelable: false }
      );
    } catch (error) {
      await refreshPending();
      Alert.alert(
        "No se pudo finalizar el registro",
        (error instanceof Error ? error.message : "Error de guardado.") +
          "\nSi existe una operación pendiente, utiliza Recuperar registro."
      );
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  function handleRegister() {
    if (locked || savingRef.current || pickingRef.current) return;
    try {
      const maintenance = buildMaintenance();
      Alert.alert(
        "Confirmar mantención",
        `Vehículo: ${maintenance.patente}\nTaller: ${maintenance.taller}\nKilometraje: ${formatKm(maintenance.kilometrajeMantencion)}\nDocumentos: ${maintenance.documentos.length}\n\nSe registrará la mantención y se completará la tarea.`,
        [
          { text: "Cancelar", style: "cancel" },
          { text: "Registrar", onPress: () => void saveRegistration(maintenance) },
        ]
      );
    } catch (error) {
      Alert.alert("Revisar formulario", error instanceof Error ? error.message : "Datos inválidos.");
    }
  }

  if (finished) {
    return (
      <ScreenContainer>
        <View style={styles.errorCard}>
          <Text style={styles.errorTitle}>Mantención registrada</Text>
          <TouchableOpacity style={styles.primaryButton} onPress={() => router.back()}>
            <Text style={styles.buttonText}>Volver</Text>
          </TouchableOpacity>
        </View>
      </ScreenContainer>
    );
  }

  if (hasPermission && (checkingPending || pending || pendingError || saving)) {
    return (
      <ScreenContainer>
        <View style={styles.errorCard}>
          {(saving || checkingPending) ? (
            <>
              <ActivityIndicator size="large" color={COLORS.primary} />
              <Text style={styles.errorTitle}>{saving ? "Guardando mantención..." : "Verificando registros..."}</Text>
              <Text style={styles.subtitle}>No cierres la aplicación.</Text>
            </>
          ) : (
            <>
              <Text style={styles.errorTitle}>{pendingError ? "Error de almacenamiento" : "Mantención pendiente"}</Text>
              <Text style={styles.subtitle}>{pendingError ?? `Vehículo: ${pending?.patente}. Finaliza este registro antes de crear otro.`}</Text>
              <TouchableOpacity style={styles.primaryButton} onPress={() => pendingError ? void refreshPending() : void saveRegistration()}>
                <Text style={styles.buttonText}>{pendingError ? "Reintentar consulta" : "Recuperar registro"}</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={() => router.back()}>
                <Text style={styles.subtitle}>Volver</Text>
              </TouchableOpacity>
            </>
          )}
        </View>
      </ScreenContainer>
    );
  }

  if (
    !vehicle ||
    !hasPermission ||
    !validTask
  ) {
    return (
      <ScreenContainer>
        <View style={styles.errorCard}>
          <Ionicons
            name="alert-circle-outline"
            size={48}
            color={COLORS.danger}
          />

          <Text style={styles.errorTitle}>
            Registro no disponible
          </Text>

          <Text style={styles.subtitle}>
            {!hasPermission
              ? "No tienes permisos para registrar mantenciones."
              : !vehicle
              ? "No se encontró el vehículo."
              : "La tarea debe estar en proceso."}
          </Text>

          <TouchableOpacity
            style={styles.primaryButton}
            onPress={() => router.back()}
          >
            <Text style={styles.buttonText}>
              Volver
            </Text>
          </TouchableOpacity>
        </View>
      </ScreenContainer>
    );
  }

  return (
    <ScreenContainer>
      {/* Encabezado */}
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.backButton}
          onPress={handleBack}
          disabled={locked}
        >
          <Ionicons
            name="arrow-back"
            size={24}
            color={COLORS.primary}
          />
        </TouchableOpacity>

        <View style={styles.headerContent}>
          <Text style={styles.title}>
            Registrar mantención
          </Text>

          <Text style={styles.subtitle}>
            Registro de trabajos realizados
          </Text>
        </View>
      </View>

      {/* Vehículo */}
      <View style={styles.vehicleCard}>
        <View style={styles.vehicleIcon}>
          <Ionicons
            name="car-outline"
            size={32}
            color={COLORS.primary}
          />
        </View>

        <View style={styles.vehicleInfo}>
          <Text style={styles.vehicleName}>
            {vehicle.marca} {vehicle.modelo}
          </Text>

          <Text style={styles.plate}>
            {vehicle.patente}
          </Text>

          <View style={styles.typeBadge}>
            <Text style={styles.typeText}>
              {isPreventive
                ? "Mantención preventiva"
                : "Mantención correctiva"}
            </Text>
          </View>
        </View>
      </View>


{/* Información general */}
<View style={styles.card}>
  <Text style={styles.sectionTitle}>
    Información de mantención
  </Text>

  <Field
    disabled={locked}
    label="Fecha de mantención"
    value={fecha}
    onChangeText={value =>
      setFecha(formatDateInput(value))
    }
    placeholder="AAAA-MM-DD"
    numeric
  />

  <Field
    disabled={locked}
    label="Taller o proveedor"
    value={taller}
    onChangeText={setTaller}
    placeholder="Nombre del taller"
  />

  {!isPreventive && (
    <Field
      disabled={locked}
      label="Falla detectada"
      value={fallaDetectada}
      onChangeText={setFallaDetectada}
      placeholder="Describe la falla o desperfecto detectado..."
      multiline
    />
  )}

  <Field
    disabled={locked}
    label="Trabajos realizados"
    value={trabajos}
    onChangeText={setTrabajos}
    placeholder="Describe los trabajos realizados..."
    multiline
  />

  <Field
    disabled={locked}
    label="Observaciones"
    value={observaciones}
    onChangeText={setObservaciones}
    placeholder="Información adicional..."
    multiline
    optional
  />
</View>


      {/* Kilometraje */}
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>
          Control de kilometraje
        </Text>

        <View style={styles.infoBox}>
          <Text style={styles.infoLabel}>
            Kilometraje actual registrado
          </Text>

          <Text style={styles.infoValue}>
            {formatKm(vehicle.kilometraje)}
          </Text>
        </View>

        <Field
            disabled={locked}
          label="Kilometraje de mantención (km)"
          value={kilometraje}
          onChangeText={setKilometraje}
          numeric
        />

        {isPreventive ? (
          <>
            <Field
            disabled={locked}
              label="Próxima mantención (km)"
              value={proximoKm}
              onChangeText={setProximoKm}
              numeric
              placeholder="Ej. 60000"
            />

            {kilometraje !== "" &&
              proximoKm !== "" &&
              Number.isSafeInteger(intervalo) &&
              intervalo > 0 && (
                <View style={styles.infoBox}>
                  <Text style={styles.infoLabel}>
                    Nuevo intervalo de mantención
                  </Text>

                  <Text style={styles.infoValue}>
                    {formatKm(intervalo)}
                  </Text>
                </View>
              )}

           <Field
            disabled={locked}
  label="Próxima fecha de mantención"
  value={fechaProxima}
  onChangeText={value =>
    setFechaProxima(formatDateInput(value))
  }
  placeholder="AAAA-MM-DD"
  numeric
  optional
/>
          </>
        ) : (
          <Text style={styles.helperText}>
            Esta mantención no reiniciará el ciclo
            preventivo del vehículo.
          </Text>
        )}
      </View>

      {/* Información económica */}
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>
          Información económica
        </Text>

        <Field
            disabled={locked}
          label="Costo de mantención (CLP)"
          value={costo}
          onChangeText={setCosto}
          placeholder="Ej. 150000"
          numeric
          optional
        />

        <Field
            disabled={locked}
          label="Número de factura"
          value={numeroFactura}
          onChangeText={setNumeroFactura}
          placeholder="Número del documento"
          optional
        />
      </View>

      {/* Documentos */}
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>
          Documentación
        </Text>

        <Text style={styles.helperText}>
          Adjunta certificados, facturas y evidencias.
          PDF, JPG o PNG. Máximo 20 MB por archivo.
        </Text>

        {DOCUMENT_TYPES.map(item => (
          <View
            key={item.tipo}
            style={styles.documentGroup}
          >
            <TouchableOpacity
              style={styles.documentButton}
              disabled={locked}
              onPress={() =>
                handlePickDocument(item.tipo)
              }
            >
              <Ionicons
                name={item.icon}
                size={25}
                color={COLORS.primary}
              />

              <View style={styles.documentInfo}>
                <Text style={styles.documentLabel}>
                  {item.label}
                </Text>

                <Text style={styles.helperText}>
                  Seleccionar archivo
                </Text>
              </View>

              <Ionicons
                name="cloud-upload-outline"
                size={24}
                color={COLORS.primary}
              />
            </TouchableOpacity>

            {documentos
              .filter(
                document =>
                  document.tipo === item.tipo
              )
              .map(document => (
                <View
                  key={document.id}
                  style={styles.attachedDocument}
                >
                  <Ionicons
                    name="document-text-outline"
                    size={22}
                    color={COLORS.secondary}
                  />

                  <View style={styles.documentInfo}>
                    <Text
                      style={styles.attachedName}
                      numberOfLines={2}
                    >
                      {document.nombre}
                    </Text>

                    <Text style={styles.helperText}>
                      {formatDocumentSize(
                        document.tamanoBytes
                      )}
                    </Text>
                  </View>

                  <TouchableOpacity
                    disabled={locked}
                    onPress={() =>
                      handleRemoveDocument(
                        document.id
                      )
                    }
                  >
                    <Ionicons
                      name="trash-outline"
                      size={22}
                      color={COLORS.danger}
                    />
                  </TouchableOpacity>
                </View>
              ))}
          </View>
        ))}

        {pickingDocument && (
          <ActivityIndicator
            color={COLORS.primary}
            size="small"
          />
        )}

        <Text style={styles.helperText}>
          {documentos.length} documento(s) adjunto(s)
        </Text>
      </View>

      {/* Responsable */}
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>
          Trazabilidad
        </Text>

        <Text style={styles.label}>
          Responsable de la tarea
        </Text>

        <Text style={styles.detailText}>
          {task?.responsableNombre ??
            "Sin responsable asociado"}
        </Text>

        <Text style={styles.label}>
          Registrado por
        </Text>

        <Text style={styles.detailText}>
          {user?.nombre} {user?.apellido}
        </Text>
      </View>

      {/* Guardado definitivo */}
      <TouchableOpacity
        style={[
          styles.primaryButton,
          locked && styles.disabledButton,
        ]}
        disabled={locked}
        onPress={handleRegister}
      >
        <Ionicons
          name="checkmark-circle-outline"
          size={24}
          color="#FFFFFF"
        />

        <Text style={styles.buttonText}>
          Registrar mantención
        </Text>
      </TouchableOpacity>

      <Text style={styles.footerText}>
        Al registrar, se guardará la mantención y se completará la tarea asociada.
      </Text>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginBottom: 24,
  },

  backButton: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: COLORS.surface,
    justifyContent: "center",
    alignItems: "center",
  },

  headerContent: {
    flex: 1,
  },

  title: {
    fontSize: 25,
    fontWeight: "700",
    color: COLORS.primary,
  },

  subtitle: {
    fontSize: 14,
    color: COLORS.muted,
    marginTop: 4,
  },

  vehicleCard: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: COLORS.surface,
    padding: 18,
    borderRadius: 20,
    gap: 16,
    marginBottom: 18,
  },

  vehicleIcon: {
    width: 62,
    height: 62,
    borderRadius: 18,
    backgroundColor: COLORS.lightBlue,
    justifyContent: "center",
    alignItems: "center",
  },

  vehicleInfo: {
    flex: 1,
  },

  vehicleName: {
    fontSize: 19,
    fontWeight: "700",
    color: COLORS.text,
  },

  plate: {
    fontSize: 15,
    color: COLORS.muted,
    marginTop: 4,
  },

  typeBadge: {
    alignSelf: "flex-start",
    backgroundColor: "#FEF3C7",
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 5,
    marginTop: 8,
  },

  typeText: {
    color: "#92400E",
    fontSize: 12,
    fontWeight: "600",
  },

  card: {
    backgroundColor: COLORS.surface,
    borderRadius: 20,
    padding: 18,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
  },

  sectionTitle: {
    fontSize: 19,
    fontWeight: "700",
    color: COLORS.primary,
    marginBottom: 18,
  },

  field: {
    marginBottom: 16,
  },

  label: {
    fontSize: 14,
    fontWeight: "600",
    color: COLORS.text,
    marginBottom: 8,
  },

  input: {
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    backgroundColor: "#F9FAFB",
    minHeight: 48,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    color: COLORS.text,
  },

  multiline: {
    minHeight: 100,
  },

  infoBox: {
    backgroundColor: COLORS.lightBlue,
    padding: 14,
    borderRadius: 12,
    marginBottom: 16,
  },

  infoLabel: {
    fontSize: 13,
    color: COLORS.muted,
  },

  infoValue: {
    fontSize: 22,
    fontWeight: "700",
    color: COLORS.primary,
    marginTop: 5,
  },

  helperText: {
    fontSize: 13,
    color: COLORS.muted,
    lineHeight: 19,
  },

  documentGroup: {
    marginTop: 14,
  },

  documentButton: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    padding: 14,
    gap: 12,
  },

  documentInfo: {
    flex: 1,
  },

  documentLabel: {
    fontSize: 14,
    fontWeight: "600",
    color: COLORS.text,
  },

  attachedDocument: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 12,
    marginTop: 8,
    backgroundColor: "#F0FDF4",
    borderRadius: 10,
  },

  attachedName: {
    fontSize: 13,
    fontWeight: "500",
    color: COLORS.text,
  },

  detailText: {
    fontSize: 15,
    color: COLORS.text,
    marginBottom: 16,
  },

  primaryButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    backgroundColor: COLORS.primary,
    borderRadius: 16,
    minHeight: 56,
    padding: 16,
  },

  disabledButton: {
    opacity: 0.5,
  },

  buttonText: {
    color: "#FFFFFF",
    fontSize: 16,
    fontWeight: "700",
  },

  footerText: {
    fontSize: 12,
    color: COLORS.muted,
    textAlign: "center",
    marginTop: 12,
    marginBottom: 16,
  },

  errorCard: {
    backgroundColor: COLORS.surface,
    borderRadius: 20,
    padding: 24,
    alignItems: "center",
    gap: 16,
  },

  errorTitle: {
    fontSize: 22,
    fontWeight: "700",
    color: COLORS.text,
  },
});
