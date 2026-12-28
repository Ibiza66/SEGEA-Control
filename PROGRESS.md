# SEGEA Control · Registro de avance

## Punto de continuación

**M5.7.6.6.7.4 — Consolidación de hallazgos de la validación funcional en Android**

- Commit de referencia: `7051c8b`.
- Estado: etapa abierta. Continuar desde los hallazgos F05 a F13 sin reiniciar el desarrollo ni cambiar la numeración histórica.
- Referencias: [estado del proyecto](README.md), [roadmap](docs/06-Roadmap.md) y [casos de uso](docs/05-CasosDeUso.md).

## F07 · Respuestas, requisitos y aplicabilidad desde 446b542 · Aprobación técnica

**Revisión definitiva.** Se repitieron los 872 casos en cada una de las tres zonas, con 2.616 ejecuciones aprobadas y los mismos resultados de TypeScript y ESLint. En memoria se comprobaron además las cuatro respuestas sobre las 60 preguntas, el aislamiento de las referencias fotográficas, el bloqueo de la copia final y la desactivación y reactivación de la sección especial. Estas 240 combinaciones quedan fuera del conteo de la suite. Se confirmó que cero y falso son valores válidos en sus tipos respectivos. La aprobación se limita al contrato y las utilidades. F07 integral y M5.7.6.6.7.4 permanecen abiertas.

**Alcance técnico.** El [catálogo versionado](mobile/src/utils/checklistTemplate.ts) permite iniciar un borrador con referencia inequívoca, cambiar la aplicabilidad de secciones condicionales, sustituir o retirar respuestas y calcular el progreso. Cada cambio deja intacto el borrador anterior. Desactivar una sección retira sus respuestas activas y volver a activarla no las restaura. «No Aplica» responde una pregunta individual. La sección especial comienza pendiente de determinar.

**Completitud.** Los [contratos](mobile/src/types/ChecklistTemplate.ts) distinguen reglas pendientes, prohibidas y permitidas por pregunta y opción. Estas últimas pueden exigir observación, referencia fotográfica, justificación y campos de texto, número o booleano. Se distinguen preguntas aplicables, respondidas y completas, con motivos de información faltante. Mientras falte determinar una sección, el total definitivo y los porcentajes quedan sin calcular. La copia final exige alguna pregunta aplicable, todas las respuestas completas y ninguna regla o sección pendiente, incluso si la opción pendiente no fue elegida.

**Decisiones abiertas.** En [R-PREV-05 v.7](mobile/src/config/rPrev05V7.ts) las cuatro opciones de cada una de las 60 preguntas conservan reglas pendientes. Solo las pruebas usan configuraciones sintéticas confirmadas. Falta definir quién determina la aplicabilidad, qué preguntas admiten «No Aplica», los requisitos por respuesta y las consecuencias de «Falta Colocar / Implementar». Se comprueba la presencia de referencias fotográficas, sin verificar archivos. Sin activación, cambios de interfaz, almacenamiento, permisos ni evaluación operacional. Check-in mantiene vehiculo-provisional-1. F07 integral y M5.7.6.6.7.4 siguen abiertas.

**Validación automatizada.** Las [30 pruebas nuevas](mobile/scripts/tests/checklistResponses.unit.test.cjs) y los 842 casos previos pasaron en America/Santiago, UTC y Asia/Tokyo. Son 872 casos diferentes y 2.616 ejecuciones satisfactorias. Se incluyen 1.024 combinaciones sintéticas de opciones, requisitos y datos, las nueve transiciones de aplicabilidad, 16 pares de corrección y 624 comparaciones con el validador provisional, sin sumarlas como casos adicionales. Se revisaron referencias duplicadas, propiedades dinámicas, tipos, copias congeladas y compatibilidad del marcador recuperable. TypeScript y ESLint local sin errores ni advertencias. ESLint general sin errores y con nueve advertencias previas. Git diff --check sin errores.

**Validación física pendiente.** Sin pruebas en Android. Cuando se autorice la interfaz, comprobar el progreso al decidir la sección especial, la corrección manual, la eliminación de respuestas inactivas, los adjuntos y el bloqueo de finalización ante datos pendientes.

## F07 · Catálogo R-PREV-05 versión 7 desde b00e502 · Aprobación técnica

**Revisión definitiva.** Se verificaron nuevamente las 60 comprobaciones contra la planilla original, la huella del archivo y las dos huellas de sección. Pasaron los 842 casos en cada zona, con 2.526 ejecuciones satisfactorias. La auditoría adicional en memoria confirmó la congelación de las estructuras del catálogo, el rechazo de 60 duplicados simulados y el bloqueo de la copia final en 24 combinaciones de requisitos pendientes y aplicabilidad. Estos controles no se suman a la suite. Check-in conserva los 13 puntos provisionales. Sin cambios en persistencia ni evaluación operacional. F07 integral y M5.7.6.6.7.4 permanecen abiertas.

**Contraste con el original.** Se verificaron los 146.944 bytes y la huella SHA-256 `6dcc9686e0e1d4a26212ae57aef639e8f5ca76a85081a7cdae64af6614c1fbe5` de R-PREV-05 Check list v.7.xls. La [definición de catálogo](mobile/src/config/rPrev05V7.ts) registra archivo, hoja r-prev-05, fecha civil 05/08/2026 y huella. Se compararon directamente las celdas M2:M4, los encabezados A20 y J29, las opciones de A21 y la aplicabilidad de J30:J31. Los 49 pares de número y texto de A22:B42, E22:F42 y J22:K28 y los 11 de J32:K42 coinciden en orden y redacción, salvo espacios exteriores de relleno. Se conservaron las particularidades ortográficas y las dos entradas de linterna. La planilla y sus imágenes permanecen fuera del repositorio.

**Alcance.** El [catálogo](mobile/src/config/checklistCatalog.ts) admite la referencia exacta R-PREV-05 con versión textual 7, junto a vehiculo-provisional-1. Los identificadores general.01 a general.49 y especial.01 a especial.11 son explícitos. La sección especial conserva su aplicabilidad condicional sin decisión predeterminada. Se registran Bueno, Malo o No Funciona, No Aplica y Falta Colocar / Implementar. No se asignan criticidades ni correspondencias de cumplimiento. Los [contratos](mobile/src/types/ChecklistTemplate.ts) admiten procedencia opcional y requisitos de observación o motivo pendientes. Como precaución técnica, la [utilidad](mobile/src/utils/checklistTemplate.ts) permite consultar la definición y rechaza finalizar copias de plantillas con requisitos sin definir. Esto no implica rechazo operacional. Sin activación en Check-in, asignación por faena, migración, cambios de interfaz, persistencia ni evaluación.

**Validación.** Las [14 pruebas nuevas](mobile/scripts/tests/rPrev05V7.unit.test.cjs) fijan huellas independientes de los pares ordenados de cada sección obtenidos del Excel y verifican procedencia, opciones, numeración, aislamiento e integridad histórica sin requerir el archivo. La prueba provisional que rechazaba la versión 7 ahora rechaza la 6 y una selección ambigua de ambas plantillas registradas. Pasaron 828 casos anteriores y 14 nuevos en America/Santiago, UTC y Asia/Tokyo, con 842 casos distintos y 2.526 ejecuciones satisfactorias. Otros 120 controles en memoria comprobaron duplicados y resistencia a modificaciones en los 60 puntos. TypeScript, ESLint de los archivos intervenidos y comprobaciones de Git sin errores. ESLint general con nueve advertencias previas.

**Pendientes.** Se mantienen las decisiones empresariales indicadas en la matriz, la futura integración y la validación física agrupada. Las huellas de prueba detectan cambios respecto del original contrastado. La validación de metadatos en ejecución solo comprueba su formato. F07 integral y M5.7.6.6.7.4 siguen abiertas.

## F07 · Contrato de plantillas versionadas desde 847af9c · Aprobación técnica

**Revisión definitiva.** Se aprobaron los cinco archivos del bloque. Se repitieron los 828 casos en cada una de las tres zonas con 2.484 ejecuciones satisfactorias. En 624 comparaciones adicionales en memoria, el catálogo y el validador vigente coincidieron al combinar los 13 puntos con las cuatro condiciones, tres valores de cumplimiento y presencia o ausencia de observación y motivo. Estas comparaciones no se suman a la suite. Sin cambios en servicios operacionales, pantallas ni configuración provisional. F07 integral y M5.7.6.6.7.4 permanecen abiertas.

**Alcance técnico.** Los [contratos](mobile/src/types/ChecklistTemplate.ts) distinguen referencia, plantilla, secciones, preguntas, opciones, respuestas, aplicabilidad, envío y copia histórica. El [catálogo](mobile/src/config/checklistCatalog.ts) registra únicamente el código técnico `vehiculo` con la versión existente `vehiculo-provisional-1`. Deriva sus 13 identificadores, nombres, orden, criticidad y condiciones de la [configuración vigente](mobile/src/config/vehicleChecklist.ts). Conserva Bueno, Malo, Con observaciones y No aplica, con sus valores de cumplimiento y requisitos actuales de observación y justificación. Los números ordinales del catálogo son metadatos locales. No se añaden a las inspecciones anteriores.

**Validación.** La [utilidad pura](mobile/src/utils/checklistTemplate.ts) recibe referencias previamente autorizadas. Exige una sola asignación explícita por código y versión textual exactos. Rechaza versiones desconocidas, duplicados, referencias ambiguas, respuestas de otra sección y contradicciones entre pregunta, condición, criticidad y cumplimiento. Admite reiniciar la numeración por sección con identificadores distintos, por ejemplo `general.01` y `especial.01`. Una sección fija debe aplicar. En una condicional se distingue `pendiente` de `aplica` y `no_aplica`. La primera decisión impide finalizar la copia, la segunda exige todas las respuestas y la tercera exige conservar la decisión sin respuestas. Una respuesta individual «No aplica» es independiente de esta decisión.

**Compatibilidad y límites.** La función snapshot prepara copias independientes congeladas en memoria, incluidas las listas de referencias fotográficas. No copia archivos físicos ni persiste la plantilla. La serialización por sí sola no conserva la congelación. La futura lectura deberá validar la copia guardada sin sustituirla por la plantilla actual. La utilidad no lee sesiones, almacenamiento ni inventarios. No resuelve asignaciones por cliente, proyecto, faena o tipo de vehículo. El flujo visible, el formato de marcadores, las inspecciones sin versión, la revisión humana, la recuperación y el motor operacional permanecen intactos. Sin migraciones ni reconstrucción histórica. El catálogo de equipos sigue separado.

**Comprobaciones.** Pasaron las [35 pruebas nuevas](mobile/scripts/tests/checklistTemplate.unit.test.cjs) y los 793 casos anteriores en America/Santiago, UTC y Asia/Tokyo. Son 828 casos distintos y 2.484 ejecuciones satisfactorias. Por zona, 666 casos de node:test, 134 internos de siete suites y 28 en TypeScript. Se contrastaron las cuatro respuestas con el validador y los marcadores vigentes. Se probaron mutaciones anidadas, nombres especiales, accesores, listas incompletas, referencias heredadas y versiones contradictorias. TypeScript y comprobaciones de Git sin errores. ESLint sin advertencias en los archivos nuevos y nueve advertencias previas en el conjunto, sin errores. Sin validación física. F07 integral y M5.7.6.6.7.4 siguen abiertas.

### Matriz técnica auditada de R-PREV-05 v.7

Referencia documental de la auditoría aprobada. Hoja `r-prev-05`, M3 = 7, M4 = 05/08/2026. Se excluyen planilla, imágenes y datos personales. La matriz resume correspondencias por número original. G representa las 49 comprobaciones generales y E las 11 especiales, que reinician su numeración. Ninguna se incorporó al catálogo activo. El símbolo — indica ausencia de correspondencia específica con los 13 puntos o de causa crítica confirmada.

| Números | Contenido de referencia | Ítem vigente o fuente | Alcance y decisiones pendientes |
|---|---|---|---|
| G01–G05 | Altas, bajas, posición, giro y freno | Luces | F07 requiere identificar luces quemadas. |
| G06 | Luz y alarma sonora de retroceso | Luces, parcial | Separar falla de luz y alarma. |
| G07–G08 | Baliza y pértiga | — | Confirmar alcance de baliza. |
| G09 | Estado de neumáticos | Neumáticos | F07, mal estado. |
| G10 | Traba de tuercas y pernos | — | — |
| G11–G12 | Repuesto y presión de aire | Neumáticos, parcial | Confirmar alcance y criterios. |
| G13–G16 | Escape, dos cuñas, barra antivuelco, reja de luneta | — | — |
| G17 | Botiquín | Botiquín | — |
| G18–G20 | Tablas de autorescate, airbag doble y apoyacabezas | — | — |
| G21 | Cinturones de seguridad | Cinturones | — |
| G22 | Tablero | — | — |
| G23–G24 | Bocina y limpiaparabrisas | Bocina y limpiaparabrisas | — |
| G25 | Lavaparabrisas | Limpiaparabrisas, parcial | Comprobación distinta. |
| G26 | Parabrisas | — | F07 requiere identificar rotura. |
| G27 | Calefacción y aire acondicionado | — | F07 requiere distinguir el sistema afectado. |
| G28–G30 | Velocímetro, cierre de puertas, ventanillas | — | — |
| G31 | Espejo retrovisor | Espejos, parcial | Confirmar alcance. |
| G32–G33 | Frenos ABS y freno de mano | Frenos, parcial | F07, precisar alcance de cada prueba. |
| G34–G35 | Gata y llave de cambio de neumático | — | — |
| G36 | Triángulos reglamentarios | Triángulos de seguridad | — |
| G37–G42 | Chaleco, cinta reflectante, láminas, identificación y logos, limpieza, malla de carga | — | — |
| G43–G45 | Cable pasacorriente, GPS y pérdida de fluido general | — | G45 no sustituye el control general de F06. |
| G46 | Nivel de aceite | Nivel de aceite | Tolerancia F06. |
| G47 | Nivel de agua | Nivel de refrigerante, posible | Equivalencia pendiente de SEGEA. |
| G48 | Nivel de líquido de frenos | Frenos, parcial | Confirmar alcance F07. |
| G49 | Nivel de dirección hidráulica | — | — |
| E01–E06 | Cadenas, tensores y llave, eslinga y estrobo, frazadas, grilletes, pala, linterna | — | Aplicabilidad por confirmar. |
| E07 | Segundo neumático de repuesto | Neumáticos, parcial | Confirmar alcance de F07. |
| E08–E11 | Alimentos y agua, saco de yute, sal, linterna y pilas | — | Conservar E06 y E11 por separado. |
| Filas 6–8 | Kilometraje y mantención | Odómetro y objetivo F06 | F07, exceso superior a 500 km. Falta conservar la meta en todos los rangos. |
| Filas 9–18 | Documentos vehiculares, acreditaciones y licencias | Documentación, F05 y F07 | Permiso, SOAP y revisión técnica vencidos son causas confirmadas. No extrapolar a gases, acreditaciones o licencias. |
| Filas 43–45 | Extintores en cabina y pick-up | Extintor y evidencia F07 | Vencimiento confirmado, sin inferir cantidad obligatoria. |

**Pendientes empresariales.** La versión 7 distingue Bueno, Malo o No Funciona, No Aplica y Falta Colocar / Implementar. No se equipara esta última a Con observaciones. Quedan por confirmar las asignaciones, quién decide la aplicabilidad especial, excepciones por pregunta, observaciones y fotos obligatorias, tratamiento de datos insuficientes, licencias, daños, combustible y firmas. Las filas 46–59 distinguen daños, combustible, observaciones, responsable y validador. No se añaden causas de rechazo ni se activa la autorización operacional. Tras una futura integración, comprobar en Android la selección, el avance y la revisión manual, el progreso, las secciones condicionales, la recuperación y la lectura de inspecciones anteriores.

## F07 · Vencimientos documentales y extintores desde ea7094f · Aprobación técnica

**Revisión definitiva.** Bloque documental técnicamente aprobado. Se repitieron los 793 casos en cada una de las tres zonas, incluidas las 23 regresiones de D01. Se verificaron por separado 630 comparaciones en memoria con distintos desplazamientos y diferencias inferiores al milisegundo, sin sumarlas a los casos permanentes. Se mantiene la comparación exacta de los originales al recuperar operaciones. Validación física agrupada pendiente. F07 integral y M5.7.6.6.7.4 permanecen abiertas, sin activar la autorización operacional.

