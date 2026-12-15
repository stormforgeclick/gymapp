# Muscle audit corrections

Apply the read-only audit of the 1324 catalog exercises: 880 muscle corrections (785 change the counts, 95 cleanups), a way to say an exercise does not count, an "adductors" secondary, and 21 exercise-name fixes. Branch `feat/muscle-audit-corrections` from main af943e1. Follows `odd/tasks/muscle-corrections.md`.
Audit inputs (OS temp, generated from production read-only): `%TEMP%\gpOC3j7F\muscle-audit\` — `corrections.json` (880 rows), `names.json` (21 changes), `policy.md` (review rules), `changes.csv` (before/after per exercise).

## Specs

- **S1 — Apply all muscle corrections.** User chose "Aplicar las 785 + las 95 limpiezas": "Lo mismo, y además dejo los datos limpios aunque no cambien el conteo." ("Lo mismo" = "Una migración con 'no cuenta' para estiramientos, el secundario 'aductores' y las correcciones. Te muestro el PR antes de llevarlo a producción.")
- **S2 — Fix the names.** User chose "Sí, todo": "Los 4 rotos, los nombres repetidos en español (y el error de traducción del remo) y 2 traducciones."
- **S3 — Production only after the PR is seen.** Nothing reaches production until the user has seen the PR and gives the OK (S1 quote: "Te muestro el PR antes de llevarlo a producción.").
- **S4 — "No cuenta".** `exercise_muscle_corrections.target_id` becomes nullable: a correction with no target means the exercise adds no sets to any muscle (stretches, mobility). Such a correction has no secondaries. When a correction exists, the view `exercise_muscles` returns its target (possibly null) and its secondaries, never the catalog's. The app counts nothing for an exercise with no target and no secondaries.
- **S5 — Adductors as a secondary.** `muscle_groups` gets `adductors` (es: `aductores`), which the app already folds into Aductores. The exercise search filter must not offer a muscle group with no exercises: if its options list every `muscle_groups` row, restrict them to groups that have exercises.
- **S6 — Correction data.** Upsert the 880 rows of `corrections.json` keyed by the stable `gymbro_exercises.exercise_id` (target, secondaries with weight 0.25/0.5, family slug); an exercise's secondaries are replaced. Corrected exercises not in the file keep their current correction. A guard stops the migration if any target or muscle-group name it uses is missing.
- **S7 — Name data.** Apply the 21 changes of `names.json` to `exercise_names` (name_en and/or name_es) by `exercise_id`: 4 broken "45в°" → "45°"; 6 exact duplicates get " v. 2" on the variant the user doesn't use; 9 Spanish collisions get distinct names (incl. "remo en banco inclinado con mancuerna" for dumbbell incline row); 2 translations ("esfinge", "abdominales en ovillo"). If an `exercise_names` row is shared by more than one exercise, only the intended exercise changes. After it, no two exercises share a name_en or a name_es.
- **S8 — Database rules.** New migrations only, each with its rollback in `supabase/rollbacks/` (restoring the exact previous state, data included) listed in `docs/base-de-datos.md`; DB tests in `supabase/tests/`; `src/types/database.ts` updated; `docs/base-de-datos.md` and `docs/arquitectura.md` describe "no cuenta", the cardio rule and adductors. Locally `npx supabase migration up --local` (never `db reset`), `npm run test:db`.

## Tasks

| ID | Specs | Route | Risk | Commit |
|---|---|---|---|---|
| T1 | S4, S5, S8 — schema: nullable target + view + adductors group + filter, app test | worker | item 1/3 (prod table + view contract) | 668253f |
| T2 | S1, S6, S8 — 880 corrections data migration | worker | item 1 (rewrites stored data) | 27fb858 |
| T3 | S2, S7, S8 — 21 name fixes migration | worker | item 1 (rewrites catalog names) | b6ec640 |
| T4 | S3 — independent verify, PR, native review; production + OTA only after the user's OK | parent | — | — |

## Log

- L1 (user): "ok, revisa cada ejercicio dentro de la base de datos y verifica que los datos esten bien, prepara las correcciones que se deberian hacer pero no apliques cambios quiero ver que encontraste antes"
- L2 (parent): audit done read-only — 8 reviewers with `policy.md`, parent consolidation (Olympic lifts glute-primary; RDL family + forearms 0.25; good morning lower back 0.5; cardio without secondaries, since the app counted cardio secondaries). Results shown as a pattern table.
- L3 (user): first answers ("Aplicar las 785 que cambian el conteo", "Sí, todo"), then "preguntame de nuevo" — first answers void.
- L4 (user, final): "Aplicar las 785 + las 95 limpiezas"; names "Sí, todo".
