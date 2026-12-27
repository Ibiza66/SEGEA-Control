# 03 · Persistencia local y modelos de datos

[Inicio](../README.md) · Revisión estática de `7051c8b`

La aplicación guarda colecciones en el dispositivo. El servidor define modelos MongoDB independientes. No se encontró replicación entre ambos almacenamientos. Esta descripción procede del código y no de una consulta a una base de datos en funcionamiento.

## Almacenamiento móvil

Los [servicios móviles](../mobile/src/services/) serializan datos en AsyncStorage y trabajan con colecciones en memoria. [src/data](../mobile/src/data/) contiene datos iniciales, incluidos ejemplos de vehículos, miembros, equipos e inspecciones. No deben interpretarse como registros operativos de una flota real.

| Clave de AsyncStorage | Contenido y responsable |
| --- | --- |
| `segea_user_session` | Identificador de cuenta local. `auth.service.ts` comprueba su existencia y estado activo al restaurar. |
| `vehicles` | Vehículos, kilometraje y parámetros de mantención. `vehicle.service.ts`. |
| `inspections` | Inspecciones actuales y migradas. `inspection.service.ts`. |
| `vehicleInspections` | Fuente histórica. `vehicleInspection.service.ts` bloquea las escrituras antiguas. |
| `tasks`, `maintenances` | Tareas y registros de mantención. `task.service.ts` y `maintenance.service.ts`. |
| `equipments`, `equipmentInspections` | Equipos y sus inspecciones independientes del checklist de vehículos. |
| `members` | Miembros del equipo gestionados por `member.service.ts`. |
| `pending_maintenance_workflow_v1` | Operación de mantención pendiente de finalización. |
| `pending_inspection_workflow_v1` | Estado persistido del servicio de inspección por etapas. Su conexión con el check-in visible es parcial. |
| `USER_PROFILE`, `APP_SETTINGS` | Perfil independiente y preferencias mediante [profileStorage.ts](../mobile/src/utils/profileStorage.ts) y [settingsStorage.ts](../mobile/src/utils/settingsStorage.ts). |

## Relaciones y límites de identidad

Los [tipos móviles](../mobile/src/types/) describen las siguientes relaciones lógicas. La aplicación comprueba referencias mediante servicios, sin claves foráneas de una base relacional.

- `Vehicle` se relaciona con `Inspection` y `Maintenance` mediante `vehicleId`. Las tareas también pueden referenciar un vehículo.
- `Inspection` incluye respuestas, versión del checklist, kilometraje, fecha y origen. `trabajadorId` identifica al autor actual y `inspectorId` al revisor cuando corresponde. El nombre histórico del inspector no demuestra un rol autenticado.
- El resultado automático, el estado de la inspección y la información de revisión son conceptos separados. La versión de reglas encontrada es `1.0-provisional`.
- `Maintenance` registra tipo, vehículo, tarea asociada en el flujo de cierre, taller, fecha, trabajos, kilometraje, documentos y responsable. Los datos de patente, marca y modelo también constan en el registro.
- `Member` identifica a un miembro operativo. `User` identifica una cuenta autenticada. No existe una vinculación completa para derivar la bandeja personal del trabajador desde las asignaciones.
- `EquipmentInspection` mantiene una relación con el equipo. Desde F11, el formulario guarda `inspector` como cadena vacía en las nuevas inspecciones. Los nombres anteriores se conservan con rol no confirmado.

## Revisión técnica vehicular · F05

El [servicio vehicular](../mobile/src/services/vehicle.service.ts) conserva el valor original de `revisionTecnica` en AsyncStorage. El objeto `Date` que reciben los consumidores antiguos es una proyección local. El cálculo documental usa el valor persistido y el día civil local de evaluación.

| Dato almacenado | Interpretación |
| --- | --- |
| `2028-02` con `precisionRevisionTecnica: "mensual"` | Febrero de 2028. Último día válido el 29 de febrero. |
| `2028-02-10` con precisión `diaria` o sin etiqueta previa | Vencimiento exacto el 10 de febrero. |
| Mes sin etiqueta, precisión incompatible, instante sin calendario acreditado, ausencia o dato inválido | Verificación pendiente, sin días calculados. |

Una edición sin selección conserva el valor y su precisión. La primera sustitución de un dato de origen desconocido o de una fecha diaria por un mes conserva el original en `revisionTecnicaHeredada` si el campo está libre. Es un respaldo del primer valor, no un historial de todas las renovaciones.

En las nuevas capturas verificables, `evidenciaRevisionTecnica` incluye `precision`, `fechaDocumental` efectiva y `diasRestantes` al enviar. El cálculo mensual v2.0 conserva además `mesDocumental` en formato AAAA-MM. El cálculo diario sigue en v1.0. La fecha de evaluación, procedencia conocida y versión pertenecen a cada inspección. Las evidencias anteriores permanecen sin completar ni recalcular.

## Identidad vehicular de la inspección · F09.4

En [Inspection](../mobile/src/types/Inspection.ts), `identidadVehicular?: InspectionVehicleIdentity` es evidencia original de la inspección. Se serializa en `inspections` y, en el coordinador, antes en `pending_inspection_workflow_v1.inspection`. Se conserva la versión del marcador y no se migran registros anteriores.

