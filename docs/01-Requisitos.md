# 01 · Requisitos y alcance de SEGEA Control

[Inicio](../README.md) · Referencia `7051c8b` · Revisión estática

## Objetivo original de FleetCheck

Digitalizar la inspección diaria de las camionetas de la empresa para sustituir los formularios en papel. El alcance original incluye seleccionar un vehículo, completar un checklist, registrar observaciones y evidencias fotográficas, enviar la revisión y conservar un historial que facilite el seguimiento de fallas y la comunicación con supervisión.

La frecuencia diaria y la sustitución completa del papel son objetivos originales. No se verificó una obligación automática de inspeccionar cada día ni el cumplimiento operativo de esos objetivos.

## Criterio de lectura

**Implementado** indica código conectado al flujo descrito. **Parcial** indica que falta una parte del flujo o una integración. **Pendiente** identifica una capacidad ausente o una pantalla inicial. **Verificado** se limita aquí a evidencia estática de archivos y llamadas. Los resultados funcionales siguen sin comprobarse. Las capacidades observadas fuera del alcance original se registran como comportamiento actual, sin convertirlas en requisitos aprobados.

## Requisitos originales frente al código

| Expectativa original | Situación en la revisión |
| --- | --- |
| Trabajador inicia sesión y selecciona camioneta | Parcial. Hay cuentas locales de prueba y selección manual. |
| Completa checklist, agrega observaciones y adjunta fotos | Parcial. Hay checklist y selección desde la biblioteca. La permanencia de las imágenes no está acreditada. |
| Envía la revisión y conserva el historial | Parcial. Se guarda localmente como pendiente y se consulta por permisos. No se encontró envío remoto. |
| Supervisor revisa inspecciones y consulta historial y fotografías | Parcial. Puede consultar inspecciones actuales y sus evidencias disponibles. La decisión de aprobar o rechazar corresponde al inspector o administrador. |
| Supervisor administra vehículos y trabajadores | Difiere del código. El alta y la edición de vehículos son administrativas. Los miembros carecen de autorización uniforme por rol. |
| Administrador gestiona usuarios, checklists y permisos | Parcial. Existen miembros locales, reglas fijas y gestión de ítems en la API. No se encontró administración móvil integrada de cuentas, permisos y catálogo remoto. |

## Decisión funcional confirmada sobre la salida a terreno

**Requisito pendiente de implementación.** El trabajador debe completar el checklist antes de iniciar sus actividades. La aplicación debe evaluar automáticamente los requisitos operacionales de seguridad. Una falla crítica, por ejemplo frenos en condición deficiente, debe impedir la autorización operacional. Cuando se cumplan todos los requisitos exigidos, el trabajador podrá continuar sin esperar la revisión posterior del inspector.

Se deben distinguir el estado administrativo del vehículo, la vigencia documental, la evaluación automática del checklist, la aptitud operacional y el estado de revisión humana. Guardar el checklist o tener la revisión técnica vigente no acredita por sí solo la aptitud. Una revisión humana pendiente tampoco implica por sí sola que esté prohibido continuar.

Las [reglas empresariales de SEGEA](Reglas-Empresariales-SEGEA.md) consolidan los criterios internos confirmados y las decisiones aún abiertas. Su integración sigue pendiente.

- **F05. Implementación parcial.** Los nuevos vencimientos se ingresan por mes y año y rigen hasta el último día inclusive. Se conservan las fechas diarias y las evidencias históricas. Los avisos locales indican los días restantes y recuerdan informar a jefatura desde 30 días antes, como aproximación provisional al mes solicitado. Quedan pendientes el correo preestablecido, el rechazo automático por vencimiento y el correo a la administradora de contrato.
- **F06.** Cada vehículo requiere programación preventiva por kilometraje, aviso desde 600 km antes, tolerancia condicionada hasta 500 km de exceso y certificado de taller. Las correctivas son independientes.
- **F07.** Aplicar las diez causas de rechazo documentadas, incluido superar los 500 km de exceso. El trabajador debe informar inmediatamente y seleccionar otro vehículo adecuado. Una aprobación humana no puede anular un incumplimiento crítico.

El tratamiento de documentación desconocida y las acciones posteriores a un rechazo humano siguen pendientes. Los formularios recibidos son antecedentes para evaluar el alcance futuro. Se mantienen los 13 puntos actuales.

## Estado operacional calculado de vehículos

**Requisito solicitado por Constanza, pendiente de implementación.** Calcular el estado operacional a partir de las inspecciones aplicables, la documentación vigente, el odómetro, el objetivo preventivo explícito, las intervenciones preventivas y correctivas y las demás evidencias autorizadas del mismo vehículo. La disponibilidad requiere información suficiente y coherente. El diagnóstico de flota no concede autorización de salida.

Conservar por separado la situación administrativa y las acciones autorizadas de retiro de servicio y reincorporación, con responsable, motivo e historial. Un retiro debe seguir visible e impedir que el vehículo se ofrezca como disponible. La reincorporación exige recalcular la situación operacional. Conservar los valores manuales históricos sin convertirlos en pruebas de aptitud o de inicio de trabajos.

