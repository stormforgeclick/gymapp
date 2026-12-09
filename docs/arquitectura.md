# Arquitectura

Cómo está armada la app y dónde poner cada cosa. Si es tu primer día, haz antes [empezar.md](empezar.md).

## Qué es Gymbro

Una app móvil para planear y registrar entrenamientos de gimnasio, con una capa social. Estos son los conceptos que verás en el código:

| Concepto | Qué es |
|---|---|
| **Split** | Un plan de entrenamiento (por ejemplo "Push/Pull/Legs"). Cada persona tiene varios y **uno activo**. Tiene privacidad propia. |
| **Rutina** | Un día del split. Tiene un color, un orden y una lista de ejercicios. |
| **Ejercicio de rutina** y **serie** | Un ejercicio del catálogo dentro de una rutina, con sus series planeadas (repeticiones y peso). |
| **Entrenamiento** (`workout`) | Una sesión real. Se crea copiando una rutina y se va completando serie por serie. Solo puede haber uno sin terminar por persona. |
| **Gymbro** | Un amigo: se envía una solicitud, se acepta, y entonces se pueden ver rutinas compartidas. |
| **Catálogo** | Los ~1300 ejercicios con nombre, músculos, equipo, imagen y GIF, en español e inglés. |
| **Privacidad** | `private`, `gymbros` o `public`, tanto en el perfil como en cada split. |

Las tablas de **entrenadores** (`trainer_*`, `user_roles`) existen en la base, pero la app todavía no tiene pantallas para ellas.

## Stack

| Qué | Con qué |
|---|---|
| App | Expo SDK 57, React Native 0.86, React 19 con React Compiler activado |
| Navegación | Expo Router (rutas por archivos, rutas tipadas) |
| Datos del servidor | `@tanstack/react-query` sobre `@supabase/supabase-js` |
| Backend | Supabase: Postgres con RLS y funciones RPC, Auth y Storage (la app sube avatares; las imágenes y GIF del catálogo también se sirven desde ahí) |
| Interfaz | Componentes propios en `src/components/ui`, `@gorhom/bottom-sheet`, `react-native-reanimated`, `react-native-sortables`, `react-native-svg` (gráficas) |
| Lenguaje | TypeScript en modo `strict` |
| Pruebas | Jest + `jest-expo` + Testing Library, pruebas SQL, Maestro (E2E) |

> **Importante:** esta versión de Expo cambió bastante. Antes de escribir código que dependa de Expo, lee la documentación de la versión exacta: <https://docs.expo.dev/versions/v57.0.0/> (lo pide también `AGENTS.md`).

## Mapa del código

```
src/
  app/               Rutas de Expo Router. Archivos finos: importan una vista y nada más.
  views/<Feature>/   Cada pantalla: index.tsx, components/, hooks/, utils/ (solo lo suyo).
  components/ui/     Piezas de interfaz reutilizables: Button, TextField, Sheet, Skeleton…
  components/charts/ Gráficas (LineChart, BarChart) dibujadas con react-native-svg. Solo dibujan
                     y avisan dónde se tocó; la geometría está en lib/chart.
  hooks/api/<dominio>/
                     Acceso a datos de un dominio: queries.ts + index.tsx (+ cache.ts).
  hooks/             Hooks transversales: tema, useStartRoutineWorkout, useDebounce.
  providers/         Auth, Preferences, Accent, Toast, Dialog.
  i18n/              es.ts (fuente de verdad), en.ts, translate.ts, index.ts (useT).
  lib/               Funciones puras, sin React: color, text, errors, suggestRoutine,
                     progress, weeks, chart…
  constants/theme.ts Tokens de diseño: colores, espacios, tipografía.
  types/database.ts  GENERADO desde la base. No se edita a mano.
  test-utils/        Fábricas de datos para pruebas.
```

Regla práctica: **la lógica que se puede probar sin React va a `src/lib` o a un `utils/` junto a la pantalla**, no dentro del componente. Así se prueba con Jest en milisegundos (ver [pruebas.md](pruebas.md)).

## Rutas y pantallas

