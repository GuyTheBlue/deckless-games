# Skins

One folder per skin: `themes/<skin>/theme.json`.

`nuxt.config.ts` reads the active skin's `theme.json` (selected by the
`DEPLOYED_SKIN` env var, defaulting to `default`) and feeds it straight into the
PWA manifest, `<meta name="theme-color">` and the icon paths, so the manifest and
the `<head>` can never drift apart.

Fields:

| field | used for |
|---|---|
| `name`, `short_name`, `description` | web app manifest |
| `background_color`, `theme_color` | manifest + meta theme-color (must be `#RRGGBB`; the build fails otherwise) |
| `start_url`, `display`, `orientation` | web app manifest |
| `icon_base` | public path the `<size>.png` icons are served from |
| `icon_scale` | how much of the icon canvas the mark fills (1.0 = full bleed) |

Icons are generated per skin base by `scripts/generate-icons.mjs`; the default
set ships in `public/icons/`.

Add a skin: copy `themes/default/` to `themes/<new>/`, edit the colours and
`icon_base`, then build with `DEPLOYED_SKIN=<new>`.
