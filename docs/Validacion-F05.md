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

## Evaluación de cierre

La responsable aprobó el informe y dio por **concluido y validado el componente documental**. F05 integral y la etapa M5.7.6.6.7.4 permanecen abiertos.

El [roadmap de F05](06-Roadmap.md#hallazgos-abiertos-de-android) pide comparar vehículos con revisión vigente y vencida y documentar la regla aplicable antes de atribuir aptitud. Se observaron ambos estados documentales. El caso «Por evaluar» acredita el comportamiento actual del registro. No demuestra que el vencimiento haya causado ese resultado ni que exista un bloqueo operacional definitivo.

**F05 permanece abierto.** SEGEA debe confirmar el efecto del vencimiento sobre la aptitud. Falta documentar e integrar esa regla y comprobar la decisión operacional con dos casos equivalentes, manteniendo iguales las respuestas del checklist y los demás requisitos y variando la vigencia. Siguen pendientes las reglas definitivas de [evaluación automática y autorización de salida](01-Requisitos.md#decisión-funcional-confirmada-sobre-la-salida-a-terreno).

Como comprobaciones complementarias, quedan sin evidencia física explícita la cancelación del selector de fecha y el reintento tras una escritura fallida. Reabrir Expo Go con datos ya persistidos no comprueba la recuperación de un envío interrumpido. El roadmap no establece estas pruebas, el paso por medianoche ni las notificaciones push como criterios obligatorios de cierre de F05.
