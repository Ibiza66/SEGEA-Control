# F07 · Validación agrupada del checklist R-PREV-05 v.7 en Android

## Intervenciones 4 y 5 · Validación física y ajustes posteriores

Constanza confirmó en Android los campos adicionales, el cambio de conductor, la independencia de las acreditaciones, la persistencia y el reinicio. Los controles de formato automático y la escala experimental se incorporaron después de esa comprobación.

### Ajustes comprobados en Android

Constanza confirmó resultados satisfactorios en los siguientes escenarios del ensayo autenticado.

- [x] Inserción automática de separadores en fechas y horas.
- [x] Detección de valores inválidos y corrección de los datos.
- [x] Funcionamiento visual del selector de combustible y conservación de la lectura anterior.

La escala de combustible sigue siendo experimental. Quedan abiertas las decisiones sobre obligatoriedad, acreditaciones, licencias, daños, responsable, validador y firmas.

### Variantes adicionales pendientes de comprobación específica

Las casillas abiertas incluyen pasos de preparación ya comprobados. Solo se marcarán completas cuando se confirmen todas sus variantes.

- [ ] Usar el ensayo autenticado. En fecha de inspección, gases, ambos vencimientos de faena y las dos licencias comprobar teclado numérico y escritura de 29022028 como 29-02-2028. Editar el día y mes, pegar una fecha, borrar hasta dejar el campo vacío y verificar el aviso con 29022027.
- [ ] Escribir 0905 y 0000 en hora. Verificar 09:05 y 00:00, corregir minutos, borrar y probar 2400 y 1260. Confirmar que el número de licencia mantiene sus ceros iniciales sin separadores añadidos.
- [ ] Si existe un borrador con lectura libre anterior, comprobar que aparece literalmente y no preselecciona un nivel. Ensayar E, 1/4, 1/2, 3/4, F y Sin indicar. Distinguir E de la ausencia de lectura. Revisar el indicador y el texto con fuente ampliada.
- [ ] Guardar, revisar, reabrir y cambiar de vehículo. Comprobar que el selector y las fechas pertenecen al borrador correcto y que cambiar o quitar el nivel no borra el texto anterior. Probar el reinicio solo en un borrador de prueba prescindible.

### Recorrido inicial de referencia

