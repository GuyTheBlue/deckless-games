import { beforeAll, describe, expect, it } from 'vitest'

/**
 * E2E tier — hits a RUNNING server (dev or preview) over HTTP.
 * Start one first:
 *   pnpm build && PORT=3000 node .output/server/index.mjs &
 * Base URL: E2E_BASE_URL (default http://127.0.0.1:3000).
 */
const BASE_URL = process.env.E2E_BASE_URL ?? 'http://127.0.0.1:3000'

let serverUp = false

beforeAll(async () => {
  try {
    const res = await fetch(BASE_URL, { signal: AbortSignal.timeout(5000) })
    serverUp = res.ok
  }
  catch {
    serverUp = false
  }
  if (!serverUp) {
    console.warn(`[e2e] no server answering at ${BASE_URL} — start one (pnpm dev, or pnpm build + node .output/server/index.mjs). Skipping.`)
  }
})

describe('landing page', () => {
  it('serves the retro landing page with ONE game: Clever Decks', async (ctx) => {
    if (!serverUp) return ctx.skip()

    const res = await fetch(`${BASE_URL}/`)
    const html = await res.text()

    expect(res.status).toBe(200)
    expect(html).toContain('DECKLESS CARD BORED GAMES')
    expect(html).toContain('Deckless Card Bored Games')
    expect(html).toContain('where having a deck')
    expect(html).toContain('No deck? No problem!')
    expect(html).toContain('Gsquared')
    expect(html).toContain('Clever Decks')
    expect(html).toContain('/game/card-reading')
    // One game on the menu — the multiple-choice page is reached as a deck, not a menu card.
    expect(html).not.toContain('/game/friends-trivia')
    // The menu and hero must actually RENDER, not resolve to empty placeholders
    // (Nuxt prefixes component names by directory — a misnamed tag renders nothing).
    expect(html).toContain('SELECT GAME')
    expect(html).toContain('PRESS START')
    // One menu card only (the class appears once in the rendered markup).
    expect(html.match(/class="gg-menu__card/g) ?? []).toHaveLength(1)
  })

  it('renders the footer with the real Gsquared logo PNG served from public/', async (ctx) => {
    if (!serverUp) return ctx.skip()

    const html = await (await fetch(`${BASE_URL}/`)).text()
    expect(html).toContain('Guy Meaker')
    expect(html).toContain('Gsquared')
    expect(html).toContain('/brand/gsquared-logo.png')
    expect(html).toMatch(/<img[^>]+data-gsquared-logo/)

    const logo = await fetch(`${BASE_URL}/brand/gsquared-logo.png`)
    expect(logo.status).toBe(200)
    expect(logo.headers.get('content-type')).toContain('image/png')
    // 166x51 PNG header — the portfolio-site asset, byte-for-byte.
    const bytes = new Uint8Array(await logo.arrayBuffer())
    expect(bytes.length).toBe(8349)
  })

  it('links a web app manifest and theme colour', async (ctx) => {
    if (!serverUp) return ctx.skip()

    const html = await (await fetch(`${BASE_URL}/`)).text()

    expect(html).toMatch(/<link[^>]+rel="manifest"/)
    expect(html).toContain('theme-color')
  })

  it('serves the multiple-choice trivia page (reached as a deck, not a menu card)', async (ctx) => {
    if (!serverUp) return ctx.skip()

    const res = await fetch(`${BASE_URL}/game/friends-trivia`)
    expect(res.status).toBe(200)
    expect(await res.text()).toContain('Friends Trivia')
  })

  it('404s an unknown game', async (ctx) => {
    if (!serverUp) return ctx.skip()

    const res = await fetch(`${BASE_URL}/game/does-not-exist`)
    expect(res.status).toBe(404)
  })
})
