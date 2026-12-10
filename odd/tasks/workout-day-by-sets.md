# Workout day = the day most of its sets were done

Each set stores when it was checked. A workout's day is the local day with the most checked sets, falling back to the day it was started. Used by Progress (streak, week days, weekly counts), the exercise chart and History. Branch `feat/workout-day-by-sets`.

## Specs

- **S1. Store when a set is done.** "Guardar la hora al tildar la serie (Recomendado)": a new `completed_at` column that the phone sets when the set is checked. It works offline and does not change when the workout is edited later. Unchecking clears it. Old app binaries don't send it, so the database fills it with `now()` when `completed` turns true without one.
- **S2. The day of a workout.** "Alinea los entrenamientos para que tome el dia en el que se hicieron la mayoria de series".
  - The day is the local day (the phone's time zone) with the most checked sets that have `completed_at`.
  - On a tie, the earliest of the tied days wins.
  - With no `completed_at`, it is the day the workout was started (`started_at`). This covers old workouts.
- **S3. Where it applies** (user selection): "Racha, días de la semana y conteo semanal", "Gráfico de cada ejercicio", "Fecha en Historial y en el detalle".
- **S4. Migration and OTA.**
  - New migrations only.
  - The migration must be compatible with the app already installed, and go to production before the OTA.
  - The change must stay JS plus migration (no native change), so the runtime fingerprint `145189db…` is unchanged.
- **S5. Ignore the export output.** "agrega el dist al ignore": `/dist/` in `.gitignore`.

## Tasks

| ID | Specs | Route | Commit |
|---|---|---|---|
| T1 | S1, S4 | worker | see L4 |
| T2 | S2, S3 | worker | see L4 |
| T3 | S5 | inline | 1c35031 |

## Log

- **L1** (user): "Alinea los entrenamientos para que tome el dia en el que se hicieron la mayoria de series, y agrega el dist al ignore"
- **L2** (user answers):
  - "Guardar la hora al tildar la serie (Recomendado)".
  - Where: "Racha, días de la semana y conteo semanal", "Gráfico de cada ejercicio", "Fecha en Historial y en el detalle".
- **L3** (context):
  - `workout_sets` has only `created_at` (set at start for routine sets) and `updated_at` (server time of the last change, wrong for offline sync and later edits).
  - PR #51 moved Progress to `started_at`.
  - The preview build's runtime is `145189db250993550bcd295ad8b699a093faf4b6`.
- **L4** (evidence):
  - Migration `20261211100000_workout_set_completed_at.sql` adds the column and trigger, and adds `completed_at` per set to `get_workout_exercises` and `get_progress_sessions`.
  - Rollback `supabase/rollbacks/20261211_undo_workout_set_completed_at.sql`, tested inside begin/rollback.
  - `src/lib/workoutDay.ts`, and `withCompletedAt` in the offline set update.
  - RED is recorded per rule by the worker.
  - Coverage run: 77 suites / 974 tests; tsc, lint and test:db 17/17 clean; fingerprint `145189db…` unchanged.
  - Independent verify: S1–S5 met, no blockers.
    - Its full run had History and WorkoutDetail failing under load; they pass alone and in the coverage run.
    - Known gap: Progress ignores checked sets with 0 or no reps when picking the day; History counts them.
