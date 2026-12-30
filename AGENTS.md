# SEGEA Control / FleetCheck

Estas instrucciones se aplican a todo el repositorio.

## Responsabilidad e idioma

1. La responsable del proyecto es Constanza Alegría Ulloa, estudiante de Ingeniería Civil Informática y Telecomunicaciones.
2. Mantén la documentación y la interfaz de usuario en español. Sigue las convenciones existentes del código.
3. Escribe los mensajes de commit en inglés siguiendo Conventional Commits. Por ejemplo, `fix(mobile): preserve inspection history`.

## Antes de comenzar

4. Al iniciar cada tarea, revisa `AGENTS.md`, `PROGRESS.md`, `README.md`, `docs/06-Roadmap.md` y la documentación técnica pertinente. Si falta un documento o está vacío, identifica esa limitación sin suponer su contenido.
5. Respeta las instrucciones específicas de `mobile/AGENTS.md`. Antes de escribir código móvil, consulta la [documentación de Expo SDK 54](https://docs.expo.dev/versions/v54.0.0/).

## Alcance y diseño

6. Limita los cambios a la tarea solicitada. No modifiques funcionalidades ajenas ni elimines datos históricos.
7. Prioriza la seguridad, la trazabilidad, la persistencia, los permisos por rol, la integridad de los datos y la recuperación ante errores.
8. No inventes requisitos de negocio. Consulta con la responsable las decisiones pendientes de confirmación antes de implementar cambios que dependan de ellas.
9. Reutiliza los servicios, componentes y patrones existentes antes de introducir nuevas implementaciones.

## Pruebas y cierre de cada bloque

10. Implementa pruebas automatizadas para las funcionalidades nuevas y las correcciones relevantes.
11. Antes de dar por terminado un bloque, ejecuta las comprobaciones de TypeScript, las pruebas correspondientes y `git diff --check`. Indica qué comprobaciones no pudiste ejecutar y por qué.
12. Distingue los resultados de las pruebas automatizadas de las validaciones reales en dispositivos. Registra por separado qué se comprobó en cada entorno.
13. Al finalizar cada bloque de trabajo, actualiza `PROGRESS.md` con los cambios, las pruebas realizadas, sus resultados y los pendientes.
14. Mantén los commits pequeños, coherentes y descriptivos. Al finalizar un bloque validado, solicita la aprobación de la responsable antes de preparar los commits y realizar el push a GitHub.

## Confidencialidad y estado funcional

15. Nunca publiques credenciales, secretos ni datos sensibles de los trabajadores o de la empresa.
16. Antes de declarar implementada una funcionalidad, comprueba su integración efectiva en el flujo correspondiente. Una pantalla, una estructura o un servicio aislado no bastan para acreditarla.

## Metodología híbrida de trabajo

17. Cuando Constanza autorice un bloque agrupado, continúa entre las intervenciones aprobadas sin exigir aprobaciones ni pruebas físicas intermedias. Comprueba cada intervención con pruebas técnicas pertinentes. Si surge un impedimento que requiera ampliar el alcance o decidir reglas pendientes, consulta antes de hacerlo.
18. Al terminar el grupo, realiza una revisión técnica consolidada, ejecuta la regresión completa y las comprobaciones estáticas y prepara una única guía de validación física. Distingue las pruebas realizadas de las pendientes en PROGRESS.md.
19. Mantén los experimentos aislados de producción, con datos de prueba controlados. La autorización de trabajo agrupado no autoriza publicar. Espera la aprobación definitiva del bloque antes de preparar commits o realizar push.