### Auditoría del flujo actual en c761f2b

- [VehicleForm](../mobile/src/components/vehicles/VehicleForm.tsx) inicializa el selector en Activo para altas y guarda el valor de [Vehicle.estado](../mobile/src/types/Vehicle.ts). La [tarjeta](../mobile/src/components/cards/VehicleCard.tsx), el listado, la ficha y la selección manual de Check-in presentan ese dato. El [motor F07](../mobile/src/services/operationalEvaluation.service.ts) evalúa condiciones de una inspección y todavía no ofrece un estado actual consolidado de flota.
- [Maintenance](../mobile/src/types/Maintenance.ts) documenta trabajos realizados. La fecha de inicio del [coordinador de cierre](../mobile/src/services/maintenanceWorkflow.service.ts) corresponde al registro recuperable. El [servicio de tareas](../mobile/src/services/task.service.ts) registra el inicio de una tarea. Ninguna de esas fechas acredita por sí sola el inicio físico de una intervención aún abierta.
- En el [listado vehicular](../mobile/app/vehicles/index.tsx) el botón administrativo de 65 × 65 se superpone a la esquina inferior derecha del contenido. El relleno inferior de 105 permite desplazar la última fila, pero las etiquetas intermedias cruzan la zona del botón. Se propone ubicar «Agregar vehículo» en el encabezado de la lista, fuera de las tarjetas, conservando permisos, acción y accesibilidad. Verificar durante todo el desplazamiento, con fuente ampliada, pantallas pequeñas, filtros y áreas seguras.

### Estados candidatos para confirmar

| Estado | Evidencia propuesta |
|---|---|
| Disponible | Requisitos aplicables acreditados, sin impedimentos y con habilitación administrativa. |
| Por vencer | Proximidad según avisos ya aprobados. Mostrar causa y plazo sin crear umbrales ni inferir aptitud. |
| En mantenimiento | Inicio efectivo acreditado de una intervención vigente. Programación, asignación o aviso por sí solos no bastan. |
| No apto | Incumplimiento crítico vigente y verificable según las reglas confirmadas. No añadir rechazos por cualquier incidencia correctiva. |
| Pendiente de verificación | Evidencia obligatoria ausente, ambigua, incompatible o insuficiente. Conservar visibles las causas críticas confirmadas. |

### Propuesta y decisiones pendientes

Separar la obtención autorizada de evidencias del cálculo. Devolver estado, motivos simultáneos, faltantes, referencias y momento de evaluación. Recalcular ante cambios relevantes y vencimientos sin alterar inspecciones históricas ni reemplazar su objetivo preventivo. Proyectar los motivos según los permisos del usuario. Para equipos, reutilizar el contrato de resultado y la presentación con fuentes y reglas propias.

Confirmar con SEGEA qué inspección corresponde y por cuánto tiempo, quién acredita inicio, suspensión y fin de taller, qué correctivas afectan la disponibilidad y qué evidencia permite levantar una incidencia. Definir la presentación cuando coincidan retiro, intervención abierta, vencimientos, tolerancia o fallas críticas, así como el tratamiento de los estados manuales existentes. No activar decisiones operacionales hasta definirlas y validarlas.

## Desplazamiento automático del checklist

**Requisito de experiencia de usuario aprobado por Constanza Alegría Ulloa.** Implementación pendiente junto con la ampliación del checklist.

- Al seleccionar una respuesta, desplazar suavemente la vista hasta el siguiente ítem sin responder. Si faltan observaciones, fotografías u otros campos obligatorios del ítem actual, mantenerlo visible y posponer el avance automático hasta completarlos.
- Permitir siempre el desplazamiento manual y la revisión y corrección de respuestas anteriores. Actualizar la barra de progreso dinámica al completar o corregir un ítem.
- Ofrecer retroalimentación háptica suave cuando esté disponible. El avance debe funcionar también sin ella.
- No omitir preguntas obligatorias. Al terminar, permitir revisar las respuestas y exigir una acción explícita para enviar la inspección.
- Mantener la compatibilidad con futuros checklists configurables de vehículos y equipos.

## Licencias del conductor en la ficha del trabajador

**Requisito futuro aprobado. Pendiente de implementación antes del sellado definitivo de R-PREV-05.** Centralizar las licencias y sus vencimientos en la ficha del trabajador. Distinguir el tipo de licencia, su número como texto, clase y fecha de vencimiento. Mantener separados los antecedentes municipales e internos, sin deducir los datos de uno a partir del otro.

1. Confirmar con SEGEA qué datos corresponden a cada tipo, las clases aplicables y el tratamiento de registros incompletos. Conservar los permisos administrativos de registro y actualización.
2. Al identificar inequívocamente al conductor, reutilizar los datos autorizados de su ficha sin pedir su transcripción. El nombre por sí solo no acredita la vinculación. Mantener separados al trabajador autenticado, al conductor y al validador. Al cambiar de conductor, desvincular los datos del anterior.
3. Antes de habilitar el sellado, verificar identidad, permisos, vigencia y procedencia. Conservar en cada inspección la evidencia histórica autorizada que se utilizó, con su fecha de captura y referencia de origen. Las renovaciones posteriores no deben modificarla. No reconstruir antecedentes ausentes ni introducir rechazos automáticos sin reglas confirmadas.

