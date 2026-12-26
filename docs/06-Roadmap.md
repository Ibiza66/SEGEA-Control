# 06 · Roadmap de SEGEA Control

[Inicio](../README.md) · [Registro de avance](../PROGRESS.md)

**Punto de continuación — M5.7.6.6.7.4** · Consolidación de hallazgos de la validación funcional en Android. La referencia de código es `7051c8b`. Se conserva la numeración histórica. Las líneas futuras no tienen etapas, fechas ni orden de ejecución asignados.

## Estado actual

La [auditoría reflejada en el README](../README.md) describe el código. Las validaciones de sesiones anteriores se registran por separado en [PROGRESS.md](../PROGRESS.md).

| Área | Implementado en código | Límites actuales |
| --- | --- | --- |
| Vehículos e inspecciones | Alta, búsqueda, edición, check-in manual, checklist de 13 puntos, kilometraje, historial y revisión humana. | Las reglas de evaluación son provisionales. El registro de una inspección no autoriza la salida a terreno. |
| Tareas y mantenciones | Sincronización preventiva desde el check-in, correctivas manuales, documentos y recuperación de mantenciones al iniciar con administrador activo. | El servicio recuperable de inspecciones incluye generación de correctivas, pero no se encontró su ejecución completa desde la pantalla. |
| Equipos y miembros | Gestión local, inspecciones de equipos y avisos calculados de calibración y vencimiento. | El formulario de inspección de equipos utiliza un inspector fijo. Miembros y usuarios autenticados siguen separados. |
| Reportes | Consulta y exportación PDF según rol. | Quedan comprobaciones visuales y de representación de datos históricos. |
| Persistencia e identidad | AsyncStorage, archivos locales, migración histórica y cuentas locales de prueba para cuatro roles. | La API y los modelos MongoDB son independientes. No se encontró sincronización móvil ni autenticación móvil contra el servidor. |

## Decisión confirmada y alcance de F05