**D01 · Corrección verificada.** La comparación textual con F05 ocultaba vencimientos de permiso, SOAP y extintores ante un instante inválido o equivalente con otra zona. Se reprodujeron los cuatro escenarios (UTC, ausente, inválido y desplazamiento equivalente), por separado y en conjunto. Antes de corregir fallaron 11 de 40 casos documentales. Una prueba posterior también reprodujo la pérdida de una causa ante una identidad F09 parcial.

El [validador documental](mobile/src/services/vehicleDocuments.ts) exige versión, referencias propias exactas, instante válido según F08 y día de Santiago. Compara instantes válidos por tiempo absoluto conservando la fracción de segundo. Una referencia explícitamente ajena o un instante verificable distinto impiden atribuir la evidencia. La falta de un reloj válido en F05 o F09 no invalida la fuente documental independiente. No se reconstruyen identidades, fechas ni resultados. Se mantiene el contrato canónico de identidad F09 y la insuficiencia de información obligatoria impide un resultado favorable. El [marcador recuperable](mobile/src/services/inspectionWorkflowStorage.service.ts) con documentos exige además coincidencia temporal con el inicio y F05 y conserva la comparación exacta de su copia original. La equivalencia temporal no permite sustituir datos ya guardados.

**Regresión tras D01.** Se agregaron 23 casos permanentes, incluidos 16 cruces de los cuatro escenarios, controles de precisión, sustitución, F09 incompleta e independencia de revisión técnica, parabrisas y mantención. Pasaron 43 pruebas documentales y 793 casos distintos en cada zona (America/Santiago, UTC y Asia/Tokyo), con 2.379 ejecuciones satisfactorias. TypeScript y comprobaciones de Git sin errores. ESLint sin errores y nueve advertencias previas. Persisten los límites de AsyncStorage y la validación física agrupada pendiente. F07 y M5.7.6.6.7.4 abiertas, sin activar autorización operacional.

**Auditoría y alcance.** Los textos heredados permisoCirculacion y soap carecían de convención de vencimiento. La pregunta genérica Extintor y el catálogo de equipos tampoco identifican las unidades de cada vehículo. Se conservaron estos datos sin migrarlos. El [formulario administrativo](mobile/src/components/vehicles/VehicleForm.tsx) permite registrar fechas diarias opcionales y extintores por identificador textual único en la ficha, ubicación libre (cabina, pick-up u otra) y último día vigente. El [editor y resumen](mobile/src/components/vehicles/VehicleDocuments.tsx) distingue vigencia, último día, vencimiento, ausencia y fecha inválida. La ficha muestra el registro actual y el detalle de inspección usa exclusivamente el histórico.

**Criterio documental.** La entrada DD-MM-AAAA se guarda como día civil AAAA-MM-DD. Se reutilizan la validación de F05 y la proyección de instantes de F08 en America/Santiago. La precisión mensual se reserva a la revisión técnica. La confirmación administrativa de listado completo es explícita y se desmarca al cambiar su composición. Sin unidades verificables o sin cobertura confirmada, la regla queda pendiente salvo vencimiento individual confirmado. Las fechas desconocidas no acreditan vigencia. No se fijaron cantidades, excepciones ni anticipaciones.

**Historial y seguridad.** El [servicio vehicular](mobile/src/services/vehicle.service.ts) valida administración, sesión y referencia única, recarga el inventario para las escrituras documentales y compara la versión leída del registro antes de editar. La [captura](mobile/src/services/inspection.service.ts) ignora evidencia propuesta por la interfaz. En la cola vehicular toma una copia del registro persistido con el instante de F05 y F09, vinculada a inspección y vehículo. Una referencia vehicular ambigua impide atribuir documentos. La evidencia v1 forma parte de los originales protegidos en revisión y reintentos. El marcador recuperable conserva una segunda representación para detectar pérdidas o sustituciones parciales. Los marcadores anteriores siguen siendo compatibles. El reporte omite la nueva evidencia cruda de inspección. El [motor](mobile/src/services/operationalEvaluation.service.ts) prioriza la captura, incluso ante un intento de sustitución externa. Sigue pendiente activar la decisión operacional en Check-in. El checklist y la revisión humana mantienen sus reglas.

**Antecedente de validación antes de D01.** [20 pruebas nuevas](mobile/scripts/tests/vehicleDocuments.integration.test.cjs) y 750 anteriores aprobadas por zona en America/Santiago, UTC y Asia/Tokyo. Total de 770 casos diferentes y 2.310 ejecuciones satisfactorias. Por zona hay 608 casos de node:test, 134 internos en siete suites y 28 en TypeScript. Se adaptaron los simuladores del formulario de F05 y F06 a la inicialización diferida y nuevas dependencias sin cambiar expectativas. La primera regresión detectó además una comprobación posterior a la escritura que afectaba renovaciones de F05 ya iniciadas. Se limitó a las escrituras documentales nuevas. Se reforzó la recuperación frente a identificadores con espacios en conflicto. TypeScript y git diff --check sin errores. ESLint sin errores y con nueve advertencias previas.

**Límites y validación física agrupada pendiente.** AsyncStorage carece de transacciones entre colecciones y de protección frente a alteraciones coordinadas. Una escritura iniciada puede finalizar tras un cambio de sesión aunque se descarte su confirmación. Las fechas declaradas no prueban autenticidad. Confirmar con SEGEA cómo acreditar la configuración exigible por vehículo, las excepciones y el tratamiento definitivo de información incompleta. En Android comprobar alta y edición con teclado, fechas vacías, inválidas y límite, distintas ubicaciones y cantidades, desmarcado de cobertura, reinicio, renovación posterior, reintento, revisión y consulta histórica por rol. Sin prueba física en este bloque. F07 integral y M5.7.6.6.7.4 continúan abiertas.

## F07 · Base de evaluación de las diez causas desde `3f0d67c` · Aprobación técnica

**Revisión definitiva.** Base centralizada técnicamente aprobada. Se verificaron D01, D02 y D03, los validadores de F08 y F09, los límites de F05 y F06 y los 90 cruces de causas críticas con información insuficiente. Pasaron 750 casos en cada zona (America/Santiago, UTC y Asia/Tokyo), con 2.250 ejecuciones satisfactorias. TypeScript y las comprobaciones de Git sin errores. ESLint sin errores y con nueve advertencias preexistentes.

Como comprobación adicional en memoria se evaluaron las 1.024 combinaciones de presencia o ausencia de las diez causas sobre datos sintéticos completos. En cada combinación se verificó la lista de causas y se repitió la evaluación con el checklist invertido y aprobación humana. El diagnóstico se conservó. Estas comprobaciones no se suman a la suite permanente. La integración con el Check-in y la validación física agrupada siguen pendientes. F07 integral y M5.7.6.6.7.4 permanecen abiertas.

**Alcance.** El [motor de evaluación](mobile/src/services/operationalEvaluation.service.ts) implementa las diez condiciones de las [reglas confirmadas](docs/Reglas-Empresariales-SEGEA.md). Es una función pura sin conexión al Check-in. El [evaluador provisional](mobile/src/services/inspection.service.ts) sigue calculando el resultado automático actual. No se escribe aptitud operacional, no se impide registrar inspecciones desfavorables y no se modifica la revisión humana.

### Matriz de disponibilidad e implementación al aprobar la base, antes del bloque documental

La fuente actual de respuestas es [vehiculo-provisional-1](mobile/src/config/vehicleChecklist.ts). Las condiciones que requieren datos futuros se probaron con entradas sintéticas. La columna de implementación describe el motor aislado.

| Causa confirmada | Disponibilidad y procedencia | Implementación y pendiente |
|---|---|---|
| Permiso de circulación vencido | [Vehicle](mobile/src/types/Vehicle.ts) declara `permisoCirculacion` como texto opcional sin convención acreditada. Documentación es genérica. | Compara el último día civil vigente explícito. Falta capturar y conservar ese dato por documento. |
| SOAP vencido | `Vehicle.soap` es texto opcional sin captura específica verificable en el envío. | Compara el último día civil vigente explícito. Falta individualizar y conservar la vigencia. |
| Revisión técnica vencida | Evidencia F05 en [Inspection](mobile/src/types/Inspection.ts), si está disponible. | Reutiliza [F05](mobile/src/services/technicalInspection.service.ts), contrasta día, estado, precisión y versión. Respeta fechas diarias 1.0 y el último día mensual 2.0. Falta integrar el resultado. |
| Extintores vencidos | El punto `extintor` no identifica unidades ni vencimientos. | Un vencimiento confirmado basta. Para acreditar cumplimiento se exige cobertura completa y fechas conocidas. Falta registrar la relación de unidades y su vigencia. |
| Neumáticos en mal estado | Punto `neumaticos` disponible con criticidad provisional por definir. | Malo y cumplimiento falso confirman la causa. Bueno y cumplimiento verdadero acreditan esa condición. Falta integrar el resultado. |
| Parabrisas quebrado | Solo existe `limpiaparabrisas`, que evalúa otro elemento. | Requiere una constatación explícita de rotura. Falta el punto específico. |
| Aire acondicionado en mal estado | Ausente en los 13 ítems. | Evalúa la falla explícita. Falta la captura específica. |
| Luces quemadas | `luces` describe una condición general sin identificar la avería. | Requiere constatación explícita. Una negativa con luces sin confirmar o malas queda pendiente. Falta distinguir la causa. |
| Frenos en mal estado | Punto crítico `frenos` disponible. | Mismo contraste de condición y cumplimiento que en neumáticos. Falta integrar con la decisión operacional independiente. |
| Mantención preventiva excedida en más de 500 km | Lectura de la inspección y objetivo explícito. El [servicio vehicular](mobile/src/services/vehicle.service.ts) lee la meta persistida, pero el envío actual solo la incorpora sistemáticamente al capturar tolerancia. | Reutiliza [F06](mobile/src/services/preventiveMaintenance.service.ts) y [sus controles](mobile/src/services/maintenanceTolerance.ts). Falta conservar el objetivo autorizado en todos los rangos, especialmente desde 501 km. |

**Interpretación.** `evaluateOperationalConditions` devuelve el estado de cada regla, causas críticas, pendientes y comprobación de integridad del checklist. Un incumplimiento crítico confirmado prevalece sobre otras condiciones pendientes, una tolerancia favorable y cualquier aprobación humana. Sin causas confirmadas, una regla desconocida o un checklist incompleto producen información insuficiente. Cumplir las condiciones evaluadas no concede autorización. Los 13 puntos buenos por sí solos no acreditan las diez condiciones.

Entre 1 y 500 km inclusive se contrasta la evidencia original de aceite, refrigerante y estado general. Los controles insuficientes, contradictorios o desfavorables quedan pendientes de decisión empresarial sin agregar otra causa automática. Desde 501 km se identifica el exceso crítico. Alcanzar la meta exacta no supera el límite y sigue requiriendo mantención. El tratamiento definitivo de información insuficiente continúa pendiente. Solo la revisión técnica admite precisión mensual.

**Permisos, integridad y recuperación.** El complemento opcional `OperationalEvidence` describe evidencia del mismo envío identificada por inspección, vehículo y día. No se persiste ni se obtiene de servicios. El motor no acredita por sí solo la procedencia de sus entradas. No consulta la sesión, el reloj, inventarios ni datos actuales para completar el pasado. Excluye registros migrados. No cambia permisos, colas, marcadores ni evidencias F05, F06 y F09. Antes de activar el Check-in se debe obtener la evidencia autorizada bajo las comprobaciones de sesión y unicidad, conservar versión y resultado junto al original y verificar su recuperación sin recalcular con otra ficha, día o programación. Quedan pendientes la presentación, la respuesta del trabajador ante rechazo y la integración operacional. No se implementaron correos.

**Antecedente previo a D01–D03.** Pasaron las [31 pruebas iniciales](mobile/scripts/tests/operationalEvaluation.unit.test.cjs) en America/Santiago, UTC y Asia/Tokyo. Se conservaron los 684 casos anteriores. Total de 715 casos distintos en Santiago y 346 repeticiones en cada una de las otras dos zonas, 1.407 ejecuciones satisfactorias.

### Correcciones conjuntas D01, D02 y D03 · Verificadas

Antes de corregir el motor se añadieron nueve regresiones. Ocho reprodujeron los defectos y una confirmó que la referencia explícita a otro vehículo ya se rechazaba.

- **D01.** Se reutiliza [validStoredIdentity](mobile/src/utils/inspectionVehicleIdentity.ts) de F09. Se distingue una captura verificada, inconsistente o ausente. Una captura incompatible impide el resultado favorable. Si la identidad apunta explícitamente a otro vehículo, no se atribuye la inspección a esa ficha. Una versión o marca temporal inválida no borra una causa independiente con referencias verificables. La ausencia histórica de la captura opcional queda identificada sin consultar el inventario.
- **D02.** [F08](mobile/src/utils/dateFormatting.ts) valida el instante de evaluación y comprueba su día en America/Santiago contra el día civil declarado. Una diferencia o un valor ausente deja pendiente la revisión técnica, sin corregir el registro ni sustituirlo por otra fecha. F05 conserva la precisión diaria y el último día de vigencia mensual.
- **D03.** Se separa el vínculo exacto por inspección y vehículo de la comprobación del día. Permiso, SOAP y extintores requieren su propio día civil explícito. Si contradice un día de F05 verificable, quedan pendientes esas comparaciones. Una F05 incompleta no impide evaluar otros datos verificables. Las constataciones físicas y el objetivo preventivo no dependen del calendario documental.

**Auditoría transversal.** Cada una de las diez causas críticas se combinó con una deficiencia en cada una de las otras nueve reglas, también con entradas reordenadas. Se comprobaron ausencias, contradicciones, valores inválidos, duplicados, aprobación humana, capturas F09 incompatibles y las diez causas simultáneas. Los 90 cruces y las permutaciones internas no se cuentan como pruebas independientes. El motor acumula los hallazgos antes de decidir la prioridad, sin devolver el primer resultado parcial.

**Validación final de la corrección.** Se añadieron 35 casos a los 31 iniciales. En cada zona (America/Santiago, UTC y Asia/Tokyo) pasaron las 66 pruebas de F07 y las 684 anteriores. Total de 750 casos distintos y 2.250 ejecuciones satisfactorias. TypeScript y git diff --check sin errores. ESLint sin errores y con nueve advertencias previas.

**Límites.** El diagnóstico se realiza sobre una inspección proporcionada por el consumidor. No puede acreditar la unicidad de toda la colección persistida ni autenticar el origen de los datos complementarios. Corresponde hacerlo en la integración futura, sin sustituir las evidencias del envío original. El resultado no autoriza la salida y el Check-in continúa sin cambios.

**Validación física pendiente.** Tras integrar, contrastar las diez causas, incidencias simultáneas, último día de vigencia, exceso de 500 y 501 km, datos faltantes, registro desfavorable y aprobación humana posterior. Sin pruebas físicas en este bloque. F07 y M5.7.6.6.7.4 siguen abiertas.

## F06 · Certificados y cierre de mantenciones desde `87c936e` · Aprobación técnica

**Revisión definitiva.** Bloque técnicamente aprobado. La revisión de los trece archivos y la repetición de las 39 pruebas específicas confirmaron la corrección de D01 en la vista previa, apertura y compartición simuladas, la continuidad de sesión, los permisos administrativos y la recuperación del cierre. Pasaron 684 casos distintos y 1.314 ejecuciones. TypeScript y git diff --check sin errores. ESLint sin errores y con nueve advertencias previas. F06 integral y M5.7.6.6.7.4 siguen abiertas. La validación física agrupada en Android queda pendiente.

### D01 · Acceso a documentos persistidos · Corrección verificada

**Reproducción previa.** Las 23 pruebas anteriores pasaron y las tres primeras regresiones nuevas fallaron. El servicio aceptaba una copia sin registrar, otra copia del mismo directorio con referencias sustituidas y una asociación eliminada durante la consulta de disponibilidad del menú de compartir. Se simuló la entrega en Node sin enviar archivos reales.

