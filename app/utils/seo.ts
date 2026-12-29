/**
 * SEO + social-card constants and JSON-LD builders (kanban:t_9a32987c@deckless-games).
 *
 * Pure functions only — no Nuxt/Vue imports — so the head tags, the JSON-LD
 * blocks and the unit tests all read from ONE source of truth. The composable
 * `usePageSeo()` turns these into <meta> / <link> tags; `app/app.vue` injects
 * the site-wide WebApplication JSON-LD; the Clever Decks page adds its Game
 * JSON-LD. The preview image at OG_IMAGE_PATH is drawn by
 * scripts/generate-og-image.mjs (1200×630, retro 8-bit).
 */
export const SITE_NAME = 'Deckless Card Bored Games'
export const SITE_TAGLINE = "Can't see? No deck? No problem!"
export const SITE_AUTHOR = 'Guy Meaker'
export const SITE_PUBLISHER = 'Gsquared'
export const SITE_PUBLISHER_URL = 'https://g-squared.co.za'

/**
 * Site-wide description. Leads with the keywords people actually search
 * ("card games", "virtual card games", "trivia card games") and keeps the
 * deckless joke — bad light, poor eyesight, no deck, no lights needed.
 */
export const DEFAULT_DESCRIPTION = "Card games for bad light and poor eyesight: virtual card games and trivia card games with no deck needed and no lights needed. Retro 8-bit party games for the braai by Gsquared."

/** Clever Decks page description — trivia card games + the deckless joke. */
export const CLEVER_DECKS_DESCRIPTION = "Clever Decks: Friends trivia card games you can read in the dark. Giant text, no deck needed, no lights needed — deal a deck and press start."

/** Clever Decks page title (kept here so page + JSON-LD agree). */
export const CLEVER_DECKS_PAGE_TITLE = 'Clever Decks — Deckless Card Bored Games'

/**
 * Meta keywords (the brief's eight, then the long-tail joke terms: card games
 * for bad light / poor eyesight, no lights needed, retro 8-bit, Friends trivia).
 */
export const SEO_KEYWORDS: readonly string[] = [
  'card games',
  'virtual card games',
  'trivia card games',
  'deckless card games',
  'retro games',
  'party games',
  'braai games',
  'trivia quiz',
  'card games for bad light',
  'card games for poor eyesight',
  'no lights needed card games',
  'big text trivia',
  'retro 8-bit games',
  'friends trivia'
]

export const SEO_KEYWORDS_META = SEO_KEYWORDS.join(', ')

export const OG_IMAGE_PATH = '/og/og-image.png'
export const OG_IMAGE_WIDTH = 1200
export const OG_IMAGE_HEIGHT = 630
export const OG_IMAGE_ALT = 'Deckless Card Bored Games — pixel glasses logo, retro 8-bit title card'
export const OG_IMAGE_TYPE = 'image/png'
export const OG_IMAGE_LOCALE = 'en_ZA'
export const OG_TYPE = 'website'
export const TWITTER_CARD = 'summary_large_image'

/** Join an origin and a path into an absolute URL (origin trailing slash tolerated). */
export function absoluteUrl(origin: string, path: string): string {
  const base = origin.replace(/\/+$/, '')
  if (!path) return base
  return `${base}${path.startsWith('/') ? path : `/${path}`}`
}

/**
 * JSON.stringify for an inline <script type="application/ld+json"> block.
 * Escapes `<` so a value can never close the script tag early.
 */
export function serializeJsonLd(data: Record<string, unknown>): string {
  return JSON.stringify(data).replace(/</g, '\\u003c')
}

/** schema.org WebApplication for the site (name, description, url, category, OS, free offer). */
export function buildWebApplicationJsonLd(origin: string): Record<string, unknown> {
  const url = absoluteUrl(origin, '/')
  return {
    '@context': 'https://schema.org',
    '@type': 'WebApplication',
    name: SITE_NAME,
    alternateName: 'Deckless Cards',
    description: DEFAULT_DESCRIPTION,
    url,
    applicationCategory: 'GameApplication',
    applicationSubCategory: 'Card games',
    operatingSystem: 'Any (web browser)',
    browserRequirements: 'Requires JavaScript',
    inLanguage: 'en-ZA',
    isAccessibleForFree: true,
    offers: {
      '@type': 'Offer',
      price: '0',
      priceCurrency: 'ZAR'
    },
    image: absoluteUrl(origin, OG_IMAGE_PATH),
    keywords: SEO_KEYWORDS_META,
    author: { '@type': 'Person', name: SITE_AUTHOR },
    publisher: { '@type': 'Organization', name: SITE_PUBLISHER, url: SITE_PUBLISHER_URL }
  }
}

/** schema.org Game for Clever Decks (Friends trivia, 1–6 players, one device). */
export function buildCleverDecksGameJsonLd(origin: string): Record<string, unknown> {
  return {
    '@context': 'https://schema.org',
    '@type': 'Game',
    name: 'Clever Decks',
    description: CLEVER_DECKS_DESCRIPTION,
    url: absoluteUrl(origin, '/game/clever-decks'),
    image: absoluteUrl(origin, OG_IMAGE_PATH),
    genre: 'Trivia',
    gamePlatform: 'Web browser',
    playMode: 'SinglePlayer',
    isFamilyFriendly: true,
    isAccessibleForFree: true,
    inLanguage: 'en-ZA',
    numberOfPlayers: {
      '@type': 'QuantitativeValue',
      minValue: 1,
      maxValue: 6
    },
    offers: {
      '@type': 'Offer',
      price: '0',
      priceCurrency: 'ZAR'
    },
    partOf: {
      '@type': 'WebApplication',
      name: SITE_NAME,
      url: absoluteUrl(origin, '/')
    }
  }
}
