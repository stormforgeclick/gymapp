# Exercise picker closing and persistent rest timer

Stop the exercise picker from closing by itself while changing an exercise, and keep the rest timer across screens and app restarts. Two independent JS-only units (OTA) in parallel worktrees. The rest timer is Dave's: he reviews T2.

## Specs

- **S1 — Picker closing.** User: "A veces se cierra el menu cuando quiero cambiar de ejercicio, ese selector siempre ha dado problemas, podras hacer un diagnostico?" (an earlier draft: "A veces crashea cuando quiero cambiar de ejercicio"). When it happened: "Deslizando la lista", "No me acuerdo"; where: "Durante un entreno".
  - Parent diagnosis (told to the user): the routine/workout picker is the `BottomSheetModal` in `src/views/RoutineDetails/components/ExercisePickerSheet.tsx` (snap 90%, content panning off). Causes, all fixed: (1) a tap that stops a scrolling list picks that row on Android and the swap closes the sheet (and may swap the wrong exercise) — taps during scroll/momentum must not pick; (2) keyboard plus a list whose height jumps while a search loads (no previous data kept; sheet `adjustPan` vs app `adjustResize`) — gorhom issues #2337/#2437; (3) an accidental tap on the backdrop strip. Also the Progress picker (`src/views/Progress/components/ExercisePickerSheet.tsx`) still lets content dragging close the sheet — same fix as the routine picker.
- **S2 — Persistent rest timer.** User: "ademas el timer no persiste entre pantallas". Chose "Sí, que siga (recomendado)": "Se guarda en el teléfono: al abrir la app ves el tiempo restante, y la alarma suena igual." and "Sí, en el banner del entreno activo": "El banner de abajo muestra \"Descanso 1:12\" mientras corre; tocarlo vuelve al entreno."
  - Parent diagnosis and design (told to the user): today the state lives only in the workout screen (`src/hooks/useRestTimer.ts`, used at `src/views/Workout/index.tsx:202`); leaving the screen unmounts it and cancels the end alert. The timer moves to a provider above the navigator, persisted on the phone (workout, end time, total, next set, notification id), so it survives leaving the screen and closing the app; the end alert is not cancelled when the screen goes away; finishing or discarding the workout, skipping, or reaching zero clears it. The active-workout banner shows the remaining rest while it runs.
  - Amended (L5): changing exercise never cuts a running rest, and finishing an exercise's last set starts the rest before the next exercise (user: "Sí, descanso entre ejercicios (recomendado)").
  - Amended (L6): one tap per set — the primary button never becomes «Iniciar serie»; completing a set with the button or its row check starts (or restarts) the rest; unchecking does nothing; the check never changes exercise; the last set of the workout starts no rest (user: "Sí: un toque por serie, check y botón (recomendado)").
- **S3 — Rules.** Test-first; every visible text in `src/i18n/es.ts` and `src/i18n/en.ts` (Spanish "tú"); `docs/arquitectura.md` updated; JS only (runtime fingerprint `5874245b…` unchanged, no new dependencies, no migrations).

## Tasks

| ID | Specs | Route | Branch | Commit |
|---|---|---|---|---|
| T1 | S1, S3 — picker closing | worker (worktree A) | fix/exercise-picker-closing | baf4067 |
| T2 | S2, S3 — persistent rest timer | worker (worktree B) | feat/persistent-rest-timer | de323a9 |

## Log

- L1 (user): "A veces crashea cuando quiero cambiar de ejercicio, ese selector siempre ha dado problemas, podras hacer un diagnostico?" then "A veces se cierra el menu cuando quiero cambiar de ejercicio, ese selector siempre ha dado problemas, podras hacer un diagnostico? ademas el timer no persiste entre pantallas"
- L2 (user, questions): when "Deslizando la lista", "No me acuerdo"; where "Durante un entreno"; timer after closing the app "Sí, que siga (recomendado)"; outside the workout "Sí, en el banner del entreno activo".
- L3 (parent evidence): picker settings `ExercisePickerSheet.tsx:179-190` (snap 90%, `enableContentPanningGesture={false}`, `keyboardBehavior="interactive"`); swap picks on any row press and closes (`:141-146`); search query key includes the text with no `placeholderData` (`src/hooks/api/exercises/index.tsx:14-15`), list swaps to skeletons while loading (`src/views/Exercises/Components/ExercisesList.tsx:87-100`); backdrop closes on press (`src/components/ui/sheet.tsx:16`); app `windowSoftInputMode="adjustResize"`; Progress picker without the content-panning fix (`src/views/Progress/components/ExercisePickerSheet.tsx:33-42`). Timer: state in `useRestTimer.ts:76-82`, cancel on unmount `:166-170`, workout is a stack screen (`src/app/_layout.tsx:142`), banner pushes a fresh screen (`src/components/ui/ActiveWorkoutBanner.tsx:68`).
- L4 (evidence): T1 baf4067: 1533 tests, tsc and lint clean; native review not due. T2 de323a9: 1528/1529 before staging (docs test only saw the untracked provider; 32/32 after), tsc and lint clean; native review not due. T2 choices told to the user: "Seguir después" keeps the rest; a session that ends on its own clears it; a rest that ended while the app was closed comes back idle. Device-only checks pending: the tap guard timing on Android, keyboard layout, the alert after killing the app.
- L5 (user): "Ok, pero no persiste entre ejercicios el timer". Answer: "Sí, descanso entre ejercicios (recomendado)".
- L6 (user): "Y si hacemos que en lugar del boton el timer lo activen los checks? que opinion tienes basado en ux/ui?", then "esta raro el presionar ese boton varias veces, quitamos lo de iniciar serie?". Answer: "Sí: un toque por serie, check y botón (recomendado)".
