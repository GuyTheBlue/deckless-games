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
  it('serves the card-reading setup screen', async (ctx) => {
    if (!serverUp) return ctx.skip()

    const res = await fetch(`${BASE_URL}/game/card-reading`)
    const html = await res.text()

    expect(res.status).toBe(200)
    expect(html).toContain('CARD READING')
    expect(html).toContain('PLAYING?')
    expect(html).toContain('1 PLAYER')
    expect(html).toContain('2+ PLAYERS')
    expect(html).toContain('REVEAL')
    expect(html).toContain('DEAL THE CARDS')
    // The setup screen reads the real bank: 1404 questions (632 + 772 added by
    // Oracle re-tagging card t_62483a84), 6 per card × 6 turns default.
    expect(html).toContain('1404 QUESTIONS MATCH')
    expect(html).toContain('QUESTIONS PER CARD')
    expect(html).toContain('TURNS')
    expect(html).toContain('ONE TURN = ONE CARD')
    expect(html).toContain('6 CARDS · 36 QUESTIONS')
    // The settings panel toggle is on the setup screen.
    expect(html).toContain('SETTINGS')
  })

  it('is linked from the landing menu', async (ctx) => {
    if (!serverUp) return ctx.skip()

    const html = await (await fetch(`${BASE_URL}/`)).text()

    expect(html).toContain('Friends Card Reading')
    expect(html).toContain('/game/card-reading')
    // The original trivia mode stays on the menu too.
    expect(html).toContain('/game/friends-trivia')
  })
})
