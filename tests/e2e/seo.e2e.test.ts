import { beforeAll, describe, expect, it } from 'vitest'

/**
 * E2E tier — SEO + social cards over HTTP against a RUNNING server
 * (kanban:t_9a32987c@deckless-games).
 *
 *   pnpm dev   (or pnpm build && PORT=3000 node .output/server/index.mjs)
 *   pnpm test:e2e
 *
 * Skips itself when nothing is listening (same contract as landing.e2e.test.ts).
 */
const BASE_URL = process.env.E2E_BASE_URL ?? 'http://127.0.0.1:3000'

let serverUp = false
let html = ''

beforeAll(async () => {
  try {
    const res = await fetch(`${BASE_URL}/`, { signal: AbortSignal.timeout(5000) })
    serverUp = res.ok
    if (serverUp) html = await res.text()
  }
  catch {
    serverUp = false
  }
  if (!serverUp) {
    console.warn(`[e2e] no server answering at ${BASE_URL} — start one (pnpm dev, or pnpm build + node .output/server/index.mjs). Skipping.`)
  }
})

/** Content of a <meta> tag by its property/name attribute, unescaping the basics. */
function metaContent(source: string, attr: 'property' | 'name', key: string): string | null {
  const re = new RegExp(`<meta[^>]*${attr}="${key}"[^>]*content="([^"]*)"|<meta[^>]*content="([^"]*)"[^>]*${attr}="${key}"`, 'i')
  const match = source.match(re)
  if (!match) return null
  return (match[1] ?? match[2] ?? '').replace(/&#x27;|&#39;|&apos;/g, "'").replace(/&amp;/g, '&').replace(/&quot;/g, '"')
}

function canonicalHref(source: string): string | null {
  const match = source.match(/<link[^>]*rel="canonical"[^>]*href="([^"]*)"|<link[^>]*href="([^"]*)"[^>]*rel="canonical"/i)
  return match ? (match[1] ?? match[2] ?? null) : null
}

/** Every JSON-LD block on the page, parsed. */
function jsonLdBlocks(source: string): Array<Record<string, unknown>> {
  const blocks: Array<Record<string, unknown>> = []
  const re = /<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g
  let match: RegExpExecArray | null
  while ((match = re.exec(source))) {
    blocks.push(JSON.parse(match[1]!) as Record<string, unknown>)
  }
  return blocks
}

describe('e2e — SEO + social cards (landing page)', () => {
  it('serves title, description, keywords, author and robots meta tags', (ctx) => {
    if (!serverUp) return ctx.skip()

    expect(html).toMatch(/<title>[^<]*Deckless Card Bored Games[^<]*<\/title>/)
    expect(metaContent(html, 'name', 'description')).toContain('card games')
    const keywords = metaContent(html, 'name', 'keywords') ?? ''
    for (const keyword of [
      'card games',
      'virtual card games',
      'trivia card games',
      'deckless card games',
      'retro games',
      'party games',
      'braai games',
      'trivia quiz'
    ]) {
      expect(keywords, `meta keywords missing "${keyword}"`).toContain(keyword)
    }
    expect(keywords).toContain('no lights needed card games')
    expect(metaContent(html, 'name', 'author')).toBe('Guy Meaker')
    expect(metaContent(html, 'name', 'robots')).toContain('index')
  })

  it('serves the Open Graph card (title, description, image, type, url, site_name)', (ctx) => {
    if (!serverUp) return ctx.skip()

    expect(metaContent(html, 'property', 'og:title')).toContain('Deckless Card Bored Games')
    expect(metaContent(html, 'property', 'og:description')).toContain('card games')
    expect(metaContent(html, 'property', 'og:type')).toBe('website')
    expect(metaContent(html, 'property', 'og:site_name')).toBe('Deckless Card Bored Games')
    expect(metaContent(html, 'property', 'og:url')).toMatch(/^https?:\/\/.+\/$/)
    expect(metaContent(html, 'property', 'og:image')).toMatch(/^https?:\/\/.+\/og\/og-image\.png$/)
    expect(metaContent(html, 'property', 'og:image:width')).toBe('1200')
    expect(metaContent(html, 'property', 'og:image:height')).toBe('630')
    expect(metaContent(html, 'property', 'og:image:alt')).toContain('Deckless Card Bored Games')
  })

  it('serves the Twitter Card (summary_large_image)', (ctx) => {
    if (!serverUp) return ctx.skip()

    expect(metaContent(html, 'name', 'twitter:card')).toBe('summary_large_image')
    expect(metaContent(html, 'name', 'twitter:title')).toContain('Deckless Card Bored Games')
    expect(metaContent(html, 'name', 'twitter:description')).toContain('card games')
    expect(metaContent(html, 'name', 'twitter:image')).toMatch(/^https?:\/\/.+\/og\/og-image\.png$/)
  })

  it('serves a canonical link and the WebApplication + Clever Decks Game JSON-LD', (ctx) => {
    if (!serverUp) return ctx.skip()

    expect(canonicalHref(html)).toMatch(/^https?:\/\/.+\/$/)

    const blocks = jsonLdBlocks(html)
    const app = blocks.find(block => block['@type'] === 'WebApplication')
    const game = blocks.find(block => block['@type'] === 'Game')

    expect(app, 'WebApplication JSON-LD missing').toBeTruthy()
    expect(app?.name).toBe('Deckless Card Bored Games')
    expect(app?.applicationCategory).toBe('GameApplication')
    expect(app?.operatingSystem).toBeTruthy()
    expect(app?.offers).toMatchObject({ price: '0' })

    expect(game, 'Game JSON-LD missing').toBeTruthy()
    expect(game?.name).toBe('Clever Decks')
    expect(String(game?.url)).toMatch(/\/game\/clever-decks$/)
  })

  it('serves the 1200×630 preview image', async (ctx) => {
    if (!serverUp) return ctx.skip()

    const res = await fetch(`${BASE_URL}/og/og-image.png`)
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toContain('image/png')
    const bytes = new Uint8Array(await res.arrayBuffer())
    expect(Array.from(bytes.slice(0, 8))).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
    const view = new DataView(bytes.buffer)
    expect(view.getUint32(16)).toBe(1200)
    expect(view.getUint32(20)).toBe(630)
  })

  it('marks the login page noindex', async (ctx) => {
    if (!serverUp) return ctx.skip()

    const html = await fetch(`${BASE_URL}/login`).then(res => res.text())
    expect(metaContent(html, 'name', 'robots')).toContain('noindex')
    expect(metaContent(html, 'name', 'robots')).toContain('nofollow')
  })
})
