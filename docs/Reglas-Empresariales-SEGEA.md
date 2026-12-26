# SEGEA · Reglas empresariales y formularios

[Requisitos](01-Requisitos.md) · [Arquitectura](02-Arquitectura.md) · [Roadmap](06-Roadmap.md) · [Avance](../PROGRESS.md)

**Fuente y alcance.** La responsable del proyecto comunicó las decisiones de la administradora de contrato de SEGEA. Este documento consolida criterios internos para M5.7.6.6.7.4 sobre la base `3073a0a`. Su registro no acredita cumplimiento normativo, implementación ni validación funcional. Las reglas automáticas del móvil siguen siendo provisionales y el checklist actual conserva sus 13 puntos.

## F06 · Mantenciones preventivas confirmadas

Todo vehículo debe tener una programación preventiva por kilometraje. La frecuencia de referencia es **10.000 km** y se determina por vehículo. La fecha de una intervención puede servir para el historial, pero el vencimiento preventivo se controla por kilometraje. Las correctivas son independientes del programa preventivo.

| Situación respecto del kilometraje programado | Regla empresarial |
|---|---|
| Faltan 600 km | Comienza el aviso anticipado. |
| Se alcanza el kilometraje programado | Corresponde la mantención. Todavía no hay exceso. |
| Exceso mayor que 0 y hasta 500 km inclusive | La tolerancia exige una alerta y comprobar el nivel de aceite, el líquido refrigerante y el estado general del vehículo. No implica autorización automática de salida. |
| Exceso superior a 500 km | Rechazo automático del checklist. |

La administradora de contrato es responsable de la gestión preventiva y de incorporar el certificado emitido por el taller en PDF o fotografía. El aviso anticipado y la tolerancia son umbrales distintos. La falta de programación no permite calcular el exceso. Queda por definir la base del siguiente intervalo.

## F05 · Revisión técnica confirmada

El nuevo vencimiento se expresa en **mes y año**. Para SEGEA la vigencia comprende el último día de ese mes. La revisión está vencida desde el día siguiente.

- Aproximadamente un mes antes, advertir cuántos días quedan y que se debe informar a jefatura. Ofrecer la posibilidad de enviar por correo un mensaje preestablecido. No se ha fijado un número exacto de días para este aviso.
- Una vez vencida, rechazar automáticamente el checklist y avisar por correo a la administradora de contrato. La administradora no autoriza la salida en esas condiciones.

**Conservación histórica.** Distinguir el mes y año informados de una fecha original con precisión diaria. No extender al fin de mes los vencimientos diarios existentes ni asignar una precisión supuesta a registros ambiguos. Conservar la evidencia de cada inspección, su procedencia y la versión del cálculo aplicado, incluso tras una renovación. La [validación anterior de F05](Validacion-F05.md) corresponde al componente documental existente.

## F07 · Aptitud operacional confirmada

El trabajador debe completar el checklist antes de iniciar actividades. Cualquiera de las siguientes condiciones exige rechazo automático.

| Ámbito | Causas de rechazo |
|---|---|
| Documentación | Permiso de circulación vencido, SOAP vencido o revisión técnica vencida. |
| Extintores | Extintores vencidos. |
| Estado del vehículo | Neumáticos en mal estado, parabrisas quebrado, aire acondicionado en mal estado, luces quemadas o frenos en mal estado. |
| Mantención preventiva | Exceso superior a 500 km sobre el kilometraje programado. |

Ante un rechazo, el trabajador debe informar inmediatamente y seleccionar otro vehículo en condiciones adecuadas. Una aprobación humana posterior no puede anular un incumplimiento crítico. Cuando se cumplan todos los requisitos operacionales exigidos, el trabajador puede continuar sin esperar al inspector. Registrar una inspección por sí solo no autoriza la salida.

Mantener independientes el estado administrativo, la vigencia documental, la evaluación automática del checklist, la aptitud operacional y la revisión humana. La lista de causas confirmadas no permite deducir el tratamiento de datos desconocidos.

## Antecedentes de los cinco formularios

La responsable informó que los originales se recibieron y revisaron en ChatGPT. La descripción reproduce los antecedentes proporcionados. En este bloque solo estuvo disponible el resumen, sin inspección directa de las planillas. Se excluyen los originales y los datos personales del repositorio público.

| Formulario comunicado | Contenido informado |
|---|---|
| `R-PREV-05 Check list v.7.xls` | Vehículos. 49 puntos generales y 11 de equipamiento especial. Incluye documentación, kilometraje, mantenciones, licencias, extintores, daños, observaciones y firmas. |
| `R-HIDRO-58 LISTA CHEQUEO BOMBAS.xlsx` | Bombas, 8 puntos de inspección. |
| `R-HIDRO-57 LISTA CHEQUEO POZOMETROS.xlsx` | Pozómetros, 10 puntos de inspección. |
| `R-HIDRO-59 V.0 LISTA CHEQUEO POZOMETROS.xlsx` | Pozómetros, 10 puntos de inspección. Se conserva la referencia separada de R-HIDRO-57. |
| `R-PREV-03 REGISTRO FATIGA Y SOMNOLENCIA.xlsx` | Control preventivo del personal. |

El formulario vehicular distingue «Bueno», «Malo o no funciona», «No aplica» y «Falta implementar». Los de equipos registran identificación, número de serie, calibración, responsable, observaciones y controles diarios dentro de un período mensual. No se ha establecido una equivalencia entre estas respuestas y los 13 puntos del móvil.

## Experiencia de usuario aprobada por Constanza

El [desplazamiento automático y el progreso del checklist](01-Requisitos.md#desplazamiento-automático-del-checklist) corresponden a una decisión de diseño de Constanza Alegría Ulloa. Quedan pendientes de implementación junto con la ampliación del checklist. Esta aprobación no modifica las reglas de rechazo de SEGEA ni aprueba las plantillas configurables.

## Propuestas pendientes de aprobación

- Plantillas configurables y versionadas por cliente, proyecto, faena y tipo de activo.
- Conservación histórica de preguntas, respuestas, versiones y reglas aplicadas a cada inspección.
- Consolidados mensuales automáticos a partir de controles diarios de equipos.
- Módulo independiente de fatiga y somnolencia con acceso restringido.
- Arquitectura segura para las notificaciones por correo. El objetivo de comunicación de F05 está confirmado y el mecanismo de envío sigue abierto.

## Decisiones pendientes

| Tema | Pregunta por resolver |
|---|---|
| Formularios | ¿Qué formato corresponde a cada faena o proyecto y cuándo se utiliza cada formulario de pozómetros? |
| Equipos | ¿Qué ítems son críticos y qué criterio se aplica a cada uno? |
| Documentación | ¿Cómo se trata la documentación ausente o de vigencia desconocida? |
| Fatiga y somnolencia | ¿Quién puede registrar, consultar y gestionar estos datos? |
| Intervalo preventivo | ¿El siguiente kilometraje se calcula desde la lectura efectiva de la última mantención o desde hitos fijos? |
| Correos | ¿Cómo se implementan el envío seguro, los destinatarios, la confirmación de entrega y el manejo de fallos? |

Continúan pendientes las medidas posteriores a un rechazo humano. La independencia de la evaluación automática y la prohibición de anular incumplimientos críticos se mantienen en todos los casos.
