# 05 · Casos de uso

[Inicio](../README.md) · [Permisos por rol](01-Requisitos.md) · Referencia `7051c8b`

Los siguientes recorridos describen el código móvil. Los resultados son los previstos por las ramas inspeccionadas. No son actas de prueba ni acreditan ejecución en un dispositivo.

## CU-01 · Iniciar y cerrar sesión

**Parcial · Usuario de prueba activo.** El [ingreso](../mobile/app/login.tsx) consulta el [servicio local](../mobile/src/services/auth.service.ts). Si la cuenta coincide, guarda su identificador y el layout permite acceder a la aplicación. Al reiniciar, el servicio reconstruye la sesión. Al cerrar sesión elimina la referencia persistida y el usuario en memoria.

Si la sesión almacenada es inválida o la cuenta no está activa, se descarta. El usuario sin sesión que intenta acceder a una ruta privada se redirige al ingreso. El formulario de cambio de contraseña no acredita una actualización real de las cuentas.

## CU-02 · Consultar y mantener vehículos

**Implementado · Consulta con sesión activa y gestión administrativa.** Desde el [listado](../mobile/app/vehicles/index.tsx) se filtran vehículos y se abre el detalle. El administrador puede dar de alta o editar mediante el [formulario](../mobile/src/components/vehicles/VehicleForm.tsx). El servicio verifica permisos al ejecutar la modificación.

El [servicio vehicular](../mobile/src/services/vehicle.service.ts) rechaza eliminar físicamente un vehículo existente para conservar referencias de inspecciones, tareas y mantenciones. No debe describirse como un CRUD con borrado disponible.

## CU-03 · Realizar check-in manual

**Implementado en el recorrido manual · Trabajador activo.** Debe existir un vehículo seleccionable.

1. Buscar y seleccionar el vehículo en [selección manual](../mobile/app/check-in/manual/index.tsx).
2. Abrir el [checklist vehicular](../mobile/app/check-in/checklist/vehicle.tsx) e introducir un kilometraje entero no inferior al registrado.
3. Revisar los 13 puntos de la [configuración versionada](../mobile/src/config/vehicleChecklist.ts). Para cada punto seleccionar `Bueno`, `Malo`, `Con observaciones` o `No aplica`. Justificar toda respuesta distinta de `Bueno`. Se pueden seleccionar imágenes de la biblioteca si se concede permiso.
4. Revisar el resumen y confirmar. La pantalla toma la identidad del trabajador de la sesión, guarda la inspección pendiente y comprueba el registro persistido.
5. Actualizar el kilometraje e intentar sincronizar la tarea preventiva. La aplicación comunica el resultado automático y que sigue pendiente la revisión.

**Excepciones.** Un kilometraje inválido, una respuesta ausente o una justificación faltante bloquean el envío. Ante guardado incierto, la pantalla conserva el mismo ID en memoria para reintentar sin modificar los datos. Si solo falla la sincronización preventiva, indica informar al administrador y evitar repetir la inspección.

**Límite de seguridad.** El registro no autoriza la salida a terreno. Las reglas provisionales pueden devolver `Rechazada` por falla crítica, `Con observaciones` o `Por evaluar`. Incluso sin incidencias declaradas el código devuelve `Por evaluar`.

**Pendiente.** Las pantallas QR y NFC no implementan lectura. El [servicio recuperable](../mobile/src/services/inspectionWorkflow.service.ts) contempla puntos de control y tareas correctivas automáticas. No se encontró su ejecución completa desde esta pantalla.

## CU-04 · Consultar y revisar una inspección

**Implementado · Usuario activo con acceso al registro.** El [listado](../mobile/app/inspections/index.tsx) limita al trabajador a sus inspecciones actuales. El supervisor consulta las actuales. Inspector y administrador también pueden acceder al historial migrado.

1. Abrir el [detalle](../mobile/app/inspections/%5Bid%5D/index.tsx) y consultar respuestas, observaciones y fotografías disponibles.
2. Para decidir, el administrador o inspector debe tener una inspección actual pendiente y sin revisión previa.
3. Aprobar únicamente si todos los puntos tienen `cumple` igual a `true` y no hay rechazo automático. Para rechazar se exige un motivo.
4. El [servicio](../mobile/src/services/inspection.service.ts) comprueba la sesión y conserva la decisión, la identidad del revisor y la fecha.

