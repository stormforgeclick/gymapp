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
| Datos del servidor | `@tanstack/react-query` sobre `@supabase/supabase-js`; el entreno se guarda en el teléfono con `@tanstack/react-query-persist-client` y AsyncStorage, y la conexión se lee con `@react-native-community/netinfo` |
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
| `/login`, `/register` | `Auth/LoginView`, `Auth/RegisterView` | Entrar y crear cuenta. Los enlaces "Términos de uso" y "Política de privacidad" del registro abren las páginas públicas en el idioma de la app (`openLegal`, `src/lib/legal.ts`: el navegador de la app con `expo-web-browser`, o el del teléfono si ese no abre) |
| `/forgot-password` | `Auth/ForgotPasswordView` | "¿Olvidaste tu contraseña?": manda el correo con `resetPasswordForEmail` y `redirectTo` = `passwordResetLink()` (`Linking.createURL("reset-password")`, con el esquema de cada variante: `gymbroapp`, `gymbroapp-preview`, `gymbroapp-dev`). Diga lo que diga el servidor, muestra el mismo aviso, así no sirve para saber qué correos tienen cuenta |
| `/reset-password` | `Auth/ResetPasswordView` | Donde abre la app el enlace del correo. Lee el enlace (`Linking.useLinkingURL`) y entra con él (`startRecoverySession`): el cliente usa el flujo implícito (el de supabase-js por defecto), así que trae `access_token` y `refresh_token` en el fragmento y se usan con `setSession`; un enlace con `code` (flujo PKCE) se canjea con `exchangeCodeForSession`, y uno vencido (`error_code`) muestra que no es válido. Cualquiera puede armar un enlace que abra esta pantalla, así que nada cambia hasta que el servidor lo acepta: los tokens se comprueban con `getUser(access_token)` (el código, al canjearlo); un enlace que no vale lanza `InvalidRecoveryLinkError` y deja la sesión como estaba. Solo un enlace válido de otra cuenta cierra la que había, y solo en el teléfono (`scope: "local"`) y como una sesión que termina sola: `AuthProvider` olvida sus datos pero conserva sus cambios de entreno sin enviar. Luego dice para qué cuenta es ("Nueva contraseña para {correo}", el correo que dio el servidor), así se nota un enlace ajeno; pide la contraseña nueva (`updateUser`) y entra a la app. Supabase solo redirige a URLs de su lista (`additional_redirect_urls` en `supabase/config.toml`; en producción, en el Dashboard) |
| `/(tabs)` (Inicio) | `Home` | Rutina sugerida del día |
| `/(tabs)/routines` | `Routines` | Rutinas del split activo y cambio de split |
| `/(tabs)/progress` | `Progress` | Tu progreso: la semana, una gráfica por ejercicio, récords recientes y entrenos por semana (todo calculado de tus entrenos terminados). Cada entreno cuenta en su día (`workoutDay`): el día local del teléfono en que se tildaron más de sus series (en empate, el más temprano), o el día en que empezó si sus series no tienen hora (las anteriores a `completed_at`). Lo usan la racha, los días de la semana, los entrenos por semana, los puntos de la gráfica de cada ejercicio y el ejercicio con que abre. Al final, "Carga por músculo" (`MuscleLoadCard`, con `src/lib/muscleLoad.ts`): una estimación a partir de las series registradas, no un diagnóstico. Cada serie contada (tildada, reps > 0) da 1 a su músculo principal y 0,5 a cada secundario distinto (si un secundario es el mismo músculo que el principal, no suma), y cuenta en su `completed_at` o, sin hora, en el día del entreno (`workoutDays`), con el reloj del teléfono. Los nombres del catálogo en inglés (`targets` y `muscle_groups`) se agrupan en 12 músculos con un mapa fijo (`MUSCLE_BY_NAME`); los desconocidos y "cardiovascular system" se dejan fuera y se cuentan. Por músculo: series de las últimas 7 × 24 h frente al rango 10–20 (Poco / En rango / Mucho), separadas en directas (como músculo principal, `directSets`) e indirectas (como secundario, `indirectSets`; directas + indirectas = `weeklySets`, y la separación no cambia el total ni los estados): la fila dice "19 directas · 10,5 indirectas" (solo la parte que no es 0, con el mismo formato que el total) y su etiqueta de accesibilidad "Hombros: 29,5 series esta semana, 19 directas y 10,5 indirectas. Mucho."; "Recuperándose · hace {n} h" si la última serie fue hace menos de 48 h y "Subiste rápido" si la semana supera 1,5 veces el promedio de las 4 ventanas de 7 días anteriores (solo si ese promedio es > 0). Lista los músculos con series en los últimos 28 días, de más a menos series; se oculta si no hay ninguno o mientras no llegan los músculos de los ejercicios (`useExerciseMuscles`, clave `["exerciseMuscles", ids]`, solo los ejercicios de las últimas 5 semanas, `loadExerciseIds`) |
| `/(tabs)/gymbros` | `Gymbros` | Buscar personas, solicitudes y lista de gymbros |
| `/(tabs)/profile` | `Profile` | Tu perfil y la privacidad de tus splits |
| `/routine/[id]` | `RoutineDetails` | Ejercicios de una rutina en tarjetas compactas. Si es una copia de la rutina de otra persona y la original sigue visible, arriba dice "Basada en la rutina de @juan" y lleva a su perfil (`/user/[id]`, `useRoutineAuthor` con `get_routine_source_author`); si no, no muestra nada. En las tarjetas, el asa de cada una la reordena y tocarla abre la edición de sus series (donde también se cambia o se elimina el ejercicio). "Cambiar ejercicio" abre el selector de ejercicios en modo cambio: el elegido reemplaza al actual en la misma fila de `routine_exercises` (actualiza `gymbro_exercise_id`), así que conserva su lugar y sus series; los ejercicios que ya están en la rutina no se pueden elegir. Las series se guardan solas al salir de un campo, al agregar o quitar una serie y al cerrar con "Listo"; un valor inválido no se guarda y deja la tarjeta abierta. Se guarda de a uno por ejercicio y el último borrador gana. "Eliminar ejercicio" no pide confirmación: lo oculta al instante y muestra el aviso "Ejercicio eliminado" con "Deshacer", que lo devuelve igual y en su lugar. Se borra en el servidor (`deleteRoutineExercise` e invalidación de `routineExercises` y `routines`) recién cuando el aviso se va sin deshacer: se vence, se cierra o lo reemplaza otro aviso, aunque ya se haya salido de la pantalla; si falla, el ejercicio vuelve con un aviso de error. Reordenar mientras tanto guarda el orden con los ocultos en su lugar (`withHiddenIds`), porque `reorder_routine_exercises` necesita todos los ids |
| `/workout/[id]` | `Workout` | Entrenamiento en curso. El tacho de la tabla de series abre el modo "Eliminar series": el check de cada fila pasa a ser un botón para borrar esa serie (de a una, siempre queda al menos una) y "Listo" vuelve a los checks. Se borra al instante con un toque háptico, sin esperar al servidor, y el aviso "Serie {n} eliminada" ofrece "Deshacer" cuando el borrado se guardó. Las posiciones no se renumeran, así que las demás series conservan su rango planificado; deshacer guarda la misma serie con su peso, repeticiones y marca, en su posición si sigue libre (`restoredPosition`) y en su fila (`appendSet` inserta por posición). Los ejercicios se agregan o cambian solo en este entrenamiento (la rutina no cambia) con el mismo selector de la rutina (`ExercisePickerSheet`; los que ya están en el entreno se ven atenuados y no se eligen): "Agregar ejercicio", bajo la tabla de series, llama a `add_workout_exercise` (`useAddWorkoutExercise`), cierra el selector y muestra el ejercicio nuevo; el botón de cambio junto al nombre ("Cambiar ejercicio: {nombre}") actualiza `gymbro_exercise_id` de esa fila (`useSwapWorkoutExercise`), que conserva sus series y su rango planificado. Ambos invalidan los ejercicios del entreno (`["workoutExercises", id]`, en todos los idiomas) y avisan con un toast; sin conexión quedan en cola y el toast dice que se harán al volver la conexión. Bajo la barra de progreso, `SyncStatus` muestra sin bloquear "Sin conexión · 3 cambios por subir" (o "tus series se guardan en el teléfono" si no hay ninguno) y "Subiendo cambios…" mientras se sube lo que esperaba, o "No podemos subir tus cambios. Seguimos intentando; no cierres sesión." si un cambio sigue fallando (`useWorkoutSync`); ver "Entreno sin conexión" |
| `/workout-summary/[id]` | `WorkoutSummary` | Resumen al terminar: duración, volumen, series, récords y comparación con la vez anterior. Reemplaza al entreno, así volver atrás no lo reabre. Los números salen de `src/lib/workoutSummary.ts`, con los mismos datos y reglas que Progreso (solo series de trabajo hechas, volumen = peso × reps, récords como en `src/lib/progress.ts`) |
| `/history` | `History` | Historial de entrenos terminados, del más reciente al más antiguo, de 30 en 30 (`useWorkoutHistory`, clave `["workoutHistory"]`, que terminar un entreno invalida). El orden y las páginas siguen por `finished_at`; la fecha de cada fila es el día del entreno (`workoutDay`, como en Progreso), con la hora en que se tildó cada serie, que `getWorkoutHistory` lee junto al entreno (`workout_exercises(workout_sets(completed_at))`). Se abre desde la fila "Historial" de Progreso o desde el botón de su cabecera. Un entreno cuya rutina ya no está (borrada o archivada) dice "Rutina eliminada": todo entreno empieza desde una rutina. Las series y el volumen de cada fila salen de la caché de Progreso (`useProgressSessions`) agrupada por entreno con `src/lib/workoutHistory.ts`, así que siguen sus reglas: solo las series hechas |
| `/history/[id]` | `WorkoutDetail` | Detalle de un entreno terminado: los números de `summarizeWorkout` (los mismos del resumen) y todas las series registradas, hechas o no, leídas con `get_workout_exercises`. El título es el día del entreno (`workoutDay`), calculado con el `completed_at` de las series hechas. Con "Editar" se corrigen el peso y las repeticiones de cada serie, y se borra una serie o el entreno entero, con confirmación y sin deshacer (`useEditFinishedSet`, `useDeleteFinishedSet`, `useDeleteFinishedWorkout`, que invalidan Progreso y el historial). En modo edición la fecha del título es un botón que abre `MoveDateSheet`: un calendario mensual propio (`DayCalendar`, con `src/lib/calendar.ts`, semanas de lunes a domingo) que marca hoy y el día actual del entreno, navega entre meses y no deja elegir días futuros ni meses después del actual. Al confirmar (una sola vez: el botón se desactiva y la pantalla no manda otro mientras uno está en camino), `useMoveFinishedWorkout` manda a `move_finished_workout` el `started_at` que vio y los días entre el día que muestra el entreno (`workoutDay`) y el elegido, contados en días locales (`daysBetween` en `src/lib/workoutDay.ts`), con la zona horaria del teléfono (`deviceTimeZone`, `src/lib/timeZone.ts`); muestra el día nuevo al momento (`shiftDays` sobre la caché del entreno y sus series), lo deshace si falla y, al terminar, invalida el entreno, sus series, el historial, Progreso (racha, semana, conteos y la gráfica de cada ejercicio, que salen de la misma caché) y `["lastWorkouts"]`. Como las demás correcciones de un entreno terminado, es una mutación normal de TanStack Query, fuera de la cola sin conexión del entreno en curso; si falla, avisa con un toast de error. Si la base lo rechaza porque el entreno ya no empieza donde la app lo vio (código `PT409`, que PostgREST devuelve como HTTP 409; `isWorkoutAlreadyMoved` reconoce también el viejo `P0409`: un movimiento ya guardado cuya respuesta se perdió), no muestra ese error: vuelve a leer el entreno y avisa "La fecha ya había cambiado; te mostramos la actual." Mientras un movimiento se guarda, la fecha queda deshabilitada (`titleBusy` de `ScreenHeader`, `accessibilityState` busy/disabled), así no se pierde una segunda confirmación. No se agregan series ni ejercicios y la marca de hecha no cambia |
| `/exercises`, `/exercises/[id]` | `Exercises`, `ExerciseDetails` | Catálogo |
| `/user/[id]` | `UserProfile` | Perfil de otra persona. Sus rutinas compartidas van agrupadas por split; cada split tiene "Guardar split", que lo copia entero con `import_split` (`useImportSplit`, que invalida `splits` y `routines`) y avisa con un toast, o con el error de `importSplitErrorKey`: "Este split ya no está disponible" si ya no lo comparte contigo, si no el genérico. Si ya tienes un split con ese nombre, la copia se llama "{nombre} (copia)" (y luego "… 2", "… 3"), porque la base no acepta dos con el mismo nombre; por eso el botón espera a que carguen tus splits. No avisa si ya copiaste ese split |
| `/shared-routine/[id]` | `SharedRoutine` | Ver e importar una rutina compartida. Si ya tienes una copia (una rutina tuya, no archivada y en un split no archivado, cuyo `source_routine_id` es esta; `useOwnCopy`, clave `["routines", "own-copy", id]`), dice "Ya la tienes" con "Abrir en mis rutinas" y "Guardar otra copia". Como sale de la base y guardar invalida `routines`, se sigue viendo al salir y volver. Si guardar falla porque la rutina ya no está compartida contigo, dice "Esta rutina ya no está disponible" (`importRoutineErrorKey`) |
| `/settings`, `/edit-profile` | `Settings`, `EditProfile` | Tema, idioma, cuenta, legal (términos y privacidad, con `openLegal`) y datos del perfil. Abajo de todo, en rojo, "Borrar cuenta" |
| `/change-password` | `Settings/ChangePasswordView` | Cambiar la contraseña: pide la actual, la nueva y su confirmación (mín. 8, iguales). Comprueba la actual entrando otra vez con ella (`signInWithPassword`) y recién entonces llama a `updateUser`; los errores se muestran con `authErrorKey` |
| `/delete-account` | `Settings/DeleteAccountView` | Borrar la cuenta: dice qué se pierde y que las copias de otros se quedan sin tu autoría; el botón se habilita solo con tu correo escrito (sin importar mayúsculas ni espacios alrededor). `deleteAccount` borra la foto (Storage), llama a `delete_my_account` y cierra la sesión solo en el teléfono (`scope: "local"`, el usuario ya no existe en el servidor) como `logout`, así que también se va lo guardado en el teléfono; luego va a `/login`, aunque ese cierre local falle (la cuenta ya no existe) |