| Campo del objeto | Contrato |
| --- | --- |
| `version` | Número literal 1, independiente de la versión de F05 y del marcador. |
| `vehicleId` | Referencia textual original, sin conversión numérica ni eliminación de ceros. |
| `capturedAt` | Instante ISO UTC del reloj local, compartido con `evidenciaRevisionTecnica.fechaEvaluacion` y, en el coordinador, con `fechaInicio`. Permite contrastar consistencia interna, sin certificar la hora externamente. |
| `patente`, `marca`, `modelo` | Textos opcionales. Solo se guardan campos utilizables de la misma ficha, sin espacios exteriores. Los valores ausentes o inválidos se omiten. |

La captura usa la lectura persistida bajo la cola vehicular de F05. Se exige una referencia textual exacta y única para atribuir descriptores. Una colisión con una referencia heredada que el selector operacional trata como equivalente tampoco permite acreditar datos. Si el flujo existente admite el registro pero faltan todos los descriptores o la asociación es ambigua, se guarda únicamente versión, referencia e instante. Esto distingue la captura sin datos acreditables de un registro anterior. Un vehículo inexistente mantiene el rechazo de la validación vehicular existente.

La [validación de identidad](../mobile/src/utils/inspectionVehicleIdentity.ts) contrasta versión, claves, referencia, instante y campos. Un marcador incompatible se conserva y se interrumpe su recuperación. Los marcadores anteriores sin identidad se recuperan sin completarla. Las transiciones comparan la inspección íntegra y las revisiones conservan los datos originales. Una edición posterior de la ficha no actualiza estas copias.

Reportes utiliza `inspection_snapshot` si hay evidencia válida y descriptiva. Una captura vacía o dañada con referencia válida produce `inconsistent`, sin consultar otra ficha para sustituirla. Una referencia inutilizable produce `unidentified`. Solo en ausencia del campo se permite `current_vehicle` para una inspección actual con asociación verificable o `historical_incomplete` para una migrada. La proyección omite versión e instante de captura. La ausencia del campo en datos antiguos es indistinguible de su borrado directo fuera de la aplicación. AsyncStorage no acredita autenticidad frente a modificaciones externas.

## Migración de inspecciones históricas

[inspection.service.ts](../mobile/src/services/inspection.service.ts) restaura la colección vigente, comprueba que el contenido cargado sea un arreglo y llama a `migrateLegacyInspections()`. Si falta la colección vigente, guarda los datos iniciales.

1. Consulta las marcas `inspections_migration_v1` e `inspections_migration_v2`. La marca V2 completada evita repetir la conversión.
2. Lee la fuente histórica y conserva respaldos locales bajo `vehicleInspections_backup_v1` y `vehicleInspections_backup_v2` si faltan.
3. Valida los registros antes de convertirlos. Detecta identificadores duplicados y conflictos con registros ya asociados.
4. Convierte los registros nuevos con el prefijo `LEGACY-`, `origen` igual a `legacy` y `legacyId`. Conserva vehículo, fecha, observaciones, fotos y respuestas disponibles.
5. Persiste el resultado y registra las marcas de migración correspondientes.

El [control de acceso](../mobile/src/utils/inspectionPermissions.ts) identifica los registros históricos por origen, identificador anterior o prefijo. Solo administrador e inspector pueden consultarlos. Quedan excluidos de revisión. Estos respaldos locales no garantizan recuperación tras perder el dispositivo.

## Archivos y conservación

Las fotografías del checklist se referencian mediante URI. No se verificó su permanencia tras limpiar la caché. El [servicio de documentos](../mobile/src/services/maintenanceDocument.service.ts) admite PDF, JPEG y PNG de hasta 20 MiB, sanea nombres y comprueba identificadores. Los PDF de reportes se generan temporalmente. El borrado local no retira copias ya compartidas.

Los servicios móviles bloquean el borrado físico de vehículos e inspecciones existentes. Algunas operaciones serializan escrituras, vuelven a comprobar la sesión o restauran valores en memoria ante errores. No se encontró una transacción común a todas las colecciones, cifrado aplicativo generalizado, aislamiento físico completo por usuario ni respaldo remoto.

## Modelos del backend

Los [esquemas Mongoose](../backend/src/models/) declaran el siguiente alcance. El índice de unicidad declarado en el código no acredita el estado de una instancia real de MongoDB.

| Modelo | Campos y relaciones principales |
| --- | --- |
| `User` | Nombre, apellido, correo único, credencial procesada con bcrypt, rol, estado activo y marcas de tiempo. Roles `ADMIN`, `INSPECTOR` y `WORKER`. |
| `Vehicle` | Patente única, marca, modelo, año, tipo, empresa y estado activo. |
| `Inspection` | Referencias a `Vehicle` y `User` como inspector, fecha, observaciones y estado `PENDIENTE`, `EN_PROCESO` o `COMPLETADA`. |
| `ChecklistItem` | Nombre, categoría, obligatoriedad y tipo de vehículo. |
| `InspectionAnswer` | Referencias a inspección e ítem, resultado `BUENO`, `MALO` o `NO_APLICA`, observación y foto. Modelo parcial sin recurso HTTP montado. |
| `Equipment`, `Task`, `Notification` | Archivos vacíos. No definen esquemas operativos. |

No se encontraron modelos completos de mantenciones o sus documentos. El servidor tampoco representa el rol supervisor, la condición móvil `Con observaciones` en las respuestas ni la misma separación entre autor, evaluación y revisión. No se identificó una conversión automática entre los identificadores locales y los `ObjectId` del servidor. Consultar la [API](04-API.md) para las diferencias de permisos y borrado.
