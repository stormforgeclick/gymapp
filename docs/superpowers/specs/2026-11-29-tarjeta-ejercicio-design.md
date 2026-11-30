# Tarjeta de ejercicio de la rutina: más legible y más cómoda

Diseño aprobado el 2026-11-29. Cambio pequeño: una pantalla (`/routine/[id]`), un PR.

## Por qué

Cada ejercicio de una rutina es una tarjeta que se puede reordenar. El nombre, la etiqueta del músculo y las acciones "Editar" y "Eliminar" compartían una fila, así que el título (de una sola línea) casi no cabía y los nombres del catálogo son largos. Debajo había una fila por serie, sin columnas alineadas, y la tarjeta crecía mucho.

Lo que se pidió: más **legibilidad** (nombres completos, menos peso visual) y más **comodidad** al reordenar.

## Decisiones

- **Tarjeta compacta.** Número de posición, título hasta en 3 líneas (los nombres más largos del catálogo rondan los 65 caracteres y con dos líneas todavía se cortaban; la mayoría cabe en una o dos) y, debajo, "Músculo · N series". No se muestran el peso ni las repeticiones en el modo normal (están al editar).
- **Asa a la izquierda.** Es lo único que arrastra, y arrastra casi al instante. El resto de la tarjeta queda libre para desplazar la lista y para tocarla. Antes había que mantener presionado en cualquier parte.
- **Tocar la tarjeta abre la edición.** Un chevron lo indica. "Eliminar" deja de estar siempre a la vista: vive dentro de la edición, al final, con la misma confirmación de antes.
- **Al arrastrar, las demás tarjetas no se atenúan.** El valor por defecto de la librería las dejaba al 50 %, justo cuando hay que leer dónde soltar.

## Qué no entra

- Vibración al tomar y soltar: pide `expo-haptics`, un módulo nativo nuevo.
- La lista de series de las rutinas compartidas, que usa el mismo componente de lectura y no cambia.

## Qué se mantiene

- El `testID` `routine-exercise-title` y el texto de accesibilidad "{nombre}, ejercicio {n} de {total}" de cada tarjeta: los usan los flujos de Maestro y `scripts/e2e.ts`.
- Las acciones de accesibilidad "Mover arriba" y "Mover abajo".

## Riesgos

- Cómo se siente el retraso del arrastre en el asa y el desplazamiento automático cerca de los bordes solo se comprueban con un build en un teléfono.
- `scripts/e2e.ts` arrastra con `adb`; ahora debe presionar el asa y no el centro de la tarjeta. Solo se puede probar con el emulador de Android.
- Quien ya mantenía presionado en la tarjeta tendrá que usar el asa; el aviso de la pantalla lo dice.