Las rutas viven en `src/app` y cada una importa su vista de `src/views`:

| Ruta | Vista | Para qué |
|---|---|---|
| `/` | `src/app/index.tsx` | Redirige a `/(tabs)` si hay sesión o a `/login` si no |
| `/login`, `/register` | `Auth/LoginView`, `Auth/RegisterView` | Entrar y crear cuenta |
| `/(tabs)` (Inicio) | `Home` | Rutina sugerida del día |
| `/(tabs)/routines` | `Routines` | Rutinas del split activo y cambio de split |
| `/(tabs)/progress` | `Progress` | Tu progreso: la semana, una gráfica por ejercicio, récords recientes y entrenos por semana (todo calculado de tus entrenos terminados) |
| `/(tabs)/gymbros` | `Gymbros` | Buscar personas, solicitudes y lista de gymbros |
| `/(tabs)/profile` | `Profile` | Tu perfil y la privacidad de tus splits |
| `/routine/[id]` | `RoutineDetails` | Ejercicios de una rutina en tarjetas compactas: el asa de cada una la reordena y tocarla abre la edición de sus series (donde también se cambia o se elimina el ejercicio). "Cambiar ejercicio" abre el selector de ejercicios en modo cambio: el elegido reemplaza al actual en la misma fila de `routine_exercises` (actualiza `gymbro_exercise_id`), así que conserva su lugar y sus series; los ejercicios que ya están en la rutina no se pueden elegir. Las series se guardan solas al salir de un campo, al agregar o quitar una serie y al cerrar con "Listo"; un valor inválido no se guarda y deja la tarjeta abierta. Se guarda de a uno por ejercicio y el último borrador gana. "Eliminar ejercicio" no pide confirmación: lo oculta al instante y muestra el aviso "Ejercicio eliminado" con "Deshacer", que lo devuelve igual y en su lugar. Se borra en el servidor (`deleteRoutineExercise` e invalidación de `routineExercises` y `routines`) recién cuando el aviso se va sin deshacer: se vence, se cierra o lo reemplaza otro aviso, aunque ya se haya salido de la pantalla; si falla, el ejercicio vuelve con un aviso de error. Reordenar mientras tanto guarda el orden con los ocultos en su lugar (`withHiddenIds`), porque `reorder_routine_exercises` necesita todos los ids |
| `/workout/[id]` | `Workout` | Entrenamiento en curso. El tacho de la tabla de series abre el modo "Eliminar series": el check de cada fila pasa a ser un botón para borrar esa serie (de a una, siempre queda al menos una) y "Listo" vuelve a los checks. Se borra al instante con un toque háptico, sin esperar al servidor, y el aviso "Serie {n} eliminada" ofrece "Deshacer" cuando el borrado se guardó. Las posiciones no se renumeran, así que las demás series conservan su rango planificado; deshacer guarda la misma serie con su peso, repeticiones y marca, en su posición si sigue libre (`restoredPosition`) y en su fila (`appendSet` inserta por posición). Los ejercicios se agregan o cambian solo en este entrenamiento (la rutina no cambia) con el mismo selector de la rutina (`ExercisePickerSheet`; los que ya están en el entreno se ven atenuados y no se eligen): "Agregar ejercicio", bajo la tabla de series, llama a `add_workout_exercise` (`useAddWorkoutExercise`), cierra el selector y muestra el ejercicio nuevo; el botón de cambio junto al nombre ("Cambiar ejercicio: {nombre}") actualiza `gymbro_exercise_id` de esa fila (`useSwapWorkoutExercise`), que conserva sus series y su rango planificado. Ambos invalidan `["workoutExercises", id, idioma]` y avisan con un toast |
| `/workout-summary/[id]` | `WorkoutSummary` | Resumen al terminar: duración, volumen, series, récords y comparación con la vez anterior. Reemplaza al entreno, así volver atrás no lo reabre. Los números salen de `src/lib/workoutSummary.ts`, con los mismos datos y reglas que Progreso (solo series de trabajo hechas, volumen = peso × reps, récords como en `src/lib/progress.ts`) |
| `/history` | `History` | Historial de entrenos terminados, del más reciente al más antiguo, de 30 en 30 (`useWorkoutHistory`, clave `["workoutHistory"]`, que terminar un entreno invalida). Se abre desde la fila "Historial" de Progreso o desde el botón de su cabecera. Un entreno cuya rutina ya no está (borrada o archivada) dice "Rutina eliminada": todo entreno empieza desde una rutina. Las series y el volumen de cada fila salen de la caché de Progreso (`useProgressSessions`) agrupada por entreno con `src/lib/workoutHistory.ts`, así que siguen sus reglas: solo las series hechas |
| `/history/[id]` | `WorkoutDetail` | Detalle de un entreno terminado: los números de `summarizeWorkout` (los mismos del resumen) y todas las series registradas, hechas o no, leídas con `get_workout_exercises`. Con "Editar" se corrigen el peso y las repeticiones de cada serie, y se borra una serie o el entreno entero, con confirmación y sin deshacer (`useEditFinishedSet`, `useDeleteFinishedSet`, `useDeleteFinishedWorkout`, que invalidan Progreso y el historial). No se agregan series ni ejercicios y la marca de hecha no cambia |
| `/exercises`, `/exercises/[id]` | `Exercises`, `ExerciseDetails` | Catálogo |
| `/user/[id]` | `UserProfile` | Perfil de otra persona |
| `/shared-routine/[id]` | `SharedRoutine` | Ver e importar una rutina compartida |
| `/settings`, `/edit-profile` | `Settings`, `EditProfile` | Tema, idioma y datos del perfil |

