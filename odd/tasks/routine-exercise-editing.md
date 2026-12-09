# Routine exercise editing: rep ranges, autosave, faster sets, swap, quick delete, closable toasts

Makes it easier to edit the exercises of a routine from the routine screen (`src/views/RoutineDetails/**`).
Branch `feat/routine-exercise-editing`, from `main` c363fa9. One commit per work unit; push and PR follow the session's standing permission.

## Specs

- **S1. Rep range.** The user picked: "Arreglar rango de reps (8–12) en el editor" — "Editar mínimo y máximo de reps y dejar de perder el rango al guardar. Recomendado: es un bug."
  - Today a set stored as 8–12 shows as "8" and saves as 8–8 (`toDraft` uses `min_reps`; `parseDraftSets` writes min = max).
  - Each set row edits a minimum and a maximum. An empty maximum means a fixed count (min = max). The maximum must not be lower than the minimum.
  - Opening and saving a set without touching it keeps its range unchanged.
- **S2. Autosave.** The user picked: "Autoguardado" — "Se guarda al salir del campo o al cerrar la tarjeta; sin botones Guardar/Cancelar."
  - The Save and Cancel buttons go away. A valid change is saved when a field loses focus, when a set is added or removed, and when the card is closed.
  - An invalid draft is not saved; its error shows and the card stays open.
  - One save per exercise runs at a time; the latest draft wins.
- **S3. Faster set editing.** The user picked: "Editar series más rápido" — "\"Aplicar a todas\" (ej. 4×10 a 60 kg en un paso) y sumar o quitar series con un toque."
  - ~~A set counter with − and + adds a set (a copy of the last one) or removes the last one in one tap.~~ Reverted by L8: the dashed "+ Agregar serie" button is back (it adds a copy of the last set); each set keeps its delete button.
  - ~~"Aplicar a todas" copies the first set's reps and weight to every set.~~ Removed by L7: the user found it unclear.
- **S4. Swap an exercise.** The user picked: "Cambiar ejercicio manteniendo series y lugar" — "Botón \"Cambiar\" en la tarjeta: elegís otro ejercicio y conserva la posición y las series."
  - The open card has a "Cambiar" button. It opens the exercise picker; choosing one replaces the exercise in place, keeping its position and its sets.
  - The exercises already in the routine cannot be chosen.
- **S5. Quick delete with undo.** The user picked: "Borrar rápido con deshacer" — "Borrar sin diálogo de confirmación, con un aviso de 'Deshacer' por unos segundos."
  - Deleting hides the exercise right away, with no dialog, and shows a toast with "Deshacer".
  - Undo brings it back unchanged. Without undo, the exercise is deleted on the server once the toast goes away.
- **S6. Closable toasts.** The user wrote: "Necesito poder cerrar los toasts".
  - Every toast has a close button. Closing a toast with an action does not run the action.
- **S7. No database changes.** The user answered the migration question with S6 instead of a migration item, so this feature does not change the database.

## Tasks

| ID | Specs | Route | Commit |
|---|---|---|---|
| T1 | S6 | inline | acf9a03 |
| T2 | S1 | inline | 52f2c66 |
| T3 | S2 | inline RED, then a worker (context backstop) | 72ff3b0 |
| T4 | S3 | worker (context backstop) | e0ea6f3 |
| T5 | S4, S7 | worker (context backstop) | df82dbc |
| T6 | S5 | worker (context backstop), with independent verification (risk items 1 and 4) | bbbf57b |

## Log

- **L1** (user): "Quiero poder editar mas facilmente las rutinas en cuanto a los ejercicios"
- **L2** (user, questionnaire):
  - Mejoras base: "Arreglar rango de reps (8–12) en el editor", "Cambiar ejercicio manteniendo series y lugar", "Editar series más rápido", "Borrar rápido con deshacer".
  - Con migración: "Necesito poder cerrar los toasts".
  - Guardado: "Autoguardado".
- **L3** (exploration): there is no edit mode; each card opens inline with Save/Cancel and a Delete button with a confirmation dialog. Swapping means delete, add (lands last), drag back and retype the sets. `routine_exercises` has `UNIQUE (routine_id, position)` and an owner UPDATE policy, so a swap can update `gymbro_exercise_id` directly with no migration. `replace_routine_exercise_sets` returns the saved sets.
- **L4** (evidence, 2026-12-08):
  - Full checks after T6: Jest 61 suites, 738 tests; `tsc` and lint clean; `test:db` 14/14, including the new `swap_routine_exercise.sql`.
  - Independent verification of T6: S5 and S6 met, no blockers.
  - `reorder_routine_exercises` rejects an id list that doesn't match the routine, so a reorder racing a delete fails safely with the existing rollback toast and no data loss.
  - Two of its regression tests were added: undo after a reorder, and an undone delete never sent.
- **L5** (slice): the branch is about 1,950 authored lines in 6 work-unit commits, past the ~400-line slice. It ships as one PR reviewed commit by commit, one commit per task.
- **L6** (follow-ups, non-blocking):
  - Any other toast (an error toast too) replaces a pending undo toast and commits that delete early.
  - A reorder sent between a committed delete and the refetch is rejected with a needless error.
  - Reopening the screen within the 5 s window shows the exercise again until the delete commits.
  - Killing the app while the undo toast is up keeps the exercise (no delete).
  - Deleting an open card drops a draft that was typed but not yet saved.
- **L7** (user, 2026-12-09): "Ok, el boton de aplicar a todas no me gusta, no se entiende bien hay que quitarlo". The "Aplicar a todas" button and its texts are removed; the set counter stays.
- **L8** (user, 2026-12-09): "No, haz rollback al boton de agregar series que estaba antes de que metieras mano". The Series − N + counter is replaced by the original dashed "Agregar serie" button; autosave stays.
