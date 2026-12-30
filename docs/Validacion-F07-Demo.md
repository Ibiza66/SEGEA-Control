# F07 · Demostración del checklist R-PREV-05 v.7 en Android

**Dos rondas físicas en Android con resultados satisfactorios en los escenarios comprobados.** Sexto bloque de M5.7.6.6.7.4. La demo permite ensayar la interfaz con las 49 comprobaciones generales y las 11 especiales. Las exigencias de campos son ejemplos de interacción y siguen pendientes de definición empresarial.

En la primera versión, Constanza confirmó en Android la selección de respuestas, el avance automático al elegir Bueno, los requisitos complementarios, la incorporación de fotografías, el avance mediante Continuar, la corrección de respuestas, el contador de progreso y el cambio de aplicabilidad entre 49 y 60 preguntas.

## Segunda ronda física en Android

Constanza confirmó los siguientes resultados del rediseño en la configuración probada.

- [x] Encabezado compacto y opciones de respuesta sin palabras cortadas.
- [x] Colores e iconos diferenciados para las cuatro respuestas.
- [x] Campos obligatorios antes de los opcionales.
- [x] Incorporación de fotografías y visualización de miniaturas.
- [x] Desplazamiento automático y avance mediante Continuar.
- [x] Botón Revisar con icono de ojo.
- [x] Contadores compactos de completas, incompletas y sin responder con fondos diferenciados.
- [x] Acceso directo desde la revisión a Luces Giro (G04).
- [x] Avance automático de Luces Giro a Luz Freno (G05).
- [x] Regreso a Luces Altas (G01) mediante Primera pendiente.

## Evidencias físicas · Validación parcial en Android

Constanza confirmó en un dispositivo Android los siguientes escenarios de la demo.

- [x] G06. Verificar por separado la luz de retroceso y la alarma sonora.
- [x] G27. Verificar por separado el aire acondicionado y la calefacción.
- [x] G06, G26 y G27. Incorporar fotografías y observaciones, editar las verificaciones y conservar los demás campos.
- [x] G26. Cambiar de «Malo o No Funciona» a «Bueno» y comprobar que se eliminan las evidencias obsoletas de G26, se conserva G27 y se mantiene el contador de progreso.

### Comprobaciones físicas pendientes

Abrir la demo según los pasos de abajo. Para llegar directamente a una pregunta, pulsar **Revisar** y tocar su fila. Las verificaciones son opcionales. «Sí» indica que se observó la falla descrita. «No» la descarta explícitamente y «No verificado» deja el dato sin registrar.

- [ ] G01 a G05. Elegir «Malo o No Funciona». Probar los tres valores sin alterar la respuesta. Comprobar que aún se exigen nota y foto de prueba. Añadir ambas, cambiar la verificación y pulsar **Continuar**. Revisar la conservación de los adjuntos y el avance.
- [ ] G06. En **Revisar**, comprobar los textos de ambas verificaciones. Pasar la alarma a «No verificado» y comprobar que la luz sigue en «No».
- [ ] G26. Cancelar el cambio y comprobar que se mantiene el detalle. Tras confirmar el cambio a «Bueno», verificar el avance y abrir **Verificación física, nota o foto** al regresar. «Sí» debe estar deshabilitado.
- [ ] G27. Activar y desactivar equipamiento especial y comprobar la conservación del detalle en la revisión con 49 y 60 preguntas.
- [ ] Probar «No Aplica» sin controles físicos y «Falta Colocar / Implementar» con detalle obligatorio independiente. Comprobar que G07 y las preguntas especiales no reciben los nuevos controles.
- [ ] Revisar con fuente ampliada y TalkBack el nombre de la pregunta, la selección y el estado deshabilitado. Cerrar y reabrir la demo. Confirmar que se descartan los datos de prueba y no se generan registros ni autorizaciones.

## Abrir en Expo Go