**Corrección.** El [servicio documental](mobile/src/services/maintenanceDocument.service.ts) vuelve a leer vehículos y mantenciones sin inicializar ni modificar las colecciones. Exige administración activa, referencias únicas, ruta exacta y metadatos compatibles con la copia persistida. La [vista previa](mobile/app/maintenance/document.tsx), el visor PDF de Android y la compartición, incluida la apertura en otras plataformas, usan esa resolución. Se contrasta la intervención original y su documento tras las esperas, antes de invocar el sistema operativo y al regresar. La comprobación de existencia del borrador sigue disponible para el formulario. Una copia sin vínculo se conserva sin habilitar su apertura o compartición.

**Validación automatizada.** Pasaron 39 pruebas de certificados y cierre (23 anteriores y 16 nuevas), incluidas sustitución de la intervención, duplicados, pérdida de vínculo, cambio de sesión, reingreso, carga posterior y recuperación. Regresión final de 684 casos distintos en America/Santiago y 315 repeticiones en cada una de UTC y Asia/Tokyo, 1.314 ejecuciones satisfactorias. TypeScript y git diff --check sin errores. ESLint sin errores y con nueve advertencias preexistentes.

**Límites y Android pendiente.** Las lecturas locales y la entrega al sistema operativo no son atómicas. Una vez entregado el archivo al visor o al menú de compartir no se puede revocar el acceso ya concedido ni retirar copias. Una comprobación posterior fallida descarta la confirmación y no repite el envío. La validación de formato no acredita autenticidad. Verificar en dispositivo la vista previa, el regreso del visor y del menú de compartir, el cambio de sesión y los certificados agregados tras el cierre. No se ejecutaron pruebas físicas.

### Antecedentes del bloque antes de D01

**Auditoría.** El formulario ya ofrecía el selector de documentos y copiaba los archivos al directorio de documentos de Expo. Faltaban la comprobación de contenido y ruta por intervención, la carga posterior y la distinción entre certificado pendiente y archivo perdido. El cierre avanzaba el ciclo antes de persistir la tarea y calculaba el intervalo por diferencia, aunque SEGEA aún debe confirmar su base.

**Documentación del taller.** [Registro](mobile/app/maintenance/create.tsx), [detalle](mobile/app/maintenance/details.tsx) y [consulta](mobile/app/maintenance/document.tsx) reutilizan el selector existente para fotografías JPG/PNG y PDF de hasta 20 MB. El [servicio de documentos](mobile/src/services/maintenanceDocument.service.ts) comprueba tamaño, cabecera, terminación y copia bajo el directorio persistente de vehículo e intervención. Son controles de formato, sin validación integral del archivo ni acreditación de autenticidad del taller. Se conserva el autor de la carga nueva. Solo administración activa consulta y gestiona certificados. El cierre admite certificado pendiente. El detalle permite adjuntarlo después sin repetir la intervención, y distingue un certificado adjunto de uno no disponible. Se conservan las referencias anteriores.

**Cierre y recuperación.** El [coordinador](mobile/src/services/maintenanceWorkflow.service.ts) comprueba sesión, marcador, referencias exactas, responsable, tipo, tarea y ciclo. Guarda el marcador y la intervención, registra el cierre de tarea y solo entonces aplica el cambio vehicular. La preventiva requiere la próxima meta explícita y conserva el intervalo configurado. La correctiva admite aumento de odómetro sin reprogramar ni sincronizar el ciclo preventivo. Se conservan la fecha, el kilometraje y el responsable en el historial. La carga posterior exige una tarea completada vinculada y sin cierre pendiente de esa intervención.

**Límites de persistencia.** Los archivos, AsyncStorage, tareas, historial y vehículos no comparten una transacción. Una copia sin registro o un borrador descartado puede dejar un archivo local sin vínculo. Si falla el vehículo, la tarea puede estar grabada como completada y el ciclo seguir anterior. Administración ve el cierre pendiente en Tareas y puede recuperarlo. Si falla la reevaluación posterior o la retirada del marcador, el ciclo puede estar aplicado. No se anuncia éxito ante el error. El reintento comprueba el vínculo y evita repetir historial. Una escritura iniciada puede concluir tras un cambio de sesión. Si se pierde un archivo indispensable o hay referencias incompatibles se requiere revisión antes de recuperar. No hay respaldo remoto ni garantía tras borrar los datos de la aplicación.

**Pruebas automatizadas.** Pasaron los 23 casos de [cierre y documentos](mobile/scripts/tests/maintenanceClosure.integration.test.cjs) en America/Santiago. Se simularon selector, archivos, compartición y AsyncStorage en Node, incluidas retirada de caché, recarga del historial, errores, reingreso, concurrencia y recuperación. Pasaron los 645 casos anteriores. Total de 668 casos distintos y 1.298 ejecuciones satisfactorias con 315 repeticiones en UTC y 315 en Asia/Tokyo. TypeScript y git diff --check sin errores. ESLint sin errores y con nueve advertencias preexistentes.

**Android pendiente de validación agrupada.** Seleccionar fotos y PDF reales, cancelar, comprobar formatos erróneos, falta de espacio, previsualización, visor y compartición. Cerrar y reabrir Expo Go tras guardar, comprobar acceso por rol y permanencia sin caché. Verificar cierre sin certificado, incorporación posterior, pérdida del archivo, recuperación tras interrupción, cambio de sesión, historial único, próxima meta explícita e independencia de correctivas. Sin pruebas físicas en este bloque. F06 integral y M5.7.6.6.7.4 siguen abiertas. F07 queda fuera de este trabajo.

## F06 · Controles de tolerancia desde `3825f35` · Aprobación técnica

**Revisión definitiva.** Bloque técnicamente aprobado. Se repitieron los 645 casos distintos y las 1.275 ejecuciones descritas abajo, incluidos los 19 casos nuevos en las tres zonas. Se comprobó la compatibilidad con marcadores anteriores y la conservación de D01 a D04, F05 y F09. La revisión del formulario fue estática. F06 integral sigue abierta y la validación física agrupada sigue pendiente. Se mantienen las decisiones empresariales pendientes, incluida la base del siguiente intervalo.

**Captura.** El [checklist vehicular](mobile/app/check-in/checklist/vehicle.tsx) compara la lectura ingresada con la meta explícita mediante el cálculo preventivo. De 1 a 500 km de exceso inclusive solicita el estado general sin selección inicial y reutiliza los niveles de aceite y refrigerante del checklist de 13 puntos. Cambiar de vehículo reinicia el formulario. Al cambiar la lectura o la meta y entrar, permanecer o salir de la ventana, se descartan las verificaciones afectadas y sus observaciones y fotos de borrador. El envío preparado conserva su copia.

**Criterio de presentación y registro.** [El cálculo de controles](mobile/src/services/maintenanceTolerance.ts) conserva las condiciones literales. Una condición Mala o estado general desfavorable da resultado desfavorable. Solo dos niveles buenos y estado general favorable dan resultado favorable. Los demás casos quedan sin verificar, incluidos niveles con observaciones o no aplicables sin otra condición desfavorable. Las omisiones no equivalen a una respuesta explícita. Se pueden registrar resultados desfavorables y sin verificar. Este resumen no determina aptitud, revisión humana ni resultado automático. Fuera de la ventana no se añaden controles. El rechazo operacional sigue pendiente de F07.

**Auditoría.** La preparación directa y la recuperable contrastan vehículo, lectura y meta con la ficha persistida en la misma lectura que F05 y F09. Se rechazan asociaciones ambiguas que afecten al control, cambios de contexto y niveles contradictorios. El servicio calcula la evidencia sin aceptar un resultado de la interfaz. Conserva las respuestas originales, el exceso y la meta al reintentar, recuperar o revisar. El marcador añade la meta solo cuando procede y comprueba la evidencia antes de recuperar. No se reconstruyen inspecciones antiguas. Se mantienen D01 a D04, los permisos y las limitaciones de AsyncStorage. La validación local no acredita autenticidad frente a una reescritura íntegra del almacenamiento ni ofrece transacciones entre colecciones.

**Pruebas automatizadas.** [19 casos nuevos](mobile/scripts/tests/preventiveMaintenanceTolerance.integration.test.cjs) y 142 preventivos anteriores por zona. Una regresión de F09 detectó una propiedad ausente en disco pero presente con valor indefinido en memoria fuera de la ventana. Corregido sin cambiar la prueba. Resultado final de 645 casos distintos en America/Santiago y 315 repeticiones en cada una de UTC y Asia/Tokyo, 1.275 ejecuciones satisfactorias. TypeScript y git diff --check sin errores. ESLint con 10 advertencias previas y sin errores.

**Android pendiente de validación agrupada.** Probar 0, 1, 499, 500 y 501 km de exceso, meta desconocida, campos sin preselección, teclado, desplazamiento, cambios de lectura, meta y vehículo, reinicio de fotos y observaciones de niveles, justificaciones, registro desfavorable o sin verificar y conservación tras reintento, reapertura y revisión. Comprobar que el guardado no comunica autorización de salida. No se ejecutaron pruebas físicas. F06 integral y M5.7.6.6.7.4 siguen abiertas.

## F06 · Consolidación de avisos y tareas preventivas desde `eea4159`

**Consolidación técnicamente aprobada.** La revisión final de D01 a D04 confirmó en las pruebas la unicidad de referencias, la confidencialidad de los resultados, la protección del odómetro y la recuperación sin duplicar tareas ni perder vínculos confirmados. Se repitieron los 626 casos distintos y las 1.218 ejecuciones descritas abajo, incluidas las 31 regresiones de D04. F06 integral y M5.7.6.6.7.4 siguen abiertas. Quedan pendientes la validación física agrupada en Android y las garantías transaccionales que requieren integración con el backend.

### D04 · Vigencia del marcador durante la sincronización

**Reproducción.** Antes del ajuste fallaron 15 de los primeros 16 casos nuevos. La autorización podía quedar obsoleta en la cola y el vínculo no exigía la correspondencia completa con el original. El cambio de sesión durante la escritura ya estaba protegido.

**Corrección.** El [almacenamiento del flujo](mobile/src/services/inspectionWorkflowStorage.service.ts) compara el marcador persistido con la copia esperada, incluido el intento. El servicio de tareas revalida al obtener turno, antes de escribir y antes de confirmar el resultado. Comprueba sesión, responsable, etapa, referencias únicas y correspondencia con la inspección original, incluidos kilometraje, respuestas, fotografías y evidencias F05 y F09. Se mantienen D01 a D03. Las comprobaciones del marcador liberan su cola antes de continuar con otros servicios.

**Auditoría relacionada.** Se protegió también la escritura del odómetro ante la desaparición del marcador durante la lectura vehicular. La recuperación comprueba el vínculo ya confirmado, rechaza tareas manuales o referencias ambiguas y evita repetir la sincronización de una etapa superada. Un cambio posterior de meta conserva el vínculo original. La retirada del marcador exige que siga correspondiendo al mismo intento.

**Pruebas automatizadas.** Se añadieron 31 regresiones en [preventiveMaintenance.integration.test.cjs](mobile/scripts/tests/preventiveMaintenance.integration.test.cjs). Pasaron 142 preventivas por zona. En America/Santiago pasaron 598 casos CJS y 28 de correctivas, incluidos en el total de 626 casos distintos. Se repitieron 296 casos en UTC y 296 en Asia/Tokyo, con 1.218 ejecuciones satisfactorias en total. TypeScript sin errores, ESLint sin errores y con 10 advertencias. Git diff --check sin errores.

**Límites y validación pendiente.** AsyncStorage carece de transacciones entre colecciones. Una sustitución idéntica es indistinguible y puede haber cambios entre la última lectura y la escritura. Si esta ya comenzó, puede persistir aunque se descarte su confirmación. Al recuperar se vuelve a validar y se reutiliza la tarea compatible. El check-in visible sigue separado del coordinador. Queda pendiente validar en Android los reintentos, el reingreso, la conservación de tareas y la recuperación cuando esté integrada. Se mantienen las decisiones empresariales pendientes del bloque y la etapa abierta.

### D03 · Aislamiento de resultados de la sincronización preventiva

**Defecto reproducido.** La respuesta a un check-in propio incluía la tarea completa, incluso con responsable ajeno, observaciones y evidencias. La respuesta y la colección interna compartían referencias. Antes del ajuste fallaron 8 de las primeras 10 pruebas nuevas, incluidas las de aislamiento administrativo individual y por flota.

**Corrección.** El [servicio de tareas](mobile/src/services/task.service.ts) aplica una salida común tras comprobar la continuidad de sesión. El check-in recibe únicamente un estado válido en un objeto independiente e inmutable. El [coordinador](mobile/src/services/inspectionWorkflow.service.ts) obtiene también el identificador para vincular la preventiva al marcador persistido en la etapa `kilometraje_procesado`, previa verificación de sesión, responsable autorizado, inspección y vehículo. Los reintentos posteriores conservan el vínculo. Administración recibe copias independientes con fechas de tipo Date. Se mantiene la respuesta nula cuando no corresponde una tarea abierta. El alcance se limita a los resultados de sincronización preventiva.

**Validación automatizada.** Se agregaron 14 casos permanentes. La prueba de ceros iniciales de D02 verifica ahora el identificador en la tarea persistida y el estado en la respuesta del trabajador. Pasaron 595 casos distintos y 1.125 ejecuciones, con 595 en America/Santiago y 265 en cada una de UTC y Asia/Tokyo. Pasaron las 111 preventivas por zona, incluidas D01 y D02, y las 25 del coordinador en Santiago. TypeScript y git diff --check correctos. ESLint general sin errores y con 10 advertencias anteriores.

**Android pendiente.** Verificar en la validación agrupada que el aviso del check-in no exponga datos de gestión de tareas nuevas, heredadas o asignadas, que no se reabran completadas y que administración conserve su vista. La recuperación se validó en simulación. Siguen pendientes la integración completa del coordinador y las decisiones de transición indicadas abajo. F06 y M5.7.6.6.7.4 permanecen abiertos.

### Correcciones D01 y D02

**D01.** La primera coincidencia de una inspección duplicada podía autorizar al trabajador según el orden almacenado. La consulta preventiva comprueba la unicidad sobre la colección persistida completa antes de evaluar procedencia, trabajador, vehículo y sesión. Rechaza referencias históricas o instantáneas contradictorias y devuelve un error común sin entregar registros ajenos. La recuperación comprueba también la unicidad antes de reutilizar una inspección.

**D02.** Dos fichas con el mismo identificador podían generar objetivos distintos según el orden. Se exige una referencia textual exacta y única en la sincronización administrativa y desde check-in. Los ceros iniciales se conservan. Los alias numéricos o con espacios solo pueden impedir una asociación ambigua. La actualización del odómetro recarga la colección antes de escribir para conservar duplicados aparecidos después de abrir la ficha. Se mantiene el reintento sin escritura de una lectura ya registrada. Las consultas generales conservan su contrato.

**Reproducción y regresión.** Antes de corregir los servicios, 18 de 93 casos preventivos fallaron por aceptar referencias que debían rechazarse. Otra prueba reprodujo después la sobrescritura desde una ficha desactualizada. Se incorporaron 27 casos al bloque previo de 554. Pasaron 581 casos distintos y 1.083 ejecuciones, con 581 en America/Santiago y 251 en cada una de UTC y Asia/Tokyo. Pasaron los 97 preventivos por zona. TypeScript y git diff --check correctos. ESLint general con cero errores y 10 advertencias previas.

**Recuperación y validación pendiente.** Las pruebas con almacenamiento simulado conservaron las tareas y los duplicados y mantuvieron el marcador pendiente. Al restaurar externamente datos únicos en la prueba, el coordinador pudo continuar y generar una sola preventiva. No se implementó conciliación automática. Agregar a la validación agrupada en Android el cambio de sesión, el rechazo sin divulgar datos ajenos y los reintentos tras resolver referencias ambiguas en datos de prueba. No se realizaron pruebas físicas. Siguen vigentes los límites de concurrencia y las tres decisiones de transición descritas abajo.

### Antecedentes del bloque antes de D01 y D02

