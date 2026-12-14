# Muscle corrections for muscle load

Correct the public catalog's muscle data for the Progress › "Carga por músculo" card, inside the app (no catalog or DB change), and add an "Aductores" group.
Branch `feat/muscle-corrections` from main 225d041. Follows `odd/tasks/muscle-load.md`.

## Specs

- **S1 — Aductores group.** User: "crear un grupo aductores". New muscle group "Aductores" / "Adductors". Catalog names for the adductors (e.g. "adductors") count there, not in Glúteos. The card lists it like any other muscle, with the same rules (10–20 range, 48 h recovery, spike).
- **S2 — Corrections live in the database (revised, L4–L5).** User: "No me encanta tener las correcciones en el front", then chose "Tabla de correcciones + vista (recomendado)": "Tabla nueva con una fila por ejercicio corregido (músculo principal y secundarios con su peso). Una vista combina catálogo y correcciones y la app solo la lee. El catálogo no se toca y una corrección se cambia con un UPDATE, sin OTA." So: a corrections table (one row per corrected catalog exercise: corrected primary as a catalog target, and its secondaries as catalog muscle groups each with a weight), filled by the migration with explicit rows (the family rules of the first version are used only to generate that data, keyed by the stable `gymbro_exercises.exercise_id`), and a public-read view that returns, for every catalog exercise, its effective primary and secondaries with weights (catalog secondaries weigh 0.5). The app reads the view and only counts; no correction data or rules remain in `src/`. Clients can't write the table. The 13-group mapping (`MUSCLE_BY_NAME`, incl. Aductores) stays in the app.
- **S3 — Secondary weights.** A secondary gives 0.5 by default, or 0.25 when marked minor. Direct/indirect split and all states keep working (direct + indirect = weekly).
- **S4 — Guide (proposal shown to the user, Aducción changed per S1):**

  | Exercise (user's) | Catalog today | Corrected |
  |---|---|---|
  | Press de pierna en trineo 45° | Glúteos · cuád, isquios, pantorrillas 0.5 | Cuádriceps · Glúteos 0.5, Isquios 0.25 |
  | Hack squat en trineo | Glúteos · cuád, isquios, pantorrillas 0.5 | Cuádriceps · Glúteos 0.5 |
  | Peso muerto rumano con barra | Glúteos · isquios, espalda 0.5 | Isquiotibiales · Glúteos 0.5, Espalda 0.25 |
  | Extensión de piernas | Cuádriceps · isquios 0.5 | Cuádriceps · (nada) |
  | Curl femoral sentado | Isquios · pantorrillas 0.5 | Isquiotibiales · (nada) |
  | Aducción de cadera en polea | Glúteos · cuádriceps 0.5 | Aductores · (nada) |
  | Elevación lateral a un brazo con cable | Hombros · trapecios, tríceps 0.5 | Hombros · Trapecios 0.25 |
  | Extensiones / patadas de tríceps | Tríceps · hombros o antebrazos 0.5 | Tríceps · (nada) |
  | Curl martillo con cable | Bíceps · antebrazos 0.5 | Sin cambio |
  | Curl inclinado con mancuernas | Bíceps · antebrazos 0.5 | Bíceps · Antebrazos 0.25 |
  | Jalón y remos | Espalda · bíceps, antebrazos 0.5 | Espalda · Bíceps 0.5, Antebrazos 0.25 |
  | Press de pecho, pájaros / aperturas inversas, gemelos | — | Sin cambio |

  Each row generalizes to its family across the catalog (all leg presses and hack squats; Romanian / stiff-leg deadlifts; leg extensions; leg curls; adductor movements; lateral raises; triceps isolation: extensions, pushdowns, kickbacks; non-hammer curls; pulldowns and rows; hammer / reverse curls keep forearms 0.5). Be conservative: a family rule must not catch compound movements it wasn't meant for (e.g. "lateral raise" vs "lateral lunge", "row" vs "upright row"/"narrow"; "curl" vs "leg curl"/"wrist curl"), and anything unsure stays as the catalog says.
- **S5 — Evidence.** Data comes from `supabase/seed.full.sql` (the full catalog). DB tests (`supabase/tests/`) assert through the view the corrected result for exercises present in the local seed, that an uncorrected exercise returns the catalog muscles at 0.5, and that clients can read the view but can't write the table. The app tests assert counting from the view's weights. Report the row count per family with examples.
- **S7 — Database rules.** New migration only, with its rollback in `supabase/rollbacks/` listed in `docs/base-de-datos.md`; `src/types/database.ts` updated; `docs/base-de-datos.md` describes the table and the view. Locally `npx supabase migration up --local` (never `db reset`), `npm run test:db`.
- **S6 — Docs.** `docs/arquitectura.md` Progress row describes the corrections, the 0.25 weight and Aductores (13 muscles).

## Tasks

| ID | Specs | Route | Commit |
|---|---|---|---|
| T1 | S1–S6 | worker | 3195b1a (front version, superseded by T2) |
| T2 | S1–S7 | worker | 3c9b841 |

## Log

- L1 (user, 2026-12-14): "listo publica el ota, antes de smtp es mas urgente corregir el feature de la carga muscular pq todavia no hay users"
- L2 (user): "crear un grupo aductores, estas decisiones tomalas tu, pon un agente a escribir los datos pero decide si poner las correcciones en una nueva tabla o usar la que cree como guia"
- L3 (parent decision): corrections in code (typed module, family rules by `name_en`), not a DB table: single consumer, versioned with tests, ships by OTA, no migration. Move to a table if another screen needs corrected muscles.
- L4 (user): "No me encanta tener las correcciones en el front"
- L5 (user choice): "Tabla de correcciones + vista (recomendado)" — over also moving the 13-group mapping to the DB, or updating the catalog directly.
