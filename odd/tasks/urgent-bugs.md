# Fix five urgent bugs (duration, exercise search, offline Home, Gymbros privacy, people search)

The user listed five bugs "para arreglar ya". Branch `fix/urgent-bugs`. Copy in es/en (tú form), tests first (one RED per rule), new migrations only, each with a rollback under `supabase/rollbacks/` and DB tests in `supabase/tests/`, no native change.

## Specs

- **S1. Workout duration ends at the last set.** "La duración de los entrenos sale mal. Cuenta hasta que tocas "Terminar", no hasta tu última serie. De 21 entrenos, 5 marcan más de 4 horas. Uno dice 1,268 min y sus series ocuparon 35."
  - A finished workout's duration runs from `started_at` to the latest `completed_at` of its sets. Only when no set has a `completed_at` does it fall back to `finished_at` (today's behaviour).
  - The same rule everywhere a duration is shown: History list, workout summary, workout detail, and anything else that shows one.
  - Stored data is not rewritten; `finish_workout` keeps stamping `finished_at`.
- **S2. Exercise search ignores accents, matches words, sorts by relevance.** "El buscador de ejercicios falla sin acentos. "jalon", "gluteo" y "press banca" dan 0 resultados, pero "jalón" da 34 y "press de banca" 20. También convendría ordenar por relevancia, porque hoy es alfabético."
  - "jalon" finds the same exercises as "jalón"; "gluteo" finds the "glúteo" ones. Case and accents never matter (ñ stays ñ).
  - "press banca" finds "Press de banca": every word of the search must appear in the name, in any order.
  - Results are ordered by relevance, then alphabetically: an exact name first, then names starting with the search, then names where a word starts with the search words, then the rest.
  - Applies to the Spanish and English names, as today.
- **S3. Offline, Home does not look empty and "Ir" does not lock.** "Sin señal, la app parece vacía. Por lo que veo en el código, si la abres sin conexión, Inicio dice "Este split aún no tiene rutinas" y ofrece crear la primera. Si tocas "Ir", los botones se bloquean sin aviso. Un entreno ya empezado sí funciona sin conexión."
  - Opened offline, Home shows the routines it last saw (routines and splits are kept on the phone like the active workout).
  - Offline with nothing saved, Home says there is no connection; it never says "Este split aún no tiene rutinas" nor offers to create the first one unless the split really has none.
  - Tapping "Ir" offline tells the person they need a connection to start a workout, and the buttons stay usable.
  - A workout already started keeps working offline, as today.
- **S4. Choosing @usuario offers to change privacy.** "Casi nadie puede encontrarte en Gymbros. La app dice que con tu @usuario te encuentran, pero los perfiles nacen privados y esos no aparecen. Hoy 5 de 6 cuentas están así. Al elegir @usuario, debería ofrecer cambiar la privacidad."
  - When a person with a private profile saves a @usuario, the app offers to change their privacy (Gymbros or Público) or keep it private.
  - The copy that says the @usuario lets others find you is true: it says it works when the profile is not private.
  - Existing accounts are not changed in the database.
- **S5. People search by full name.** "Buscar personas por nombre completo no funciona. "Juan Pérez" no encuentra a Juan Pérez."
  - "Juan Pérez" finds Juan Pérez; "juan perez" too (accents and case never matter).
  - Who can be found stays as today: public profiles by name or @usuario, Gymbros-only profiles only by their exact @usuario, private profiles never.

## Tasks

| ID | Specs | Route | Commit |
|---|---|---|---|
| T1 | S1 | worker B (duration) | fcc4f7f |
| T2 | S2 | worker A (SQL search) | ea82e38 |
| T3 | S5 | worker A (SQL search); verify + native review (item 2) | 647eab1 |
| T4 | S3 | worker C (offline) | 3fec9c9 |
| T5 | S4 | parent inline, after T4 (shares i18n) | 7587d80 |
| T6 | S5 | worker (review advisories L6 in a follow-up migration) | 488603d |

## Log

- **L1** (user, verbatim): "1. Bugs para arreglar ya
La duración de los entrenos sale mal. Cuenta hasta que tocas "Terminar", no hasta tu última serie. De 21 entrenos, 5 marcan más de 4 horas. Uno dice 1,268 min y sus series ocuparon 35.
El buscador de ejercicios falla sin acentos. "jalon", "gluteo" y "press banca" dan 0 resultados, pero "jalón" da 34 y "press de banca" 20. También convendría ordenar por relevancia, porque hoy es alfabético.
Sin señal, la app parece vacía. Por lo que veo en el código, si la abres sin conexión, Inicio dice "Este split aún no tiene rutinas" y ofrece crear la primera. Si tocas "Ir", los botones se bloquean sin aviso. Un entreno ya empezado sí funciona sin conexión.
Casi nadie puede encontrarte en Gymbros. La app dice que con tu @usuario te encuentran, pero los perfiles nacen privados y esos no aparecen. Hoy 5 de 6 cuentas están así. Al elegir @usuario, debería ofrecer cambiar la privacidad.
Buscar personas por nombre completo no funciona. "Juan Pérez" no encuentra a Juan Pérez."
- **L2** (parent decision): starting a new workout offline is out of scope; S3 only stops the silent lock and tells the person. Duration keeps `started_at` as its start, since the report names only the end.
- **L3** (evidence): jest 125 suites / 1594 tests pass; `npm run test:db` 49/49 + `people_search_privacy.sql`; lint clean; `tsc` only reports `ActivityBell.tsx` `/activity`, caused by stale git-ignored `.expo/types` route types (file untouched by this branch).
- **L4** (risk): T3 is item 2 (security-definer `search_profiles` gates visibility). Independent verify: S5 met, no leak, rollback byte-identical to baseline; its regression test was added as `supabase/tests/people_search_privacy.sql`. T3 was moved to the last commit so native review covers it alone. Native review lineage `review-d8bb8956bdbc85df` first stopped on a missing `review-risk` model; after the user assigned it, the review closed approved (receipt burned).
- **L5** (deploy): apply migrations `20261226100000` and `20261226110000` to production; they work without an OTA (client unchanged for search). T1, T4 and T5 need the OTA.
- **L6** (review advisories, non-blocking, follow-up): R1-001/R3-001 the 2-character minimum is checked before tabs/newlines become spaces, so one letter plus a tab can prefix-match public profiles whose first name is one letter; R3-002 DB tests depend on the default limit of 20 and ambient data; R3-003 decomposed (NFD) accents are not folded.
- **L7** (user, verbatim): "arregla y abres prs". Fix the L6 advisories (T6) and open the PRs.
- **L8** (evidence): T6 RED→GREEN, rollback RED again, `npm run test:db` 50/50. Native review `review-2517f72e33dc71d0` approved. Non-blocking follow-ups: R3-001 the 50 cap is also the function's hard cap, so the DB tests can still be paged out by 50+ ambient matches; R3-002 an exact Gymbros @usuario followed by a pasted tab/newline now matches (still exact, untested).
