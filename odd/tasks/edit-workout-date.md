# Edit the date of a finished workout

From the workout detail's edit mode, the person picks another day on an in-app calendar and the whole workout moves to that day. Branch `feat/edit-workout-date`.

## Specs

- **S1. Where and how.** "haz que podamos editar la fecha de la rutina hecha tambien".
  - In the workout detail (History › a workout), while in edit mode ("Editar"), the date can be changed.
  - Tapping it opens a sheet with a monthly calendar built with the app's own components: "Calendario propio en JS (Recomendado)". No new native dependency, so it ships by OTA.
- **S2. Only the day.** "Solo el día (Recomendado)".
  - The workout moves whole: `started_at`, `finished_at` and every set's `completed_at` shift by the same number of days. The times of day stay as they were.
  - The workout's shown day (`workoutDay`: the local day with the most checked sets, else `started_at`) becomes the chosen day.
- **S3. Allowed days.** "Cualquier día pasado, nunca futuro (Recomendado)": any day up to today inclusive. Future days cannot be chosen in the calendar, and the database refuses them too.
- **S4. Database.**
  - A new migration with a function that only the owner can call, only on a finished workout.
  - It shifts the workout's times and is allowed past the finished-workout guard.
  - It refuses a move whose result would be in the future.
  - It comes with a rollback script and DB tests.
  - It goes to production before the OTA.
  - The app installed today keeps working.
- **S5. Consistency.** History (list and detail), Progress (streak, week, counts) and the exercise chart show the new day after the move. Every visible text is in `src/i18n/es.ts` and `src/i18n/en.ts` (app copy uses tú).

## Tasks

| ID | Specs | Route | Commit |
|---|---|---|---|
| T1 | S1–S5 | worker | |

## Log

- **L1** (user): "haz que podamos editar la fecha de la rutina hecha tambien"
- **L2** (user answers): "Calendario propio en JS (Recomendado)"; "Solo el día (Recomendado)"; "Cualquier día pasado, nunca futuro (Recomendado)".
- **L3** (context):
  - The finished-workout guard (`prevent_finished_workout_set_changes`; latest in `20261211100000` or `20261208100000`) only lets weight and reps change.
  - The detail's edit mode is `src/views/WorkoutDetail/index.tsx` (editing state).
  - The workout day comes from `src/lib/workoutDay.ts`.
  - No date picker dependency exists.
  - OTA runtime is `145189db…`.
