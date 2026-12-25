# 04 · API REST de SEGEA Control

[Inicio](../README.md) · Contrato observado en `7051c8b`

**Alcance de la verificación.** Se revisaron las rutas montadas en [app.ts](../backend/src/app.ts), los [controladores](../backend/src/controllers/) y los [servicios](../backend/src/services/). No se enviaron solicitudes ni se comprobó la conexión con MongoDB. La aplicación móvil no consume esta API en el código inspeccionado.

## Acceso

[server.ts](../backend/src/server.ts) usa `PORT` o el puerto `3000`. En desarrollo local la base predeterminada es `http://localhost:3000`. Las rutas se montan directamente, sin prefijo global de versión. Express procesa cuerpos JSON.

- **Público** permite acceder sin middleware de autenticación.
- **JWT** indica que se aplica [authenticate](../backend/src/middleware/auth.middleware.ts). El cliente envía el token en la cabecera `Authorization` con el formato `Bearer <token>`.
- **ADMIN** añade [authorize](../backend/src/middleware/role.middleware.ts) con el rol administrativo. Los otros roles declarados son `WORKER` e `INSPECTOR`. No existe un rol de supervisor en el modelo.

## Rutas verificadas en código

### Servicio y autenticación

| Método | Ruta | Acceso | Operación y respuesta prevista |
| --- | --- | --- | --- |
| GET | `/` | Público | Mensaje de estado del servidor. No comprueba por sí solo la salud de cada dependencia. |
| POST | `/auth/register` | Público | Registro con `nombre`, `apellido`, `correo` y `password`. Respuesta 201 con mensaje y usuario. |
| POST | `/auth/login` | Público | Recibe `correo` y `password`. Respuesta 200 con mensaje, token y usuario. |
| GET | `/auth/me` | JWT | Devuelve el usuario que el middleware adjuntó a la petición. |
| GET | `/auth/admin` | ADMIN | Mensaje demostrativo de autorización. No gestiona cuentas. |

El [servicio de autenticación](../backend/src/services/auth.service.ts) emplea bcrypt y genera un JWT al iniciar sesión. El registro admite un campo opcional `role` y usa `WORKER` por defecto. La ruta pública no muestra una restricción administrativa para asignar ese campo. Es un riesgo pendiente de revisión.

### Recursos de negocio

Cada par de método y ruta de la tabla corresponde a una operación montada en [routes/](../backend/src/routes/). `:id` identifica un documento del recurso.

| Método | Vehículos | Inspecciones | Ítems de checklist |
| --- | --- | --- | --- |
| GET | `/vehicles` · JWT | `/inspections` · JWT | `/checklist-items` · JWT |
| GET | `/vehicles/:id` · JWT | `/inspections/:id` · JWT | `/checklist-items/:id` · JWT |
| POST | `/vehicles` · ADMIN | `/inspections` · JWT | `/checklist-items` · ADMIN |
| PUT | `/vehicles/:id` · ADMIN | `/inspections/:id` · JWT | `/checklist-items/:id` · ADMIN |
| DELETE | `/vehicles/:id` · ADMIN | `/inspections/:id` · JWT | `/checklist-items/:id` · ADMIN |

### Campos declarados por los servicios

| Recurso | Creación | Actualización |
| --- | --- | --- |
| [Vehículo](../backend/src/services/vehicle.service.ts) | `patente`, `marca`, `modelo`, `anio` numérico, `tipo`, `empresa` | Subconjunto de los campos de creación. Se comprueba la duplicación de patente. |
| [Inspección](../backend/src/services/inspection.service.ts) | `vehicle` e `inspector` como identificadores, `observaciones` opcional. Se comprueba que existan el vehículo y el usuario. | `observaciones` y/o `estado`. El modelo admite `PENDIENTE`, `EN_PROCESO`, `COMPLETADA`. |
| [Ítem](../backend/src/services/checklistItem.service.ts) | `nombre`, `categoria`, `obligatorio` booleano, `tipoVehiculo` | Subconjunto de los campos de creación. |

Los tipos TypeScript describen las entradas previstas. No acreditan por sí mismos el filtrado en ejecución de todos los campos recibidos. Las actualizaciones de estos recursos activan `runValidators` en Mongoose.

### Respuestas de los recursos

| Operación | Código previsto | Cuerpo observado en los controladores |
| --- | --- | --- |
| Listar | 200 | `total` y un arreglo bajo `vehicles`, `inspections` o `items`. |
| Consultar por ID | 200 | Documento directamente. |
| Crear | 201 | `message` y `vehicle`, `inspection` o `item`. |
| Actualizar | 200 | `message` y el recurso actualizado. |
| Eliminar | 200 | `message`. |

Los errores previstos incluyen 401 por autenticación inválida, 403 por rol insuficiente, 404 por recurso inexistente, 409 por duplicados como correo o patente y 500 por fallos internos. Los controladores capturan errores y pueden devolver `message` directamente. El [middleware de errores](../backend/src/middleware/error.middleware.ts) también contempla `success: false`. No se acreditó un formato uniforme para todas las respuestas.

## Restricciones y brechas de integración

- **Identidad.** El registro y el ingreso devuelven documentos de usuario. No se confirmó la exclusión de todos los campos sensibles ni la aplicación uniforme de `activo`. No publicar respuestas reales de autenticación en la documentación.
- **Inspecciones.** Las cinco rutas requieren autenticación. No se encontró filtrado por trabajador ni control equivalente a la revisión exclusiva por administrador o inspector. El identificador de inspector proviene de los datos de creación.
- **Trazabilidad.** El servidor implementa eliminación física de vehículos e inspecciones. El móvil la bloquea. No se deben interpretar estas rutas como autorización para borrar el historial operativo.
- **Modelo.** Los estados y respuestas no equivalen al [modelo móvil](03-BaseDeDatos.md). `InspectionAnswer` tiene esquema sin ruta específica montada.
- **Módulos pendientes.** Los controladores y rutas de `equipment`, `task` y `user` están vacíos. No se encontraron endpoints de mantenciones, documentos, reportes PDF, notificaciones o sincronización móvil.
