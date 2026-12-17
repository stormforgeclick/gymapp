# Notifications and routine updates

Style the rest-timer notifications and tell gymbros when someone updates a split, in phases: (1) timer package A, (2) "Editando" mode + in-app Activity bell, (3) "Actualizar mi copia", (4) native build: own icon/color/sound, live countdown, push. Phases 1 and 2 run in parallel, each in its own branch and worktree. The rest timer is Dave's: he reviews phase 1 and 4 PRs.

## Specs

- **S1 — Timer package A (OTA).** User chose "A + B + cuenta regresiva en vivo (librería nativa, más trabajo)"; package A as offered: "A · Solo JS por OTA: textos, próxima serie, botones +30 s / Saltar, notificación fija \"descansando hasta…\"". As described to the user: "Textos mejores y un subtítulo con la próxima serie (\"Siguiente: Press inclinado · serie 3\")"; "Botones \"+30 s\" y \"Saltar\" en la notificación (abren la app)"; "Notificación fija mientras descansás (\"Descansando hasta 14:32\"), que no se puede deslizar"; "Color de acento por notificación"; "Vibración más marcada y visible en pantalla bloqueada" (a new channel, since a channel's settings can't change once created). The permission is still never requested mid-workout (#67).
- **S2 — "Editando" mode.** User chose "Modo \"Editando\" en el split con Finalizar; el aviso sale al finalizar" and, for how it starts, "Solo al primer cambio (recomendado)": "Editás como hoy; al primer cambio aparece \"Editando · Finalizar\". No hay que acordarse de entrar." As described: "Todo se sigue guardando solo (lo nuevo es el momento de avisar)"; "si salís sin finalizar, se cierra solo después de un rato sin cambios".
- **S3 — Who is told.** User chose "Mis gymbros que pueden ver ese split" ("solo si todavía puede verla").
- **S4 — Where it arrives.** User chose "Bandeja ahora y push al teléfono más adelante — recomendado"; for the inbox, "Campana en el encabezado de inicio": "Un ícono de campana con contador que abre la bandeja."
- **S5 — Update a copy (phase 3).** User chose "Sí, con un botón \"Actualizar mi copia\" (feature más grande)". Design questions (overwriting the copier's own changes, workout history references) are settled with the user before phase 3.
- **S6 — Native build (phase 4).** Package B: "Ícono propio (monocromo, p. ej. una mancuerna) con el color de la marca" and "Sonido propio para el fin del descanso"; package C: "Un contador o barra que avanza dentro de la notificación" (expo-notifications SDK 57 has no chronometer/progress/custom layout: needs a small own native module or a notification library, researched first); push to the phone (FCM, push tokens, server sender). Bundle with the Sentry 8.38 build (#41).
- **S7 — Parent design for phase 2.**
  - The editing session is per split, kept on the phone (survives restarts), started by the first successful change to a routine of that split (sets, reorder, swap, add/remove exercise, routine name/color, add/archive routine), and records which routines changed.
  - "Finalizar" calls a `SECURITY DEFINER` RPC that only the split's owner can call. It creates one activity item per accepted gymbro who can view the split (`private.can_view_split`); a private split, or no gymbros, tells nobody — the app says so ("Tu split es privado: no se avisó a nadie" or equivalent). An unread item from the same author and split is updated (routines merged, time bumped) instead of duplicated.
  - Auto-finalize: a session with no changes for 30 minutes is finalized the next time the app is active (or the routines screen is focused). Offline: the session stays open and finalizes when back online.
  - Inbox: a bell in the Home header with the unread count (polled like gymbro requests: 60 s + on focus) opens an Activity screen: "@autor actualizó su split {nombre} · {rutinas} · hace {tiempo}"; tapping opens the author's split/routine with the existing shared screens; opening the inbox marks items read. Clients read only their own items, can only mark them read, and never insert (only the RPC). Account deletion removes them.
- **S8 — Rules.** Test-first; every visible text in `src/i18n/es.ts` and `src/i18n/en.ts` (Spanish "tú"); new migrations only, each with a rollback in `supabase/rollbacks/` listed in `docs/base-de-datos.md` and DB tests; `docs/arquitectura.md` updated; JS-only for phases 1–3 (runtime fingerprint `5874245b…` unchanged).

## Tasks

| ID | Specs | Route | Branch | Commit |
|---|---|---|---|---|
| T1 | S1, S8 — timer package A | worker (worktree A) | feat/rest-notification-style | 40de334 |
| T2 | S2, S3, S4, S7, S8 — Editando + Activity bell | worker (worktree B) | feat/split-update-activity | — |
| T3 | S5 — Actualizar mi copia | after T2; design questions first | — | — |
| T4 | S6 — native build: icon/color/sound, live countdown, push | research first; one build | — | — |

## Log

- L1 (user): "Estaba pensando que ya que mi partner metio notificaciones quiero estilizarlas, que opciones hay? ademas aprovechando quiero meter avisos para cuando alguien actualiza su rutina, tipo boton para compartir cuando termina de editar o un estado editando en la capa de split y al finalizar guardar y compartir automaticamente"
- L2 (user, form): style "A + B + cuenta regresiva en vivo"; moment "Modo Editando en el split con Finalizar"; who "Mis gymbros que pueden ver ese split"; channel "Bandeja ahora y push al teléfono más adelante"; sync "Sí, con un botón Actualizar mi copia"; notes none.
- L3 (user): order "Fases 1 y 2 en paralelo".
- L4 (user): "Solo al primer cambio (recomendado)"; "Campana en el encabezado de inicio".