1. Usar un teléfono Android con [Expo Go compatible con SDK 54](https://expo.dev/go?device=true&platform=android&sdkVersion=54) y conectar el equipo de desarrollo y el teléfono a la misma red Wi-Fi.
2. En PowerShell, desde la raíz del repositorio con las dependencias ya disponibles, ejecutar

   ```powershell
   Set-Location .\mobile
   npm run start -- --go
   ```

3. Mantener abierta la terminal. En Expo Go, elegir la opción para escanear el QR de la terminal. Si no conecta, verificar la red local, el acceso de Expo a la red privada y la compatibilidad de SDK. Consultar la [guía de inicio de Expo](https://docs.expo.dev/get-started/start-developing/).
4. Desde la bienvenida, pulsar **Iniciar sesión**. Si existe una sesión abierta, cerrarla desde el perfil para llegar al acceso. El inicio habitual de la aplicación conserva su carga de datos y recuperación. Usar un entorno de prueba.
5. Sin introducir credenciales, pulsar **Demo · Checklist vehicular** debajo del botón de acceso. Verificar la cabecera **DEMO · R-PREV-05 v.7**. El Check-in habitual conserva los 13 puntos. No usarlo para esta prueba.
6. Usar únicamente texto ficticio y fotografías de objetos sin personas, patentes ni documentos. La demo mantiene respuestas y referencias en memoria. Expo o Android pueden conservar archivos temporales y las imágenes originales de la galería permanecen en el dispositivo.
7. Para salir, pulsar la X o Atrás desde el formulario y confirmar **Salir**. Para detener Metro, pulsar Ctrl+C en la terminal.

## Comprobaciones físicas pendientes

Registrar el dispositivo, versión de Android y Expo Go, tamaño de texto, resultado observado y cualquier incidencia. Los pasos ya probados sirven como preparación para los escenarios adicionales.

- [ ] **Inicio.** Confirmar que el encabezado compacto conserva la identificación de demo, el botón Revisar y la X. Verificar cero respuestas y cero completas de 49 activas, con equipamiento especial por decidir y sin respuestas seleccionadas.
- [ ] **Distribución.** Repetir en otros tamaños de pantalla y de fuente. Comprobar que «Funciona» e «Implementar» se leen completas y que los contadores se adaptan sin recortes.
- [ ] **Resumen.** En una sesión nueva, responder Bueno en G01 y Malo o No Funciona en G02 sin añadir datos. Seleccionar Revisar. Esperar 1 completa, 1 incompleta y 47 sin responder. Tocar G02, completarla y comprobar 2, 0 y 47. Activar la sección especial y comprobar 2, 0 y 58. Editar E01 y comprobar que G01 no cambia.
- [ ] **Retroalimentación háptica.** En Luces Altas, seleccionar Bueno. Verificar vibración suave si está disponible. Repetir con vibración desactivada.
- [ ] **Cámara.** Probar denegación y concesión de permiso, cancelación y captura. Verificar que se conserva la respuesta en caso de error.
- [ ] **Galería.** Probar por separado la selección y la cancelación, así como acceso limitado o denegado si el sistema ofrece esas opciones. Registrar si el selector funciona sin solicitar permiso general.
- [ ] **Malo o No Funciona.** Escribir espacios y luego una nota de prueba. Quitar la última imagen debe volver a dejar incompleta la respuesta y detener el avance.
- [ ] **No Aplica.** Comprobar que requiere justificación de prueba y que no modifica la aplicabilidad de la sección.
- [ ] **Falta Colocar / Implementar.** Verificar que un detalle en blanco mantiene el ítem incompleto. Escribir un detalle y pulsar Continuar. No debe aparecer una decisión de aptitud.
- [ ] **Correcciones.** Cambiar una respuesta con datos adjuntos. Cancelar debe conservarlos. Confirmar debe quitar los datos anteriores y actualizar el progreso. Comprobar el desplazamiento manual, la desactivación del avance automático y el salto a la primera pendiente.
- [ ] **Especial.** Acceder desde el atajo inicial. Elegir Aplica y comprobar 60 preguntas activas, con numeración especial del 1 al 11. Responder una y cambiar a No aplica. Cancelar primero y después confirmar. Deben quedar las 49 generales intactas. Volver a Aplica sin recuperar respuestas descartadas. Probar Por decidir.
- [ ] **Revisión final.** Abrir desde Revisar o desde el final del formulario. Verificar omisiones, datos, fotos y cambio de aplicabilidad. Tocar una fila intermedia y otra sin responder. Comprobar la posición, el texto y el progreso al regresar.
- [ ] **Final del recorrido.** Completar 49 con especial pendiente y comprobar que se solicita decidir. Probar 49 de 49 con la sección excluida y 60 de 60 con la sección activa. La última respuesta no envía, no abre automáticamente la revisión y no autoriza la salida.
- [ ] **Ergonomía.** Probar pantalla pequeña, fuente ampliada, teclado abierto, navegación por gestos y tres botones. Revisar el primer y último elemento, las áreas seguras, los textos largos y la fluidez al tocar varias respuestas rápidamente.
- [ ] **Accesibilidad.** Probar TalkBack, orden de foco, etiquetas y selección anunciada. Con lector activo, comprobar avance manual. Con movimiento reducido, comprobar los saltos sin animación. Probar también sin vibración.
- [ ] **Aislamiento.** Cancelar la salida y después confirmarla. Reabrir en blanco. Comprobar que no se crearon inspecciones ni tareas y que las fichas vehiculares no cambiaron por las acciones de la demo. No confundir la recuperación ordinaria de operaciones previas al iniciar la aplicación con actividad de esta vista.
