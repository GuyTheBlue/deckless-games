import { test, expect } from '@playwright/test'
import {
  cleanupE2ESuite,
  makeIdentity,
  pbAdmin,
  registerViaUi,
  waitForHydration
} from './helpers'

/**
 * Browser E2E — offline fallback (kanban:t_44072903@deckless-games).
 *
 * The question bank is loaded from PocketBase; when PocketBase cannot be
 * reached the app must show its warning and keep playing from the bundled
 * JSON bank (`data/friends-questions.json`), with the deck list falling back
 * to the shipped defaults.
 *
 * "Kill PB" from the browser's point of view = abort every PocketBase REST
 * call for the duration of the client-side navigation, so the real fallback
 * branch runs while the rest of the stack (the Nuxt server, the session
 * routes) stays up. Then the route is restored and a fresh load proves the
 * PB-backed path is back with no warning.
 */
const SUITE = 'offline'

test.describe('browser e2e — offline fallback', () => {
  test.afterAll(async () => {
    await cleanupE2ESuite(SUITE)
  })

  test('PB unreachable → offline warning + JSON bank still plays; back online → PB bank, no warning', async ({ page }) => {
    const user = makeIdentity(SUITE)
    await registerViaUi(page, user)
    await waitForHydration(page)

    // Sanity: PocketBase itself is healthy before we cut the browser off.
    expect((await pbAdmin('/api/health')).status).toBe(200)

    const pbBankGlob = '**/api/collections/questions/records**'
    const pbTagsGlob = '**/api/collections/tags/records**'
    await page.route(pbBankGlob, route => route.abort('connectionfailed'))
    await page.route(pbTagsGlob, route => route.abort('connectionfailed'))

    // Client-side navigation to the game page: the browser fetches the bank
    // from PocketBase, both calls abort → the offline JSON bank takes over.
    await page.locator('a[href="/game/clever-decks"]').click()
    await page.waitForURL(url => new URL(url).pathname === '/game/clever-decks')
    await waitForHydration(page)

    await expect(page.locator('.gg-cr__sub', { hasText: 'OFFLINE QUESTION BANK — POCKETBASE UNAVAILABLE' }).first()).toBeVisible()
    // The game is still usable: deck templates + real question counts render.
    await expect(page.locator('[data-deck="friends-6"]')).toBeVisible()
    await page.click('[data-deck="friends-6"] button.gg-pick__open')
    await page.waitForSelector('[data-deck-card="friends-6"]')
    await expect(page.locator('[data-deck-summary]')).toContainText('6 CARDS')
    await expect(page.locator('[data-deck-summary]')).toContainText('36 QUESTIONS')

    // Back online: restore PB, fresh load paints the PB bank with no warning.
    await page.unroute(pbBankGlob)
    await page.unroute(pbTagsGlob)
    await page.goto('/game/clever-decks')
    await waitForHydration(page)
    await page.waitForSelector('[data-deck="friends-6"]')
    await expect(page.locator('.gg-cr__sub', { hasText: 'OFFLINE QUESTION BANK' })).toHaveCount(0)
  })
})