El ensayo de desarrollo mantiene la captura manual de datos ficticios. Este requisito no amplía los permisos del perfil ni acredita una firma.

## Permisos efectivos en el móvil

La sesión debe estar activa. El inspector aparece en el código aunque no figuraba en los tres perfiles originales. La matriz se refiere a los flujos móviles habituales.

| Operación | Trabajador | Inspector | Supervisor | Administrador |
| --- | --- | --- | --- | --- |
| Consultar vehículos | Sí | Sí | Sí | Sí |
| Crear o editar vehículos | No | No | No | Sí |
| Registrar inspección vehicular por check-in | Sí | No | No | No |
| Consultar inspecciones actuales | Propias | Todas | Todas | Todas |
| Consultar inspecciones históricas migradas | No | Sí | No | Sí |
| Revisar pendientes actuales | No | Sí | No | Sí |
| Consultar tareas en la pantalla de tareas | No | Todas | No | Todas |
| Administrar tareas, registrar mantenciones y acceder a sus documentos | No | No | No | Sí |
| Exportar PDF | Personal | Inspecciones | Operacional | General |
| Eliminar físicamente vehículos o inspecciones existentes | No | No | No | No |

La generación interna de tareas preventivas durante el check-in no otorga permisos de administración al trabajador. Solo el reporte general admite inventario de vehículos, tareas y miembros. Para equipos y miembros, los accesos del inicio varían por rol, pero no se acreditó una restricción equivalente en todas las pantallas y servicios.

## Identificación vehicular contextual aprobada en F09

Los cuatro roles pueden consultar y exportar patente, marca y modelo exclusivamente para inspecciones que ya pueden consultar. El inventario general de Reportes continúa reservado al administrador.

| Rol | Inspecciones actuales | Históricas migradas | Inventario general |
| --- | --- | --- | --- |
| Trabajador | Propias | Sin acceso | Sin acceso |
| Inspector | Todas | Autorizadas | Sin acceso |
| Supervisor | Todas | Sin acceso | Sin acceso |
| Administrador | Todas | Autorizadas | Autorizado |

En inspecciones anteriores sin instantánea se permite utilizar una asociación actual verificable y única, indicando «Ficha actual». Las migradas sin evidencia verificable conservan la indicación de información histórica incompleta. No se reconstruirá su identidad desde el inventario actual.

F09.4 guarda una [instantánea de identidad](03-BaseDeDatos.md) en las nuevas inspecciones y protege los datos originales durante las revisiones. La falta de datos descriptivos no añade bloqueos operacionales. La proyección de F09.3 prioriza la evidencia disponible. F09.5 presenta la identidad en las inspecciones pendientes de Reportes y F09.6 la incluye en las filas autorizadas del PDF.

## Reglas de seguridad y trazabilidad observadas

- Registrar el trabajador desde la sesión y conservar la identidad del revisor por separado. El kilometraje debe ser entero, no negativo y no inferior al anterior.
- Completar los puntos obligatorios. Justificar las condiciones distintas de `Bueno` e indicar el motivo de `No aplica`.
- Mantener separados el resultado automático provisional y la decisión humana. Guardar una inspección no autoriza la salida a terreno.
- Revisar solo registros actuales pendientes y sin revisión previa. La aprobación exige todos los puntos conformes y ausencia de rechazo automático. El rechazo exige motivo.
- Conservar registros históricos sin revisión posterior. La eliminación física de vehículos e inspecciones está bloqueada en el móvil. No se encontró una anulación auditada.

## Capacidades adicionales observadas

| Estado | Funciones |
| --- | --- |
| Implementado | Búsqueda de vehículos, control de kilometraje, tareas preventivas, correctivas manuales, documentos de mantención, recuperación de mantenciones, alertas calculadas y PDF por rol. |
| Parcial | Gestión de equipos sin identificación acreditada del inspector en el formulario, miembros sin correspondencia completa con cuentas, cambio de contraseña sin actualización acreditada, recuperación de inspecciones y generación automática de correctivas desde la interfaz. |
| Pendiente | Lectura de QR y NFC, checklist de equipos dentro de check-in, bandeja individual de tareas y sincronización móvil con la API. |

## Evidencia

- [Permisos de inspección](../mobile/src/utils/inspectionPermissions.ts) y [de reportes](../mobile/src/utils/reportPermissions.ts).
- [Pantalla de tareas](../mobile/app/%28tabs%29/tasks.tsx), [acciones de inicio](../mobile/src/components/common/home/QuickActions.tsx) y [servicio de vehículos](../mobile/src/services/vehicle.service.ts).
- [Validación del checklist](../mobile/src/services/inspectionWorkflowValidation.service.ts), [revisión](../mobile/app/inspections/%5Bid%5D/index.tsx) y [casos de uso](05-CasosDeUso.md).
- [API](04-API.md) para las diferencias de autorización del servidor.
