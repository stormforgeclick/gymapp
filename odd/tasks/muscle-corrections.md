# Muscle corrections for muscle load

Correct the public catalog's muscle data for the Progress › "Carga por músculo" card, inside the app (no catalog or DB change), and add an "Aductores" group.
Branch `feat/muscle-corrections` from main 225d041. Follows `odd/tasks/muscle-load.md`.

## Specs

- **S1 — Aductores group.** User: "crear un grupo aductores". New muscle group "Aductores" / "Adductors". Catalog names for the adductors (e.g. "adductors") count there, not in Glúteos. The card lists it like any other muscle, with the same rules (10–20 range, 48 h recovery, spike).
- **S2 — Corrections live in code, rule-based.** User: "estas decisiones tomalas tu, pon un agente a escribir los datos pero decide si poner las correcciones en una nueva tabla o usar la que cree como guia". Decision (parent): no new DB table; a typed corrections module in `src/lib/` applied by `muscleLoad` before counting, matching exercise families by the catalog English name (`exercise_names.name_en`), plus exact-name entries where a family rule doesn't fit. A correction may replace the primary muscle and/or replace the secondary list. The proposal table below is the guide.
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
- **S5 — Evidence.** Data comes from `supabase/seed.full.sql` (the full catalog). Tests assert the corrected result for each of the user's exercises by its `name_en`, the family edge cases above, and that an exercise with no correction is unchanged. Report how many catalog exercises each rule changes, with a few examples, so the parent can review.
- **S6 — Docs.** `docs/arquitectura.md` Progress row describes the corrections, the 0.25 weight and Aductores (13 muscles).

## Tasks

| ID | Specs | Route | Commit |
|---|---|---|---|
| T1 | S1–S6 | worker | 3195b1a |

## Log

- L1 (user, 2026-12-14): "listo publica el ota, antes de smtp es mas urgente corregir el feature de la carga muscular pq todavia no hay users"
- L2 (user): "crear un grupo aductores, estas decisiones tomalas tu, pon un agente a escribir los datos pero decide si poner las correcciones en una nueva tabla o usar la que cree como guia"
- L3 (parent decision): corrections in code (typed module, family rules by `name_en`), not a DB table: single consumer, versioned with tests, ships by OTA, no migration. Move to a table if another screen needs corrected muscles.
