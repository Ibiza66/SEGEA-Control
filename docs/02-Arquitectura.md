# 02 · Arquitectura

[Inicio](../README.md) · Código de referencia `7051c8b`

## Límites del sistema

La revisión estática identificó dos proyectos independientes. Las flechas representan llamadas o dependencias encontradas en el código. No se ejecutaron los procesos.

```text
mobile/app (Expo Router)
  ├── src/components y src/theme
  └── src/services ── src/utils, src/config y src/types
        ├── colecciones en memoria y AsyncStorage
        ├── archivos locales y biblioteca de imágenes
        └── plantilla HTML → Expo Print → Expo Sharing

backend/src/server.ts → conexión MongoDB → escucha HTTP
  app.ts → rutas → middleware → controladores → servicios → Mongoose
```

No se encontró un cliente HTTP que comunique los servicios móviles con Express. Los nombres similares de los servicios de vehículos e inspecciones corresponden a implementaciones distintas. La aplicación no utiliza el JWT del backend para restaurar su sesión.

## Capas móviles

| Ruta bajo `mobile/` | Función |
| --- | --- |
| `app/_layout.tsx`, `app/index.tsx`, `app/login.tsx` | Arranque, redirecciones y acceso. |
| `app/(tabs)/` | Inicio, tareas, notificaciones y perfil de sesión. El perfil independiente en `app/profile.tsx` utiliza almacenamiento de perfil. |
| `app/vehicles/`, `app/check-in/`, `app/inspections/` | Selección, alta y edición de vehículos, checklist, historial y revisión. |
| `app/add-task.tsx`, `app/maintenance/` | Tareas manuales, registro, detalle y documentos de mantención. |
| `app/equipment/`, `app/team/`, `app/reports/` | Equipos e inspecciones de equipos, miembros y reportes. |
| `src/components/`, `src/theme/` | Formularios, tarjetas, navegación, controles y estilos reutilizables. |
| `src/types/`, `src/data/` | Contratos TypeScript y colecciones iniciales locales. |
| `src/config/`, `src/checklists/` | Reglas correctivas y checklist vehicular versionado en configuración. La inspección de equipos selecciona el checklist por categoría desde `src/checklists/`. |
| `src/utils/`, `src/services/` | Permisos, almacenamiento de perfil y ajustes, validación, persistencia y operaciones del dominio. |

### Arranque y sesión

[RootLayout](../mobile/app/_layout.tsx) restaura la sesión con [auth.service.ts](../mobile/src/services/auth.service.ts) y carga en paralelo vehículos, miembros, tareas, inspecciones y mantenciones. Si falla la carga, presenta un error de inicialización y solicita reiniciar la aplicación. La ruta inicial pública y el ingreso se distinguen de las pantallas autenticadas.

El servicio reconstruye el usuario a partir de cuentas locales de prueba. `src/contexts/AuthContext.tsx` solo declara un contexto inicial. Las restricciones de navegación se complementan con controles en pantallas y servicios, con cobertura desigual en miembros y equipos.

### Inspección vehicular y tareas

| Camino | Secuencia verificada en el código | Integración |
| --- | --- | --- |
| [Checklist visible](../mobile/app/check-in/checklist/vehicle.tsx) | `prepareInspectionSubmission` → `submission.save()` → comprobación del registro → `updateVehicleMileage` → `syncVehicleMaintenanceTask` | Implementado. Ante incertidumbre conserva el registro en memoria para reintentar con el mismo ID. |
| [Servicio por etapas](../mobile/src/services/inspectionWorkflow.service.ts) | Preparar operación pendiente → persistir inspección → procesar kilometraje → sincronizar preventiva → sincronizar correctivas → comprobar resultados y retirar pendiente | Parcial. No se encontraron llamadas de preparación, ejecución o recuperación desde las pantallas. |

El validador compartido se encuentra en [inspectionWorkflowValidation.service.ts](../mobile/src/services/inspectionWorkflowValidation.service.ts). Su uso no implica que la pantalla ejecute todas las etapas recuperables. Los servicios [correctiveMaintenance.service.ts](../mobile/src/services/correctiveMaintenance.service.ts) y [correctiveTaskGenerator.ts](../mobile/src/services/correctiveTaskGenerator.ts) evalúan incidentes y generan o consolidan tareas según las [reglas correctivas](../mobile/src/config/correctiveMaintenanceRules.ts).

### Mantenciones

El [servicio de registro y recuperación](../mobile/src/services/maintenanceWorkflow.service.ts) verifica sesión administrativa, vehículo y tarea. Persiste la operación pendiente antes de completar las escrituras. Registra la mantención, aplica los cambios correspondientes al vehículo, completa la tarea y reevalúa la preventiva. Retira el pendiente al terminar.

El layout intenta recuperar una operación pendiente con administrador activo. Las verificaciones de identidad y los controles de ejecución simultánea limitan repeticiones. Las escrituras se distribuyen entre varias colecciones. No se comprobó recuperación ante interrupciones físicas.

### Reportes y archivos

