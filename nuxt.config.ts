import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  DEFAULT_DESCRIPTION,
  OG_IMAGE_ALT,
  OG_IMAGE_HEIGHT,
  OG_IMAGE_PATH,
  OG_IMAGE_WIDTH,
  SEO_KEYWORDS_META,
  SITE_AUTHOR,
  SITE_NAME,
  SITE_TAGLINE
} from './app/utils/seo'

/**
 * Skin selection (L1). One folder per skin under themes/<skin>/ holds a
 * theme.json — the single source of truth for the PWA manifest colours, the
 * <meta name="theme-color"> value and the icon base path, so the manifest and
 * the <head> cannot drift apart.
 *
 * Selected at BUILD time by DEPLOYED_SKIN (default: `default`). Skins live in
 * themes/ and not layers/ so Nuxt never auto-scans them into a build.
 */
interface SkinTheme {
  name: string
  short_name: string
  description?: string
  background_color: string
  theme_color: string
  start_url: string
  display: 'standalone' | 'fullscreen' | 'minimal-ui' | 'browser'
  orientation: 'any' | 'natural' | 'landscape' | 'portrait' | 'landscape-primary' | 'landscape-secondary' | 'portrait-primary' | 'portrait-secondary'
  icon_base: string
  icon_scale?: number
}

const DEFAULT_SKIN = 'default'
const skinId = (() => {
  const raw = String(process.env.DEPLOYED_SKIN ?? '').trim()
  return raw || DEFAULT_SKIN
})()

const skinTheme: SkinTheme = (() => {
  const file = resolve(process.cwd(), 'themes', skinId, 'theme.json')
  try {
    return JSON.parse(readFileSync(file, 'utf-8')) as SkinTheme
  }
  catch {
    throw new Error(
      `[skin] cannot read themes/${skinId}/theme.json (${file}). Every skin needs a theme.json.`
    )
  }
})()

// Fail the build, not the launch: every splash surface paints from these two
// fields, so a typo'd colour would ship an app that cannot paint its splash.
for (const field of ['background_color', 'theme_color'] as const) {
  const value = String(skinTheme[field] ?? '')
  if (!/^#[0-9A-Fa-f]{6}$/.test(value)) {
    throw new Error(
      `[skin] themes/${skinId}/theme.json ${field} must be #RRGGBB (got ${JSON.stringify(skinTheme[field])})`
    )
  }
}

{
  const deployed = String(process.env.DEPLOYED_SKIN ?? '').trim() || 'unset'
  console.log(`[skin] themes/${skinId} (DEPLOYED_SKIN=${deployed})`)
}

/**
 * Feature layers. Each entry is a Nuxt layer under layers/<name>; the
 * `extends` array below is built from the enabled ones. To drop a feature from
 * a build, set its env var to `false` (e.g. GUY_GAMES_LAYER_TRIVIA=false) or
 * delete the entry — nothing else in the app has to change.
 */
const LAYER_FLAGS: Record<string, boolean> = {
  core: String(process.env.GUY_GAMES_LAYER_CORE ?? 'true') !== 'false',
  trivia: String(process.env.GUY_GAMES_LAYER_TRIVIA ?? 'true') !== 'false'
}

const enabledLayers = Object.entries(LAYER_FLAGS)
  .filter(([, enabled]) => enabled)
  .map(([name]) => resolve(process.cwd(), 'layers', name))

{
  const off = Object.entries(LAYER_FLAGS).filter(([, enabled]) => !enabled).map(([name]) => name)
  console.log(`[layers] ${Object.keys(LAYER_FLAGS).filter(n => LAYER_FLAGS[n]).join(', ') || 'none'}${off.length ? ` (disabled: ${off.join(', ')})` : ''}`)
}

const iconBase = skinTheme.icon_base || '/icons'