**Implementación en revisión.** [getPreventiveNotice](mobile/src/services/preventiveMaintenance.service.ts) reutiliza el cálculo de F06.2 para los avisos, el resultado del check-in y las tareas. La ventana de 600 km sustituye al umbral anterior sin alterar los datos del vehículo. Prioridad media entre 600 y 1 km restantes y alta desde la meta. Se distingue el exceso condicionado hasta 500 km del exceso superior. Si la lectura y el objetivo son verificables, una inconsistencia auxiliar mantiene la advertencia de regularización junto a la obligación detectable. Sin una lectura o meta válida no se genera tarea. Se conservan las referencias de calendario separadas.

**Transición.** El [sincronizador](mobile/src/services/task.service.ts) reutiliza la clave de vehículo y objetivo. Las nuevas tareas llevan `criterioPreventivo: "km_600"`. Una automática anterior sin versión permanece identificada como heredada. Para la misma meta se conserva la tarea heredada, asignada o gestionada con su prioridad y descripción. La tarjeta distingue la lectura vigente de los datos registrados. Solo se actualizan preventivas nuevas pendientes sin gestión, con historial. No se reabren completadas ni se eliminan o fusionan registros. Los objetivos distintos conservan sus propias tareas y una nueva meta dentro de la ventana puede generar una distinta. No hay generación masiva al abrir una pantalla.

**Permisos y límites.** La sincronización de flota exige administración. El trabajador sincroniza desde su check-in persistido con identidad y vehículo coincidentes. Se comprueba la continuidad de sesión. La cola local serializa las tareas, sin transacción conjunta con vehículos ni coordinación entre dispositivos. Una escritura ya iniciada puede persistir aunque cambie la sesión. Las claves contradictorias, varias abiertas para la misma meta o un objetivo abierto no verificable requieren revisión administrativa y pueden dejar la sincronización pendiente. Confirmar cómo conciliar duplicados previos, resolver tareas de metas sustituidas y tratar la reutilización de una meta completada. No se presupone autorización para cerrarlas ni reasignarlas.

**Validación automatizada.** Pasaron 554 casos distintos, incluidos 23 adicionales. Se ejecutaron 554 en America/Santiago y 224 en cada una de UTC y Asia/Tokyo, con 70 preventivas por zona y 1.002 ejecuciones satisfactorias. Se adaptaron las expectativas de umbrales anteriores y los datos simulados del coordinador y V17 para mantener las comprobaciones de recuperación y aislamiento a 600 km. Se verificaron límites, cambios de objetivo, persistencia histórica, concurrencia, reintentos, fallos de escritura, permisos y reingreso. TypeScript y git diff --check correctos. ESLint sin errores y con 10 advertencias previas.

**Validación agrupada pendiente en Android.** Contrastar avisos, tareas y check-in a 601, 600, 1 y 0 km restantes y 1, 499, 500 y 501 km de exceso. Verificar etiquetas heredadas, cambios de objetivo, asignación, cierre histórico, reapertura, reintentos, datos inconsistentes, roles, fechas separadas, calibraciones y correctivas. No se realizaron pruebas físicas. F06 y M5.7.6.6.7.4 siguen abiertos.

## F06 · Cobertura de programación preventiva desde `83cebb5`

**Cobertura técnicamente aprobada.** El inventario administrativo muestra la cobertura por ficha y permite filtrar pendientes junto con la búsqueda. El contador corresponde a toda la flota cargada. El detalle y el formulario identifican los campos por regularizar. Se conserva la edición por administrador y la comparación con la programación original antes de guardar.

**Revisión final.** Se repitió la regresión completa. Una simulación adicional en memoria del listado, excluida del conteo, comprobó la búsqueda por patente, marca y modelo junto con el filtro. Al recuperar el foco tras corregir una de cuatro fichas, el contador pasó de tres a dos pendientes. Trabajador, inspector y supervisor quedaron sin filtro ni resumen administrativo.

**Criterio técnico.** El cálculo de F06.2 distingue programación ausente (sin objetivo ni datos del ciclo), incompleta (falta la lectura o solo hay datos parciales sin meta), inconsistente (valores inválidos o contradictorios) y válida (lectura y meta explícitas con datos compatibles). Una programación válida puede estar vencida. El intervalo y la última intervención son opcionales. Se admite guardar sin objetivo y se advierte la regularización pendiente. Una lectura histórica inválida o ausente requiere verificación del odómetro fuera de la edición del plan. No se habilita su sobrescritura.

**Pruebas automatizadas.** Pasaron 531 casos distintos, incluidos 9 nuevos y los 522 anteriores. De las 933 ejecuciones, 531 corresponden a America/Santiago y 201 a cada una de UTC y Asia/Tokyo, con 47 preventivas por zona. Se probó el formulario simulado, la regularización explícita, la restauración, los permisos y la edición desactualizada. TypeScript y git diff --check correctos. ESLint general sin errores y con 10 advertencias anteriores.

**Validación agrupada pendiente en Android.** Comprobar contador, filtro y búsqueda combinados, legibilidad de tarjetas, navegación a edición, alta incompleta, corrección con objetivo verificado, retorno a la lista y reapertura. Revisar los cuatro roles, conflictos entre ediciones y conservación de historial y evidencias. No se realizaron pruebas físicas. La cobertura real depende de los datos de cada vehículo. F06 y M5.7.6.6.7.4 siguen abiertos.

## F06.2 · Control preventivo por kilometraje desde `87b16a6`

**F06.2 técnicamente aprobada.** Se conserva F06.1 como auditoría previa. F06 y M5.7.6.6.7.4 siguen abiertos. La [planificación](docs/06-Roadmap.md) incorpora las [reglas confirmadas](docs/Reglas-Empresariales-SEGEA.md). No se asignan números nuevos a bloques pendientes.

**Auditoría.** El cálculo anterior dependía de un umbral por vehículo, agrupaba todos los excesos y podía informar cero kilómetros excedidos sin una meta válida. El cierre sugería sumar el intervalo al kilometraje actual. Al guardar otra ficha se podía sobrescribir la programación, la fecha o la referencia de una intervención posterior.

**Cálculo.** [getMaintenanceInfo](mobile/src/services/preventiveMaintenance.service.ts) compara la lectura registrada con la próxima mantención explícita. A 601 km sigue vigente, entre 600 y 1 km avisa, al alcanzar la meta requiere mantención, entre 1 y 500 km de exceso exige comprobar aceite, refrigerante y estado general y desde 501 km señala el límite superado. La propiedad `situacion` distingue estos casos y los de lectura ausente, falta de programación, datos inválidos o contradictorios. Si no hay cálculo verificable, ambas distancias quedan en `null`. El resultado no decide aptitud ni acredita que se hayan realizado los controles.

**Persistencia y compatibilidad.** Se usan los campos existentes de `vehicles`, sin migrar la colección. Los 10.000 km son una referencia por vehículo. Se retiró la sugerencia automática del cierre. Las fechas anteriores conservan su valor original y sus avisos separados. Una correctiva puede incrementar el odómetro, sin reprogramar el ciclo preventivo. El formulario comunica por separado los cambios de fecha y de plan a `updateVehicle` junto con la ficha original. Sin indicación explícita se mantiene el ciclo vigente. La cola compara la base antes de guardar y protege la última lectura, referencias e historial. Esta protección opera en el proceso local y no aporta transacciones entre colecciones o dispositivos.

**Avisos.** La ficha, la vista previa y el mensaje posterior al check-in utilizan el cálculo centralizado. Los avisos por kilometraje conservan su alcance administrativo y distinguen un aviso anterior más anticipado de la ventana actual de 600 km. Un umbral anterior menor o ausente no retrasa la advertencia. El sincronizador de tareas existente mantiene su criterio anterior separado. No se añade generación automática ni se retiran los avisos por fecha. Se permite conservar una ficha incompleta con programación pendiente.

**Validación automatizada.** Pasaron los [23 casos nuevos](mobile/scripts/tests/preventiveMaintenance.integration.test.cjs) y 484 anteriores. Son 507 casos distintos y 815 ejecuciones satisfactorias, incluidos 154 temporales por zona en America/Santiago, UTC y Asia/Tokyo. Se usó almacenamiento simulado para concurrencia, restauración, edición desactualizada, permisos, errores de escritura, historial y separación de correctivas. TypeScript y ESLint de los ocho archivos móviles sin incidencias. ESLint general sin errores y con 10 advertencias anteriores. Diff comprobado sin errores.

### F06.2 · Correcciones posteriores a la revisión

Los 507 casos anteriores no detectaron dos defectos. Antes de corregirlos fallaron seis pruebas nuevas. Dos reprodujeron la omisión de tareas por intervalo inválido o kilometraje anterior incoherente, tres clasificaron una fecha de hoy como crítica con distintos kilometrajes y una confirmó el guardado de una fecha sin selección.

El sincronizador conserva los criterios de 87b16a6 independientemente de las advertencias del cálculo estricto. Una comparación adicional de estado y mensaje coincidió en 3.744 combinaciones, excluidas del conteo de pruebas. Las referencias de calendario se muestran separadas de las obligaciones por kilometraje y de los contadores de vencimiento. No determinan aptitud. La fecha es opcional y requiere selección explícita al crear el vehículo. Se preservan los valores históricos.

**Regresión tras las correcciones.** Pasaron 522 casos distintos, incluidos 15 adicionales. Se completaron 906 ejecuciones satisfactorias con 522 en America/Santiago y 192 en cada una de UTC y Asia/Tokyo, incluidos los 38 de F06.2 y 89 de F05 por zona. TypeScript, ESLint de los 11 archivos móviles y git diff --check sin errores ni advertencias de código. ESLint general con 10 advertencias anteriores y cero errores.

**Validación agrupada pendiente en Android.** El formulario y el almacenamiento se probaron con simulaciones. Verificar omisión, cancelación y selección de fecha, reapertura, referencias históricas junto a avisos por kilometraje, contadores y sincronización repetida sin duplicados. La revisión definitiva confirmó los 522 casos y las 906 ejecuciones. F06.2 queda técnicamente aprobada y M5.7.6.6.7.4 sigue abierta.

**Próximos bloques pendientes**

1. Validar la identificación de pendientes y completar la programación real únicamente con datos autorizados. Confirmar la base del intervalo antes de proponer cálculos futuros.
2. Validar en dispositivo la transición a 600 km y confirmar el tratamiento administrativo de tareas anteriores y referencias ambiguas.
3. Verificaciones de tolerancia y evidencia técnicamente aprobadas, pendientes de validación física agrupada. Integrar con F07 el rechazo por exceso superior a 500 km cuando corresponda.
4. Certificados de taller, cierre y recuperación del historial técnicamente aprobados. Pendientes la validación física agrupada y la coordinación del correo con la arquitectura de notificaciones.

**Validación agrupada pendiente en Android.** Crear y editar con y sin objetivo, reiniciar, comprobar avisos anteriores y actuales, recorrer 601, 600, 1 y 0 km restantes y 1, 499, 500 y 501 km de exceso desde check-in. Contrastar la ficha y los avisos según el rol. Verificar que una edición anterior no revierta una intervención y que una correctiva no cambie el programa. No se realizaron pruebas físicas.

## F05 · Ampliación documental mensual desde `195cb07`

**Adaptación mensual técnicamente aprobada.** Sigue pendiente la [validación física agrupada en Android](docs/Validacion-F05.md). La validación del 25/12/2026 conserva su alcance diario original. F05 integral permanece abierto hasta implementar el rechazo operacional correspondiente y resolver las notificaciones por correo. M5.7.6.6.7.4 sigue abierta.

**Revisión final.** Se repitieron las 792 ejecuciones con éxito. Una comprobación adicional en memoria, fuera del conteo de la suite, contrastó los 4.800 meses del ciclo 2000–2399 con el calendario UTC de JavaScript. En todos coincidieron el último día válido, el estado «Vence hoy» y el primer día vencido.

El selector anterior exigía un día. El formulario ahora acepta mes y año opcionales, valida ambos y anticipa el último día de vigencia. Una edición en blanco conserva el valor anterior. El [contrato de persistencia](docs/03-BaseDeDatos.md) distingue la precisión mensual explícita del día civil anterior. Se conserva la evidencia original de cada inspección, incluidos los reintentos. La ficha, la selección de check-in y el checklist comparten el estado documental. El cálculo usa días civiles locales.

Los avisos mantienen provisionalmente **30 días** como aproximación al mes solicitado por SEGEA. Se muestran los días restantes y la indicación de informar a jefatura. Sin plazos ficticios ante información insuficiente. Quedan pendientes el rechazo operacional en F07 y los correos mediante la futura arquitectura de notificaciones. Sin cambios en F06 ni en otros hallazgos.

**Comprobaciones.** 19 casos nuevos y 465 anteriores aprobados. 484 casos distintos y 792 ejecuciones satisfactorias, con 154 casos temporales por zona en America/Santiago, UTC y Asia/Tokyo. Se probó el formulario TSX con componentes simulados y la persistencia con AsyncStorage simulado. TypeScript y ESLint de los nueve archivos móviles sin incidencias. ESLint general sin errores y con 10 advertencias anteriores. Diff sin errores. Sin pruebas físicas en este bloque.

## F13 · Identidad del responsable de la revisión humana desde `d633333`

**F13 técnicamente aprobada.** Validación física agrupada en Android pendiente. M5.7.6.6.7.4 sigue abierta.

**Revisión final.** Se repitió la suite completa. En una comprobación adicional en memoria, fuera del conteo de la suite, se denegaron ambas decisiones al trabajador y al supervisor. Al cambiar de inspector a administrador durante una escritura, se detectó la pérdida de sesión y se rechazó la segunda decisión concurrente. En el mismo proceso se persistió una sola revisión con la identidad original. El descarte de confirmaciones obsoletas se revisó en el código de la pantalla.

**Auditoría.** El servicio ya conservaba el ID, el nombre y el instante de la decisión. El detalle duplicaba la firma y llamaba «inspector» también al administrador. El registro carecía del rol al decidir. Comparar solo ID y rol permitía continuar tras cerrar y reabrir la misma cuenta.

**Cambios.** El servicio obtiene la identidad de la sesión autorizada, comprueba su continuidad antes y después de la lectura y guarda el rol opcional `inspectorRol` junto al nombre, ID e instante. Conserva el campo anterior `inspector` si tenía contenido. El detalle comprueba la sesión desde la carga hasta la respuesta y distingue trabajador, evaluación automática y decisión humana. Tarjetas, detalle, historial y PDF usan la presentación de F11. Solo se muestra el rol documentado con una revisión acreditada. No se completan datos desde la cuenta activa ni se migran registros. Sin cambios de permisos, evaluación, autorización operacional, fechas F08/F12 ni evidencias F05/F09.

**Límites.** AsyncStorage no acredita autenticidad frente a manipulación directa. Una escritura ya iniciada puede terminar tras cambiar de sesión y conserva al responsable original. La pantalla descarta la confirmación si pierde la sesión. La identidad histórica usa los valores guardados, sin consultar un directorio. No se implementó edición de cuentas.

**Automatización.** [13 pruebas de F13](mobile/scripts/tests/inspectionReviewer.integration.test.cjs) y 452 anteriores aprobadas. 465 casos distintos y 735 ejecuciones, incluidos 135 temporales por zona en America/Santiago, UTC y Asia/Tokyo. Se usaron almacenamiento simulado y HTML del PDF. TypeScript y ESLint de los seis archivos móviles sin errores ni advertencias. ESLint general con 10 advertencias previas y sin errores. Diff sin errores.

**Matriz física agrupada · Android pendiente.** Aprobar y rechazar con inspector y administrador. Verificar el bloqueo para trabajador y supervisor, cambio de cuenta y reingreso con la misma cuenta durante la revisión. Reabrir la aplicación y comparar nombre, rol, fecha y hora en listado, detalle, historial y PDF autorizado. Revisar registros anteriores sin rol, históricos, incompletos y pendientes, nombres largos, caracteres especiales, saltos de línea y paginación. Comprobar que trabajador, evaluación automática y decisión humana se distinguen. Sin pruebas físicas en este bloque.

## F12 · Fecha y hora de revisión humana desde `381a50f`

**F12 técnicamente aprobada.** Validación física agrupada en Android pendiente. M5.7.6.6.7.4 sigue abierta. F13 sin iniciar.

**Diagnóstico.** El servicio de inspecciones guarda la realización en `fecha` y establece `fechaRevision` en UTC al aprobar o rechazar. El detalle descartaba la hora y dependía de la zona del dispositivo. El listado, el historial vehicular y el PDF omitían la fecha de revisión. La migración desde `vehicleInspections` conserva la fecha original sin acreditar un instante de revisión.

