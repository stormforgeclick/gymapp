# In-app routine sharing: privacy fixes and simpler copies

Sharing stays inside the app (no links or QR yet). This fixes what copies leak and makes copies clearer: who they come from, no duplicates, and copying a whole split. Branch `feat/sharing-in-app`.

## Specs

- **S1. Privacy fixes.** "Arreglos de privacidad (Recomendado)": "No copiar notas/RIR del autor ni rutinas archivadas, y que una asignación de entrenador pendiente no dé acceso. Migración + tests."
  - A copy (`import_routine`, `import_split`/`clone_split_for_user`) does not carry the author's notes or RIR. It carries only what the shared preview shows.
  - Copying a split skips archived routines.
  - A trainer assignment gives view access only once accepted, not while `pending`.
- **S2. Author on the copy.** "Mostrar el autor en la copia": "\"Basada en la rutina de @juan\" en tu copia, con link a su perfil (el dato ya se guarda)."
  - Shown on the copied routine. Tapping it opens the author's profile.
  - Nothing is shown when the source or its author can no longer be identified, or is no longer visible to you.
- **S3. No duplicate copies.** "Evitar copias duplicadas": "Si ya la guardaste: \"Ya la tienes\" con opción de abrirla o guardar otra copia."
- **S4. Copy a whole split.** "Copiar un split entero": "Botón en el perfil de otra persona para guardar todo su split (la base ya lo soporta)."
- **S5. Constraints.**
  - Sharing stays in-app (memory `gymapp/sharing-strategy`).
  - New migrations only, each with a rollback script, DB tests, and production before the OTA.
  - No native change (fingerprint `145189db…`).
  - Copy in `es.ts` and `en.ts` (tú).
  - Tests first.

## Tasks

| ID | Specs | Route | Commit |
|---|---|---|---|
| T1 | S1, S5 | worker | |
| T2 | S2, S3, S4, S5 | worker (after T1) | see L5 |
| T3 | S1 | worker | see L7 |

## Log

- **L1** (user): "Quisiera que quedara dentro de la app de momento, dejarlo sencillo y conforme vaya teniendo usuarios anadir conexiones qr y todo"
- **L2** (user selection): "Arreglos de privacidad (Recomendado)", "Mostrar el autor en la copia", "Evitar copias duplicadas", "Copiar un split entero".
- **L3** (explore map, baseline.sql):
  - `import_routine` copies notes and RIR at `:1420,1425`, while `get_shared_routine_exercises` hides them (`:1201-1225`).
  - The `clone_split_for_user` loop has no `archived_at` filter (`:433-437`).
  - `can_view_routine`/`can_view_split` accept a `pending` trainer assignment (`:351-355`, `:384-388`); they were moved to the `private` schema in `20261031010000`.
  - `source_routine_id`/`source_split_id` are never read in src.
  - `import_split` has no UI caller.
  - `SharedRoutine` keeps "saved" only in local state.
- **L4** (T1 evidence): migration `20261214100000_share_copy_privacy.sql` redefines `import_routine`, `clone_split_for_user`, `private.can_view_routine` and `private.can_view_split`, starting from the live definitions.
  - Notes and RIR are null unless the person copying owns the source.
  - Archived routines are skipped.
  - Trainer access requires status `accepted`.
  - Rollback `20261214_undo_share_copy_privacy.sql` is byte-identical to the live definitions.
  - RED 0/3, then GREEN; test:db 28/28; tsc clean.
  - Side effect: `accept_trainer_assignment` uses `clone_split_for_user`, so an accepted trainer split also arrives without the trainer's notes and RIR. No screen uses trainer assignments yet; this is a follow-up for the user to decide.
- **L5** (T2 evidence):
  - Migration `20261215100000_routine_source_author.sql` adds `get_routine_source_author`; rollback `20261215_undo_routine_source_author.sql`.
  - Screens: the author line in RoutineDetails, "Ya la tienes" in SharedRoutine (`useOwnCopy`), "Guardar split" in UserProfile (free name).
  - Coverage run: 84 suites / 1030 tests; tsc and lint clean; test:db 29/29; fingerprint unchanged.
  - Independent verify: S1–S5 met; `getOwnCopy` was run against the local REST.
- **L6** (verify finding, present at base): the RLS SELECT policies "Users view exercises of shared routines" and "Users view sets of shared routines" let any viewer read `routine_exercises.notes` and `routine_exercise_sets.rir` directly. This defeats S1, so it becomes T3.
  - T3 also covers two verify notes:
    - "You cannot import this split" shows the generic error;
    - the free split name is picked before my splits load.
- **L7** (T3 evidence): migration `20261216100000_shared_rows_owner_only.sql` drops the two shared-viewer SELECT policies. Only owners read `routine_exercises` and `routine_exercise_sets` directly; non-owners go through the definer RPCs, which hide notes and RIR. Rollback `20261216_undo_shared_rows_owner_only.sql`.
  - "Este split ya no está disponible" and "Esta rutina ya no está disponible" replace the generic errors.
  - "Guardar split" waits for my splits to load.
  - RED is recorded by the worker.
  - Coverage run: 1039 of 1040 tests pass. The failing HistoryScreen test timed out under load; alone it passes 16/16. tsc, lint and test:db 30/30 clean.
