# UX quick wins and the workout package

Implements the 5 quick wins and the workout package from the UX/UI review of 2026-12-09 (code review, no device).
Delivery: PR 1 `feat/ux-quick-wins` (T1–T5) from `main` 2c73fb6; PR 2 `feat/workout-offline-and-edits` (T6–T9) from PR 1's branch.
One commit per work unit; push and PRs follow the session's standing permission.

## Specs

Quick wins. The user: "Ok, haz los 5 chicos y luego el paquete de entrenamiento". The 5, as proposed:

- **S1. Haptics.** "Vibración al marcar una serie y al terminar el entrenamiento."
  - A light haptic when a set is marked done.
  - A success haptic when the workout is finished.
  - A light haptic when a set is removed.
- **S2. Spanish auth errors.** "Errores de login y registro en español: hoy salen en inglés, por ejemplo 'Invalid login credentials'."
  - Known Supabase auth errors map to `es`/`en` keys.
  - An unknown error shows a generic translated message, never the raw English text.
  - The routine create/edit sheet error gets the same treatment (review finding: `AddRoutine.tsx:134`).
- **S3. Range and axis.** "Mostrar el rango '8–12' durante el entrenamiento, en vez de solo el mínimo, y arreglar el formato del eje en Progreso, que muestra '12,500' donde la lectura dice '12,5 t'."
  - The workout shows the planned rep range (e.g. "8–12"), not only the minimum.
  - The Progress chart's y-axis uses the format of the metric shown.
- **S4. Plan in the closed card.** "Mostrar las series en la tarjeta cerrada de la rutina, para ver el plan sin abrirla."
- **S5. Visible history.** "Historial visible con su propia fila, no solo un ícono sin texto, y la etiqueta 'Rutina eliminada' en lugar de 'Entreno libre'."
  - Also from the review: the history row tints the routine color with `useRoutineColor` so it shows in light mode.

Workout package. The user picked: "el paquete del entrenamiento (puntos 1 a 3 de la tabla): guardar sin conexión, borrar cualquier serie, agregar o cambiar ejercicios en pleno entrenamiento y timer de descanso", then answered:

- **S6. Offline.** "guardarlo en el telefono y subir cuando sea posible".
  - What is logged during a workout is kept on the phone, even if the app is closed.
  - It is sent when there is a connection, and nothing typed is lost.
- **S7. Delete any set.** "borrar cualquier serie" during the workout (today only the last one), with undo.
- **S8. Add an exercise mid-workout.** The user picked "Solo este entrenamiento (Recomendado)" — "La rutina queda igual; el cambio vive en el historial."
- **S9. Swap an exercise mid-workout.** Same answer as S8: only this workout, the routine stays the same.
- **S10. Rest timer: out of scope.** The user: "Podemos skipear este, un colaborador lo esta trabajando".
  - Rest-end alert answer, kept for the collaborator: "Vibración con la app abierta (Recomendado)".

- **S11. Offline follow-ups from the #48 review.** The user picked: "Sí, los tres en un PR nuevo (Recomendado)" — "Wifi sin internet cuenta como sin conexión; descartar no borra los pendientes hasta que el servidor confirme; aviso y reporte a Sentry si un error no se va."

## Tasks

