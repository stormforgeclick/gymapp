# Workout logging P0: set types, last time, finish summary, history and editing

Makes it easier to keep track of the weights and volume a person lifts. The work comes from the UX review of the workout and Progress screens.
There are four improvements, delivered in order. Each one has its own branch and its own PR. Each branch starts from the previous one.
Push and pull requests are the user's decision.

## Specs

- **S1. Set type: discarded (L13).** The user: "descartemos los tipos de series, solo se registran las efectivas de todas formas".
  - Sets have no type. Every logged set is a working set and counts toward volume and records.
  - Set numbers are a plain 1..n again.
  - History: S1 used to be "Tipo de serie (calentamiento, normal, drop, al fallo); el calentamiento no cuenta para volumen ni PRs", chosen during the workout as W, D or F (T1, ea0ccbb).
- **S2. Last time.** The user picked: "Mostrar «la vez pasada» en cada serie (ej. 80×8); un toque la copia".
  - Decision "Mostrarla y copiarla con un toque (Recomendado)": "Se ve «80×8» al lado de la serie. El plan de la rutina sigue precargado y tocar la referencia la copia."
  - Source: "Se toma del último entreno con ese ejercicio, en cualquier rutina."
- **S3. Finish summary.** The user picked: "Resumen al terminar: duración, volumen, series, PRs y comparación con la sesión anterior".
- **S4. History and editing.** The user picked: "Historial de entrenos con detalle; editar uno ya terminado".
  - Decision "Corregir y borrar series (Recomendado)": "Cambiar peso, reps y tipo, borrar series o el entreno entero. No se agregan ejercicios."
- **S5. Delivery.** The user picked: "Sí, en ese orden, una rama y un PR por mejora".
  - Agreed meaning: "Creo el documento de tareas y hago commits por unidad. El push y los PR quedan para vos."

## Tasks

| ID | Specs | Route | Branch | Commit |
|---|---|---|---|---|
| T1 | S1, S5 | inline, then a worker (context backstop), with independent verification (migration) | feat/set-types | ea0ccbb |
| T2 | S2, S5 | worker (context backstop) | feat/last-time | 479e60c |
| T3 | S3, S5 | worker (context backstop) | feat/workout-summary | e8d9d4b |
| T4 | S4, S5 | worker (context backstop): history list and read-only detail | feat/workout-history | 558c413 |
| T5 | S4, S5 | worker (context backstop), with independent verification (database guard and stored data) | feat/workout-history | b1d1a4b |
| T6 | S1 (reopened by L13) | worker (context backstop), with independent verification (migration drops a column) | refactor/remove-set-types | pending |

## Log

- **L1.** The user's original request:
  > "Revisa la app, necesito ver que sugerencias tienes para mejorarla en cuanto a ux/ui y el nuevo feature de progreso, basicamente quiero que sea facil de llevar un control y registro de los pesos y volumenes que una persona maneja en el gym ademas de ver que otros datos son necesarios"
- **L2.** The user selected these rows of the proposal table: last-time, summary, history-edit, set-type (the four P0 rows).
- **L3.** The user's answers to the decision form:
  - "Mostrarla y copiarla con un toque (Recomendado)"
  - "Corregir y borrar series (Recomendado)"
  - "Solo durante el entreno (Recomendado)"
  - "Sí, en ese orden, una rama y un PR por mejora"
- **L4.** Facts from the review:
  - A workout set stores only weight, reps and completed.
  - A finished workout cannot be reopened or edited. The rule lives in the database (supabase/migrations/20261030000000_baseline.sql, around line 2287).
  - get_progress_sessions returns completed sets that have reps > 0.
- **L5.** T1 is done in commit ea0ccbb.
  - Checks:
    - Jest 503/503
    - tsc and lint clean
    - test:db 12/12
    - the rollback was tested on the local database
  - The independent verifier found nothing blocking.
  - The native review (lineage review-2e8674bd1eb92548) is blocked by configuration: no model is assigned to the review-risk reviewer. The user has to configure it.