El [requisito de salida a terreno](01-Requisitos.md#decisión-funcional-confirmada-sobre-la-salida-a-terreno) queda pendiente de integración. El trabajador completará el checklist antes de iniciar actividades. La evaluación automática deberá impedir la autorización ante fallas críticas y permitir continuar sin esperar al inspector cuando se cumplan todos los requisitos operacionales.

Mantener independientes el estado administrativo, la vigencia documental, el resultado automático del checklist, la aptitud operacional y la revisión humana. El primer bloque de F05 se limita al cálculo documental y sus pruebas. Quedan por confirmar la clasificación crítica definitiva, el efecto de una revisión técnica vencida y las medidas posteriores al rechazo humano.

## Hallazgos abiertos de Android

Todos los hallazgos siguen pendientes. La última columna propone comprobaciones para documentar su resolución en una sesión posterior.

| ID | Trabajo pendiente | Qué comprobar |
| --- | --- | --- |
| F05 | Incorporar la revisión técnica vencida a la evaluación de aptitud operacional del vehículo. | Comparar vehículos con revisión vigente y vencida. Documentar la regla aplicable antes de atribuir aptitud. |
| F06 | Gestionar vehículos sin programación de mantenciones configurada. | Distinguir la falta de configuración del estado de una mantención programada. Revisar mensajes, alertas y tareas. |
| F07 | Revisar por qué 13 respuestas en buen estado pueden producir «Por evaluar». | Contrastar el caso sin incidencias con observaciones y fallas críticas. Validar las reglas de seguridad antes de aplicar la autorización operacional automática, independiente de la revisión humana posterior. |
| F08 | Corregir fechas ISO visibles directamente en la pantalla de reportes. | Contrastar la fecha mostrada con el dato guardado y revisar el resultado en Android. |
| F09 | Identificar mejor los vehículos en los reportes autorizados. | Verificar los cuatro alcances sin revelar inventarios restringidos. El inventario general sigue reservado al administrador. |
| F10 | Revisar superposiciones y áreas seguras en Android. | Comprobar que los controles y textos sean visibles y accesibles junto a las barras del sistema. |
| F11 | Revisar los nombres de inspectores en registros históricos. | Distinguir el nombre heredado de una identidad autenticada. No inferir identidades ni roles ausentes. |
| F12 | Mostrar fecha y hora de revisión cuando estén disponibles. | Distinguir la fecha de revisión de la fecha de inspección y comprobar registros sin ese dato. |
| F13 | Mostrar claramente la identidad del revisor autorizado. | Diferenciar al trabajador que registró la inspección del revisor y del nombre histórico sin confirmar. |

**Validación en dispositivo pendiente.** Probar en Android con registros históricos no vacíos y completar la revisión visual de la pantalla de reportes y los PDF por rol. Registrar por separado los resultados de dispositivo y las pruebas automatizadas.

## Trabajo técnico pendiente

- **Inspecciones y recuperación.** El [checklist de Check-in](../mobile/app/check-in/checklist/vehicle.tsx) guarda directamente y omite el [coordinador recuperable](../mobile/src/services/inspectionWorkflow.service.ts). Queda pendiente conectarlo, gestionar interrupciones y reintentos desde la interfaz y reanudar desde el marcador persistido al reabrir. Validar en Android físico los guardados parciales y la ausencia de duplicados de inspecciones, kilometraje y tareas.
- **Correctivas.** Integrar en el flujo recuperable de Check-in la sincronización preventiva y la generación y sincronización automática de correctivas. Comprobar su convivencia con las correctivas manuales.
- **Historial.** Consolidar la [migración y sus pruebas](03-BaseDeDatos.md), incluidos respaldos, duplicados, conflictos de identidad y ejecuciones repetidas. Conservar el origen y las referencias históricas.
- **Protección de datos.** Revisar el acceso a vehículos, mantenciones y documentos al cambiar de sesión. Mantener el bloqueo móvil del borrado físico de vehículos e inspecciones y el acceso administrativo a documentos de mantención.
- **Identidad y permisos.** Vincular usuarios autenticados y miembros. Comprobar los permisos efectivos de tareas, equipos y miembros en pantallas y servicios conforme a las [reglas vigentes](01-Requisitos.md). Consultar las decisiones de negocio que sigan abiertas.
- **Regresión.** Ejecutar las comprobaciones de TypeScript y las suites pertinentes después de los cambios. Cubrir permisos, persistencia, recuperación, migración, tareas y exportación. Registrar resultados y limitaciones en el historial de avance.

## Propuestas funcionales futuras

Estas líneas amplían el alcance actual. Su inclusión aquí no acredita integración ni validación.

| Línea | Alcance propuesto |
| --- | --- |
| Flota | Completar la gestión vehicular y consolidar la gestión de equipos, sus inspecciones, calibraciones y vencimientos. |
| Check-in | Conservar la selección manual e integrar lectura NFC y QR. Hoy ambas rutas de lectura son pantallas iniciales. |
| Operación sin conexión | Completar el funcionamiento offline con sincronización posterior. La persistencia local actual cubre solo una parte. |
| Plataforma centralizada | Integrar backend, autenticación real y base de datos centralizada. Resolver las [diferencias de permisos, estados y borrado](04-API.md) antes de conectar los flujos móviles. |
| Comunicación | Incorporar notificaciones push y calendario junto a los avisos locales. |
| Gastos y análisis | Incorporar rendición de gastos, exportaciones Excel y PDF y un dashboard ejecutivo en Power BI. Mantener las restricciones de acceso en las exportaciones. |
| Operación empresarial | Consolidar seguridad, pruebas y despliegue empresarial. |

### Rendición de gastos propuesta

El módulo queda planteado para desarrollo futuro. El flujo previsto comprende las siguientes operaciones.

1. Fotografiar boletas y facturas o adjuntar comprobantes PDF.
2. Extraer datos automáticamente mediante OCR y permitir que la persona confirme o corrija manualmente los valores detectados.
3. Asociar el gasto al trabajador y, cuando corresponda, al proyecto y al vehículo. Distinguir pagos con tarjeta corporativa de gastos pagados por el trabajador.
4. Permitir la revisión, aprobación o rechazo del gasto y el seguimiento del reembolso cuando corresponda.
5. Conservar el historial y la trazabilidad de los comprobantes. Contemplar exportaciones Excel y PDF e integración futura con Power BI.

**Decisión pendiente de la empresa.** La gestión de anticipos, los fondos por rendir y sus reglas específicas siguen sin confirmar. No se definen aquí políticas, montos ni circuitos de aprobación para esos conceptos.