| ID | Specs | Route | Branch | Commit |
|---|---|---|---|---|
| T1 | S1 | worker (context backstop), independent verification (risk item 5: new native dependency) | feat/ux-quick-wins | see L5 |
| T2 | S2 | worker (context backstop), independent verification (risk item 5: new native dependency) | feat/ux-quick-wins | see L5 |
| T3 | S3 | worker (context backstop), independent verification (risk item 5: new native dependency) | feat/ux-quick-wins | see L5 |
| T4 | S4 | worker (context backstop), independent verification (risk item 5: new native dependency) | feat/ux-quick-wins | see L5 |
| T5 | S5 | worker (context backstop), independent verification (risk item 5: new native dependency) | feat/ux-quick-wins | see L5 |
| T6 | S6 | worker, two independent verifications (risk items 1, 4, 5) | feat/workout-offline (PR 3, stacked on PR 2) | see L9 |
| T7 | S7 | worker | feat/workout-offline-and-edits | 1e7019c |
| T8 | S8 | worker, independent verification (risk item 2) | feat/workout-offline-and-edits | 85c8087 |
| T10 | S11 | worker + inline | fix/offline-review-follow-ups (stacked on #48) | see L11 |
| T9 | S9 | worker, independent verification (risk item 2) | feat/workout-offline-and-edits | 85c8087 |

## Log

- **L1** (user): "Ok, hacemos un review de la ux/ui de la app? creo que habilite los dispositivos pero si no se puede solo revisa el codigo"
- **L2** (user): "Ok, haz los 5 chicos y luego el paquete de entrenamiento"
- **L3** (user, questionnaire):
  - Descanso: "Podemos skipear este, un colaborador lo esta trabajando".
  - Aviso: "Vibración con la app abierta (Recomendado)".
  - Sin conexión: "guardarlo en el telefono y subir cuando sea posible".
  - Ejercicios: "Solo este entrenamiento (Recomendado)".
- **L4** (review evidence, 2026-12-09):
  - The workout shows only `min_reps` as a placeholder (`SetsTable.tsx:91`, `SetRow.tsx:216`).
  - The Progress axis uses `formatWeight` for every metric (`ExerciseProgressCard.tsx:204`).
  - History is reached only through an unlabeled icon (`Progress/index.tsx:209-213`), and `HistoryRow.tsx:50` says "Entreno libre" for a deleted routine.
  - Raw auth errors appear in `LoginView.tsx:135`, `RegisterView.tsx:205` and `AddRoutine.tsx:134-138`.
  - No haptics; expo-haptics is not installed.
  - Only the last set can be deleted mid-workout (`Workout/index.tsx:217-218`, `SetsTable.tsx:136-139`).
  - No retry or offline handling (`lib/queryClient.ts:20-27`).
- **L5** (evidence, 2026-12-09): T1–T5 ship in one commit on `feat/ux-quick-wins`, because the five share files (SetRow, i18n).
  - The commit is about 1,080 lines, more than half tests, which is past the ~400-line slice.
  - Checks: Jest 66 suites, 801 tests; `tsc` and lint clean.
  - Independent verification: S1–S5 met, no blockers. expo-haptics ~57.0.3 matches bundledNativeModules, and the import is safe on old binaries (requireOptionalNativeModule). `runtimeVersion` uses the fingerprint policy.
  - Follow-up applied: the weak-password text no longer promises that 8 characters are enough.
- **L6** (exploration for S6–S9): order S7 → S8 → S9 → S6, so each workout hook is reworked once, by the offline change.
  - S9 decision (agent, reversible): a swapped exercise keeps its `routine_exercise_id`, so the planned reps of that slot stay on the sets.
- **L7** (evidence, 2026-12-09):
  - T7 is a delete mode instead of a trash on every row, because a 44pt trash per row leaves the weight input too narrow on 360pt phones. It matches the history detail's Editar/Listo pattern.
  - T8/T9: new RPC `add_workout_exercise` (migration 20261210100000).
  - Checks: Jest 70 suites, 837 tests; `tsc` and lint clean; test:db 16/16.
  - Independent verification: S8 and S9 met, no blockers.
  - The user declined the native review for this candidate.
- **L8** (delivery): T7–T9 ship as PR 2 now, about 1,500 lines, mostly tests. T6 (offline) goes in PR 3, stacked on PR 2, so each stays reviewable.
- **L9** (evidence, 2026-12-09): T6, offline.
  - Dependencies: NetInfo 12.0.1, expo-crypto ~57.0.4, TanStack persist packages 5.108.4.
  - Design:
    - Persisted workout queries plus pending workout mutations, resumed through `setMutationDefaults` with a scope per workout.
    - Client UUIDs, and a duplicate `workout_sets_pkey` counts as saved.
    - Transient errors (network, timeout, 408, 429, 5xx without P0/23 codes) retry; refusals undo only what they changed and the workout re-reads.
    - `maxAge` is Infinity.
    - Only an explicit logout clears the saved store.
    - Finish needs a connection and waits behind pending changes; discard is blocked offline.
  - The first verification found B1 (refused values left on screen) and B2 (pending changes dropped after 24h); both were fixed, plus N1/N2.
  - The re-verification found S6 met, with no blockers.
  - Checks: Jest 76 suites, 931 tests; `tsc` and lint clean.
  - Known and accepted:
    - A permanently failing 5xx keeps the queue and finish waiting.
    - A dropped change can still retry after a discard; it fails on missing rows.
    - Explicit logout drops pending changes without a warning.
- **L10** (user, 2026-12-09): applied migration 20261210100000 to production ("Sí, aplicala ahora (Recomendado)"); `migration list` shows it on Remote. Follow-ups: "Sí, los tres en un PR nuevo (Recomendado)".
- **L11** (T10 evidence, 2026-12-09):
  - Worker: S11 in all three parts.
    - Wi-Fi without internet (`isInternetReachable === false`) counts as offline.
    - Discard drops the pending changes only after the delete is saved; `DiscardedWorkoutError` stops a retry of a discarded workout.
    - After 5 consecutive failures online, one `reportError` (key, failureCount, code/status only) and the "No podemos subir tus cambios…" notice.
  - Independent verify: S11 met, no blockers. Fixed after it:
    - Two flaky tests (they waited for `pending` 0 before the call count).
    - Signed-out tries counted toward stuck (now `SignedOutError` resets the count).
    - The notice showed for someone already signed out.
    - The verifier's probes P2/P2b/P3/P6 were added as tests.
  - The worker was interrupted (a 429 and a Gentle Shell gpui crash); finished inline.
  - RED (signed-out reset removed): 3 failures in "while signed out".
  - GREEN: offline.test 10/10 runs; jest 76 suites / 951 tests; tsc and lint clean.
