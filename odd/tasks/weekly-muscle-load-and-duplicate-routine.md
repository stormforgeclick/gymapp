# Weekly muscle load and duplicate routine

Make the muscle load a calendar week (Monday 00:00 to Sunday, phone time) with a history of past weeks, and add "Duplicar" for a routine. Two independent units in parallel worktrees: T1 is JS-only (OTA); T2 adds a migration.

## Specs

- **S1 — Weekly reset.** User: "la carga muscular me gstaria actualizarla cada semana, con unn historial, hoy no se cada cuanto se este actualizando pero necesito que se reinicie los lunes a las 00:00".
  - Today the load counts a rolling 168 h before now (`src/lib/muscleLoad.ts` `muscleLoad()`, bucket `floor((now − setTime) / WEEK_MS)`); it never resets.
  - The load counts sets by calendar week: Monday 00:00 to the next Monday 00:00 in the phone's local time (`startOfWeek` in `src/lib/weeks.ts`, daylight-saving safe). The current week runs from this Monday 00:00 to now. Which time a set uses is unchanged (its `completed_at`, else the workout day).
  - Parent decisions, told to the user: "Recuperando" (48 h) stays in real hours, and is shown only for the current week. The spike rule keeps its meaning (ratio 1.5 against the 4 weeks before) with calendar weeks instead of rolling windows. The direct/indirect split, the 10–20 range and the states are unchanged.
- **S2 — History.** User chose "Selector de semana en la misma tarjeta (recomendado)": "Flechas ‹ 8–14 dic › arriba de la tarjeta; muestra esa semana con las mismas barras y estados." and "Recalcular (recomendado)": "Siempre con tus datos actuales: si corregís un entreno viejo o un músculo del catálogo, el historial se ajusta. Sin tablas nuevas, por OTA."
  - Parent decisions, told to the user: the history reaches back to the week of the first workout; the forward arrow stops at the current week. For a past week the card lists the muscles trained that week; the current week keeps today's 28-day rule, so a muscle at 0 sets still shows at the start of the week. Muscles are fetched (`exercise_muscles`) for the exercises the shown week and its 4 previous weeks need. Labels and accessibility texts name the week ("Esta semana" / the date range) in both languages.
- **S3 — Duplicate a routine.** User: "a ver si puedes meter en la edicion de split el duplicar rutinas, porfis". Chose "En la hoja de editar rutina (lápiz)": "Junto a renombrar, color, mover y eliminar, dentro de la rutina." and "Automático: \"Nombre (copia)\"": "Se crea al instante; la renombrás después si querés."
  - Parent design, told to the user: an independent copy (no link to the original, so no "Actualizar mi copia" banner) with everything: exercises, sets, weights, RIR and notes. Name "{nombre} (copia)" / "{name} (copy)". It lands right after the original in the same split (later routines shift; `UNIQUE(split_id, position)`). Owner only; not for archived routines; online only (disabled offline). It counts as a change in the "Editando" session (`reportRoutineEdit` with the new routine). After duplicating, the sheet closes, a toast "Rutina duplicada" shows and the new routine opens.
  - `import_routine` is not reused: it sets `source_routine_id`, which would show the update banner (migration 20261223100000).
- **S4 — Rules.** Test-first; every visible text in `src/i18n/es.ts` and `src/i18n/en.ts` (Spanish "tú"); new migrations only, each with a rollback in `supabase/rollbacks/` listed in `docs/base-de-datos.md` and DB tests (DO block + `_helpers.sql`); migrations must work on an empty database (CI runs them before `supabase/seed.sql`); `docs/arquitectura.md` updated; JS + migrations only (runtime fingerprint `5874245b…` unchanged).

## Tasks

| ID | Specs | Route | Branch | Commit |
|---|---|---|---|---|
| T1 | S1, S2, S4 — weekly muscle load + history | worker (worktree A) | feat/weekly-muscle-load | 9e60ad5 (PR #77) |
| T2 | S3, S4 — duplicate routine | worker (worktree B) | feat/duplicate-routine | — |

## Log

- L1 (user): "Otra cosa, la carga muscular me gstaria actualizarla cada semana, con unn historial, hoy no se cada cuanto se este actualizando pero necesito que se reinicie los lunes a las 00:00 y a ver si puedes meter en la edicion de split el duplicar rutinas, porfis"
- L2 (user, questions): history "Selector de semana en la misma tarjeta (recomendado)"; past weeks "Recalcular (recomendado)"; duplicate button "En la hoja de editar rutina (lápiz)"; copy name "Automático: \"Nombre (copia)\"".
- L3 (parent evidence): rolling window in `src/lib/muscleLoad.ts` `muscleLoad()` (line ~208) with "now" = `new Date()` (`src/views/Progress/index.tsx:65`); data from `get_progress_sessions` (all finished workouts, no date limit); no duplicate-one-routine RPC; `duplicate_split` (baseline :667-720) and `import_routine` (`20261214100000_share_copy_privacy.sql:202-283`) set `source_routine_id`.
- L4 (evidence): T1 9e60ad5, 1441 tests, native review not due, PR #77. T2: independent verify met S3/S4 (advisory: original row not locked, fixed in the DB commit with split FOR UPDATE then original FOR SHARE, proven by a two-session script; pre-existing create_routine position race left as follow-up); native review approved (review-eddf48d5e0294d5b, 3 advisories: R3-002 double press and R4-001 lost response fixed in the retry-safety commit; R3-001 two-session proof stays an ad-hoc script, not in test:db).