[report.service.ts](../mobile/src/services/report.service.ts) prepara los datos permitidos y verifica la sesión. [reportTemplate.ts](../mobile/src/templates/reportTemplate.ts) escapa contenido al producir HTML. [pdf.service.ts](../mobile/src/services/pdf.service.ts) comprueba disponibilidad de compartición, genera el PDF temporal y procura eliminarlo tras la operación. Los [documentos de mantención](../mobile/src/services/maintenanceDocument.service.ts) se gestionan por separado como archivos locales.

### Captura de identidad y proyección en Reportes · F09.3 y F09.4

El [checklist visible](../mobile/app/check-in/checklist/vehicle.tsx) usa `prepareInspectionSubmission()` y guarda directamente. La entrada `addInspection()` reutiliza esa preparación. El coordinador pasa por `prepareInspectionWorkflow()` y `persistInitialWorkflow()`. Ambas rutas convergen en `reserve()` y `captureSubmission()` de [inspection.service.ts](../mobile/src/services/inspection.service.ts). Se descartan las evidencias recibidas y se verifica la autoría. La lectura protegida de `captureStoredInspectionEvidence()` aporta la [identidad histórica](03-BaseDeDatos.md) y F05 antes de cualquier escritura del envío. El reintento comparte la copia privada mientras vive el proceso. Solo el coordinador cuenta con un marcador durable desde la primera escritura satisfactoria. Su escritor de avances exige un marcador existente.

La identidad persistida se valida antes de proyectarla. Si está presente se excluye esa fila de la búsqueda de ficha actual, incluso cuando está dañada. Se retira el objeto crudo de las copias de inspección del reporte. La pantalla de Reportes (F09.5) y la plantilla PDF (F09.6) usan `vehicleLabel` con la proyección autorizada. Solo la plantilla escapa el texto al incorporarlo al HTML.

`loadReportSnapshot()` obtiene copias de las inspecciones visibles. El diccionario congelado `vehicleIdentities`, sin prototipo e indexado por ID de inspección, contiene [ReportVehicleIdentity](../mobile/src/types/ReportVehicleIdentity.ts). La función privada `projectIdentities()` no ofrece búsquedas públicas por ID. Excluye las migradas de la búsqueda y evita lecturas contextuales sin referencias actuales válidas. El administrador reutiliza su inventario autorizado. Para otros roles se lee una vez la colección local `vehicles` sin poblar el inventario global. Solo las coincidencias textuales exactas y únicas aportan campos descriptivos permitidos. Las proyecciones se congelan también en sus niveles internos.

Se comprueban usuario, rol y continuidad de sesión tras las esperas y antes de entregar el reporte. Un error de lectura o un ID de inspección duplicado invalida la carga. No hay caché de identidades ni escritura de estas proyecciones. Las colecciones se leen por separado, sin una transacción conjunta. AsyncStorage permite leer la colección completa dentro del proceso. El filtrado de la aplicación no proporciona las garantías de un backend autenticado ni certifica la procedencia de registros locales alterados.

## Impacto de las reglas empresariales pendientes de integración

Las [decisiones de SEGEA](Reglas-Empresariales-SEGEA.md) requieren distinguir el vencimiento mensual de F05 de los datos diarios originales. Una lectura histórica debe conservar la precisión, procedencia y evidencia capturadas. En F06, separar la programación por kilometraje del historial de fechas y de las correctivas. Los avisos actuales por fecha no acreditan el cumplimiento del programa preventivo.

La evaluación automática de F07 debe mantenerse separada de la decisión humana. El rol empresarial de administradora de contrato no implica una nueva asignación de permisos en la aplicación.

El [desplazamiento automático del checklist](01-Requisitos.md#desplazamiento-automático-del-checklist) aprobado por Constanza queda pendiente de implementación. La navegación y el progreso deberán seguir el orden y los campos obligatorios del formulario activo, sin depender de una lista fija de 13 puntos. El avance visual será independiente del envío y de la evaluación operacional.

**Propuestas sin aprobación técnica ni implementación en este bloque.** Evaluar plantillas por contexto con versiones y conservación de preguntas, respuestas y reglas, consolidados mensuales de equipos, un módulo restringido de fatiga y somnolencia y un mecanismo seguro de correo. Los controles diarios informados en las planillas no acreditan una consolidación automática en el móvil.

## Backend

[server.ts](../backend/src/server.ts) espera la conexión a MongoDB antes de iniciar la escucha. [app.ts](../backend/src/app.ts) configura CORS, JSON, rutas y middleware de errores. Los módulos montados son autenticación, vehículos, inspecciones e ítems de checklist. Los controladores delegan operaciones a servicios y estos utilizan modelos Mongoose.

Los archivos vacíos de equipos, tareas y usuarios administrativos no constituyen módulos operativos. Véanse [modelos y persistencia](03-BaseDeDatos.md) y [contratos HTTP](04-API.md).

## Alcance de la verificación

Las [suites de integración](../mobile/scripts/tests/) usan un entorno Node con transpilación TypeScript y simulaciones de AsyncStorage y dependencias nativas. Comprueban lógica de servicios cuando se ejecutan. Su existencia no demuestra que una pantalla invoque esos servicios. No se ejecutaron pruebas ni se validaron dispositivos en esta revisión.
