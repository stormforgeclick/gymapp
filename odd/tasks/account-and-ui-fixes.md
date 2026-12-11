# Account management, legal pages and UI review fixes

These are the findings of the web UI review (2026-12-11). The user's instruction: "haz los puntos en 1 solo pr". Branch `feat/account-and-ui-fixes`.

## Specs

- **S1. Delete account.** "Borrado inmediato y total (Recomendado)": "Confirmación escribiendo algo (p. ej. tu correo) y se borran cuenta, rutinas, entrenos y amistades al instante. Las copias que otros ya hicieron de tus rutinas se quedan (son suyas), sin tu autoría."
  - It lives in Ajustes. The person confirms by typing their email.
- **S2. Password.** "Cambiarla y recuperarla por correo (Recomendado)": "En Ajustes: cambiar contraseña. En el login: \"¿Olvidaste tu contraseña?\" manda un correo con link que abre la app para poner una nueva."
- **S3. Terms and privacy.** "No, redáctalos y publícalos en GitHub Pages": "Escribo un borrador en español e inglés (lo revisas tú) y los publico como páginas del repo público; la app los abre."
  - The links in Registro ("Términos de uso", "Política de privacidad") and in Ajustes open those pages.
- **S4. Invalid email.** Finding 2: "Con un correo inválido sale \"Algo salió mal. Inténtalo de nuevo.\" en vez de \"El correo no es válido\"" (`authErrorKey` does not know `email_address_invalid`).
- **S5. Privacy selectors.** Finding 3: "Los dos selectores de privacidad están en orden inverso y con etiquetas distintas: \"Público · Solo gymbros · Privado\" contra \"Privado · Gymbros · Público\"." They must use the same order and the same labels.
- **S6. Remove-gymbro button.** Finding 4: "\"Quitar de mis gymbros\" es un botón rojo grande arriba de todo; una acción destructiva y poco usada que conviene llevar a un menú."
- **S7. Title case.** Finding 5: "\"Progreso\" está en mayúscula y minúsculas, mientras \"RUTINAS\", \"GYMBROS\", \"PERFIL\" y \"AJUSTES\" van en mayúsculas."
- **S8. Rep range dash.** Finding 6: "El rango de reps se ve \"8-12\" con guion; en el entrenamiento usamos \"8–12\"."
- **S9. Constraints.**
  - Tests first, one RED per rule.
  - New migrations only, with a rollback and DB tests; production before the OTA.
  - No native change (fingerprint `145189db…`).
  - Copy in es/en (tú).
  - The legal texts are drafts for the user to review; they are not legal advice.

## Tasks

| ID | Specs | Route | Commit |
|---|---|---|---|
| T1 | S1, S2, S3 (in-app links), S4 | worker A | baca64e + fix |
| T2 | S3 (pages and their publishing) | worker B | fead9b8 + fix |
| T3 | S5, S6, S7, S8 | worker C | bc01795 |

## Log

- **L1** (user): "Ok, haz los puntos en 1 solo pr, algo que he estado pensando es en meter algun modo de saber si una parte del cuerpo esta sobreentrenado o sobrecargado cuando termines con los puntos encontrados empezamos a planear este feature"
- **L2** (user answers): "Borrado inmediato y total (Recomendado)"; "Cambiarla y recuperarla por correo (Recomendado)"; "No, redáctalos y publícalos en GitHub Pages".
- **L3** (next): after this PR, plan an overtraining or overload feature per body part.
- **L4** (evidence):
  - Migration `20261218100000_delete_my_account.sql`; rollback `20261218_undo_delete_my_account.sql`.
  - Independent verify:
    - S1 met: only the caller is deleted, one transaction, others' copies stay with a null source.
    - S2 blocker: a crafted reset link signed the user out globally and wiped unsynced workouts before the token was checked.
    - S3: the privacy text missed trainer data and socials.
  - Fixed:
    - the link is validated with the server (`getUser`/PKCE exchange) before anything changes;
    - a different account is signed out locally, keeping pending changes;
    - the reset screen shows "Nueva contraseña para {email}";
    - the privacy pages were updated.
  - Coverage run: 93 suites / 1133 tests; tsc, lint and test:db 33/33 clean; fingerprint unchanged.
  - Production needs these redirect URLs: `gymbroapp://reset-password`, `gymbroapp-preview://reset-password`.
