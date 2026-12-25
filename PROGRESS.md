# SEGEA Control · Registro de avance

## Punto de continuación

**M5.7.6.6.7.4 — Consolidación de hallazgos de la validación funcional en Android**

- Commit de referencia: `7051c8b`.
- Estado: etapa abierta. Continuar desde los hallazgos F05 a F13 sin reiniciar el desarrollo ni cambiar la numeración histórica.
- Referencias: [estado del proyecto](README.md), [roadmap](docs/06-Roadmap.md) y [casos de uso](docs/05-CasosDeUso.md).

## F05 abierto · Decisión funcional confirmada

Antes de iniciar actividades, el trabajador debe completar el checklist. La aplicación deberá evaluar automáticamente los requisitos operacionales, impedir la autorización ante una falla crítica y permitir continuar cuando se cumplan todos los requisitos sin esperar la revisión del inspector.

La decisión distingue estado administrativo, vigencia documental, evaluación automática del checklist, aptitud operacional y revisión humana. La autorización sigue pendiente de implementación. SEGEA debe confirmar la clasificación crítica definitiva, el efecto de la revisión técnica vencida y las acciones posteriores a un rechazo humano.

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