export default defineNuxtConfig({
  extends: enabledLayers,

  modules: [
    '@nuxt/eslint',
    '@nuxt/ui',
    '@nuxt/fonts',
    '@vite-pwa/nuxt'
  ],

  compatibilityDate: '2026-12-26',
  devtools: { enabled: false },

  css: ['~/assets/css/main.css'],

  app: {
    head: {
      htmlAttrs: { lang: 'en' },
      title: 'Deckless Card Bored Games',
      meta: [
        { name: 'theme-color', content: skinTheme.theme_color },
        { name: 'viewport', content: 'width=device-width, initial-scale=1, viewport-fit=cover' },
        // Site-wide SEO defaults — pages override title/description/og/twitter
        // and canonical through usePageSeo().
        { name: 'description', content: DEFAULT_DESCRIPTION },
        { name: 'keywords', content: SEO_KEYWORDS_META },
        { name: 'author', content: SITE_AUTHOR },
        { name: 'robots', content: 'index, follow' },
        { property: 'og:site_name', content: SITE_NAME },
        { property: 'og:type', content: 'website' },
        { property: 'og:title', content: `${SITE_NAME} — ${SITE_TAGLINE}` },
        { property: 'og:description', content: DEFAULT_DESCRIPTION },
        { property: 'og:image', content: OG_IMAGE_PATH },
        { property: 'og:image:width', content: String(OG_IMAGE_WIDTH) },
        { property: 'og:image:height', content: String(OG_IMAGE_HEIGHT) },
        { property: 'og:image:alt', content: OG_IMAGE_ALT },
        { name: 'twitter:card', content: 'summary_large_image' },
        { name: 'twitter:title', content: `${SITE_NAME} — ${SITE_TAGLINE}` },
        { name: 'twitter:description', content: DEFAULT_DESCRIPTION },
        { name: 'twitter:image', content: OG_IMAGE_PATH },
        { name: 'apple-mobile-web-app-capable', content: 'yes' }
      ],
      link: [
        { rel: 'icon', href: '/favicon.svg', type: 'image/svg+xml' },
        { rel: 'apple-touch-icon', href: `${iconBase}/icon-192.png` }
      ]
    }
  },

  runtimeConfig: {
    // Server-only PocketBase admin (superuser) credentials — used by
    // useServerPocketBaseAdmin() for privileged writes (creating users at
    // registration). Overridable at runtime with NUXT_POCKETBASE_ADMIN_EMAIL /
    // NUXT_POCKETBASE_ADMIN_PASSWORD. Never exposed to the client.
    pocketbaseAdminEmail: process.env.NUXT_POCKETBASE_ADMIN_EMAIL || '',
    pocketbaseAdminPassword: process.env.NUXT_POCKETBASE_ADMIN_PASSWORD || '',
    public: {
      // Public origin of this app (canonical URLs, og:url, absolute og:image).
      // Overridable at runtime with NUXT_PUBLIC_SITE_URL; empty = use the
      // request's own origin (dev / preview). See app/composables/useSiteOrigin.ts.
      siteUrl: process.env.NUXT_PUBLIC_SITE_URL || '',
      // PocketBase base URL — overridable at runtime with NUXT_PUBLIC_POCKETBASE_URL.
      // NOTE: the key must be all-lowercase `pocketbaseUrl` — Nuxt maps camelCase
      // keys to SNAKE_CASE env names (pocketBaseUrl -> NUXT_PUBLIC_POCKET_BASE_URL),
      // which would NOT match NUXT_PUBLIC_POCKETBASE_URL at runtime.
      pocketbaseUrl: process.env.NUXT_PUBLIC_POCKETBASE_URL || 'http://127.0.0.1:8090',
      // Layer feature flags — read by the UI (games registry, page guards) so a
      // disabled layer hides its entry points instead of leaking a dead link.
      features: {
        core: LAYER_FLAGS.core,
        trivia: LAYER_FLAGS.trivia
      }
    }
  },

  fonts: {
    families: [
      { name: 'Press Start 2P', provider: 'google', weights: [400] }
    ]
  },

  pwa: {
    registerType: 'autoUpdate',
    manifest: {
      name: skinTheme.name,
      short_name: skinTheme.short_name,
      description: skinTheme.description ?? "Can't see? No deck? No problem! Retro 8-bit games by Gsquared.",
      lang: 'en',
      start_url: skinTheme.start_url,
      display: skinTheme.display,
      orientation: skinTheme.orientation,
      background_color: skinTheme.background_color,
      theme_color: skinTheme.theme_color,
      icons: [
        { src: `${iconBase}/icon-192.png`, sizes: '192x192', type: 'image/png', purpose: 'any' },
        { src: `${iconBase}/icon-512.png`, sizes: '512x512', type: 'image/png', purpose: 'any' },
        { src: `${iconBase}/icon-maskable-512.png`, sizes: '512x512', type: 'image/png', purpose: 'maskable' }
      ]
    },
    workbox: {
      globPatterns: ['**/*.{js,css,html,png,svg,ico,json,woff2}'],
      // The app is SSR (each route renders its own HTML). A `'/'` navigate
      // fallback hijacks every non-precached navigation (/game/clever-decks,
      // with or without ?session=) and serves the cached LANDING page instead
      // — the RESUME link and a mid-game refresh both landed back on the
      // landing screen in the installed PWA. Leaving navigateFallback unset
      // sends navigations to the network like a normal site.
      navigateFallback: undefined
    },
    devOptions: {
      enabled: false
    }
  },

  nitro: {
    // Local dev builds stay plain; the deploy preset is chosen by the caller.
    compressPublicAssets: true
  }
})
