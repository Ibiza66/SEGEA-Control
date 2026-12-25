# SEGEA Control · FleetCheck

Aplicación móvil para registrar inspecciones de vehículos, seguir incidencias y gestionar mantenciones de flota. El repositorio incluye también una API REST independiente en desarrollo.

**Referencia documental:** revisión estática del commit `7051c8b`. Se verificaron archivos, rutas y llamadas entre servicios. No se ejecutaron pruebas, aplicaciones ni servicios durante la auditoría. La mención de Android en el commit no acredita por sí sola una validación funcional.

## Estado del proyecto

La aplicación utiliza cuentas locales de prueba y guarda datos en el dispositivo. No se encontró consumo de la API desde el móvil. Arrancar el servidor no sincroniza los datos ni cambia la autenticación de la aplicación.

| Estado | Alcance |
| --- | --- |
| Implementado en código | Alta, búsqueda, detalle y edición de vehículos, check-in manual, checklist, revisión humana, tareas, mantenciones preventivas y correctivas manuales, alertas locales y exportación PDF por rol. |
| Parcial | Fotografías mediante referencias locales, permisos en equipos y miembros, vinculación de tareas con usuarios, recuperación de inspecciones y generación automática de correctivas desde la pantalla de check-in. |
| Pendiente o sin implementación encontrada | Lectura QR y NFC, autenticación móvil contra la API, sincronización remota y notificaciones push. |
| Verificado por inspección estática | El flujo visible guarda la inspección, actualiza el kilometraje e intenta sincronizar la tarea preventiva. El arranque contempla recuperar mantenciones pendientes. |
| Sin validación funcional en esta revisión | Compilación, resultados de pruebas, funcionamiento en dispositivos, documentos compartidos y conexión a MongoDB. |

**Seguridad y trazabilidad.** Registrar una inspección no autoriza la salida a terreno. Las reglas automáticas son provisionales. El móvil bloquea la eliminación física de vehículos e inspecciones existentes. La API actual permite operaciones de borrado y aplica permisos diferentes. Véanse las [restricciones de la API](docs/04-API.md) antes de considerar una integración.

## Estructura y tecnologías

| Ruta | Contenido |
| --- | --- |
| [mobile/](mobile/) | Expo SDK 54, React Native 0.81, React 19, TypeScript y Expo Router. Pantallas en `app/` y lógica de dominio en `src/`. |
| [mobile/scripts/tests/](mobile/scripts/tests/) | Pruebas de integración en Node.js, datos de prueba y simulaciones de módulos nativos. |
| [backend/](backend/) | Express 5, TypeScript, Mongoose 8, MongoDB, bcrypt y JWT. |
| [docs/](docs/) | Documentación técnica de la revisión. |

## Desarrollo local

Se necesitan Node.js y npm. Cada proyecto tiene su propio `package.json` y `package-lock.json`. Ejecutar cada bloque desde la raíz del repositorio en una terminal independiente. Los comandos se documentan para uso posterior.

### Aplicación móvil

Consultar [mobile/AGENTS.md](mobile/AGENTS.md) antes de escribir código móvil.

```powershell
cd mobile
npm ci
npm start
```

El manifiesto también define `npm run android`, `npm run ios`, `npm run web` y `npm run lint`. La presencia de estos comandos no acredita compatibilidad funcional en cada plataforma.

### API independiente

Para ejecutar el servidor se necesita una instancia de MongoDB y configurar `MONGODB_URI` y `JWT_SECRET` en el entorno. `PORT` es opcional y usa `3000` por defecto. Mantener los secretos fuera del repositorio.

```powershell
cd backend
npm ci
npm run dev
```

El backend también define `npm run build` para compilar y `npm start` para ejecutar el resultado compilado.

## Pruebas disponibles

Desde `mobile/`, cada suite de integración tiene un punto de entrada propio.

```powershell
node scripts/tests/authIsolation.integration.test.cjs
node scripts/tests/vehicleIsolation.integration.test.cjs
node scripts/tests/inspectionWorkflow.integration.test.cjs
node scripts/tests/legacyInspectionMigration.integration.test.cjs
node scripts/tests/correctiveTask.integration.test.cjs
node scripts/tests/reportPermissions.integration.test.cjs
node scripts/tests/pdfExport.integration.test.cjs
```

Las pruebas de lógica correctiva están en [correctiveMaintenance.test.ts](mobile/src/services/correctiveMaintenance.test.ts) y [correctiveTaskGenerator.test.ts](mobile/src/services/correctiveTaskGenerator.test.ts). No hay un script `npm test` en los dos manifiestos ni se identificó una suite propia del backend. Las simulaciones de almacenamiento y de módulos PDF no comprueban el comportamiento físico del dispositivo.

## Documentación técnica

1. [Requisitos originales, alcance actual y permisos](docs/01-Requisitos.md)
2. [Arquitectura y flujos de recuperación](docs/02-Arquitectura.md)
3. [Persistencia local, migraciones y modelos MongoDB](docs/03-BaseDeDatos.md)
4. [API REST y diferencias de autorización](docs/04-API.md)
5. [Casos de uso y excepciones](docs/05-CasosDeUso.md)

## Autoría

Constanza Alegría Ulloa · Ingeniería Civil Informática y Telecomunicaciones