**Presentación.** [formatReviewDate](mobile/src/utils/inspectionReviewDate.ts) utiliza F08 para decisiones finales. Se distinguen realización y revisión en las tarjetas, el detalle, el historial y la celda de fecha del PDF. Los instantes se muestran en America/Santiago con 24 horas. Una fecha civil conserva solo el día. Se omite la fecha de revisión en pendientes y se distingue entre «Sin registrar», «Fecha inválida» y «Fecha sin confirmar». El PDF mantiene el literal histórico y explica la ausencia de fecha de revisión en la nota histórica. La fecha por sí sola no identifica al revisor. Sin cambios de captura, almacenamiento, permisos, evaluación, autorización ni evidencias.

**Automatización.** [15 pruebas nuevas](mobile/scripts/tests/inspectionReviewDates.integration.test.cjs) y 437 anteriores aprobadas. 452 casos distintos y 722 ejecuciones satisfactorias, incluidos 135 casos temporales por zona en America/Santiago, UTC y Asia/Tokyo. Aprobación y rechazo con reloj controlado y almacenamiento simulado, recarga al día siguiente y comparación con el HTML del PDF. TypeScript y ESLint de los ocho archivos móviles sin errores ni advertencias. ESLint general con 10 advertencias previas y sin errores. Diff comprobado sin errores.

**Matriz física agrupada · Android pendiente.** Aprobar y rechazar en instantes distintos de la realización, reabrir la aplicación y comparar listado, detalle, historial y PDF generado bajo los roles autorizados. Verificar medianoche, cambio de zona del dispositivo, fechas civiles, pendientes con resultado automático, registros anteriores sin hora, migrados, inválidos y ambiguos. Revisar saltos de línea, recortes y paginación del PDF. Sin pruebas físicas en este bloque.

## F11 · Nombres de inspectores en registros históricos desde `244053d`

