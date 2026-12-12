# Páginas legales

> **Esto no es asesoría legal.** Los textos son borradores escritos a partir de lo que hace la app. Revísalos (idealmente con alguien que sepa de leyes) antes de darlos por definitivos.

## Dónde viven

Los términos de uso y la política de privacidad son páginas HTML estáticas, en español e inglés, dentro de `site/`:

| Página | Archivo | URL publicada |
|---|---|---|
| Términos de uso | `site/legal/terms-es.html` | https://stormforgeclick.github.io/gymapp/legal/terms-es.html |
| Terms of Use | `site/legal/terms-en.html` | https://stormforgeclick.github.io/gymapp/legal/terms-en.html |
| Política de privacidad | `site/legal/privacy-es.html` | https://stormforgeclick.github.io/gymapp/legal/privacy-es.html |
| Privacy Policy | `site/legal/privacy-en.html` | https://stormforgeclick.github.io/gymapp/legal/privacy-en.html |

`site/index.html` y `site/legal/index.html` enlazan las cuatro. La app abre estas URL desde Registro y desde Ajustes, así que no cambies los nombres de los archivos sin cambiar también los enlaces de la app.

Cada página es un solo archivo, sin JavaScript ni recursos externos: el estilo va en línea y sigue el tema oscuro de la app.

## Cómo se publican

El workflow `.github/workflows/pages.yml` sube la carpeta `site/` a GitHub Pages con las acciones oficiales (`actions/upload-pages-artifact` y `actions/deploy-pages`). Corre:

- en cada push a `main` que cambie algo en `site/`;
- a mano, desde la pestaña Actions (`workflow_dispatch`).

Usa los permisos mínimos (`contents: read`, `pages: write`, `id-token: write`) y el entorno `github-pages`.

### Paso único del dueño del repo

Antes del primer despliegue, en GitHub: **Settings → Pages → Build and deployment → Source: GitHub Actions**. Sin esto el workflow falla al desplegar. Solo hay que hacerlo una vez.

## Qué falta completar

Los textos llevan marcadores entre corchetes. Antes de publicarlos como definitivos, cambia en las cuatro páginas:

| Español | Inglés | Qué poner |
|---|---|---|
| `[RESPONSABLE]` | `[RESPONSIBLE PARTY]` | Quién ofrece la app y responde por los datos (persona o empresa). Completado: Stormforge. |
| `[CORREO DE CONTACTO]` | `[CONTACT EMAIL]` | Un correo para dudas y peticiones sobre datos. Completado: admin@stormforge.click. |
| `[PAÍS/JURISDICCIÓN]` | `[COUNTRY/JURISDICTION]` | La ley que rige los términos y los derechos de privacidad. Completado: México. |
| `[REGIÓN DE SUPABASE]` | `[SUPABASE REGION]` | La región del proyecto de Supabase (en su panel: Project Settings → General). Completado: us-east-1 (Virginia del Norte, EE. UU.). |
| `[EDAD MÍNIMA]` | `[MINIMUM AGE]` | La edad mínima para usar la app. Completado: 16. |

Quita también el aviso de borrador (el recuadro bajo el título y el comentario al inicio de cada archivo) y actualiza la fecha de «Última actualización» / «Last updated» cada vez que cambie el texto.

## Si la app cambia

La política describe lo que la app guarda y con quién lo comparte. Si añades un dato nuevo, un servicio externo (por ejemplo, analítica o anuncios) o cambias cómo se borra la cuenta, actualiza las páginas en el mismo PR.
