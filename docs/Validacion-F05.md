# F05 · Validación de la revisión técnica vehicular

**25/12/2026 · M5.7.6.6.7.4 · Hallazgo abierto**

## Validación física comunicada por la responsable

La responsable realizó las comprobaciones en un dispositivo Android físico con Expo Go. Los resultados describen los escenarios observados. El [registro de avance](../PROGRESS.md) conserva los antecedentes técnicos.

| Escenario | Resultado observado |
| --- | --- |
| Presentación de la vigencia | Se distinguieron «Vigente», «Vence hoy», «Vencida» y «Verificación documental pendiente». |
| Coherencia entre vistas | Coincidieron el detalle del vehículo, la búsqueda, la selección de check-in, el checklist y los avisos locales. |
| Inspección con revisión vencida | Se registraron los 13 puntos favorables. El resultado fue «Por evaluar» y el registro no autorizó la salida a terreno. |
| Renovación del Toyota Hilux AA-BB-11 | La inspección del 25/12/2026 conservó la fecha documental original, el estado, la fecha de evaluación, la procedencia y la versión del cálculo. |
| Persistencia | La información se conservó tras cerrar y reabrir Expo Go. |
| Inspecciones anteriores a F05 | Mostraron «Sin evidencia documental» sin reconstruir el pasado con datos actuales. |
| Alta de ZZ-ZZ-99 sin fecha de revisión | Aparecieron «Verificación documental pendiente» y su aviso correspondiente. |
| Renovación con suficiente vigencia | Desapareció el aviso de vencimiento. |

### Cambio de fecha sin reiniciar Expo Go

El vencimiento se fijó en el **26/12/2026**. Se modificó la fecha del dispositivo y al finalizar se restauraron correctamente la fecha y la hora automáticas.

| Fecha del dispositivo | Estado | Aviso registrado durante la prueba |
| --- | --- | --- |
| 25/12/2026, inicio | Vigente | Sin detalle consignado |
| 26/12/2026 | Vence hoy | Sin detalle consignado |
| 27/12/2026 | Vencida | Vencido hace 1 día |
| 25/12/2026, restauración automática | Vigente | Falta 1 día |

Solo se comprobaron avisos locales dentro de la aplicación. Quedan sin validar las notificaciones push y la transición natural a medianoche manteniendo la aplicación permanentemente en primer plano.

## Pruebas automatizadas ejecutadas por separado

Referencia de código `23c7be6`. Se ejecutaron las [suites móviles](../mobile/scripts/tests/) en Node con almacenamiento simulado cuando correspondía. Cada zona incluyó 15 casos de cálculo, 9 de almacenamiento, 10 de avisos, 30 de evidencia y 6 de presentación.

| Ejecución | Aprobadas |
| --- | ---: |
| F05 en America/Santiago | 70/70 |
| F05 en UTC | 70/70 |
| F05 en Asia/Tokyo | 70/70 |
| Regresión completa restante | 160/160 |

Se aprobaron 230 casos distintos en 370 ejecuciones. TypeScript terminó sin errores. ESLint general registró 0 errores y 12 advertencias.

## Evaluación de cierre del alcance diario original

La responsable aprobó el informe y dio por **concluido y validado el componente documental**. F05 integral y la etapa M5.7.6.6.7.4 permanecen abiertos.

El [roadmap de F05](06-Roadmap.md#hallazgos-abiertos-de-android) pide comparar vehículos con revisión vigente y vencida y documentar la regla aplicable antes de atribuir aptitud. Se observaron ambos estados documentales. El caso «Por evaluar» acredita el comportamiento actual del registro. No demuestra que el vencimiento haya causado ese resultado ni que exista un bloqueo operacional definitivo.

**F05 permanece abierto.** En la validación original aún faltaba confirmar el efecto del vencimiento. Posteriormente [SEGEA confirmó el rechazo por vencimiento](Reglas-Empresariales-SEGEA.md). Queda pendiente integrarlo en F07 y comprobar la decisión operacional con dos casos equivalentes, manteniendo iguales las respuestas del checklist y los demás requisitos y variando la vigencia.

Como comprobaciones complementarias, quedan sin evidencia física explícita la cancelación del selector de fecha y el reintento tras una escritura fallida. Reabrir Expo Go con datos ya persistidos no comprueba la recuperación de un envío interrumpido. El roadmap no establece estas pruebas, el paso por medianoche ni las notificaciones push como criterios obligatorios de cierre de F05.

## Ampliación mensual desde `195cb07` · Solo validación automatizada

La validación física del 25/12/2026 corresponde al registro diario. El nuevo formulario acepta mes y año sin día predeterminado. Se conserva el umbral técnico de **30 días** como aproximación al mes de anticipación solicitado, pendiente de una definición exacta. Entre 8 y 30 días el aviso es preventivo, entre 1 y 7 es urgente y desde el último día es crítico. Se recuerda informar a jefatura desde 30 días antes hasta el día de vencimiento inclusive. Un dato insuficiente genera una advertencia sin plazo. No se envían correos ni se aplica el rechazo operacional en este bloque.

Los [19 casos nuevos](../mobile/scripts/tests/technicalInspectionMonthly.integration.test.cjs) pasaron en America/Santiago, UTC y Asia/Tokyo. Incluyen febrero común y bisiesto, años seculares, meses de 30 y 31 días, cambio de año, avisos, edición del formulario TSX con dependencias simuladas, persistencia, renovación, reintento y revisión humana. Las pruebas usan almacenamiento simulado. La [representación documental](03-BaseDeDatos.md) distingue el mes informado del último día calculado.

### Validación física agrupada pendiente en Android

- Crear sin fecha, ingresar un mes parcial o inválido, completar febrero bisiesto y comprobar el último día indicado.
- Editar solo el color de un vehículo diario y contrastar la fecha con una renovación mensual explícita. Cerrar y reabrir Expo Go.
- Comparar ficha, selección, checklist y avisos a 31, 30, 7, 1 y 0 días y el primer día vencido. Revisar el recordatorio a jefatura y las advertencias sin plazo.
- Registrar inspecciones antes y después de renovar. Verificar que cada detalle conserva su evidencia al revisar y reabrir la aplicación. Comprobar históricos sin evidencia, cambio de zona y transición a medianoche.
