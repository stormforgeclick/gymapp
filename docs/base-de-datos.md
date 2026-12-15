# Base de datos

Supabase (Postgres 17). El esquema vive en el repo, se levanta en tu equipo con Docker y se prueba con SQL. Antes de tocar nada lee la sección [Producción](#producción).

## Cómo habla la app con la base

- **Casi todo va por funciones RPC** (`supabase.rpc("get_routines", …)`): validan quién llama (`auth.uid()`) y devuelven solo lo permitido. La app usa 37: crear y mover rutinas, empezar y terminar entrenamientos, agregar un ejercicio a un entrenamiento en curso, solicitudes de gymbros, progreso, catálogo, etc. Las que necesitan saltarse RLS (gymbros y perfiles o rutinas de otras personas, importar una rutina, empezar y terminar un entreno) son `SECURITY DEFINER`; las demás son `SECURITY INVOKER` y dejan que las políticas de RLS decidan, como `get_workout_exercises`, `get_progress_sessions` y `add_workout_exercise`. La lista exacta está en `src/hooks/api/*/queries.ts`.
- **Algunas tablas se leen y escriben directo**, protegidas por RLS: `custom_users` (tu perfil), `friendships` (cancelar una solicitud y contar las pendientes), `workouts` y `workout_sets` (entrenamiento en curso), `routine_exercises` (cambiar un ejercicio de tu rutina), más el bucket de Storage `avatars` y Supabase Auth.
- **Del catálogo, la app solo lee directo los músculos de los ejercicios**, por la vista pública `exercise_muscles` (el catálogo con sus correcciones, ver abajo), en inglés, para la carga por músculo de Progreso (`getExerciseMuscles`). Nadie escribe en el catálogo ni en las correcciones, ni llama a las tablas de entrenadores desde la app.
- Los tipos TypeScript de todo esto se generan en `src/types/database.ts` (ver [Tipos](#tipos-generados)).

## El modelo

```
auth.users ─1:1─ custom_users (perfil, privacidad, split activo)
                   ├── friendships            solicitudes y amistades entre dos perfiles
                   ├── splits                 planes de entrenamiento
                   │     └── routines         un día del split (color, orden, archivada o no)
                   │           └── routine_exercises      ejercicio del catálogo dentro de la rutina
                   │                 └── routine_exercise_sets   series planeadas (reps, peso, RIR)
                   └── workouts               sesiones reales (una cada vez que entrenas una rutina)
                         └── workout_exercises    copia del ejercicio al empezar (o agregado durante el entreno)
                               └── workout_sets   series reales (reps, peso, completada, completed_at)
```

| Tabla | Qué guarda | Quién la escribe |
|---|---|---|
| `custom_users` | Perfil: nombre, `user_name`, avatar, idioma, privacidad, descanso por defecto (`rest_timer_seconds`), split activo | El trigger `on_auth_user_created` al registrarse; la app para editar |
| `friendships` | Solicitud entre dos personas y su estado (`pending`, `accepted`, `rejected`, `blocked`) | RPC `send_gymbro_request`, `respond_to_friendship`, `remove_gymbro` |
| `splits` | Plan: nombre, privacidad, `archived_at` | RPC `create_split`, `rename_split`, `set_split_privacy`, `archive_split`… |
| `routines`, `routine_exercises`, `routine_exercise_sets` | El plan en detalle | RPC `create_routine`, `add_routine_exercises`, `replace_routine_exercise_sets`, `reorder_routine_exercises`… |
| `workouts`, `workout_exercises`, `workout_sets` | La sesión real | RPC `start_workout`, `finish_workout` y `add_workout_exercise`; la app edita las series y cambia el ejercicio de una fila directo |
| `gymbro_exercises` | **El catálogo que lee la app**: ejercicio, imagen, GIF, instrucciones | Nadie desde la app (se importa) |
| `exercise_names`, `categories`, `equipment`, `muscle_groups`, `targets`, `exercise_secondary_muscles` | Tablas de apoyo del catálogo, en español e inglés | Nadie desde la app |
| `exercise_muscle_corrections`, `exercise_muscle_correction_secondaries` | Correcciones a los músculos del catálogo para la carga por músculo: una fila por ejercicio corregido con su músculo principal (un `targets`, o nulo = **no cuenta**) y, en la segunda, sus secundarios (`muscle_groups`) con su peso, 0,5 o 0,25. Se leen por la vista `exercise_muscles` | Las migraciones `exercise_muscle_corrections` y siguientes; nadie desde la app |
| `exercises` | La fuente **privada** de importación del catálogo. Nadie la lee por la API; solo es el destino de una clave foránea | Importación |
| `trainer_applications`, `trainer_assignments`, `trainer_gymbros`, `user_roles` | Entrenadores: solicitudes, asignaciones y roles (`trainer`, `admin`) | RPC que la app todavía no usa |
| `user_socials` | Redes sociales del perfil | La app todavía no la usa |

Detalles que sorprenden:

- Una rutina o un split **archivado** (`archived_at`) es un borrado suave: desaparece para los demás y de las listas, pero el historial de entrenamientos se conserva.
- `routines.privacy` existe pero hoy **no decide nada**: la visibilidad de una rutina la fija su split.
- Quién ve un split: su dueño; o cualquiera que pueda ver el perfil del dueño **y** que el split sea `public` (o `gymbros` y sea su gymbro); o un gymbro al que un entrenador se lo asignó, **solo cuando la asignación está aceptada** (mientras está `pending` no ve nada). Lo vigila la prueba `trainer_pending_access`.
- Una **copia** de la rutina o el split de otra persona (`import_routine`, `import_split` y aceptar una asignación de entrenador, las dos últimas con `clone_split_for_user`) lleva solo lo que muestra la vista compartida (`get_shared_routine_exercises`): ejercicios, posiciones, reps y peso. Las notas del autor y el RIR de las series quedan nulos. Copiar lo tuyo (tu propia rutina o split) los conserva, y `duplicate_split` no cambia. Copiar un split deja fuera sus rutinas archivadas. Lo vigilan las pruebas `share_copy_privacy` y `split_clone_archived`.
- Las filas de `routine_exercises` y `routine_exercise_sets` (con las notas del autor y el RIR) **solo las lee directo su dueño**. Quien ve una rutina compartida la ve por funciones `SECURITY DEFINER` que comprueban `private.can_view_routine` y dejan fuera notas y RIR: `get_shared_routine_exercises` (la vista compartida), `get_shared_routine`, `get_profile_routines`, `import_routine` e `import_split`. Las demás funciones que leen esas tablas (`get_routine_exercises`, `get_routines`, `get_workout_exercises`, `update_routine`, `duplicate_split`, `add_routine_exercises`, `replace_routine_exercise_sets`, `reorder_routine_exercises`, `delete_routine_exercise`) son `SECURITY INVOKER` y solo sirven a su dueño. Lo vigilan las pruebas `shared_notes_direct_read`, `rls_routine_rows`, `split_privacy` y `trainer_pending_access` (un entrenado con la asignación aceptada ve la rutina por la vista compartida, no las filas).
- Cada copia guarda de dónde viene: `routines.source_routine_id` (también las rutinas de un split copiado, que pone `clone_split_for_user`) y `splits.source_split_id`. `get_routine_source_author(rutina)` devuelve quién hizo la rutina original (id, `user_name`, nombre y avatar) para el "Basada en la rutina de @juan" de la copia: solo si la copia es tuya, si la original sigue visible para ti (`private.can_view_routine`: no archivada y su split compartido contigo) y si el autor es otra persona; si no, no devuelve nada. Es `SECURITY DEFINER` porque quien copia casi nunca puede leer la fila original, y solo la llaman usuarios con sesión. Lo vigila la prueba `routine_source_author`.
- **Borrar la cuenta** (Ajustes > Borrar cuenta) es `delete_my_account()`: borra al instante la fila de `auth.users` de quien llama (`auth.uid()`) y con ella, por las claves foráneas en cascada, `custom_users`, sus splits (y sus rutinas, ejercicios y series planificadas), sus entrenos (y sus ejercicios y series), sus amistades de los dos lados, sus vínculos y asignaciones de entrenador, solicitudes de entrenador, roles, redes y sus filas de `auth` (identidades, sesiones…). Antes borra a mano lo que la cascada sola no puede: sus entrenos (si la cascada llegara antes a una rutina, poner nulo el `routine_id` de un entreno terminado choca con `workouts_validate_update`), las asignaciones de entrenador suyas o de sus splits (`trainer_assignments.split_id` es `RESTRICT`) y su foto en el bucket `avatars` (`<id>/…`: Storage no tiene clave foránea al usuario y rechaza borrar directo salvo con `storage.allow_delete_query`; la app borra antes el archivo con la API de Storage). Lo de otras personas se queda: sus copias de las rutinas y splits de quien se fue quedan con `source_routine_id` y `source_split_id` nulos (`ON DELETE SET NULL`), así que `get_routine_source_author` ya no devuelve nada para ellas. Es `SECURITY DEFINER` con `search_path` vacío y solo la llaman usuarios con sesión (no `anon`). Lo vigila la prueba `delete_my_account`.
- Un entrenamiento **terminado** casi no cambia: su dueño solo puede corregir el peso y las repeticiones de una serie, borrar una serie o borrar el entrenamiento entero (sus ejercicios y series se van en cascada). No se agregan series ni ejercicios, no se mueve una serie (ejercicio o posición), no cambia su marca de hecha ni su `completed_at` y el entrenamiento no se reabre. Lo imponen los triggers `workout_sets_block_finished_changes`, `workout_exercises_block_finished_changes` y `workouts_validate_update`; los dos primeros miran en un `update` tanto el entreno de donde viene la fila (OLD) como al que va (NEW), así que un ejercicio o una serie tampoco sale de un entreno terminado hacia uno abierto (desde `review_details`, 2026-12-17, para los ejercicios; lo vigila la prueba `workout_exercise_guard_old`); la política de borrado de `workouts` deja al dueño borrar uno abierto o terminado. Lo vigila la prueba `edit_finished_workouts`.
- Cada serie guarda **cuándo se tildó** (`workout_sets.completed_at`, nulo mientras no está hecha). La app manda la hora del teléfono en el mismo cambio que la tilda; si no la manda (una app instalada antes de este cambio), el trigger `workout_sets_completed_at` pone `now()` cuando `completed` pasa a verdadero, conserva la hora que llega y la borra cuando pasa a falso. Las series hechas antes de la columna quedan sin hora (no se rellenan) y la app usa el día en que empezó el entreno. `get_workout_exercises` y `get_progress_sessions` la devuelven en cada serie, y la app calcula con ella el día de cada entreno. `get_progress_sessions` devuelve además, en cada fila, `checked_times`: la hora de cada serie tildada del entreno entero (de todos sus ejercicios, con o sin repeticiones; sin las que no tienen hora), de la más vieja a la más nueva, o `[]`. Con ella Progreso elige el día del entreno igual que el Historial y el detalle, aunque las series de 0 reps o sin reps no cuenten para volumen ni series (lo vigila la prueba `progress_checked_times`). Lo vigila la prueba `set_completed_at`.
- Un entrenamiento **terminado** se puede mover de día con `move_finished_workout(workout, días, zona horaria, inicio esperado)`: solo su dueño, solo si está terminado. El inicio esperado es el `started_at` que vio la app: si el entreno ya empieza en otro momento (la app reenvió un movimiento ya guardado cuya respuesta se perdió, o hubo un doble toque), lo rechaza con el código propio `PT409` ("workout was already moved"; PostgREST convierte un código `PTxxx` en ese estado HTTP, así que llega como 409 y no como 500) y no cambia nada, así que repetirlo nunca lo mueve dos veces. Solo acepta zonas horarias que Postgres lista por nombre (`pg_timezone_names`, de -12 a +14 h); una zona POSIX como `<-150>+150` u otro texto se rechaza con "unknown time zone". `started_at`, `finished_at` y el `completed_at` de cada serie que lo tiene se corren los mismos días enteros en la zona horaria del teléfono (un nombre IANA, como `Europe/Madrid`), así que conservan la hora del día aunque haya un cambio de hora en medio; un `completed_at` nulo sigue nulo. Rechaza un día futuro: el nuevo `started_at`, en esa zona, no puede caer después de hoy allí (hoy sí, a cualquier hora), y nunca más de un día después de `now()`, sea cual sea la zona. Es `SECURITY DEFINER` (la política de `update` de `workouts` solo cubre entrenos abiertos) y, para pasar los triggers de entreno terminado, pone en la transacción el ajuste local `gymbro.moving_workout` con el id del entreno y lo vacía al terminar. `workouts_validate_update` y `workout_sets_block_finished_changes` solo dejan pasar un cambio si ese ajuste nombra ese entreno, no corre como `anon` ni `authenticated` (dentro de la función corre como su dueño, así que poner el ajuste a mano no sirve) y solo cambian las horas: `started_at` y `finished_at` (sigue terminado) del entreno, `completed_at` de la serie. Lo vigilan las pruebas `move_workout_owner`, `move_workout_other_user`, `move_workout_open`, `move_workout_future`, `move_workout_null_times`, `move_workout_guard_bypass`, `move_workout_stale` y `move_workout_zones`.
- Los **músculos de un ejercicio** que cuenta la carga por músculo salen de la vista `exercise_muscles` (`security_invoker`, lectura pública como el catálogo): una fila por ejercicio del catálogo con `gymbro_exercise_id`, `exercise_id`, `target` (el músculo principal, nombre en inglés), `secondary` (un arreglo JSON `[{"muscle": nombre, "weight": 0.5 | 0.25}]`, el más pesado primero, `[]` sin ninguno) y `corrected`. Sin corrección devuelve los músculos del catálogo (`targets` y `exercise_secondary_muscles`), cada secundario a 0,5. Con una fila en `exercise_muscle_corrections` devuelve su músculo principal y **reemplaza toda la lista** de secundarios por los de `exercise_muscle_correction_secondaries` con su peso (0,25 = secundario menor; un corregido sin secundarios deja solo el principal). Una corrección **sin músculo principal** (`target_id` nulo, desde `exercise_muscle_no_load`, 2026-12-21) significa que el ejercicio **no cuenta** (estiramientos, movilidad): la vista devuelve `target` nulo y `secondary` `[]`, nunca los del catálogo, y la app no le suma nada a ningún músculo. Esa corrección no tiene secundarios: dos triggers lo imponen (`exercise_muscle_correction_secondaries_need_target` rechaza agregar o mover un secundario a una corrección sin principal, y `exercise_muscle_corrections_no_target_no_secondaries` rechaza dejar sin principal una que tiene secundarios; los dos con `check_violation`), así que para pasar una corrección a "no cuenta" se borran antes sus secundarios. La misma migración agregó el grupo muscular `adductors` ("aductores", con id fijo `0e8a673b-235b-4351-91e4-4f8067bbc579` si no existía), para usarlo como secundario de una corrección; la app ya lo agrupa en Aductores. El catálogo no cambia. La migración `exercise_muscle_corrections` (2026-12-20) cargó 259 correcciones por familia (prensas de pierna, hack squats, pesos muertos rumanos o de piernas rígidas, extensiones y curls de pierna, aducciones de cadera, elevaciones laterales, aislamiento de tríceps, curls de bíceps y jalones y remos), generadas del catálogo completo con las reglas de la primera versión e identificadas por el `gymbro_exercises.exercise_id` estable (una base sin ese ejercicio lo salta); la columna `family` dice de qué familia es cada una. La migración `exercise_muscle_audit_data` (2026-12-21) carga **la auditoría de músculos**: 880 correcciones salidas de revisar uno por uno los 1324 ejercicios del catálogo (785 cambian lo que cuenta cada ejercicio y 95 solo limpian los datos sin cambiar la cuenta), con estas reglas: el músculo principal es el motor principal del movimiento; un secundario pesa 0,5 si es un sinergista importante y 0,25 si es menor; los estabilizadores y los secundarios del mismo grupo que el principal no se ponen; los estiramientos y la movilidad no cuentan (sin músculo principal); el cardio conserva su principal y no lleva secundarios. Cada ejercicio de la auditoría queda con su principal (o ninguno), su familia de la auditoría (`audit_…`) y exactamente sus secundarios (los anteriores se borran); también se identifican por `gymbro_exercises.exercise_id` y una base sin el ejercicio lo salta. Las correcciones de ejercicios que no están en la auditoría (195 de las 259 en el catálogo completo) no cambian. Si falta en el catálogo un músculo principal o un grupo muscular que usa, la migración se detiene. Una corrección se cambia con un `UPDATE` (o `INSERT`/`DELETE`) en una migración nueva, sin publicar la app. Ninguna persona escribe en esas tablas (solo `select` para `anon` y `authenticated`). Lo vigilan las pruebas `exercise_muscle_corrections`, `exercise_muscle_no_load` y `exercise_muscle_audit_data`.
- El **filtro de ejercicios por grupo muscular** (`get_exercise_filters`, la lista `muscle_groups`) solo ofrece los grupos que algún ejercicio tiene como grupo muscular (`gymbro_exercises.muscle_group_id`, la columna por la que filtra `get_exercises`), así que un grupo sin ejercicios, como `adductors`, no aparece. Las categorías, el equipo y los músculos principales siguen listando todas sus filas. Desde `exercise_muscle_no_load`; lo vigila la prueba `exercise_muscle_no_load`.
- Un entrenamiento **en curso** puede sumar o cambiar ejercicios solo para ese entreno; la rutina no cambia. `add_workout_exercise(workout, ejercicio, id)` lo agrega al final con `routine_exercise_id` nulo (sin reps planificadas) y una serie vacía; bloquea el entreno para que dos agregados no choquen de posición y, si ya existe una fila con ese `id` en el entreno, la devuelve sin agregar otra (para reenviar sin conexión). Cambiar un ejercicio es un `update` de `gymbro_exercise_id` en la misma fila: conserva posición, series y `routine_exercise_id`, así que las reps planificadas siguen en sus series. Solo el dueño y solo mientras está abierto (RLS y `workout_exercises_block_finished_changes`). Lo vigila la prueba `workout_exercise_add_swap`.

## Seguridad: tres capas

1. **RLS en todas las tablas de `public`.** Cada política dice quién puede leer o escribir qué fila.
2. **RPC cerradas a `anon`.** Las `SECURITY DEFINER` llevan `search_path` vacío y hacen la validación en el servidor; las `SECURITY INVOKER` dependen de RLS. Los privilegios por defecto del esquema le dan a `anon` toda función nueva, así que cada migración que crea una debe quitárselo (`revoke … from public, anon`): `anon_privileges` falla si se olvida. Los usuarios sin sesión (`anon`) solo pueden llamar a las tres funciones públicas del catálogo.
3. **El esquema `private`.** Las funciones auxiliares que reciben un id de usuario cualquiera (`is_gymbro`, `is_admin`, `owns_routine`, `can_view_split`…) viven en `private`, que la API no expone. Antes estaban en `public` y cualquiera con sesión podía llamarlas para averiguar amistades y roles. Úsalas como `private.is_gymbro(a, b)` dentro de políticas y funciones; **no las muevas de vuelta a `public`**.

Estas reglas las vigilan pruebas SQL: `anon_privileges`, `helpers_not_exposed`, `rls_routine_rows`, `split_privacy` y `progress_sessions` (cada persona solo ve su propio progreso).

**Storage.** Hay tres buckets, todos públicos (una imagen se lee desde su URL sin política): `avatars`, `exercise-images` y `exercise-gifs`. En `avatars` cada persona solo puede subir, ver, reemplazar y borrar su archivo, que va en `<id de usuario>/avatar`; en los otros dos no hay política de escritura, así que solo el rol de servicio sube archivos. El límite de 5 MB y los tipos permitidos (jpeg, png, webp) los aplica la API de Storage, no la base. Los buckets y las políticas están en una migración y los vigila `storage_avatars`.

## Carpeta `supabase/`

```
supabase/
  config.toml        Configuración del stack local (proyecto "gymapp", Postgres 17).
  migrations/        Lo que se aplica, en orden. Empieza por la migración base.
  seed.sql           Datos de arranque: un trocito del catálogo (ver abajo).
  tests/             Pruebas SQL (se corren con npm run test:db).
  history/           Las 24 migraciones antiguas, solo como referencia. NO se aplican.
  rollbacks/         Scripts para deshacer migraciones concretas. NO son migraciones.
```

- `supabase/migrations/20261030000000_baseline.sql` es el esquema de producción al 2026-10-30. Las migraciones que lo construyeron nunca estuvieron en el repo; están en `supabase/history/` para entender de dónde viene cada cosa.
- Los cambios posteriores son migraciones nuevas (hoy: `move_helpers_to_private`, `drop_duplicate_routine_row_policies`, `storage_buckets_and_avatar_policies`, `index_foreign_keys`, `get_progress_sessions`, `workout_set_type`, `edit_finished_workouts`, `drop_workout_set_type`, `replace_routine_exercise_sets_positions`, `workout_exercise_add`, `workout_set_completed_at`, `move_finished_workout`, `move_finished_workout_expected_start`, `share_copy_privacy`, `routine_source_author`, `shared_rows_owner_only`, `review_details`, `exercise_muscle_corrections`, `exercise_muscle_no_load` y `exercise_muscle_audit_data`).
- Las series no tienen tipo: toda serie registrada es efectiva y cuenta para volumen y récords, y `get_progress_sessions` cuenta toda serie hecha con repeticiones. `workout_set_type` (2026-12-06) agregó un tipo por serie y `drop_workout_set_type` (2026-12-08) lo quitó, porque solo se registran las series efectivas.
- La migración base no incluye Storage, porque se generó del esquema `public`; por eso los buckets y las reglas de los avatares viven en su propia migración.
- Toda clave foránea de `public` lleva un índice que empieza por sus columnas: Postgres no lo crea solo, y sin él borrar o cambiar una fila de la tabla referenciada recorre entera la que la referencia. Si agregas una tabla con una clave foránea, créale el índice en la misma migración; la prueba `foreign_keys_indexed` falla si se te olvida.
- `supabase/seed.sql` es **un subconjunto pequeño** del catálogo (las tablas de apoyo completas y 40 ejercicios), porque el repo es público. No lleva datos de usuarios, y de `exercises` solo conserva `id` y `name`. Una prueba (`scripts/__tests__/seed.test.ts`) lo exige.
- Para trabajar con el catálogo completo, pon tu volcado en `supabase/seed.full.sql` (git lo ignora) y apunta `sql_paths` en `[db.seed]` de `supabase/config.toml` a ese archivo. Los volcados `supabase db dump --data-only` traen también `auth.*` y `storage.*` (datos reales): **nunca** los metas al repo; quédate solo con las tablas del catálogo y conviértelas a `INSERT`, porque `db reset` no puede leer `COPY … FROM stdin`.
- Las imágenes y GIF del seed apuntan al Storage público del proyecto real: se cargan desde internet aunque tu base sea local.

## Trabajar en local

```
npx supabase start -x studio,imgproxy,edge-runtime,logflare,vector,mailpit,realtime,storage-api,supavisor
npx supabase status -o env       # URL y claves de tu base local
npx supabase db reset            # base limpia: migraciones + seed
npm run test:db                  # pruebas SQL
npx supabase stop                # apagar (--no-backup descarta los datos)
```

- Corre con Docker. El `-x …` omite servicios que no necesitas (Studio, Realtime, Storage…), así arranca más rápido.
- La API queda en `http://127.0.0.1:54321` y Postgres en el puerto `54322`.
- Mirar los datos: `docker exec -it supabase_db_gymapp psql -U postgres -d postgres`.
- En local **no hace falta confirmar el correo** al registrarse.

## Cambiar el esquema (con TDD)

1. **Escribe la prueba primero** en `supabase/tests/` y mira que falle (`npm run test:db`). Si no falla, no prueba nada.
2. `npx supabase migration new nombre_corto` y escribe la migración en `supabase/migrations/`. **Nunca edites una migración que ya se aplicó** (ni la base): agrega otra.
3. `npx supabase db reset` y `npm run test:db`: todo en verde.
4. `npm run db:types` para regenerar `src/types/database.ts`, y `npx tsc --noEmit`. La CI falla si olvidas regenerarlos.
5. Si cambia el comportamiento, actualiza el código de la app, sus pruebas y estos documentos.
6. Abre el PR. **No apliques migraciones a producción tú mismo** (ver abajo).

Una prueba SQL es un bloque `do $$ … $$` que crea sus propios usuarios y datos, comprueba cosas *como esos usuarios* (para que RLS aplique) y termina con `raise exception 'ROLLBACK_TEST: …'`, así que no deja nada. Ese error significa que todo pasó. Las ayudas (`make_user`, `scalar_as`, `expect_error`, `assert_eq`) están en `supabase/tests/_helpers.sql`.

## Tipos generados

`src/types/database.ts` lo genera `npm run db:types` desde tu base local. Dos límites a tener en cuenta:

- Las funciones que devuelven `TABLE(…)` salen con **todas las columnas como no nulas**, aunque en la base puedan ser nulas, y las columnas `jsonb` salen como `Json`. Por eso algunos `queries.ts` conservan un `as` hacia el tipo escrito a mano.
- Los argumentos opcionales de una RPC se pasan como `undefined`, no como `null`.

## Producción

El proyecto real (`gymbro`) tiene cuentas de personas de verdad. Reglas:

- **Solo las personas mantenedoras** aplican migraciones, con el CLI y la contraseña de la base: `npx supabase db push --linked --skip-vault --dry-run` primero, luego sin `--dry-run`. Nunca por el editor SQL del Dashboard ni por herramientas externas: quedarían fuera del repo y el historial se descuadra.
- Antes de aplicar, la migración se revisa en el PR y se prueba en local con `db reset`.
- El historial de producción quedó alineado el 2026-10-31: una fila para la migración base y una por cada migración posterior. Si ves una diferencia entre `supabase/migrations/` y `npx supabase migration list --linked`, **detente** y consulta antes de forzar nada.
- Si una migración sale mal, estas reversas la deshacen (todas probadas en local):
  - `supabase/rollbacks/20261031_undo_security_fixes.sql` deshace las de seguridad del 2026-10-31.
  - `supabase/rollbacks/20261106_undo_index_foreign_keys.sql` quita los once índices de claves foráneas.
  - `supabase/rollbacks/20261129_undo_get_progress_sessions.sql` borra la función de lectura del progreso, sin tocar datos.
  - `supabase/rollbacks/20261206_undo_workout_set_type.sql` quita el tipo de serie: se pierde el tipo de cada serie y hay que volver atrás también la app, porque envía `set_type`.
  - `supabase/rollbacks/20261207_undo_edit_finished_workouts.sql` vuelve a congelar los entrenos terminados: solo se puede borrar uno abierto. Las correcciones y los borrados ya hechos se quedan; solo vuelve el permiso. Hay que volver atrás también la app, que ofrece editar desde el historial.
  - `supabase/rollbacks/20261208_undo_drop_workout_set_type.sql` devuelve el tipo de serie, pero no los tipos que había: toda serie vuelve como normal. Hay que volver atrás también la app, a la versión que lee y envía el tipo.
  - `supabase/rollbacks/20261211_undo_workout_set_completed_at.sql` quita la hora en que se tildó cada serie (se pierde ese dato; lo demás queda). Hay que volver atrás también la app, que la envía.
  - `supabase/rollbacks/20261212_undo_move_finished_workout.sql` deshace las dos migraciones del movimiento (`move_finished_workout` y `move_finished_workout_expected_start`): quita la función, con la firma que tenga, y devuelve los triggers de entreno terminado a como estaban. Los entrenos ya movidos se quedan en su día nuevo. Hay que volver atrás también la app, que ofrece mover la fecha desde el historial.
  - `supabase/rollbacks/20261214_undo_share_copy_privacy.sql` deshace los arreglos de privacidad al compartir (`share_copy_privacy`): las copias vuelven a llevar notas y RIR, copiar un split vuelve a incluir rutinas archivadas y una asignación de entrenador pendiente vuelve a dar acceso. Las copias ya hechas se quedan como están. La app no necesita cambio.
  - `supabase/rollbacks/20261215_undo_routine_source_author.sql` borra `get_routine_source_author` (`routine_source_author`), sin tocar datos: `source_routine_id` se queda. Hay que volver atrás también la app: una copia deja de mostrar su autor (la pantalla sigue funcionando).
  - `supabase/rollbacks/20261216_undo_shared_rows_owner_only.sql` devuelve las políticas "Users view exercises of shared routines" y "Users view sets of shared routines" (`shared_rows_owner_only`) tal como estaban: quien ve una rutina compartida vuelve a poder leer directo sus ejercicios y series, con las notas del autor y el RIR. No toca datos. La app no necesita cambio.
  - `supabase/rollbacks/20261217_undo_review_details.sql` deshace `review_details`: `move_finished_workout` vuelve a rechazar un inicio esperado viejo con `P0409` (llega como 500), `get_progress_sessions` pierde la columna `checked_times` (se borra y se crea de nuevo, con los mismos permisos) y la guarda de ejercicios vuelve a mirar solo el entreno de destino. No toca datos. La app sigue funcionando (sin `checked_times` usa las horas de las series que cuenta y reconoce también `P0409`).
  - `supabase/rollbacks/20261218_undo_delete_my_account.sql` borra `delete_my_account` (`delete_my_account`). No toca datos; una cuenta ya borrada no vuelve. Hay que volver atrás también la app: "Borrar cuenta" en Ajustes fallaría y avisaría que no pudo.
  - `supabase/rollbacks/20261220_undo_exercise_muscle_corrections.sql` deshace `exercise_muscle_corrections`: borra la vista `exercise_muscles` y las dos tablas de correcciones (se pierden las correcciones; el catálogo no cambia). Hay que volver atrás antes la app, que lee la vista: sin ella la carga por músculo de Progreso no aparece.
  - `supabase/rollbacks/20261221_undo_exercise_muscle_no_load.sql` deshace `exercise_muscle_no_load`: `target_id` vuelve a ser obligatorio, la vista vuelve a usar el músculo principal del catálogo cuando la corrección no trae uno, se borran los dos triggers, el filtro vuelve a listar todos los grupos musculares y se borra el grupo `adductors` que creó la migración (por su id fijo; uno que ya existía se queda). No borra correcciones: si alguna no tiene músculo principal ("no cuenta") o el grupo `adductors` creado se usa (en un secundario de corrección o en el catálogo), se detiene con un error claro sin cambiar nada; hay que deshacer antes esos datos (por ejemplo con la reversa de la migración que los cargó). La app no necesita cambio.
  - `supabase/rollbacks/20261221_undo_exercise_muscle_audit_data.sql` deshace `exercise_muscle_audit_data`: borra la corrección de los 880 ejercicios de la auditoría (con sus secundarios) y a los 64 de ellos que ya corregía `exercise_muscle_corrections` les devuelve su músculo principal, familia y secundarios de entonces. Las correcciones de los demás ejercicios no cambian. Deja las correcciones exactamente como estaban antes de la auditoría (probado en local y con el catálogo completo). Va antes que la reversa de `exercise_muscle_no_load`, porque quita las correcciones "no cuenta" y los secundarios `adductors`. La app no necesita cambio.

  La migración de Storage no tiene reversa a propósito: declara lo que producción ya tenía y borrar esas políticas dejaría los avatares sin protección. Para una nueva, escribe su reversa **antes** de aplicarla y pruébala igual.
- Los scripts de `scripts/` que usan `SUPABASE_SERVICE_ROLE_KEY` escriben en producción. No los corras sin saber qué hacen.

### Copias de seguridad

El plan Free de Supabase **no hace copias automáticas** (las diarias son del plan Pro en adelante; la documentación de Supabase recomienda exportar los datos con `db dump` y guardarlos fuera). Hasta que eso cambie, la copia la haces tú:

```
$env:SUPABASE_DB_PASSWORD="..."      # la escribes tú; no la pegues en chats ni en archivos
npx supabase db dump --linked --data-only -x storage.buckets,storage.objects -f backups/2026-11-06-datos.sql
```

- **Cuándo:** antes de cada `db push` a producción y una vez por semana mientras haya testers. Es una recomendación, no algo que el repo imponga.
- **Qué trae:** los datos de `public` (perfiles, rutinas, entrenamientos…) y de `auth` (las cuentas, con sus contraseñas cifradas). El esquema no hace falta: son las migraciones.
- **Qué no trae:** los archivos de Storage (los avatares) ni los ajustes del Dashboard (Auth, correo…). Los buckets y sus reglas vuelven con las migraciones; los archivos, no.
- **Por qué `-x storage.…`:** `storage.objects` guarda solo los metadatos de los archivos, no los archivos; restaurarlos dejaría registros que apuntan a nada. `storage.buckets` ya lo crea la migración y chocaría al restaurar.
- **Es información de personas reales.** La carpeta `backups/` está en `.gitignore` y una prueba lo exige. Guarda la copia fuera de tu equipo (cifrada si puedes) y borra las viejas.

**Para restaurar** en un proyecto nuevo, o en local para comprobar que la copia sirve: primero las migraciones, sin seed (que crearía filas que chocan), y luego el archivo:

```
npx supabase db reset --no-seed        # en local; en un proyecto nuevo: db push --linked
docker cp backups/2026-11-06-datos.sql supabase_db_gymapp:/tmp/restore.sql
docker exec supabase_db_gymapp psql -U postgres -d postgres -v ON_ERROR_STOP=1 -f /tmp/restore.sql
```

El archivo trae `SET session_replication_role = replica`, así que el trigger `on_auth_user_created` no duplica los perfiles al cargar las cuentas. Al terminar, `npx supabase db reset` deja tu base local con el seed de siempre.

**Ensayado el 2026-11-06 solo en local:** una cuenta con su perfil y el catálogo volvieron idénticos (salida 0, sin errores, sin duplicados). **No se ha ensayado contra un proyecto real de Supabase** ni con los datos de producción: haz ese ensayo en un proyecto nuevo antes de necesitar la copia de verdad.