**F11 técnicamente aprobada.** Validación física agrupada en Android pendiente. [F11](docs/06-Roadmap.md#hallazgos-abiertos-de-android) distingue un nombre anterior de una identidad respaldada por el registro. F12 y F13 no iniciadas. M5.7.6.6.7.4 sigue abierta.

**Origen del hallazgo.** En [Inspection](mobile/src/types/Inspection.ts), `inspector` es un campo de compatibilidad. El [servicio de inspecciones](mobile/src/services/inspection.service.ts) prepara el checklist con el autor en `trabajador*` y sin revisor. Al aprobar o rechazar registra el ID, nombre e instante de la revisión y copia el nombre a `inspector`. Las [semillas anteriores](mobile/src/data/inspections.ts) contienen nombres sin esos metadatos. La migración desde `vehicleInspections` hacia `inspections` conserva el texto y estado originales y marca el origen histórico. La lista usaba el nombre anterior como inspector o indicaba revisión pendiente si faltaba. El historial y el detalle empleaban criterios distintos. Una migrada no admite revisión aunque su estado original diga «Pendiente».

**Criterio aplicado.** [inspectionInspector.ts](mobile/src/utils/inspectionInspector.ts) utiliza el registro ya autorizado y el detector histórico existente. En migradas y en el detalle de la colección original se presenta el nombre con rol no confirmado o «Inspector no registrado». En actuales y anteriores se distingue una revisión pendiente de una decisión sin trazabilidad. Solo se presenta como nombre de revisión el campo específico con decisión compatible, ID e instante válido. Se reutilizó el analizador de [dateFormatting.ts](mobile/src/utils/dateFormatting.ts) sin cambiar formatos. En pantalla se distingue el antecedente no acreditado y en el PDF se conserva el resumen, con aclaración en el encabezado para filas históricas y escape HTML en la plantilla. No se resuelven nombres desde la cuenta que consulta, el trabajador ni el inventario.

**Equipos.** El [formulario](mobile/app/equipment/inspection/create.tsx) escribía un nombre fijo en `equipmentInspections`. Las altas nuevas dejan el campo vacío. La ficha y el detalle indican el carácter no confirmado de los nombres guardados. No es posible distinguir por el texto qué registros previos procedían del valor fijo. No se eliminaron ni corrigieron retrospectivamente. Se actualizaron las referencias al inspector fijo en requisitos, base de datos y roadmap.

**Límites.** Los metadatos locales permiten presentar lo registrado, sin certificar identidad externa. No se modificaron servicios, modelos, migración, controles de sesión, permisos, respuestas, evidencia F05 o F09, evaluación automática, autorización operacional ni acciones de revisión humana.

**Validación automatizada.** [11 casos nuevos](mobile/scripts/tests/inspectionInspector.integration.test.cjs) y 426 previos aprobados. Total de 437 casos diferentes y 677 ejecuciones, incluidos 120 temporales por zona en America/Santiago, UTC y Asia/Tokyo. Se probó la migración y la revisión con almacenamiento simulado, la salida HTML y el guardado de equipos mediante TSX con dependencias simuladas. TypeScript sin emisión, ESLint de los 12 archivos móviles y comprobación del diff sin errores. ESLint general con 10 advertencias anteriores y sin errores.

**Matriz física agrupada en Android.** Todos los escenarios están pendientes. Usar cuentas y datos de prueba, conservar capturas anonimizadas por rol y reutilizar los PDF de la [matriz F09](docs/Validacion-F09.md). No se realizaron pruebas físicas.

| Caso | Comprobación pendiente |
|---|---|
| Trabajador y supervisor | Comparar lista, historial vehicular y detalle de una inspección pendiente. Verificar autor separado y ausencia de migradas en pantalla y PDF. |
| Inspector y administrador | Consultar una migrada con nombre y otra sin él, incluso con estado original pendiente. Comparar detalle original si está disponible, lista, historial y PDF. Revisar el aviso de rol no confirmado, la legibilidad del encabezado y la ausencia de acciones de revisión. |
| Registros anteriores | Usar datos de prueba sin trazabilidad, aprobados, rechazados y pendientes. Verificar que los nombres previos no se atribuyan a un revisor autenticado y comprobar textos largos y acentuados. |
| Cambio de sesión | Tras una aprobación y un rechazo de prueba, reabrir con otro usuario autorizado. Contrastar nombres almacenados, autor, estado y evidencias originales. |
| Equipos | Crear una inspección y reabrir la ficha y el detalle. Comprobar ausencia de nombre prefijado y conservación de los nombres anteriores con rol no confirmado. |

## F10 · Áreas seguras en Android desde `1a516bd`

**F10 técnicamente aprobada.** M5.7.6.6.7.4 sigue abierta y queda pendiente la validación física agrupada en Android. El [alcance original](docs/06-Roadmap.md#hallazgos-abiertos-de-android) es mantener visibles y accesibles los textos y controles próximos a las barras del sistema. No se dispone de una reproducción física por pantalla en esta sesión.

**Diagnóstico.** [Android](mobile/app.json) utiliza dibujo hasta los bordes en orientación vertical. El [Stack](mobile/app/_layout.tsx) y las [pestañas](mobile/app/%28tabs%29/_layout.tsx) ocultan los encabezados nativos. Inicio y otras rutas confiaban en espacios fijos. En Avisos y Perfil el margen superior se desplazaba con el contenido. La barra nativa de pestañas está oculta. [BottomNavigation](mobile/src/components/layout/BottomNavigation.tsx) ya ocupa una fila debajo del Stack y aplica el margen inferior del sistema. Reservar su altura otra vez dentro de las listas dejaba espacio sobrante.

**Corrección localizada.** [ScreenScrollView](mobile/src/components/layout/ScreenScrollView.tsx) protege únicamente el borde superior en Android mediante la dependencia existente. Mantiene ese borde fuera del desplazamiento. Se aplicó en Inicio, Avisos, Perfil, Reportes, selección y búsqueda de Check-in, ficha de vehículo, historial, equipos, miembros y [ScreenContainer](mobile/src/components/layout/ScreenContainer.tsx) para tareas y mantenciones. Configuración, perfil independiente, edición y contraseña pasaron de vistas fijas a contenido desplazable para alcanzar los últimos controles con poco espacio. El desplazamiento de esas cuatro vistas también queda disponible en otras plataformas.

Las listas de equipos y miembros y el formulario de equipos protegen el encabezado fuera del desplazamiento. Se redujeron reservas inferiores redundantes en Android sin quitar el espacio para botones flotantes. Se conservaron la navegación, los encabezados, el acceso público y las rutas ya protegidas, incluido el checklist vehicular. No se añadieron márgenes al layout raíz ni se cambiaron permisos, servicios o reglas.

**Pruebas automatizadas.** Los [cinco casos de F10](mobile/scripts/tests/screenSafeArea.unit.test.cjs) verifican propiedades del TSX con componentes nativos simulados, sin medir geometría física. Pasaron los 421 casos previos y los cinco nuevos, 426 casos distintos y 666 ejecuciones con 120 temporales por zona en America/Santiago, UTC y Asia/Tokyo. TypeScript sin emisión y `git diff --check` sin errores. ESLint sobre 24 archivos móviles sin errores y con una advertencia anterior por `reloadKey` en Reportes. ESLint general sin errores y con 10 advertencias. Al ajustar importaciones se retiraron dos símbolos sin uso.

**Matriz física agrupada pendiente.** En Android vertical repetir con gestos y tres botones, pantalla pequeña, recorte de cámara si está disponible, fuente normal y ampliada. Registrar dispositivo, versión, rol y capturas anonimizadas al inicio y al final del desplazamiento. No se realizaron pruebas en dispositivo.

| Recorrido | Comprobación pendiente |
|---|---|
| Acceso, Inicio, Avisos, Tareas y Perfil | Entrar, alternar pestañas y volver. Verificar logo, títulos y contenido al desplazar, sin invadir la barra de estado. Probar los cuatro accesos inferiores sin huecos dobles. |
| Trabajador en Check-in y vehículos | Abrir búsqueda manual, usar y ocultar el teclado, seleccionar vehículo y revisar ficha e inspecciones. Comprobar acceso a iniciar, volver y enviar sin alterar el flujo. |
| Reportes y revisión de inspecciones por rol | Reutilizar la [matriz F09](docs/Validacion-F09.md). Revisar primera y última fila, listas vacías o largas, exportación y acciones de revisión autorizadas. |
| Equipos, miembros, tareas y mantenciones | Con perfiles autorizados, comprobar que los botones flotantes permitan descubrir la última tarjeta y que los formularios, documentos y acciones finales sean accesibles con teclado abierto y cerrado. |
| Configuración, perfil, edición y contraseña | Revisar controles finales y foco con teclado y TalkBack. Comprobar el retorno sin saltos ni recortes. |

**Revisión final.** Se repitió la regresión con los resultados anteriores. Los reemplazos conservan las propiedades y eventos existentes. No se encontraron referencias de desplazamiento que requirieran adaptación ni anidamientos nuevos de listas. Las listas de equipos y miembros reservan 95 unidades en Android para el botón de 65 y su separación de 30. La revisión de teclado, iOS y web se limitó al código y las propiedades simuladas. Falta comprobar la interacción real, especialmente en las cuatro vistas antes fijas.

F09.7 conserva su aprobación técnica. F09 integral y el cierre físico de F10 quedan pendientes. F11 sin iniciar. Sin implementación de nuevas reglas F05–F07 ni avance automático del checklist.

## Incorporación documental de SEGEA desde `3073a0a`

**Estado vigente.** Las [reglas empresariales consolidadas](docs/Reglas-Empresariales-SEGEA.md) actualizan los pendientes de confirmación de las entradas históricas. Se recibieron respuestas y antecedentes de cinco formularios revisados en ChatGPT. Este bloque utilizó el resumen proporcionado, sin acceso directo a las planillas ni incorporación de originales al repositorio.

F05 conserva la validación documental previa. Quedan por integrar vencimientos mensuales, avisos, correo y rechazo. F06.1 sigue auditada y F06.2 cuenta con criterios de kilometraje confirmados, salvo la base del próximo intervalo. F07 registra diez causas de rechazo. Los requisitos, la arquitectura y el roadmap distinguen estas decisiones de las propuestas y del código actual. Los 13 puntos y las reglas provisionales continúan intactos.

**Experiencia de usuario.** Constanza aprobó el [desplazamiento automático del checklist](docs/01-Requisitos.md#desplazamiento-automático-del-checklist), la corrección manual, la barra de progreso y la respuesta háptica cuando esté disponible. La implementación queda pendiente junto con la ampliación del checklist. El [plan de validación Android](docs/06-Roadmap.md#ampliación-del-checklist) incluye campos obligatorios, teclado, accesibilidad y envío explícito.

**Comprobaciones.** Se conservan los resultados anteriores de TypeScript sin emisión y 421 casos automatizados aprobados en America/Santiago sobre la implementación existente. No validan las nuevas reglas ni el desplazamiento propuesto. La revisión final cubrió los enlaces y el diff documental. Sin pruebas físicas. F09.7 técnicamente aprobada, F09 integral y M5.7.6.6.7.4 abiertos hasta la validación física agrupada. F10 sin iniciar.

## F09 · Identificación vehicular en Reportes y PDF

**F09.1 auditada y aprobada.** Base `0cb20852ee6c2c4220551ed3674bd85c03d1e161`. La pantalla muestra el identificador interno. El PDF general consulta la ficha actual, incluso para inspecciones migradas. La inspección no acredita patente, marca ni modelo originales. Se aprobó la estrategia híbrida para distinguir evidencia capturada y ficha actual autorizada sin reconstruir el pasado.

| Subetapa aprobada | Estado y dependencia |
| --- | --- |
| F09.2 · Contrato y presentación | Técnicamente aprobada. Validación física agrupada pendiente tras la integración. |
| F09.3 · Proyección y aislamiento | Técnicamente aprobada. Validación física agrupada pendiente tras integrar. |
| F09.4 · Captura inmutable | Técnicamente aprobada. Validación física agrupada pendiente. |
| F09.5 · Reportes | Técnicamente aprobada para inspecciones pendientes. Validación física agrupada pendiente. |
| F09.6 · PDF | Técnicamente aprobada. Validación física agrupada pendiente. |
| F09.7 · Regresión y Android | Técnicamente aprobada. F09 integral permanece abierto hasta la validación física agrupada. |

**Contrato de F09.2.** [ReportVehicleIdentity](mobile/src/types/ReportVehicleIdentity.ts) conserva el identificador original de la inspección autorizada. Solo `resolved` admite una identidad con identificador coincidente, una fuente y al menos un campo entre patente, marca y modelo. [formatReportVehicleIdentity](mobile/src/utils/reportVehicleIdentity.ts) produce texto plano. Distingue `inspection_snapshot` de `current_vehicle`, siempre rotulada «Ficha actual». Conserva la referencia sin convertirla a número. Las referencias ausentes, no textuales o con espacios exteriores se omiten. Una identidad resuelta incompatible, vacía o mal formada se indica como inconsistente.

Los estados `unidentified`, `unavailable`, `historical_incomplete`, `inconsistent` y `restricted` excluyen la identidad. En restricción solo se utiliza la referencia autorizada, incluso ante campos adicionales. La utilidad no acredita procedencia, permisos ni unicidad en el inventario. El futuro servicio deberá verificar estos aspectos antes de entregar una fila. No se han conectado la pantalla ni la exportación. No cambian servicios, permisos, almacenamiento, pruebas de privacidad, F05 ni F08.

**Pruebas automatizadas en Node.** Pasaron los [27 casos de F09.2](mobile/scripts/tests/reportVehicleIdentity.unit.test.cjs) y los 280 casos anteriores. La matriz incluye 120 casos temporales por zona (`America/Santiago`, `UTC`, `Asia/Tokyo`) y 160 regresiones adicionales. Total de 307 casos diferentes y 547 ejecuciones aprobadas por ronda completa. TypeScript y ESLint de los tres archivos nuevos sin incidencias. ESLint general con 0 errores y 12 advertencias preexistentes. `git diff --check` y revisión de espacios de los archivos nuevos sin errores.

**Matriz física pendiente en Android.** Tras integrar, comparar pantalla y PDF por los cuatro roles, alternar trabajadores y sesiones, comprobar ausencia de vehículos ajenos, etiquetas completas, parciales y largas, ceros iniciales, referencias ausentes o inconsistentes e históricos sin evidencia. Distinguir ficha actual de instantánea después de editar el vehículo y reabrir la aplicación. Revisar legibilidad, fechas F08 y paginación. Ningún escenario físico de F09 se ejecutó en este bloque.

F09 y M5.7.6.6.7.4 siguen abiertos. F08.5 queda pendiente de validación agrupada. F05 documental está concluido y validado. F05 integral, F06.2 y F07 continúan pendientes de confirmación empresarial.

### F09.3 · Proyección autorizada desde `ec5362e`

**Decisiones aprobadas.** La [matriz de requisitos](docs/01-Requisitos.md) permite consultar y exportar patente, marca y modelo en inspecciones autorizadas. El trabajador ve las actuales propias, el supervisor todas las actuales y el inspector y administrador también las migradas. Solo el administrador recibe inventario general. Se autoriza conservar una instantánea inmutable en cada inspección nueva desde F09.4, sin añadir bloqueos por información descriptiva incompleta. Se admite la ficha actual de registros anteriores con asociación única verificable y procedencia explícita. Las migradas sin evidencia no se reconstruyen.

**Implementación y límites.** [report.service.ts](mobile/src/services/report.service.ts) añade `vehicleIdentities[inspection.id]` con el contrato de F09.2. Las filas resueltas usan `current_vehicle`. Las referencias ausentes, sin coincidencia, históricas sin evidencia e inconsistentes producen los estados de respaldo correspondientes. Las inspecciones restringidas quedan fuera, sin revelar referencias. El servicio comprueba continuidad incluso al volver a entrar con la misma cuenta. La [arquitectura](docs/02-Arquitectura.md) documenta la lectura privada de la colección local completa, sin exponerla a roles restringidos ni ofrecer garantías equivalentes a un backend autenticado.

**Regresión automatizada.** [R10](mobile/scripts/tests/reportPermissions.integration.test.cjs) antes prohibía cualquier lectura de la clave compartida. Ahora exige rechazar el fallo de lectura contextual y conserva las comprobaciones de inventario y HTML. Los [23 casos nuevos](mobile/scripts/tests/reportVehicleProjection.integration.test.cjs) incluyen centinelas, prohibición de getters generales, segundo trabajador simulado, sesiones solapadas, duplicados, fallos, históricos y proyecciones inmutables. Pasaron los 307 casos anteriores y los 23 nuevos. Total de 330 casos distintos y 570 ejecuciones en la ronda completa, con 120 temporales por zona en America/Santiago, UTC y Asia/Tokyo. TypeScript y `git diff --check` sin errores. ESLint sin errores, con una advertencia previa sobre `getReportTitle` en la suite de permisos entre las 12 generales.

**Revisión final aprobada.** Tres pruebas adicionales verificaron que `__proto__`, `proto`, `constructor`, `prototype`, `toString` y `hasOwnProperty` funcionan como claves propias del diccionario sin prototipo, quedan ausentes si son ajenas y se rechazan al duplicarse. La ronda final aprobó 26 casos de F09.3 y 307 anteriores, con 333 casos distintos y 573 ejecuciones satisfactorias al repetir los 120 temporales en las tres zonas. TypeScript y `git diff --check` sin errores. ESLint general con 0 errores y 12 advertencias preexistentes.

**Límites y pendientes.** AsyncStorage no proporciona seguridad equivalente a un backend autenticado ni transacciones conjuntas entre colecciones. Cuando se necesita la lectura vehicular, un fallo de almacenamiento impide completar el reporte. F09.4 está autorizada y pendiente de implementación. Deberá conservar la captura original durante reintentos y recuperación. F09.5 integrará la proyección en pantalla. F09.6 deberá corregir el PDF general, que aún puede mostrar la ficha actual en inspecciones migradas sin evidencia histórica. En Android quedan pendientes los escenarios agrupados anteriores, incluido alternar sesiones durante una carga y contrastar vehículos compartidos y exclusivos por rol. No se realizaron pruebas físicas. F09 y M5.7.6.6.7.4 siguen abiertos.

### F09.4 · Identidad vehicular persistente desde `e5884a7`

**Contrato y rutas.** [Requisitos](docs/01-Requisitos.md), [arquitectura](docs/02-Arquitectura.md) y [base de datos](docs/03-BaseDeDatos.md) actualizados. En `mobile/src/types/Inspection.ts` se añadió `identidadVehicular` opcional, versión 1, ID original, instante UTC y descriptores válidos disponibles. En `mobile/src/services/`, `inspection.service.ts` descarta la evidencia del consumidor, prepara una sola copia privada y protege la identidad en las comparaciones de originales. `vehicle.service.ts` captura desde la ficha recargada en la misma cola y con el mismo instante de F05. Una identidad parcial no se completa con otra fuente. Sin asociación acreditable o sin descriptores se mantiene solo la referencia con versión e instante si las reglas existentes permiten guardar.

**Persistencia.** El checklist visible guarda directamente la preparación. `addInspection()` comparte esa ruta. `inspectionWorkflow.service.ts` y `inspectionWorkflowStorage.service.ts` conservan la ruta recuperable separada. Solo la preparación inicial controlada crea el marcador. Las actualizaciones exigen el original existente. Se verifica continuidad de sesión y se conserva el diagnóstico de interrupción sobre la última etapa confirmada. Las operaciones previas sin identidad se recuperan sin inventarla. Antes de la primera escritura, la preparación vive únicamente en memoria. El cierre del proceso puede perderla. No se integró el coordinador en la interfaz.

**Reportes.** `mobile/src/utils/inspectionVehicleIdentity.ts` valida la evidencia. `report.service.ts` prioriza `inspection_snapshot` y entrega solo la proyección autorizada. Una captura vacía o incompatible no se sustituye por la ficha actual. Sin captura, las inspecciones anteriores actuales admiten ficha verificable y las migradas conservan el respaldo histórico. No hay migración nueva, transacción conjunta, reloj certificado ni garantía de autenticidad ante manipulación directa del almacenamiento.

**Pruebas en Node.** [28 casos nuevos](mobile/scripts/tests/inspectionVehicleIdentity.integration.test.cjs) de captura, revisiones, permisos, reportes, fallos de escritura y recuperación, incluido reinicio simulado de módulos. En `mobile/scripts/tests/inspectionWorkflow.integration.test.cjs` y `technicalInspectionEvidence.integration.test.cjs` se sembraron directamente en el almacenamiento simulado los marcadores ajeno y antiguo porque el escritor de avances ya no crea operaciones. Se conservaron las verificaciones originales. Pasaron 333 casos anteriores y 28 nuevos, 361 distintos y 601 ejecuciones en la ronda final con 120 temporales por zona (America/Santiago, UTC y Asia/Tokyo). TypeScript y `git diff --check` sin errores. ESLint sin errores, seis advertencias anteriores en la suite del coordinador entre las doce generales.

**Android pendiente.** Validar en dispositivo registro directo, edición posterior de los tres campos, reapertura, conservación de F05, aprobación y rechazo, información parcial y antiguos sin captura. Tras F09.5 y F09.6 contrastar dos identidades del mismo vehículo, roles y PDF. La recuperación del coordinador se probó en Node y queda pendiente en dispositivo cuando exista acceso desde la interfaz. No hubo pruebas físicas. F09 y M5.7.6.6.7.4 permanecen abiertos. F05 integral, F06.2 y F07 siguen pendientes de confirmación empresarial.

**Revisión final de F09.4.** El escritor verifica sesión, propietario o administrador, estado previo y transición. Los avances, diagnósticos y retiros se serializan en el proceso. Tras confirmar una escritura, D5 permite anotar una sola vez un mensaje fijo en `ultimoError` si el marcador sigue siendo exactamente el confirmado. No acepta mensajes externos, no avanza etapas ni altera la inspección. Si cambia o desaparece el marcador, descarta la anotación. No hay garantía transaccional frente a escrituras externas a los servicios. Una captura mínima sigue sin distinguir ausencia descriptiva de asociación ambigua.

**Ronda final en Node.** Las ocho pruebas defensivas adicionales cubren D5, marcadores obsoletos o ausentes, sesión ajena, inyección de errores y protección de la primera escritura. Pasaron 36 casos de F09.4 y 333 anteriores, 369 distintos y 609 ejecuciones satisfactorias al repetir 120 temporales en America/Santiago, UTC y Asia/Tokyo. TypeScript y `git diff --check` sin errores. ESLint sin errores y con seis advertencias preexistentes entre las doce generales.

**Pendiente arquitectónico de Check-in.** La interfaz aún guarda directamente y omite el coordinador. El [trabajo técnico pendiente](docs/06-Roadmap.md#trabajo-técnico-pendiente) conserva la integración efectiva, recuperación durable desde el marcador persistido, sincronización preventiva y correctiva, gestión de interrupciones y reintentos desde la interfaz y validación física del recorrido completo. F09.5 y F09.6 no se iniciaron. F05 integral, F06.2 y F07 esperan confirmación empresarial.

### F09.5 · Identidad visible en Reportes desde `63fbcaa`

**Integración.** La [pantalla](mobile/app/reports/index.tsx) entrega a [formatReportDates](mobile/src/utils/reportPresentation.ts) la fecha de generación, las inspecciones actuales pendientes ya filtradas y `validSnapshot.vehicleIdentities`. Solo «Inspecciones pendientes» tenía una referencia vehicular genérica. [ReportSection](mobile/src/components/reports/ReportSection.tsx) usa `inspectionId` como clave y muestra nombre, `vehicleLabel` y fecha de realización en textos separados sin límite de líneas. Esta sección no tenía navegación al detalle. Se conservan tareas, contador administrativo de vehículos, históricos, permisos, orden, sesión y exportación.

**Procedencia y respaldo.** Se lee exclusivamente la propiedad propia del diccionario correspondiente a `inspection.id`. No se consultan servicios ni inventarios. [formatReportVehicleIdentity](mobile/src/utils/reportVehicleIdentity.ts) mantiene las etiquetas originales y distingue «Ficha actual». Si falta una entrada propia utilizable se emplea `restricted` con la referencia original. Una discrepancia de vehículo se trata como `inconsistent`. Una referencia inutilizable produce «Vehículo no identificado». Los identificadores especiales no recuperan propiedades heredadas. La correspondencia entre dos inspecciones del mismo vehículo depende de las claves del diccionario autorizado de F09.3. La proyección no contiene otro ID de inspección que permita detectar un intercambio externo de esas entradas.

**Validación final.** Pasaron los [23 casos de F09.5](mobile/scripts/tests/reportVehiclePresentation.unit.test.cjs) y los 369 anteriores. Los 21 casos de presentación se complementaron con dos pruebas permanentes de renderizado estático del TSX real de ReportSection en Node con elementos nativos simulados. Comprueban orden de nombre, identidad extensa con «Ficha actual» y fecha, ausencia de truncamiento explícito, tareas sin etiqueta y conservación de entradas. Se adaptaron [reportPresentation.unit.test.cjs](mobile/scripts/tests/reportPresentation.unit.test.cjs) y [reportPdfDates.unit.test.cjs](mobile/scripts/tests/reportPdfDates.unit.test.cjs) para verificar por separado fecha y etiqueta. Se conservaron las expectativas temporales y las comparaciones con el HTML del PDF. Total de 392 casos distintos y 632 ejecuciones satisfactorias, con 120 temporales en cada zona (America/Santiago, UTC y Asia/Tokyo). TypeScript y `git diff --check` sin errores. ESLint con 0 errores y 12 advertencias generales preexistentes, una de ellas sobre `reloadKey` en Reportes.

**Dependencia de F09.6.** El PDF deberá reutilizar los criterios defensivos de selección de la pantalla para entradas ausentes, referencias incompatibles, identidades restringidas, evidencia histórica, identificadores especiales y descriptores parciales. Sigue pendiente la integración y la comparación de etiquetas entre ambos canales.

**Android pendiente.** Comprobar en dispositivo los cuatro roles, cambios de sesión, nombres y etiquetas largas, tamaño de fuente, saltos de línea, visibilidad de «Ficha actual», referencias parciales e inconsistentes, dos registros del mismo vehículo tras editarlo, fechas, tareas y listas vacías. Los históricos migrados siguen fuera de pendientes. Sin validación física en este bloque. F09.6 no iniciada. Sigue pendiente conectar Check-in con el coordinador recuperable según el roadmap. F09 y M5.7.6.6.7.4 permanecen abiertos. F05 integral, F06.2 y F07 siguen pendientes de confirmación empresarial.

### F09.6 · Identidad vehicular en PDF desde `f797e8a`

**Aprobación técnica final.** El único consumidor de producción de `buildReportHTML` es el servicio PDF. Las pruebas de permisos y exportación pasan la proyección. Las pruebas de fechas y de respaldo pueden omitirla. Incluso con inventario general disponible, omitirla solo permite mostrar la referencia autorizada o indicar que falta identificación.

**Validación definitiva en Node.** A los 23 casos iniciales se sumaron tres controles permanentes sobre la ausencia de diccionario, las entidades HTML literales y la exclusión de datos privados de la ficha asociada en todo el HTML de los tres roles no administrativos. Se conservaron las exclusiones de inventario, vehículos e inspecciones ajenos, tareas, personal e históricos restringidos. La etiqueta de pantalla conserva el texto original y el PDF escapa una vez signos, comillas, etiquetas, atributos, comentarios y referencias. Un `&amp;` literal se codifica como `&amp;amp;` para conservar ese texto.

Pasaron 26 casos de F09.6 y 392 de regresión, 418 distintos y 658 ejecuciones incluyendo 120 temporales en cada una de las tres zonas. TypeScript sin emisión y comprobación del diff sin errores. ESLint sin errores, una advertencia previa en los archivos intervenidos incluida en las 12 generales. Persisten los límites de AsyncStorage, la falta de transacciones entre colecciones y la dependencia de lectura vehicular cuando corresponde. La interfaz de Check-in aún no ofrece recuperación durable mediante el coordinador.

**Auditoría e integración.** La primera celda de Inspecciones era la única referencia contextual. Mostraba el ID en alcances restringidos y buscaba la ficha actual en el inventario general incluso para migradas. [pdf.service.ts](mobile/src/services/pdf.service.ts) ahora pasa `snapshot.vehicleIdentities` a [reportTemplate.ts](mobile/src/templates/reportTemplate.ts) como argumento adicional. Se conserva el ciclo de sesión, exclusión de exportaciones simultáneas, impresión, compartición y limpieza. Todas las filas, incluidas pendientes y migradas, usan la misma selección `vehicleLabel` de [reportPresentation.ts](mobile/src/utils/reportPresentation.ts) que la pantalla. La plantilla aplica `escapeHTML` una vez al texto plano de `formatReportVehicleIdentity`. No hay búsquedas vehiculares adicionales. Indicadores, estado de flota y tabla de vehículos siguen siendo independientes y exclusivos del administrador.

**Permisos y procedencia.** Se mantienen las inspecciones propias actuales del trabajador, las actuales del supervisor y las actuales e históricas del inspector y administrador. La evidencia original prevalece. La ficha actual se indica expresamente solo cuando la proyección la autoriza. Una migrada sin evidencia muestra información histórica incompleta. Una entrada ausente o restringida conserva únicamente la referencia utilizable. No se completan evidencias dañadas o parciales con el inventario. Para dos inspecciones del mismo vehículo la correspondencia depende de las claves del diccionario autorizado. Dos cargas distintas pueden reflejar ediciones legítimas de la ficha actual.

**Pruebas automatizadas en Node.** [reportFixtures.cjs](mobile/scripts/tests/reportFixtures.cjs) separa el vehículo contextual de otro exclusivo del inventario. [reportPermissions.integration.test.cjs](mobile/scripts/tests/reportPermissions.integration.test.cjs) pasa el diccionario, comprueba la identidad permitida y ajusta los conteos administrativos a dos vehículos, conservando las exclusiones. Los [23 casos de F09.6](mobile/scripts/tests/reportPdfVehicleIdentity.integration.test.cjs) comprueban HTML, escape único, claves especiales, aislamiento, coherencia con pantalla, estructura, estados y exportación por los cuatro roles con módulos nativos simulados. Pasaron los 392 casos anteriores y los 23 nuevos, 415 casos distintos y 655 ejecuciones en la ronda completa con 120 temporales por zona (America/Santiago, UTC y Asia/Tokyo). TypeScript y `git diff --check` sin errores. ESLint sin errores, con una advertencia anterior de `getReportTitle` en permisos entre las 12 generales.

**Matriz física agrupada pendiente.** En Android exportar con los cuatro roles, contrastar la misma inspección en pantalla y PDF, editar el vehículo y volver a comprobar la identidad original. Revisar migradas, descriptores parciales, referencias y etiquetas extensas, procedencia, anchura, saltos, legibilidad, encabezados y paginación. Verificar cambios de sesión, bloqueo de concurrencia, errores, reintentos, compartición y temporales. Las pruebas de HTML no acreditan el diseño impreso. No se realizaron pruebas físicas. Sigue pendiente conectar Check-in con el coordinador recuperable. F09.7 no iniciada. F09 y M5.7.6.6.7.4 siguen abiertos. F05 integral, F06.2 y F07 esperan confirmación empresarial.

### F09.7 · Auditoría desde `95e86be`

La identificación está implementada desde la captura directa hasta las filas pendientes de Reportes y el HTML del PDF. Se verificaron alcance contextual de los cuatro roles, inventario administrativo separado, captura original, ficha actual rotulada, exclusión de reconstrucción en migradas y admisión de capturas mínimas. La [trazabilidad, los límites y la matriz Android](docs/Validacion-F09.md) detallan cada requisito y el flujo recuperable que aún debe integrarse con Check-in.

**Regresión definitiva.** Se conservaron los 419 casos, incluida la prueba transversal de captura, persistencia, edición y comparación de Reportes con HTML. P22 y P23 fallaron antes de corregir el servicio y pasaron después. La ronda final aprobó 421 casos únicos y 661 ejecuciones, con 120 temporales por zona en America/Santiago, UTC y Asia/Tokyo. TypeScript sin emisión, ESLint de los tres archivos móviles y comprobación del diff sin errores. ESLint general sin errores y con 12 advertencias anteriores.

**Continuidad de sesión corregida.** Comparar solo usuario y rol permitía reanudar una exportación anterior tras reingresar con la misma cuenta. `generateReportPDF` conserva los permisos y comprueba la sesión original mediante `captureSessionCheck()` desde el inicio hasta la entrega. Se cancela antes de compartir y se intenta limpiar el temporal si ya se imprimió. Una entrega iniciada no se revoca. P22 y P23 verifican también el reintento autorizado. La [matriz agrupada](docs/Validacion-F09.md) conserva el escenario I para Android. Sin pruebas físicas. F09.7 técnicamente aprobada tras repetir la regresión completa. F09 integral y M5.7.6.6.7.4 siguen abiertos. F10 no iniciada. F05 integral, F06.2 y F07 quedan para revisión empresarial en un bloque independiente.

### Antecedente de F09.7 sobre formatos de checklist

En F09.7 se solicitó información sobre los checklists en papel, ejemplos completados, formatos por contexto, ítems obligatorios, criticidad, bloqueos y requisitos de clientes. La [fuente consolidada](docs/Reglas-Empresariales-SEGEA.md) registra las respuestas posteriores y las preguntas abiertas.

**Propuesta arquitectónica pendiente de evaluación empresarial.** Considerar formatos configurables, asignables por contexto y versionados, que conserven para cada inspección los ítems y las reglas vigentes al realizarla. La empresa aún debe confirmar la necesidad. Los 13 ítems vehiculares y sus reglas provisionales permanecen intactos.

## F08 · Presentación de fechas en reportes · M5.7.6.6.7.4

**F08.1 auditado y aprobado sobre `a517941`.** La [pantalla de reportes](mobile/app/reports/index.tsx#L203) presenta directamente la fecha ISO de las inspecciones pendientes. La [plantilla PDF](mobile/src/templates/reportTemplate.ts#L19-L49) ya conserva fechas civiles reconocidas y convierte instantes a Santiago. La auditoría identificó diferencias entre esas vistas, duplicación de formatos y riesgos de desplazar días civiles o interpretar registros ambiguos.

**F08.2 implementada y aprobada técnicamente.** La [utilidad de presentación](mobile/src/utils/dateFormatting.ts) reutiliza `isCivilDate` e `isSerializedInstant` de F05 sin modificar sus contratos. `formatCivilDate` presenta días ISO como DD-MM-AAAA. Para DD-MM-AAAA y DD/MM/AAAA se requiere `{ historicalOrder: "DMY" }` solo cuando el origen confirma la convención. `formatInstantDate` y `formatInstantDateTime` presentan instantes ISO con zona explícita u objetos Date en America/Santiago, con fecha sola o fecha y hora de 24 horas hasta el minuto. `formatInspectionDate` distingue ambos contratos sin inventar horas. Se diferencian «Sin registrar», «Fecha inválida» y «Fecha sin confirmar». Sin cambios en datos, pantallas, plantilla ni escape HTML.

**Pruebas automatizadas en Node.** Pasaron los [24 casos nuevos](mobile/scripts/tests/dateFormatting.unit.test.cjs) y los 70 de F05 en cada zona (America/Santiago, UTC y Asia/Tokyo), más las 160 regresiones restantes. Son 254 casos distintos y 442 ejecuciones sin fallos. Se contrastaron fechas válidas con celdas HTML de la plantilla real del PDF. TypeScript y ESLint de los dos archivos nuevos sin incidencias. ESLint general con 0 errores y 12 advertencias. `git diff --check` y comprobación de espacios de los archivos nuevos sin errores.

**F08.3 integrada sobre `14ea3ef` y aprobada técnicamente.** La [pantalla de Reportes](mobile/app/reports/index.tsx) entrega la fecha de generación y las inspecciones pendientes ya autorizadas y filtradas a [formatReportDates](mobile/src/utils/reportPresentation.ts). Esta función pura permite probar los textos visibles sin acceder a servicios. Usa `formatInstantDateTime` para «Actualizado» y `formatInspectionDate` para la realización. Los instantes se presentan en America/Santiago y los días civiles conservan el calendario sin añadir hora. El reporte no acredita la convención DMY de cadenas locales, por lo que no se fuerza ese orden. No se alteraron permisos, sesión, filtros, contadores, identificadores, evidencia, almacenamiento ni PDF.

**Fechas límite de tareas pendientes de aclaración.** El [formulario manual](mobile/app/add-task.tsx#L69-L84) convierte el día elegido a medianoche local. Las [preventivas](mobile/src/services/task.service.ts#L649-L650) y [correctivas automáticas](mobile/src/services/correctiveTaskGenerator.ts#L275-L276) usan instantes provisionales. La [copia del reporte](mobile/src/services/report.service.ts#L99-L101) serializa los objetos Date sin conservar el calendario de origen. Se mantiene la presentación local existente hasta confirmar el significado de cada plazo.

**Verificación automatizada de F08.3.** Pasaron los [9 casos de presentación](mobile/scripts/tests/reportPresentation.unit.test.cjs), los 24 de F08.2 y los 70 de F05 en cada zona (America/Santiago, UTC y Asia/Tokyo), más 160 regresiones. Son 263 casos distintos y 469 ejecuciones sin fallos. TypeScript y `git diff --check` sin errores. ESLint sin incidencias en archivos nuevos. El análisis general mantuvo 0 errores y 12 advertencias, incluida la de `reloadKey` en Reportes, comprobada también en el commit base. Las pruebas en Node cubren el texto preparado, sin renderizar la pantalla en Android.

**F08.4 · Coherencia con PDF sobre `63bae09`, aprobada técnicamente.** Se reprodujeron en Node casos en que el PDF anterior convertía una fecha nula en 1969, atribuía una hora a una cadena con barras o dejaba visible un instante con desplazamiento abreviado. La [plantilla PDF](mobile/src/templates/reportTemplate.ts) reutiliza la utilidad de F08.2 para la realización de inspecciones y la generación del documento en America/Santiago. «Actualizado» indica cuándo se cargó la instantánea de pantalla y «Generado el» cuándo se construyó el HTML de la exportación. Pueden diferir aunque ambos formatos sean correctos. Los plazos de tareas conservan su lógica anterior.

**Compatibilidad.** Se mantienen R21 y R22 sin forzar DMY. El PDF conserva literalmente las fechas locales con guiones y, en registros históricos, también las de barras, sin añadir hora. En inspecciones actuales, las cadenas con barras sin procedencia y las horas sin zona muestran «Fecha sin confirmar». El PDF usa «No registrada» para ausencias y conserva el texto inválido escapado una vez. La pantalla usa «Sin registrar» y «Fecha inválida» y no presupone el orden de las fechas locales. Unificar esas diferencias requeriría revisar el contrato aprobado. No se tocaron permisos, sesiones, archivos temporales, diseño, datos ni controles de exportación simultánea.

**Verificación automatizada de F08.4.** Los [17 casos nuevos](mobile/scripts/tests/reportPdfDates.unit.test.cjs) contrastan los textos de Reportes y el HTML real de la plantilla, incluidos los cuatro alcances, fechas históricas y generación en instantes diferentes. Pasaron 120 casos en cada zona (America/Santiago, UTC y Asia/Tokyo) y 160 regresiones adicionales, incluidos los 28 casos de reportes y los 21 de exportación. Total de 280 casos distintos y 520 ejecuciones sin fallos. TypeScript, ESLint de los archivos intervenidos y `git diff --check` sin errores. ESLint general mantuvo 12 advertencias. No se abrió un PDF físico ni se ejecutaron pruebas en Android.

**Mejora futura sin implementar.** Evaluar una etiqueta explícita «Fecha inválida» en el PDF que conserve el valor original como referencia con un único escape HTML. Requiere aprobación del cambio de contrato y revisión de R22. Se conserva el comportamiento histórico aprobado.

**Estado tras la revisión final.** F08.1 a F08.4 están técnicamente completadas. F08.5 queda pendiente de validación física agrupada en Android. F08 integral y M5.7.6.6.7.4 siguen abiertos. F09 y F12 siguen pendientes. El componente documental de F05 está concluido y validado. F06.1 está auditado. F05 integral, F06.2 y F07 esperan confirmación empresarial.

### Validación física agrupada al finalizar M5.7.6.6.7.4

Durante cada bloque se ejecutan las comprobaciones automatizadas y se anotan los escenarios de dispositivo pendientes. Al finalizar la etapa se agruparán las pruebas físicas en Android con Expo Go sobre la versión integrada. Registrar para cada escenario el commit, la fecha, el rol cuando corresponda, el resultado esperado y el observado, y cualquier incidencia. Solo se marcarán como aprobados los casos efectivamente comprobados. Se conserva la validación física anterior del componente documental de F05.

**F08.2 a F08.4 · Android pendiente de ejecución.** Ninguno de los siguientes escenarios se ha validado físicamente en estos bloques.

- [ ] Verificar que «Inspecciones pendientes» muestre la realización sin cadenas ISO y que «Actualizado» corresponda a la generación del reporte. Contrastar con los registros originales y comprobar que se mantienen los identificadores y contadores por rol.
- [ ] Comprobar en Expo Go que `Intl.DateTimeFormat` presenta los instantes en America/Santiago con horario de invierno y verano, incluso si la zona del dispositivo es distinta.
- [ ] Verificar el día correcto cerca de medianoche y durante cambios de horario, las 00:00 h y el formato de 24 horas sin segundos.
- [ ] Contrastar con el dato guardado los días civiles y registros históricos sin hora. Verificar los mensajes para datos ausentes, inválidos y ambiguos.
- [ ] Revisar la legibilidad en los reportes autorizados por rol y comparar las fechas equivalentes de pantalla y PDF abierto en Android.
- [ ] Exportar en un minuto posterior a la carga de Reportes. Verificar ambas horas de generación y la misma fecha de realización para una inspección común. Revisar registros históricos sin hora, textos de respaldo, cortes de línea y paginación.
- [ ] Comprobar encabezado y pie del mismo PDF, instantes UTC y con desplazamientos positivos y negativos, cambio de año y día bisiesto. Distinguir realización y revisión humana.
- [ ] Verificar con datos de prueba los literales históricos con guiones y barras, horas sin zona, ausencias sin fechas ficticias de época y texto inválido con caracteres especiales visible una sola vez. Confirmar que los plazos de tareas conservan la fecha sin hora.

## F05 abierto · Decisión funcional confirmada

Antes de iniciar actividades, el trabajador debe completar el checklist. La aplicación deberá evaluar automáticamente los requisitos operacionales, impedir la autorización ante una falla crítica y permitir continuar cuando se cumplan todos los requisitos sin esperar la revisión del inspector.

La decisión distingue estado administrativo, vigencia documental, evaluación automática del checklist, aptitud operacional y revisión humana. La autorización sigue pendiente de implementación. SEGEA confirmó posteriormente el rechazo por revisión técnica vencida y otras causas críticas. Las acciones posteriores a un rechazo humano siguen abiertas.

### F05 · Validación física en Android · 25 de diciembre de 2026

**Componente documental concluido y validado.** La responsable aprobó el [acta de validación de F05](docs/Validacion-F05.md). F05 integral y la etapa M5.7.6.6.7.4 siguen abiertos. Esta entrada actualiza los pendientes de Android de los bloques anteriores para los escenarios comprobados.

**Dispositivo físico con Expo Go.** Los cuatro estados fueron coherentes entre detalle, búsqueda, selección de check-in, checklist y avisos locales. La inspección del 25/12 del Toyota Hilux AA-BB-11 con revisión vencida y 13 puntos favorables quedó «Por evaluar», sin autorizar la salida. La renovación conservó la fecha documental, el estado, la fecha de evaluación, la procedencia y la versión del cálculo originales. Los datos persistieron al cerrar y reabrir Expo Go. Los registros anteriores mostraron «Sin evidencia documental». El vehículo ZZ-ZZ-99 sin fecha mostró «Verificación documental pendiente» y el aviso correspondiente. Una renovación con suficiente vigencia retiró el aviso de vencimiento.

Con vencimiento el 26/12/2026, al cambiar la fecha sin reiniciar Expo Go se observó «Vigente» el 25, «Vence hoy» el 26 y «Vencida» con «Vencido hace 1 día» el 27. Al restaurar la fecha y hora automáticas el 25 volvió a «Vigente» con «Falta 1 día». No se probaron notificaciones push ni el paso natural por medianoche en primer plano continuo.

**Automatización independiente sobre `23c7be6`.** Pasaron los 70 casos F05 en cada una de tres zonas horarias y las 160 regresiones. Son 230 casos distintos y 370 ejecuciones. TypeScript sin errores. ESLint general con 0 errores y 12 advertencias. La regla empresarial de vencimiento, la evaluación automática definitiva y la autorización operacional quedan pendientes. Falta comparar la decisión operacional ante revisiones vigentes y vencidas una vez definida e integrada la regla.

### F05 · Corrección de trazabilidad · 25 de diciembre de 2026

**F05 y M5.7.6.6.7.4 siguen abiertos.** Sobre el bloque local basado en `d2337d1` se corrigieron dos defectos del registro directo. La primera captura podía usar un vehículo desactualizado en memoria y el reintento tras un fallo de escritura podía recalcular la evidencia con una renovación posterior.

La [preparación asíncrona](mobile/src/services/inspection.service.ts) comprueba autoría y sesión, descarta evidencia suministrada desde la interfaz y conserva una copia privada. La [recarga vehicular](mobile/src/services/vehicle.service.ts) valida el vehículo y el kilometraje dentro de la cola de edición antes de capturar. Si falla la lectura, se interrumpe el envío. Las solicitudes simultáneas del mismo envío comparten la captura. Se rechazan identificadores con datos, autor o flujo diferentes y se comprueba la duplicación antes de insertar.

La reserva en memoria se libera si falla la preparación antes de capturar o se confirma la escritura de la inspección o del marcador. Un fallo de escritura conserva el original. El límite técnico de 32 reservas por proceso impide crecimiento ilimitado. Al alcanzarlo se rechazan nuevas preparaciones sin expulsar las pendientes. Una preparación abandonada puede ocupar espacio hasta el cierre del proceso. Una escritura ya iniciada puede completarse aunque cambie la sesión. Se interrumpe la continuación y se conserva el historial.

**Validación automatizada.** Se añadieron [19 pruebas de integración](mobile/scripts/tests/technicalInspectionEvidence.integration.test.cjs), incluidas las dos reproducciones, concurrencia con renovaciones confirmadas y fallidas, cambios de sesión, fecha y zona, manipulación, límites y fallo del marcador. Pasaron 70 de 70 casos F05 en cada zona (`America/Santiago`, `UTC`, `Asia/Tokyo`) y las 160 regresiones. Son 230 casos distintos y 370 ejecuciones en la ronda final. TypeScript sin errores. ESLint sin errores ni advertencias en los 18 archivos móviles del bloque. `git diff --check` sin errores.

**Límites y pendientes.** Las pruebas usan Node y almacenamiento simulado. Constanza realizará la validación física en Android. La pantalla conserva su flujo actual. Antes de la primera escritura confirmada no se garantiza recuperación tras terminar el proceso. El coordinador sigue recuperando desde su marcador persistido. Quedan pendientes su integración con la interfaz y la decisión empresarial sobre el efecto operacional del vencimiento. No se cambiaron la evaluación automática, las reglas de revisión humana, la autorización ni el estado administrativo.

**Revisión final.** Se repitieron las 370 ejecuciones sin fallos, TypeScript y ESLint del bloque sin incidencias. ESLint general mantuvo 12 advertencias en otros archivos y ningún error. Al [integrar el coordinador recuperable con la interfaz](docs/06-Roadmap.md), comprobar cómo recuperar envíos interrumpidos, liberar reservas abandonadas y conciliar escrituras de resultado incierto después de un cambio de sesión sin duplicar registros ni recalcular evidencia. F05 y M5.7.6.6.7.4 continúan abiertos. La validación física en Android sigue pendiente.

### F05 · Vigencia visual y evidencia al enviar · 25 de diciembre de 2026

**F05 y M5.7.6.6.7.4 permanecen abiertos.** Bloque iniciado desde `d2337d1`. El [componente documental](mobile/src/components/vehicles/TechnicalInspectionStatus.tsx) muestra etiquetas, iconos, color y mensajes en el detalle del vehículo, selección manual, ficha previa al check-in y checklist. Distingue Vigente, Vence hoy, Vencida y Verificación documental pendiente. Utiliza la evaluación centralizada con el día local del dispositivo. Las fechas civiles se formatean sin convertirlas en instantes. Se permite registrar incidencias y se recuerda que el registro no autoriza la salida.

Las nuevas inspecciones conservan `evidenciaRevisionTecnica` con la fecha de vencimiento del documento cuando se conoce, el estado calculado, el instante de evaluación en UTC, el día local evaluado, la procedencia disponible y la versión del cálculo documental. Se conserva el motivo cuando falta información. La interfaz agrupa las fechas ausentes, ambiguas e inválidas como verificaciones pendientes. El detalle de una inspección antigua sin evidencia indica que no existe información histórica disponible y no consulta el vehículo actual para reconstruirla.

El [envío del checklist](mobile/app/check-in/checklist/vehicle.tsx) conserva en memoria una copia privada para reintentar. El [coordinador recuperable](mobile/src/services/inspectionWorkflow.service.ts) guarda la evidencia al preparar su operación pendiente. Ambos caminos siguen separados. El [servicio de inspecciones](mobile/src/services/inspection.service.ts) incorpora la evidencia a la comparación de datos originales. Una renovación posterior no cambia el registro. Se conservaron los permisos, las respuestas, la evaluación automática, la decisión humana y las reglas de salida.

**Comprobaciones automatizadas.** Se agregaron [6 casos unitarios de presentación](mobile/scripts/tests/technicalInspectionSummary.unit.test.cjs) y [11 de integración](mobile/scripts/tests/technicalInspectionEvidence.integration.test.cjs). Cubren estados, registros sin evidencia, fechas ambiguas, renovación entre intentos, recuperación antes y después de persistir, rechazo humano intermedio y protección ante sustitución o eliminación de evidencia. Los 51 casos de F05 pasaron en cada zona (America/Santiago, UTC y Asia/Tokyo), junto con las 160 regresiones restantes. En total, 211 casos distintos. TypeScript y `git diff --check` sin errores. ESLint general registró 0 errores y 12 advertencias en archivos ajenos al bloque.

**Pendiente en Android físico.** Verificar colores, legibilidad, desplazamiento, cambio de día al volver a la aplicación, reintentos y consulta del historial tras renovar el documento. El flujo visible todavía depende de la memoria de la pantalla para reintentos previos a la persistencia. Las pruebas en Node con almacenamiento simulado no validan cierres reales de la aplicación. Sigue pendiente la definición empresarial del efecto operacional del vencimiento.

### F05 · Revisión final del almacenamiento y las notificaciones

Pasaron TypeScript y los 194 casos automatizados del bloque y sus regresiones. En una comprobación adicional con almacenamiento simulado y el formateador de la pantalla, los avisos de −1, 0, 1 y 9 días aparecieron en ese orden. Los tres avisos con `daysRemaining: null` quedaron al final con el mensaje «Verificación documental pendiente», sin plazo ficticio.

ESLint no detectó errores ni advertencias en los diez archivos de código y pruebas del bloque. De las 12 advertencias generales, 11 corresponden a seis archivos sin cambios respecto de `19eed19` y una a `.expo/types/router.d.ts`, generado e ignorado por Git. F05 y M5.7.6.6.7.4 permanecen abiertos. Sigue pendiente validar en Android físico el selector, la persistencia tras reiniciar y la presentación de avisos con y sin plazo.

### F05 · Coherencia de avisos documentales · 25 de diciembre de 2026

**F05 y M5.7.6.6.7.4 siguen abiertos.** El [servicio de notificaciones](mobile/src/services/notification.service.ts) consulta exclusivamente `getVehicleTechnicalInspectionValidity()` para los días de revisión técnica. Toma como referencia el día local del dispositivo al cargar los avisos. Se conservan los umbrales de 0 días o menos (crítico), 1 a 7 (urgente), 8 a 30 (advertencia) y más de 30 (sin aviso de proximidad).

Con una fecha ausente, inválida o de calendario desconocido, la [pantalla de avisos](mobile/app/%28tabs%29/notifications.tsx) muestra «Verificación documental pendiente» como advertencia sin plazo, después de los avisos con fecha conocida. Se conservaron los cálculos de mantención y calibración, los permisos y las reglas de checklist, aprobación y salida a terreno.

**Validación automatizada.** Se actualizó la expectativa de almacenamiento para fechas sin plazo y se añadieron [10 pruebas de notificaciones](mobile/scripts/tests/technicalInspectionNotifications.integration.test.cjs). En Santiago, el 6 de septiembre de 2026, el vencimiento del día 7 queda a un día pese al salto horario. El instante histórico ambiguo queda sin plazo. Se comprobaron también los límites −1, 0, 1, 7, 8, 30 y 31, la coherencia con el cálculo documental y la coexistencia con avisos de mantención y calibración.

Pasaron los 34 casos de F05 en cada zona (America/Santiago, UTC y Asia/Tokyo) y las 160 regresiones restantes. TypeScript y `git diff --check` sin errores. ESLint en todo el móvil informó 0 errores y 12 advertencias en archivos ajenos a los cambios. Queda pendiente validar en Android físico la presentación de los avisos con y sin plazo, el selector y la persistencia tras reiniciar.

### F05 · Compatibilidad del almacenamiento vehicular · 25 de diciembre de 2026

**Etapa M5.7.6.6.7.4 abierta.** Bloque iniciado desde `19eed19`. El [servicio vehicular](mobile/src/services/vehicle.service.ts) ofrece `getVehicleTechnicalInspectionValidity(id, referencia)` para evaluar el dato original con el cálculo centralizado, sin deducir aptitud operacional.

- Las nuevas selecciones se guardan en `revisionTecnica` como fecha civil `AAAA-MM-DD`, con `origenRevisionTecnica` igual a `selector`. Solo las semillas nuevas de procedencia conocida se identifican como `semilla-utc`. No se infiere procedencia por ID, hora o coincidencia con una semilla.
- El modelo conserva una proyección opcional de tipo `Date` para los consumidores existentes. Se validan los componentes antes de convertir la fecha de revisión. Para fechas civiles se usa mediodía local al restaurar. Los instantes ISO históricos con `Z` se conservan como tales y su vigencia queda sin determinar si se desconoce el calendario. Las fechas ausentes e inválidas se distinguen al evaluar y no generan alertas espurias de 1970.
- Al reescribir la colección se conserva el valor documental original, incluso si está ausente, es nulo o inválido. La primera sustitución explícita de un dato heredado sin procedencia conserva el original en `revisionTecnicaHeredada` dentro del almacenamiento. No se migraron registros en bloque. Esta copia no constituye un historial completo de renovaciones.
- El formulario usa la fecha actual solo para abrir el selector cuando falta una fecha. Sin selección explícita, una ficha nueva queda sin fecha y las ediciones conservan la revisión vigente en el almacenamiento del servicio, incluso ante un formulario desactualizado. Se adaptaron la lectura del detalle y el cálculo de avisos para admitir fechas ausentes, sin cambiar umbrales ni añadir advertencias.

**Verificación automatizada en Node.js.** TypeScript con `tsc --noEmit`, ESLint sobre los archivos TypeScript modificados y `git diff --check` sin errores. Las [9 pruebas nuevas de integración](mobile/scripts/tests/technicalInspectionStorage.integration.test.cjs) con AsyncStorage simulado y las 15 pruebas unitarias documentales pasaron en cada una de las zonas `America/Santiago`, `UTC` y `Asia/Tokyo`. Se comprobó también un cambio de zona entre captura y recarga, edición concurrente desde una copia antigua y recuperación ante escritura fallida. Pasaron las 132 regresiones de integración y las 28 unitarias correctivas.

**Pendientes.** Probar el selector nativo, la cancelación y la persistencia tras reiniciar Android. No se validó un dispositivo físico. La procedencia de instantes históricos ambiguos sigue sin conocerse. No se incorporaron advertencias visuales ni se cambiaron reglas de inspección, revisión humana, estado administrativo o autorización de salida. F05 sigue abierto.

### F05 · Cálculo documental aislado · 25 de diciembre de 2026

Se actualizaron los [requisitos](docs/01-Requisitos.md) y el [roadmap](docs/06-Roadmap.md). El [servicio de vigencia](mobile/src/services/technicalInspection.service.ts) distingue Vigente, Vence hoy, Vencida, Sin información y Fecha inválida. Compara días civiles con una referencia obligatoria y devuelve los días restantes cuando se pueden calcular. No determina aptitud ni modifica vehículos, alertas, checklist, aprobación o autorización.

**Criterio técnico.** Se acepta una fecha civil `AAAA-MM-DD`. Para un objeto `Date` o un instante ISO serializado con `Z` se requiere indicar el calendario de origen, UTC o local. Usar local solo cuando se conozca que corresponde al calendario del dispositivo. Un vencimiento ambiguo devuelve Sin información con motivo diferenciado. Una referencia ambigua o inválida produce un error explícito. El cálculo evita convertir valores nulos a 1970. No puede reconstruir valores que ya hayan sido normalizados o convertidos a fechas antes de recibirlos.

**Comprobaciones de este bloque desde `mobile/` con Node.js 24.16.0**

- TypeScript local con `tsc --noEmit` sin errores.
- `node scripts/tests/technicalInspection.unit.test.cjs` con `TZ` en `America/Santiago`, `UTC` y `Asia/Tokyo`. Pasaron los mismos 15 casos en cada zona. Se cubrieron límites de días, datos ausentes e inválidos, años bisiestos, serialización, cambios de horario e inmutabilidad.
- Regresión de integración con 132 casos aprobados. Aislamiento de autenticación (10), tareas correctivas (14), flujo de inspecciones (25), migración histórica (16), exportación PDF (21), permisos de reportes (28) y aislamiento de vehículos (18).
- Regresión unitaria de mantenciones correctivas (10) y generador de tareas (18), sin fallos. `git diff --check` sin errores.
- Sin validación en dispositivo Android durante este bloque.

**F05 sigue abierto.** No se migraron fechas ni se conectó el servicio a la interfaz o la persistencia. Los umbrales actuales de avisos de 0, 7 y 30 días se conservaron sin modificar el servicio de notificaciones. Sigue pendiente resolver la interpretación de fechas históricas ambiguas antes de integrar el cálculo.

## Antecedentes de sesiones anteriores

Resultados históricos comunicados por la responsable del proyecto. No se volvieron a ejecutar en esta sesión ni se dispone aquí de un desglose por dispositivo o de fechas individuales de ejecución.

### Comprobaciones técnicas y pruebas automatizadas anteriores

| Comprobación | Resultado informado |
| --- | --- |
| TypeScript | Sin errores |
| Permisos de reportes | 28 pruebas aprobadas |
| Exportación PDF | 21 pruebas aprobadas |
| Mantenciones correctivas | 10 pruebas unitarias aprobadas |
| Generador de tareas correctivas | 18 pruebas unitarias aprobadas |

### Validaciones funcionales anteriores

- Se comprobó la persistencia local en Android.
- Se realizaron validaciones de acceso con los cuatro roles móviles, administrador, inspector, supervisor y trabajador. Queda pendiente revisar la cobertura efectiva en tareas, equipos y miembros.
- Siguen pendientes los registros históricos no vacíos en Android y las comprobaciones visuales de reportes. Los resultados automatizados de PDF no resuelven esas comprobaciones.

## Bloque documental · 25 de diciembre de 2026

**Cambios.** Se actualizó [docs/06-Roadmap.md](docs/06-Roadmap.md) y se creó este registro. Se consolidaron la auditoría de `7051c8b`, los antecedentes de Android y las propuestas futuras, incluida la rendición de gastos. Este bloque no modifica código ni cierra hallazgos.

**Comprobaciones del bloque.** Revisión documental del punto de continuación, los identificadores F05 a F13, los resultados históricos y los enlaces locales. Se confirmó la presencia de los nueve identificadores y de los archivos enlazados en ambos documentos. `git diff --check` finalizó sin errores y `git status --short` mostró ambos documentos junto a los cambios previos. Se revisó por separado el espacio en blanco de este archivo nuevo, aún sin seguimiento. No se ejecutaron TypeScript, suites automatizadas ni validaciones en dispositivos en este bloque exclusivamente documental.

### Pendientes para retomar la etapa

| Referencia | Estado abierto |
| --- | --- |
| F05, F06 y F07 | Incorporar la revisión técnica vencida a la aptitud operacional, gestionar la falta de programación de mantenciones y revisar «Por evaluar» con los 13 puntos en buen estado. |
| F08, F09 y F10 | Corregir fechas ISO, identificar vehículos sin ampliar permisos y revisar superposiciones y áreas seguras en Android. |
| F11, F12 y F13 | Distinguir nombres históricos de identidades confirmadas y mostrar fecha, hora y revisor autorizado cuando consten. |

**Al retomar la validación en Android**, trabajar con registros históricos no vacíos y completar las comprobaciones visuales de reportes por rol. Registrar los resultados observados y lo que quede sin verificar. El [detalle de hallazgos](docs/06-Roadmap.md#hallazgos-abiertos-de-android) conserva cada identificador por separado.

### Continuidad técnica

- Conectar el [flujo recuperable de inspecciones](docs/02-Arquitectura.md) a la interfaz, reanudar operaciones pendientes y generar correctivas automáticas desde el check-in. La pantalla actual sincroniza la preventiva. El arranque ya contempla recuperación de mantenciones.
- Consolidar la [migración histórica](docs/03-BaseDeDatos.md) y sus pruebas. Proteger los datos de vehículos y mantenciones, conservando las referencias históricas y los bloqueos de eliminación física del móvil.
- Vincular usuarios y miembros, revisar los [permisos efectivos](docs/01-Requisitos.md) de tareas, equipos y miembros y ejecutar regresiones.
- Mantener la revisión humana. El registro de una inspección no autoriza la salida a terreno. No habilitar aprobaciones automáticas sin validar las reglas de seguridad ni atribuir identidades que no consten.

La [rendición de gastos](docs/06-Roadmap.md#rendición-de-gastos-propuesta) es una propuesta futura. Anticipos, fondos por rendir y sus reglas requieren confirmación de la empresa.
