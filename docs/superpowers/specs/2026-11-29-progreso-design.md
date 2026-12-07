# Progreso: un dashboard que sale de los registros de entrenamiento

Diseño aprobado el 2026-11-29. Se construye en tres PRs encadenados: la base de datos y el hook, los cálculos puros y, al final, la pantalla.

## Por qué

La app guarda cada serie (peso, repeticiones, si se hizo) y cada entreno (inicio, fin, rutina), pero después no muestra nada de eso: al terminar un entreno sale un aviso y los datos quedan invisibles. Quien quiere saber si progresa tiene que anotarlo aparte.

Lo que se pidió: que cada persona **vea y mida su progreso por ejercicio en una gráfica, tomado de sus registros y sin anotar nada a mano**, en forma de dashboard, y que eso **la anime a volver a entrenar**. Las decisiones de qué mostrar y cómo se tomaron mirando apps como Hevy y Strong.

## Alcance

**Entra:** una pestaña nueva con la constancia de la semana, una gráfica del progreso por ejercicio con selector para cambiar de ejercicio, los récords recientes y los entrenos por semana.

**No entra (después):** ~~"la vez pasada" dentro de cada serie del entreno~~ (hecho después, en T2 de `odd/tasks/workout-logging-p0.md`), ~~un resumen con récords al terminar~~ (hecho después, en T3 del mismo documento), peso corporal o medidas, series por músculo, meta semanal editable, ver el progreso de un gymbro, notificaciones y libras.

**Anti-objetivos:** que alguien recién llegado vea una pantalla vacía o rota; números inventados (solo cuentan datos reales); gráficas sin contraste o con texto ilegible; que sea lenta.

## La pantalla

Pestaña **Progreso**, entre Rutinas y Gymbros, con el icono `chart-line`.

```
PROGRESO
┌ ESTA SEMANA ──────────────── 2 de 3 ┐
│ L  M  X  J  V  S  D                 │
│ ●  ·  ●  ·  ○  ·  ·      (○ = hoy)  │
│ 6 semanas seguidas                  │
│ [ Entrenar Pierna → ]               │  ← o "Continuar entreno" si hay uno abierto
└─────────────────────────────────────┘
┌ PROGRESO POR EJERCICIO ─────────────┐
│ [ Press banca ▾ ]                   │  ← abre una hoja con buscador
│ [1RM est. | Peso máx | Volumen]     │
│ [ 1 m | 3 m | 1 a | Todo ]          │
│ 92 kg   ▲ +6 kg en 3 meses          │
│  ┃            ●──● 92               │
│  ┃     ●──●──╯                      │  ← tocar o arrastrar: fecha + mejor serie
│  ┃ ●──╯                             │
│  └──────────────────────            │
│ Mejor 1RM 92 · Peso máx 80 · 80×5   │
│ Últimas sesiones                    │
│  28 nov   80×5 · 80×5 · 75×6        │
└─────────────────────────────────────┘
RÉCORDS RECIENTES (30 días)
 ★ Press banca   1RM est. 92 kg   28 nov  ›   ← al tocarlo, lo muestra en la gráfica
ENTRENOS POR SEMANA (12 semanas)
 ▃ ▅ ▅ ▇ ▅ ▇ ▇ ▅ ▇ ▇ ▅ █   ← la semana actual va en el color de acento
```

- **Selector de ejercicio:** una hoja inferior con buscador. Lista los ejercicios que la persona entrenó, el más reciente primero, cada uno con su último 1RM estimado y una flecha de tendencia. Al abrir la pantalla se muestra el ejercicio con más sesiones en los últimos 90 días; si hay empate, el más reciente.
- **Ejercicio sin peso** (dominadas, por ejemplo): cuenta así solo si **ninguna** de sus series válidas tuvo nunca un peso mayor que 0. Entonces las métricas son `Reps máx | Reps totales` y los récords se miden en reps máx. En cuanto aparece una serie con peso, se usan las métricas con peso para todo el historial, y las series en 0 quedan fuera del 1RM, el peso máx y el volumen (sí cuentan en las reps).
- **Estados:** mientras carga, esqueletos en las tarjetas. Si falla, aviso de error con "Reintentar". Con 0 entrenos: "Tu progreso aparecerá aquí" y un botón para empezar la rutina sugerida, o para crear una rutina si no hay ninguna. Con una sola sesión de un ejercicio: un punto y "Entrena esto otra vez para ver tu tendencia".

## Qué cuenta

