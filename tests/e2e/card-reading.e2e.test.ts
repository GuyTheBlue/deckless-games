import { beforeAll, describe, expect, it } from 'vitest'

/**
 * E2E tier — card-reading mode against a RUNNING server (dev or preview).
 * Start one first:
 *   pnpm build && PORT=3000 node .output/server/index.mjs &
 * Base URL: E2E_BASE_URL (default http://127.0.0.1:3000).
 *
 * The setup screen is what SSR serves on a cold load, so the flow checks
 * below assert the rendered setup markup (player count, deck controls) and
 * the landing-menu entry that links to it. The click-through (deal → reveal →
 * mark → jump) is covered by the unit suites + the browser walkthrough.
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

describe('card-reading game', () => {
  it('serves the card-reading setup screen — the template picker', async (ctx) => {
    if (!serverUp) return ctx.skip()

    const res = await fetch(`${BASE_URL}/game/card-reading`)
    const html = await res.text()

    expect(res.status).toBe(200)
    expect(html).toContain('CARD READING')
    expect(html).toContain('REVEAL')

    // The flow opens on template selection: one card per template, plus MAKE
    // YOUR OWN, behind a trail (HOME › DECKS). No game-type step.
    expect(html).toContain('PICK A TEMPLATE')
    expect(html).toContain('HOME')
    expect(html).toContain('DECKS')
    expect(html).not.toContain('GAME TYPE')
    expect(html).toContain('FRIENDS TRIVIA 6')
    expect(html).toContain('FRIENDS TRIVIA — MULTIPLE CHOICE')
    expect(html).toContain('HARD DEFAULT')
    expect(html).toContain('Open Friends Trivia 6')
    expect(html).toContain('Open Friends Trivia — Multiple Choice')
    expect(html).toContain('MAKE YOUR OWN')
    expect(html).toContain('6 PER CARD · 6 TURNS · ALL')
    // The deck card (sections + DEAL THE CARDS) only appears once a template is picked.
    expect(html).not.toContain('6 CARDS · 36 QUESTIONS')
  })

  it('is linked from the landing menu as the one game', async (ctx) => {
    if (!serverUp) return ctx.skip()

    const html = await (await fetch(`${BASE_URL}/`)).text()

    expect(html).toContain('Card Reading Trivia')
    expect(html).toContain('/game/card-reading')
    // The multiple-choice page is a deck/preset now — no menu card of its own.
    expect(html).not.toContain('/game/friends-trivia')
  })
})
