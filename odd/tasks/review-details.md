# Fix the small findings left by earlier reviews

The user chose "Mejor los detalles de las revisiones". These are the six small findings listed in the session's pending list. Branch `fix/review-details`.

## Specs

- **S1. Moving a date: a second confirm.** "si confirmás otro día mientras el anterior todavía se guarda, se descarta sin aviso". The person can't start a second move while one is saving (the date can't be opened), or is told; never a silent drop.
- **S2. Moving a date: the stale refusal is a 500.** "la base devuelve el rechazo por repetición como error 500". The "already moved" refusal reaches the app as a 4xx, not a 500. The app still recognises it and shows "La fecha ya había cambiado; te mostramos la actual."
- **S3. Workout day ignores sets with no reps.** "Progreso ignora las series tildadas con 0 reps o sin reps al elegir el día, y Historial las cuenta". Progress picks a workout's day from every checked set with `completed_at`, the same as History and the detail. What Progress counts as volume and sets stays as it is.
- **S4. Offline: a false "no internet" pauses everything.**
  - "si NetInfo cree por error que no hay internet, se pausa toda la app". When NetInfo says the internet is unreachable but the app's own server answers, the app stays online. Wi-Fi without internet (captive portal) still counts as offline.
  - "después de cada cambio con conexión se vuelve a leer todo el entrenamiento". A change saved at once while online does not re-read the whole workout. A change that waited (paused, retried or restored) still re-reads it when the queue is done.
- **S5. Routines: undo toast replaced.** "si aparece otro aviso mientras está el de 'deshacer' de una rutina borrada, el borrado se confirma antes de tiempo". Another toast never shortens an undo window: the delete commits only when its own undo time is over (or the person dismisses it). Undo stays possible for that time.
- **S6. Database: exercise guard.** "la guarda de ejercicios mira solo el entrenamiento de destino, no el de origen". The finished-workout guard on `workout_exercises` checks the workout a row comes from (OLD) as well as the one it goes to (NEW), as the set guard already does.
- **S7. Constraints.**
  - Tests first, one RED per rule.
  - New migrations only, each with a rollback and DB tests; production before the OTA.
  - No native change (fingerprint `145189db…`).
  - Copy in es/en (tú form).

## Tasks

| ID | Specs | Route | Commit |
|---|---|---|---|
| T1 | S1, S2, S3, S6 | worker A (DB + date + progress) | dcd7eff |
| T2 | S4 | worker B (offline) | dbaf892 + fix |
| T3 | S5 | worker C (toasts) | d96cd38 + fix |

## Log

- **L1** (user): "Mejor los detalles de las revisiones"
- **L2** (sources):
  - S1–S2: native review of #54 and its fixes (R3-001 and R3-002 of review-416b18d7be351b3c).
  - S3: R3-001 of the #52 review.
  - S4: the #49 review (R4-001 false unreachable) and the #48 review (refetch after every change).
  - S5: R4-001 and R4-002 from the workout-package reviews.
  - S6: a pre-existing DB bug noted during T8/T9.
- **L3** (evidence):
  - Migration `20261217100000_review_details.sql`: PT409, `checked_times`, and the OLD check in the exercise guard. Rollback `20261217_undo_review_details.sql`.
  - Independent verify: S1, S2, S3, S5 and S6 met. S4b was blocking: a value the server rounds (82.555 → 82.56) stayed wrong on screen once the re-read was dropped.
  - Fixes:
    - S4b: instant saves apply the row the database answered (`showSaved`/`handOver`; a later local edit wins).
    - S4a: a re-probe every 30 s while NetInfo says unreachable.
    - S5: the undo timer pauses while covered, with a hard limit of 30 s (`MAX_UNDO_PENDING_MS`).
  - Coverage run: 85 suites / 1077 tests; tsc and lint clean; test:db 32/32; fingerprint unchanged.