Un registro histórico migrado es de consulta. Se bloquean una segunda revisión y la eliminación física de una inspección existente.

## CU-05 · Gestionar tareas e incidencias correctivas

**Implementado para gestión manual · Administrador.** Desde [crear tarea](../mobile/app/add-task.tsx) se registra una tarea general o correctiva. En la [bandeja de tareas](../mobile/app/%28tabs%29/tasks.tsx) se gestionan asignación, estado y observaciones. La eliminación depende de las condiciones de cada tarea. El inspector puede consultar todas las tareas.

Las tareas de mantención que requieren una mantención registrada siguen el registro del CU-06. El cálculo preventivo puede crear o actualizar una tarea según kilometraje y umbral del vehículo.

**Parcial.** Los miembros asignados no están vinculados de forma completa a usuarios autenticados. La bandeja no expone tareas personales al trabajador. El [generador de correctivas](../mobile/src/services/correctiveTaskGenerator.ts) existe, pero el check-in visible no acredita la creación automática de esas tareas.

## CU-06 · Registrar y recuperar una mantención

**Implementado · Administrador activo con vehículo y tarea de mantención compatibles.**

1. Abrir el [registro de mantención](../mobile/app/maintenance/create.tsx) desde la tarea. Su categoría determina si es preventiva o correctiva.
2. Registrar fecha, taller, kilometraje y trabajos. En la correctiva se exige describir la falla. En la preventiva se contemplan parámetros de intervalo.
3. Cuando corresponda, seleccionar documentos PDF, JPEG o PNG de hasta 20 MiB. El [servicio de documentos](../mobile/src/services/maintenanceDocument.service.ts) comprueba el archivo antes de abrirlo o compartirlo.
4. El [flujo de mantención](../mobile/src/services/maintenanceWorkflow.service.ts) valida referencias y kilometraje, guarda la operación pendiente, registra la mantención, aplica los cambios al vehículo, completa la tarea y reevalúa la preventiva.
5. Consultar el historial y los documentos desde las pantallas administrativas.

**Interrupción.** El [layout principal](../mobile/app/_layout.tsx) intenta completar una mantención pendiente con sesión administrativa activa. Si falla, advierte que no se registre otra hasta resolver el problema. La recuperación tras un cierre real no se probó.

## CU-07 · Gestionar equipos y miembros

**Parcial · Sesión activa.** Las [pantallas de equipos](../mobile/app/equipment/) permiten alta, consulta, edición y eliminación local. La [inspección de equipo](../mobile/app/equipment/inspection/create.tsx) selecciona un checklist según categoría y registra un estado pendiente con inspector fijo y fotos vacías. La ruta de equipos dentro del check-in sigue siendo una pantalla inicial.

Las [pantallas de miembros](../mobile/app/team/) mantienen el directorio local. Crear un miembro no crea automáticamente una cuenta. Los accesos visibles dependen del rol, pero no se identificó autorización uniforme en todas las operaciones de ambos módulos.

## CU-08 · Consultar alertas

**Implementado para cálculo local.** El [servicio de notificaciones](../mobile/src/services/notification.service.ts) carga vehículos y equipos, calcula diferencias de días y ordena avisos de revisión técnica, mantención y calibración. La [pantalla de notificaciones](../mobile/app/%28tabs%29/notifications.tsx) presenta avisos locales. No se encontró entrega push ni ejecución garantizada en segundo plano.

## CU-09 · Exportar un reporte PDF

**Implementado en código · Usuario activo.**

1. Abrir [reportes](../mobile/app/reports/index.tsx). El [alcance](../mobile/src/utils/reportPermissions.ts) es personal para el trabajador, de inspecciones para el inspector, operacional para el supervisor y general para el administrador.
2. Cargar inspecciones visibles. Solo el alcance general incluye inventario vehicular, tareas y miembros.
3. Solicitar la exportación. El [servicio PDF](../mobile/src/services/pdf.service.ts) verifica la sesión y la disponibilidad de compartición, genera un archivo temporal y solicita compartirlo.
4. Al terminar se intenta retirar el archivo temporal. Las copias compartidas externamente quedan fuera del control de la aplicación.

Un cambio de sesión o una opción de compartición no disponible puede interrumpir la exportación. La apariencia del PDF y el comportamiento del selector nativo no se verificaron en esta revisión.