`src/app/(tabs)/_layout.tsx` protege las pestañas: sin sesión redirige a `/login`. Los `testID` de las pestañas y pantallas (`tab-home`, `screen-routines`…) los usa Maestro; no los quites.

### Árbol de providers

`src/app/_layout.tsx` los anida en este orden, de afuera hacia adentro:

```
PreferencesProvider          tema e idioma elegidos, guardados en el dispositivo
  SafeAreaProvider
    ThemeProvider            tema de navegación (claro/oscuro)
      QueryClientProvider    caché de React Query (src/lib/queryClient.ts)
        AuthProvider         sesión de Supabase
          AccentProvider     color de acento = color de la rutina del día
            GestureHandlerRootView
              BottomSheetModalProvider
                ToastProvider    useToast().show(texto, { tone, action, onDismiss })
                  DialogProvider useDialog().show({ title, message, actions })
                    Stack
```

La app no pinta nada hasta que cargan las fuentes y las preferencias, para no mostrar un destello del tema equivocado.

## Cómo viajan los datos

```
Pantalla (views)
  → hook de dominio      src/hooks/api/<dominio>/index.tsx   useQuery / useMutation
  → función de acceso    src/hooks/api/<dominio>/queries.ts  supabase.rpc(…) o supabase.from(…)
  → Postgres             funciones RPC + políticas RLS (ver base-de-datos.md)
```

