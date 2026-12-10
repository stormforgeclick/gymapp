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
| T1 | S1–S5 | worker | see L4 |

## Log

- **L1** (user): "haz que podamos editar la fecha de la rutina hecha tambien"
- **L2** (user answers): "Calendario propio en JS (Recomendado)"; "Solo el día (Recomendado)"; "Cualquier día pasado, nunca futuro (Recomendado)".
- **L3** (context):
  - The finished-workout guard (`prevent_finished_workout_set_changes`; latest in `20261211100000` or `20261208100000`) only lets weight and reps change.
  - The detail's edit mode is `src/views/WorkoutDetail/index.tsx` (editing state).
  - The workout day comes from `src/lib/workoutDay.ts`.
  - No date picker dependency exists.
  - OTA runtime is `145189db…`.
- **L4** (evidence):
  - Migration `20261212100000_move_finished_workout.sql`: `move_finished_workout(p_workout_id, p_days, p_time_zone)` is SECURITY DEFINER. The guards let only time changes through, while a transaction-local `gymbro.moving_workout` names the workout and the statement is not run as anon/authenticated.
  - Rollback `20261212_undo_move_finished_workout.sql`, tested.
  - RED per rule (worker).
  - Coverage run: 81 suites / 1008 tests; tsc, lint and test:db 22/22 clean; fingerprint `145189db…` unchanged.
  - Independent verify: S1–S5 met, no guard bypass. Its probe was added as `supabase/tests/move_workout_guard_bypass.sql` (passes).
  - Known limits:
    - the client's zone bounds "today" to under 24 h ahead of now();
    - a DST gap can make a moved workout 0 min long;
    - the server zone comes from expo-localization and the screen zone from JS.
- **L5** (native review, approved with advisories; fixing three before the PR):
  - R3-001: a double tap on confirm sends the same day delta twice, and the workout lands twice as far.
  - R4-001: if the response is lost after commit, the app shows an error, and a retry applies the delta again.
  - R1-001: `p_time_zone` accepts POSIX zones beyond ±14 h, so a direct RPC call can date a workout in the future, breaking S3.
- **L6** (fixes for L5): migration `20261213100000_move_finished_workout_expected_start.sql`.
  - `p_expected_started_at`: a stale repeat gets P0409 and changes nothing; the client refetches and shows "La fecha ya había cambiado; te mostramos la actual."
  - Only `pg_timezone_names` zones are accepted, plus an absolute bound of `now() + 1 day`.
  - Confirm is sent once.
  - The rollback undoes both migrations.
  - Coverage run: 81 suites / 1016 tests; tsc, lint and test:db 25/25 clean; fingerprint unchanged.