- **L6.** Technical decision for T2, made by the parent:
  - "La vez pasada" is read from the Progress data the app already loads (get_progress_sessions), so no migration is needed.
  - That data holds only the done work sets (no warm-ups), which is what there is to beat.
  - The n-th non-warm-up set of today is paired with the n-th set of last time.
  - Warm-up rows show no reference.
- **L7.** T2 is done in commit 479e60c.
  - Checks: Jest 519/519, tsc and lint clean.
  - Native assess: medium risk, review not due.
- **L8.** Technical decisions for T3, made by the parent:
  - After a successful finish, the app replaces the workout screen with a new summary route.
  - The summary reads the finished workout row and the Progress data, which is refreshed on finish.
  - The summary's numbers follow the Progress rules: work sets only, volume as weight × reps, and records as in src/lib/progress.ts.
  - "Comparación con la sesión anterior" works at two levels:
    - for the whole workout, the previous finished workout of the same routine;
    - for each exercise, its previous session.
- **L9.** T3 is done in commit e8d9d4b.
  - Checks: Jest 547/547, tsc and lint clean.
  - The parent regenerated the stale, gitignored typed-routes file .expo/types/router.d.ts by briefly running `expo start`; no cast is in the code.
  - The "Listo" button uses router.dismissTo("/(tabs)").
  - Native assess: medium risk, review not due.
- **L10.** Technical decisions for T4 and T5, made by the parent:
  - **Entry point:** the history opens from a button in the Progress screen header.
  - **Routes:** /history (list) and /history/[id] (detail).
  - **Detail:** reuses get_workout_exercises (it also reads finished workouts) and summarizeWorkout.
  - **T5 editing:** limited to the spec. On a finished workout, the owner may change weight, reps and set_type, and delete sets or the whole workout.
  - **Still blocked on a finished workout:**
    - inserting a set or exercise;
    - moving a set (position or workout_exercise_id);
    - toggling completed;
    - reopening the workout.
- **L11.** T4 is done in commit 558c413.
  - Checks: Jest 594/594, tsc and lint clean.
  - Native assess: medium risk, review not due.
  - The commit is large (1668 changed lines, many of them tests). This is reported to the user as review workload.
- **L12.** T5 is done in its own commit on feat/workout-history.
  - Checks:
    - Jest 613/613, tsc and lint clean.
    - test:db 13/13, including the regression tests the verifier proposed.
  - The worker tested the rollback on the local database.
  - The independent verifier found nothing blocking.
  - Native assess with escalation of item 2 (security): high risk, review due. It was not started, because the review-risk reviewer has no model configured (the same blocker as T1's lineage review-2e8674bd1eb92548). Both reviews wait for the user to configure that model.
  - Follow-up, already in the baseline before this change and not caused by T5: the exercise guard only checks the destination workout. The owner can therefore move an exercise, with its sets, out of a finished workout into an open one. The fix is to check OLD.workout_id as well. It needs a separate decision.
- **L13.** The user's requirement change, verbatim:
  > "descartemos los tipos de series, solo se registran las efectivas de todas formas"

  It came with the app's log, which repeats "Could not find the 'set_type' column of 'workout_sets' in the schema cache". The database the app uses never received 20261206210000.

  Earlier on the same database:
  - "Cannot read property 'other' of undefined" in SetRow, fixed by 8df990e on fix/set-type-fallback.
  - That fix is now superseded and stays unmerged.

  Context: the user had already merged T1-T5 to main (PRs up to #35).

  Decisions for T6, made by the parent:
  - Applied migrations are never edited. A new migration replaces get_workout_exercises (back to its baseline body), get_progress_sessions (back to 20261129, no warm-up filter) and prevent_finished_workout_set_changes (the 20261207 rule without set_type). It then drops the column and the enum, and comes with a rollback.
  - The client stops reading and sending set_type, so saving sets works even on a database that never ran 20261206.