- Un **dominio** es `routines`, `splits`, `routineExercises`, `workouts`, `progress`, `gymbros`, `exercises`, `profile` o `auth`. `progress` trae, de los entrenos terminados, las series que de verdad se hicieron (`get_progress_sessions`); todo lo que muestra el dashboard de progreso se calcula a partir de ahí, y terminar un entreno invalida su caché. La pantalla del entreno lee "la vez pasada" de cada serie de esa misma caché (`useProgressSessions`); si carga o falla, muestra "—" y el entreno sigue.
- Las claves de React Query incluyen el idioma (`["routines", language]`) porque los nombres vienen traducidos desde la base. **No incluyen el usuario**: por eso `AuthProvider` vacía toda la caché al cerrar sesión, para que la siguiente cuenta no vea datos de la anterior.
- Valores por defecto de la caché: datos frescos 5 minutos, 30 minutos en memoria, un reintento.
- **Actualizaciones optimistas.** Editar una serie del entrenamiento o reordenar ejercicios cambia la caché al instante y se deshace si falla el guardado. Los cambios en sí están en funciones puras (`cache.ts`: `applySetPatch`, `removeSet`, `appendSet`, `reorderByIds`), que se prueban sin red.
- **Errores.** La base reporta ciertos casos solo por el texto de su excepción ("has no exercises", "already exists", "unavailable"). `src/lib/errors.ts` (`errorKind`) los traduce a un tipo para que las pantallas no comparen texto. Si agregas un caso nuevo, agrégalo ahí y con prueba.
- **Errores inesperados.** Todo fallo que nadie maneja pasa por `reportError` (`src/lib/report.ts`), que **ignora los casos que ya explicamos a la persona** (los de `errorKind`) y entrega el resto a un *reporter* que se conecta con `setErrorReporter`. En desarrollo ese reporter escribe en la consola; en un build con `EXPO_PUBLIC_SENTRY_DSN`, `initSentry` (`src/lib/sentry.ts`) lo conecta a Sentry, sin datos personales y con las trazas de rendimiento apagadas. Sin DSN no reporta nada. Lo llaman las consultas y mutaciones (`createQueryClient` en `src/lib/queryClient.ts`) y la pantalla de error. Si una pantalla se rompe al dibujarse, Expo Router muestra `ErrorFallback` (`src/components/ui/ErrorFallback.tsx`) mediante el `ErrorBoundary` exportado en `src/app/_layout.tsx`: un mensaje con botón de reintentar, sin mostrar el error técnico. Como puede dibujarse fuera de los providers, usa solo lo que funciona con sus valores por defecto.

## Internacionalización

- `src/i18n/es.ts` es la **fuente de verdad** de las cadenas; `src/i18n/en.ts` debe tener las mismas claves (TypeScript lo comprueba).
- `useT()` devuelve `{ t, language, dateLocale }`. Las claves están tipadas: `t("workout.finish")` falla al compilar si la clave no existe.
- Las cadenas con plural son `{ one, other }` y se eligen con el parámetro `count`: `t("tabs.gymbrosPending", { count: 2 })`. Los `{marcadores}` se rellenan con el resto de parámetros.
- La preferencia "sistema" sigue el idioma del teléfono: inglés si es inglés, español para cualquier otro.
- Una prueba comprueba que ambos idiomas tengan las mismas entradas y los mismos marcadores.
- Para una cadena nueva: agrégala a `es.ts` y a `en.ts`, nunca texto fijo en un componente.

## Tema y estilos

- Los colores, espacios, radios y tipografías están en `src/constants/theme.ts`. **No uses valores sueltos** (`#fff`, `16`): usa los tokens (`Spacing.three`, `Radius.md`, `Typography.body`).
- `useTheme()` devuelve la paleta del esquema actual. `useThemedStyles(makeStyles)` construye los estilos a partir de ella; define `makeStyles` **a nivel de módulo** para que se reconstruya solo al cambiar de tema.
- `ThemedText` recibe `type` (un token de `Typography`) y `tone` (`default`, `secondary`…).
- El **acento** de la app no es fijo: mientras haya una "rutina del día", su color reemplaza a `primary` y `accentText` (lo calcula `AccentProvider` con `suggestRoutine`). Los colores de rutina se guardan en su versión neón (`RoutineColors`) y en tema claro se oscurecen (`RoutineColorsLight`, `routineTone`, `readableAccent`).

## Convenciones al crear una pantalla

1. Ruta fina en `src/app/…` que importa la vista de `src/views/<Feature>`.
2. Datos: un hook en `src/hooks/api/<dominio>`; la pantalla no llama a `supabase` directamente.
3. Textos con `t()`, colores con tokens, estilos con `useThemedStyles`.
4. Estados de carga con `Skeleton`, de error con `EmptyState` (con botón de reintentar) y feedback con `useToast`.
5. Accesibilidad: `accessibilityLabel` en botones de ícono y `testID` en pestañas y pantallas.
6. La lógica que no necesita React sale a una función pura con su prueba.

Para el flujo de trabajo completo (ramas, TDD, PR) ve a [CONTRIBUTING.md](../CONTRIBUTING.md).