`src/app/(tabs)/_layout.tsx` protege las pestañas: sin sesión redirige a `/login`. Los `testID` de las pestañas y pantallas (`tab-home`, `screen-routines`…) los usa Maestro; no los quites.

### Árbol de providers

`src/app/_layout.tsx` los anida en este orden, de afuera hacia adentro:

```
PreferencesProvider          tema e idioma elegidos, guardados en el dispositivo
  SafeAreaProvider
    ThemeProvider            tema de navegación (claro/oscuro)
      QueryProvider          caché de React Query (src/lib/queryClient.ts), con el entreno guardado en el teléfono
        AuthProvider         sesión de Supabase
          AccentProvider     color de acento = color de la rutina del día
            GestureHandlerRootView
              BottomSheetModalProvider
                ToastProvider    useToast().show(texto, { tone, action, onDismiss })
                  DialogProvider useDialog().show({ title, message, actions })
                    Stack
```

La app no pinta nada hasta que cargan las fuentes y las preferencias, para no mostrar un destello del tema equivocado.

`QueryProvider` (`src/providers/QueryProvider.tsx`) es un `PersistQueryClientProvider` que guarda parte de la caché en AsyncStorage (`src/lib/persist.ts`: clave `gymbro.queryCache`, `buster` para descartar guardados de otra forma, sin vencimiento: `maxAge` infinito, así un cambio hecho sin conexión nunca se descarta por viejo; una escritura cada 250 ms como mucho). Ver "Entreno sin conexión" más abajo.

