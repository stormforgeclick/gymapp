# Muscle load: weekly volume, recovery and load spikes per muscle

Progress shows a list of muscles with how much each one was trained, how recovered it is, and whether its load jumped. It is an estimate from logged sets, not a medical diagnosis. Branch `feat/muscle-load`.

## Specs

- **S1. What it measures.** The user selected all three: "Volumen semanal por músculo (Recomendado)", "Recuperación desde la última vez", "Saltos de carga".
  - **Weekly volume:** effective sets per muscle in the last 7 days, against a fixed range (about 10–20): low, good, too much.
  - **Recovery:** hours since each muscle was last trained. It reads as "recuperándose" when that was less than about 48 h ago.
  - **Load spike:** this week against the average of the previous 4 weeks. It warns at more than about 1.5×.
- **S2. Where it shows.** "Lista por músculo en Progreso (Recomendado)": a bar per muscle with its state.
- **S3. Effort.** "No por ahora (Recomendado)": only logged sets, muscles and dates count. Nothing new to log.
- **S4. Thresholds.** "Fijos al principio (Recomendado)": standard ranges, the same for everyone.
- **S5. Constraints.**
  - It is an estimate. The copy never says "sobreentrenado" as a diagnosis; it uses states such as "Poco", "En rango", "Mucho", "Recuperándose" and "Subiste rápido".
  - Tests first.
  - Ships by OTA: no native change. A migration is allowed if needed, with a rollback.
  - Copy in es/en (tú).

## Design (approved by the user, L4)

- **What counts as a set:** a checked set with reps > 0. These are the sets Progress already reads (`get_progress_sessions`).
  - It is dated by `completed_at`, falling back to the workout day.
  - Primary muscle: 1 set. Each secondary muscle: 0.5 set.
- **Muscle taxonomy:** the catalog has `gymbro_exercises.target_id` → `targets` (for example pectorals, upper back, lats, delts, biceps, triceps, quads, glutes, hamstrings, calves, abs) and `exercise_secondary_muscles` → `muscle_groups`. Both use overlapping names: traps/trapezius, quads/quadriceps, delts/shoulders, abs/abdominals. One fixed map folds them into about 12 muscles:
  - Pecho; Espalda (dorsales + espalda alta + romboides); Hombros; Bíceps; Tríceps; Antebrazos; Abdomen/core; Cuádriceps; Isquiotibiales; Glúteos; Pantorrillas; Trapecios.
  - Anything unmapped (for example the cardiovascular system) is left out.
- **Data:** the app needs each set's muscles. Either `get_progress_sessions` adds the exercise's target and secondary ids, or a new read returns the exercise → muscles map. Pick the lighter one when implementing; the payload already grows with `checked_times`.
- **Computation:** a pure function in `src/lib/muscleLoad.ts`, with unit tests for each rule, using the phone's local time.
- **Screen:** a "Carga por músculo" section in Progress. Each muscle shows weekly sets as a bar against the range, its state, and "hace 20 h" when it is recovering. Muscles with no sets in 4 weeks are hidden; with no history at all the section is hidden.

## Tasks

| ID | Specs | Route | Commit |
|---|---|---|---|
| T1 | S1–S5 (data, computation, screen) | worker | see L5 |

## Log

- **L1** (user): "algo que he estado pensando es en meter algun modo de saber si una parte del cuerpo esta sobreentrenado o sobrecargado cuando termines con los puntos encontrados empezamos a planear este feature"
- **L2** (user answers): "Volumen semanal por músculo (Recomendado), Recuperación desde la última vez, Saltos de carga"; "Lista por músculo en Progreso (Recomendado)"; "No por ahora (Recomendado)"; "Fijos al principio (Recomendado)".
- **L3** (catalog, local DB):
  - 40 exercises locally; production likely has more.
  - Primary muscle via `target_id` → `targets`; secondary muscles via `exercise_secondary_muscles` → `muscle_groups` (75 rows locally).
  - Names overlap between the two tables.
- **L4** (user): "ok x2". This approves the design: the 12-muscle list, primary = 1 set and each secondary = 0.5.
- **L5** (evidence):
  - `src/lib/muscleLoad.ts`: a pure function with named thresholds; 59 tests.
  - The muscles come from a direct, public-read catalog query: `gymbro_exercises` → `targets` and `exercise_secondary_muscles` → `muscle_groups`, by `name_en`, chunked, with a 24 h cache. No migration.
  - `MuscleLoadCard` is the last section of Progress.
  - Map: 39 catalog names into 12 muscles; the cardiovascular system and unknown names are ignored.
  - RED is recorded by the worker.
  - Coverage run: 95 suites / 1203 tests; tsc and lint clean; fingerprint `145189db…` unchanged.