- Solo los **entrenos terminados** de la propia persona.
- Solo las **series marcadas como hechas con repeticiones mayores que 0**. Un entreno sin ninguna serie hecha no cuenta.
- Las series de **calentamiento** no cuentan para volumen ni récords; las drop y al fallo sí (añadido con el tipo de serie, 2026-12-06).
- **1RM estimado** (fórmula de Epley): `peso × (1 + reps / 30)`; con 1 repetición es el peso mismo. El de la sesión es el mejor entre sus series.
- **Peso máx:** el mayor peso de la sesión. **Volumen:** la suma de peso × repeticiones de la sesión.
- Si un ejercicio aparece dos veces en un mismo entreno, cuenta como una sola sesión.
- **Récord:** una sesión que supera a todas las anteriores de ese ejercicio en 1RM estimado (en reps máx si no lleva peso). La primera sesión de un ejercicio no es récord. Se muestra un récord por sesión y ejercicio.
- **Semana:** de lunes a domingo, en la hora del teléfono. **Racha:** semanas seguidas con al menos un entreno, contadas hacia atrás; que la semana actual todavía no tenga entreno no rompe la racha.
- **Meta semanal:** el número de rutinas con ejercicios del split activo. Sin split activo solo se muestra el conteo ("2 entrenos"). La consulta de las rutinas del split activo devuelve `undefined` tanto mientras carga como cuando no hay split, así que el caso "sin split" se decide preguntando por el split activo.
- **Cambio en el rango:** el último valor del rango menos el primero.

## Gráficas

Siguen las reglas del skill de visualización de datos:

- **Línea** de 2px con uniones redondas, puntos de radio 4 o más con un anillo de 2px del color de la superficie, rejilla de 1px, marcas del eje Y en números redondos y fechas cortas en el eje X, proporcional al tiempo. Solo se etiqueta el último punto.
- **Toque:** tocar o arrastrar muestra una línea vertical que salta al punto más cercano y un tooltip con el valor primero, luego la fecha y la mejor serie. El área táctil es toda la gráfica.
- **Barras** de 24px como mucho, punta redondeada de 4px, base cuadrada y 2px de separación. La semana actual va en acento y el resto en gris. El valor solo se escribe sobre la semana actual; tocar una barra muestra "Semana del 3 nov · 3 entrenos".
- **Color:** el acento del tema (legible en claro y oscuro, y ya sigue el color de la rutina del día). Los textos usan los colores de texto, nunca el de la serie.
- **Accesibilidad:** cada gráfica lleva una descripción con el resumen ("1RM estimado de Press banca: de 86 a 92 kg en 3 meses"). Las listas de sesiones y de récords dan los mismos números sin ver la gráfica.
- **Al recargar** se conserva lo anterior, sin esqueleto ni saltos.

## Enfoques

**Datos.** *Elegido:* una función RPC nueva devuelve una fila por entreno y ejercicio con sus series hechas, y todos los cálculos viven en funciones puras de TypeScript. Sigue la convención del proyecto (casi todo va por RPC), se prueba con Jest en milisegundos y los datos que viajan son pocos para la escala actual. *Descartado:* leer las tablas con un select anidado (rompe la convención y los nombres traducidos habría que pedirlos aparte) y tablas de estadísticas mantenidas con triggers (rápidas de leer, pero mucho SQL que mantener para unas pocas personas).

**Gráficas.** *Elegido:* `react-native-svg` y dos componentes propios, uno de línea y otro de barras. Da control total sobre los colores y las reglas de arriba, y pesa poco. *Descartado:* una librería de gráficas con Skia (varios MB y dos módulos nativos) y dibujarlas con Views (frágil para la línea). *Costo:* `react-native-svg` es un módulo nativo, así que pide un APK nuevo; coincide con el que ya hace falta por las variantes de la app.

**Ubicación.** *Elegido:* pestaña propia, que se descubre mejor y sirve de destino para volver. *Descartado:* dentro de Perfil, como en Hevy: quedaría más escondido.

## Decisiones tomadas

1. Cinco pestañas: Progreso va entre Rutinas y Gymbros.
2. No hay pantalla aparte por ejercicio: todo va en el dashboard con el selector.
3. La meta semanal sale del split activo y todavía no se puede editar.
4. Solo cuentan las series marcadas como hechas, y no las de calentamiento.
5. El 1RM usa la fórmula de Epley; la primera sesión de un ejercicio no es récord.
6. La racha se cuenta en semanas, no en días.
7. Los datos los ve solo su dueño.
8. Solo kilogramos.

## Cómo se entrega

1. **Base de datos y hook.** La función de lectura es de tipo INVOKER (como `get_workout_exercises`): depende de RLS, no salta sus reglas. Es obligatorio quitarle el permiso a `anon`, porque los privilegios por defecto del esquema se lo darían. Una prueba SQL cubre que solo salen datos propios, de entrenos terminados y de series hechas, que los nombres vienen en español e inglés y el orden. Terminar un entreno invalida la caché del progreso.
2. **Cálculos puros** (1RM, sesiones, historial, récords, semanas, racha, escalas de las gráficas), probados con Jest sin interfaz.
3. **Pantalla:** las gráficas, la pestaña, los textos en ambos idiomas, pruebas de componentes y el recorrido de Maestro.

Una persona mantenedora debe aplicar la migración en producción antes de repartir el APK con la pantalla. Es aditiva y no toca datos.

## Lo que queda a quien construye

Los nombres exactos de archivos y funciones, los textos finales, el detalle visual de las gráficas dentro de las reglas anteriores y cómo simular `react-native-svg` en Jest si no renderiza solo.