Usar el [inicio con Expo Go](#abrir-en-expo-go), pasos 1 a 4. Entrar con la cuenta de trabajador de prueba. Desde Check-in manual, abrir Toyota Hilux AA-BB-11 y **Ensayo · Borrador local v.7**. Usar exclusivamente nombres, licencias y datos ficticios. No pulsar Iniciar Check-in para esta ronda. Registrar dispositivo, versiones, resultado y cualquier incidencia sin adjuntar información personal.

- [ ] Abrir un borrador anterior si está disponible. Verificar que conserva las respuestas y que los campos adicionales no se completaron retroactivamente. Comparar patente, trabajador, creación del borrador y lectura de ficha. La lectura observada y la fecha y hora declaradas deben poder quedar vacías.
- [ ] Desplegar mantención y documentación. Contrastar última mantención, próximo kilometraje, permiso, SOAP, revisión técnica y unidades de extintor con los datos disponibles. Comprobar el tratamiento de ausencias y la distinción entre fecha diaria y mes de revisión técnica. No modificar la ficha para preparar datos.
- [ ] Probar fecha 29-02-2027 y corregir a 29-02-2028. Probar 24:00 y 00:00. Registrar una lectura de prueba, emisión de gases y dos faenas con vencimientos diferentes. Cambiar la primera y comprobar que solo se retira su fecha.
- [ ] Comprobar que el conductor empieza sin elegir. Elegir **Soy el conductor**, escribir una licencia ficticia con ceros iniciales y sus vencimientos. Cancelar y luego confirmar el cambio a **Otra persona**. Verificar que se retiran las licencias anteriores. Cambiar el nombre y comprobar la desvinculación. No debe aparecer un validador ni una firma automática.
- [ ] En G26 añadir respuesta, nota, foto y verificación. Al final del formulario describir daños, combustible y observaciones generales. Revisar los paneles en lectura, volver a editar y comprobar que la nota general no sustituye a la de G26. Revisar teclado, legibilidad, desplazamiento y accesibilidad.
- [ ] Esperar **Guardado local**, reiniciar Expo Go y comprobar la recuperación. Abrir Ford Ranger CC-DD-22 y verificar el aislamiento. Regresar al Toyota, cancelar el reinicio y luego confirmarlo solo en el borrador de prueba. Verificar que se limpien declaraciones y respuestas sin perder la identidad ni modificar el Ford, el odómetro, las inspecciones o las tareas.
- [ ] Confirmar que la demo en memoria sigue separada y que el acceso habitual mantiene los 13 puntos. Salir sin enviar. Registrar cualquier escenario no reproducido como pendiente.

## Intervenciones 1 a 3 · Resultados en Android

El 30/12/2026 Constanza confirmó resultados satisfactorios en los escenarios realizados con la interfaz compartida y el ensayo autenticado.

- [x] Navegación tras corregir el avance automático y persistencia de los borradores.
- [x] Rediseño compacto de la revisión final.
- [x] Cancelación del reinicio sin descartar el borrador.
- [x] Confirmación del reinicio y persistencia posterior.
- [x] Aislamiento entre vehículos, incluido el reinicio del borrador actual.

### Verificaciones adicionales pendientes

- [ ] Comprobar TalkBack, avance manual con lector de pantalla, háptica, otras pantallas y tamaños de fuente.
- [ ] Verificar el bloqueo del reinicio durante una escritura en curso y repetir ante interrupciones y cambios de sesión en el dispositivo.
- [ ] Comprobar por separado los permisos de cámara y galería, la conservación del original y la recuperación de adjuntos.
- [ ] Completar el recorrido integral de las 60 comprobaciones y las variantes de aplicabilidad en ambos modos.

### Recorrido agrupado

Usar un entorno local de desarrollo con las fichas de ejemplo originales. No usar datos personales ni fotografiar personas, documentos o patentes. Registrar dispositivo, versión de Android y Expo Go, tamaño de fuente y resultado por paso. El recorrido sirve para repetir la prueba. Las casillas abiertas incluyen variantes que no se han confirmado en su totalidad. Los antecedentes de la demostración en memoria corresponden a versiones anteriores.

1. Seguir los pasos 1 a 4 de [Abrir en Expo Go](#abrir-en-expo-go). Mantener Metro en ejecución durante ambas pruebas.
2. **Interfaz compartida.** En el acceso, abrir **Demo · Checklist vehicular** sin iniciar sesión. Esta demostración conserva requisitos simulados y descarta las respuestas al salir.
   - [ ] Repetir Bueno, Malo, No Aplica y Falta Colocar / Implementar. Revisar el bloqueo del avance por campos obligatorios simulados, Continuar, teclado, desplazamiento, corrección, iconos, progreso, revisión y navegación directa. Repetir G06, G26 y G27. Salir y confirmar que la demo vuelve vacía.
3. **Borrador persistente.** Entrar con la cuenta de prueba de trabajador. En Check-in, seleccionar manualmente Toyota Hilux AA-BB-11. En la ficha pulsar **Ensayo · Borrador local v.7**, debajo de **Iniciar Check-in**. Confirmar la cabecera ENSAYO con la patente. Solo funcionan las fichas originales de ejemplo 1 y 2. Si faltan o fueron modificadas, no alterar fichas reales para habilitar la prueba.
   - [ ] Repetir en ambos modos con avance automático habilitado y sin TalkBack. En G02 y G05, con la siguiente pregunta sin responder, comprobar que solo **Bueno** avanza automáticamente. Probar **Malo o No Funciona**, **No Aplica** y **Falta Colocar / Implementar**. La pregunta debe permanecer visible durante la edición y el guardado. Completar los campos exigidos en la demo y pulsar **Continuar** para pasar a G03 o G06.
   - [ ] Escribir una nota ficticia, responder varias preguntas rápidamente y cambiar la aplicabilidad especial. Comprobar 49/60, Ir a primera pendiente, revisión y edición. Avanzar no acredita completitud cuando falta definición empresarial. No hay envío.
   - [ ] Esperar **Guardado local** antes de cerrar. Reabrir desde la misma ficha, reiniciar Expo Go y repetir. Contrastar con Ford Ranger CC-DD-22. El segundo borrador debe ser independiente.
   - [ ] Cerrar sesión. Verificar que otros roles no tengan el acceso y que el trabajador recupere su propio borrador al volver. Comprobar que **Iniciar Check-in** sigue mostrando el provisional de 13 puntos y salir sin enviarlo.
4. **Fotos y trazabilidad.** En el ensayo, usar G06, G26 y G27 con Malo. Alternar Sí, No y No verificado por separado para luz y alarma, parabrisas, aire y calefacción.
   - [ ] Probar cámara y galería por separado, cancelar, denegar permisos cuando Android los solicite y volver a intentar. Adjuntar JPEG o PNG de prueba, comprobar miniaturas y observaciones tras reiniciar. Retirar una foto y confirmar que el original de galería permanece.
   - [ ] Editar una verificación y después una nota. Comprobar que las demás se conservan. Cancelar y luego confirmar la corrección de G26 a Bueno. Reabrir y verificar que G26 queda sin sus adjuntos anteriores y que G06 y G27 siguen intactas.
   - [ ] Ante una interrupción, contrastar con el último guardado confirmado. Si aparece **Sin confirmar**, reintentar. Si persiste, salir solo tras aceptar la pérdida de cambios locales y releer la copia persistida. No borrar datos de Expo Go. Si falta una foto o falla la lectura, el ensayo debe advertir y conservar los registros.
   - [ ] Comprobar que no se hayan generado inspecciones, tareas, cambios de kilometraje ni autorizaciones. Repetir con TalkBack, fuente ampliada, pantalla pequeña y háptica. Registrar como pendientes los escenarios que no se puedan reproducir.

## Antecedentes de la demostración en memoria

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