**Avisos con "Deshacer".** Solo se ve un aviso a la vez. Un aviso con acción y `onDismiss` (un borrado que se confirma al cerrarse, como quitar un ejercicio de una rutina) es una ventana de deshacer: otro aviso nunca la acorta. Mientras otro aviso lo tapa, espera debajo con su tiempo en pausa y vuelve con el tiempo que le quedaba, así "Deshacer" se ve durante todo su tiempo. El borrado se confirma cuando termina ese tiempo visible o cuando se cierra ese aviso; como mucho, 30 s después de mostrarse (`MAX_UNDO_PENDING_MS`), aunque sigan llegando otros avisos. Los demás avisos, como el de serie eliminada en el entrenamiento, se reemplazan como siempre.

## Cómo viajan los datos

```
Pantalla (views)
  → hook de dominio      src/hooks/api/<dominio>/index.tsx   useQuery / useMutation
  → función de acceso    src/hooks/api/<dominio>/queries.ts  supabase.rpc(…) o supabase.from(…)
  → Postgres             funciones RPC + políticas RLS (ver base-de-datos.md)
```

- Un **dominio** es `routines`, `splits`, `routineExercises`, `workouts`, `progress`, `gymbros`, `exercises`, `profile` o `auth`. `progress` trae, de los entrenos terminados, las series que de verdad se hicieron, cada una con la hora en que se tildó (`get_progress_sessions`, `completed_at`); todo lo que muestra el dashboard de progreso se calcula a partir de ahí, incluido el día de cada entreno (`workoutDays` en `src/lib/progress.ts`, en la zona horaria del teléfono), y terminar un entreno invalida su caché. Para la carga por músculo, `progress` lee además los músculos de esos ejercicios directo del catálogo público (`getExerciseMuscles`: `gymbro_exercises` → `targets` y `exercise_secondary_muscles` → `muscle_groups`, nombres en inglés, de a 100 ids). La pantalla del entreno lee "la vez pasada" de cada serie de esa misma caché (`useProgressSessions`); si carga o falla, muestra "—" y el entreno sigue.
- Las claves de React Query incluyen el idioma (`["routines", language]`) porque los nombres vienen traducidos desde la base. **No incluyen el usuario**: por eso `AuthProvider` vacía la caché de consultas cuando termina la sesión, para que la siguiente cuenta no vea datos de la anterior.
- Valores por defecto de la caché: datos frescos 5 minutos, 30 minutos en memoria, un reintento. Lo que se guarda en el teléfono (`activeWorkout` y `workoutExercises`) no se borra de la memoria (`gcTime` infinito, igual que el guardado).
- **Actualizaciones optimistas.** Editar, agregar o borrar una serie del entrenamiento o reordenar ejercicios cambia la caché al instante y se deshace si falla el guardado. Los cambios en sí están en funciones puras (`cache.ts`: `applySetPatch`, `removeSet`, `appendSet`, `reorderByIds`), que se prueban sin red.
- **El día de un entreno.** Historial, el detalle y Progreso usan `workoutDay`: el día local con más series tildadas. Progreso lo calcula con `checked_times` de `get_progress_sessions` (la hora de toda serie tildada del entreno, con o sin reps); el volumen y las series siguen contando solo las series hechas con reps.
- **Entreno sin conexión.** Lo que se registra en un entreno se guarda en el teléfono y se sube cuando hay conexión; no se pierde nada aunque se cierre la app.
  - `setupOnlineManager` (`src/lib/online.ts`, llamado en `src/app/_layout.tsx`) conecta el `onlineManager` de React Query con NetInfo: sin conexión las mutaciones esperan (pausadas) en vez de fallar, y por eso no muestran "No se pudo guardar el cambio". Sin red (`isConnected === false`) cuenta como sin conexión al instante. Si hay red pero NetInfo dice que internet no responde (`isInternetReachable === false`), la app no le cree sin más (`connectionOf` da "unsure"): pregunta a su propio servidor (`reachesServer`: `GET ${EXPO_PUBLIC_SUPABASE_URL}/auth/v1/health` con la cabecera `apikey`, como supabase-js, cortado a los 4 s, `SERVER_CHECK_TIMEOUT_MS`). Si responde, sigue con conexión; si falla o tarda (por ejemplo el Wi-Fi de un gimnasio con portal cautivo), cuenta como sin conexión. Pregunta una vez por cada cambio de NetInfo (no otra mientras espera la respuesta), mantiene el estado anterior mientras tanto e ignora una respuesta que llega después de un estado más nuevo. Mientras NetInfo siga diciendo que internet no responde, vuelve a preguntar cada 30 s (`SERVER_RECHECK_MS`), así el Wi-Fi que vuelve a tener internet sin que NetInfo avise no deja la app sin conexión; cualquier estado nuevo de NetInfo lo corta. Un estado desconocido (`null`) cuenta como conexión. Las pantallas leen el mismo estado (`useIsOnline`), así que terminar y descartar se bloquean y agregar o cambiar un ejercicio queda en cola también en ese caso.
  - Los cambios del entreno (editar, agregar, borrar y deshacer una serie; agregar y cambiar un ejercicio) están en `src/hooks/api/workouts/offline.ts`. Cada uno tiene `mutationKey` (`["workout", …]`) y sus funciones se registran en el cliente con `setMutationDefaults` (`registerWorkoutOffline`), así un cambio guardado se puede enviar tras reiniciar la app sin que ninguna pantalla lo haya iniciado. Sus variables llevan todo lo que hace falta (`workoutId`, ids) y la caché se edita en todos los idiomas de ese entreno. Tildar una serie lleva en el mismo cambio la hora del teléfono (`completed_at`, que agrega `withCompletedAt` en `useUpdateWorkoutSet` al hacer el cambio) y destildarla la borra (`null`), así una serie tildada sin conexión guarda la hora en que se tildó y no la de subida. Deshacer el borrado de una serie la guarda con su `completed_at`.
  - `scope: { id: "workout:<id>" }` hace que los cambios de un entreno se envíen de a uno y en orden. Terminar (`useFinishWorkout(id)`) usa el mismo scope, así que espera a que se suban los cambios pendientes; sin conexión la pantalla no deja terminar ni descartar y lo dice ("Necesitas conexión para terminar; tus series quedan guardadas"). Descartar quita de la caché de mutaciones los cambios pendientes de ese entreno (`dropWorkoutMutations`) solo cuando el servidor confirmó el borrado: si el borrado falla, los cambios quedan y se suben, y el entreno sigue como estaba. Un cambio que se estaba reintentando al descartar ya no está en la caché pero sigue corriendo; se corta antes de enviarse (`DiscardedWorkoutError` en `withSession`, que `reportError` no reporta).
  - Se guardan solo `activeWorkout`, los ejercicios del entreno abierto y los cambios del entreno pendientes, pausados o en camino (`workoutDehydrateOptions`). Al abrir la app, `resumeWorkoutMutations` los reenvía: también los que iban en camino, que `resumePausedMutations` saltaría. Reenviar es seguro: una serie nueva lleva un id hecho en el teléfono (`newId`, `expo-crypto`) que también usa la caché, así que las ediciones posteriores ya apuntan a él, y si la base ya tiene ese id (error 23505 en `workout_sets_pkey`) `addWorkoutSet` lo da por guardado. Agregar un ejercicio manda `p_id`, que `add_workout_exercise` no repite.
  - Un fallo pasajero se reintenta (`isTransientError` en `src/lib/errors.ts`): sin conexión, un timeout, un error del servidor (5xx), 408, 429 o sin sesión. Un rechazo de la base (una excepción `P0001`, una restricción `23xxx`, RLS) no se reintenta. Las funciones de acceso guardan el estado HTTP en el error (`withStatus`). Editar una serie lee de vuelta la fila cambiada: si no cambió ninguna (la serie no está o es de otra cuenta), es un rechazo.
  - Un cambio rechazado se deshace solo en lo suyo: editar devuelve los campos que cambió, agregar quita esa serie y borrar la trae de vuelta. Si un cambio posterior en cola toca el mismo campo (o borra esa serie), ese cambio hereda el valor a devolver, así varios rechazos seguidos no dejan en pantalla valores rechazados. Cuando termina el último cambio pendiente del entreno, se vuelven a leer sus ejercicios (`get_workout_exercises`) si alguno de la cola esperó (quedó pausado, sin conexión o detrás de otro cambio, se reintentó o se recuperó del teléfono tras reiniciar: `hasWaited`, que marca `watchWaitedChanges`) o si fue rechazado. Un cambio guardado al instante con conexión no vuelve a leer nada: editar una serie lee de vuelta la fila guardada (`updateWorkoutSet` devuelve `weight`, `reps`, `completed` y `completed_at`) y agregarla usa la fila que devuelve `addWorkoutSet`, y la caché muestra esos valores (`showSaved`), así un peso de 82,555 se ve como el 82,56 que guarda la base (`numeric(8,2)`). Si un cambio posterior del mismo campo sigue en cola, en pantalla gana ese cambio y el valor guardado pasa a ser el que se devuelve si lo rechazan (`handOver`, la misma regla que al deshacer un rechazo). `useWorkoutSync` usa la misma marca para avisar de un rechazo solo si el cambio esperó. Si hubo rechazos, `useWorkoutSync` avisa una vez y la pantalla muestra "No pudimos subir algunos cambios. Recargamos el entrenamiento.", también para cambios reenviados tras reiniciar la app.
  - Un fallo pasajero se reintenta sin límite: retener el cambio es más seguro que perderlo. Cuando un cambio falló `STUCK_AFTER_FAILURES` (5) veces seguidas con conexión, `useWorkoutSync` devuelve `stuck` y `SyncStatus` muestra "No podemos subir tus cambios. Seguimos intentando; no cierres sesión." (por eso terminar espera), y `registerWorkoutOffline` lo reporta una vez por cambio con `reportError` (`source: "sync"`, con la clave de la mutación, `failureCount` y el código o estado HTTP; nunca los valores de las series). Un cambio pausado sin conexión no falla, así que no cuenta; uno que espera sesión (`SignedOutError`) no se reporta.
  - Los cambios se envían solo con sesión; sin ella esperan (se reintentan) hasta que la persona vuelva a entrar.
  - Cerrar sesión desde Ajustes (`logout`, que marca la intención en `src/lib/session.ts`; borrar la cuenta hace lo mismo) vacía la caché, los cambios pendientes y el guardado del teléfono (`queryPersister.removeClient()`). Si la sesión termina sola (falla su renovación), `AuthProvider` vacía solo la caché de consultas: los cambios pendientes y su guardado quedan y esperan una sesión. Si entra otra cuenta, la base los rechaza (RLS) y se deshacen.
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
