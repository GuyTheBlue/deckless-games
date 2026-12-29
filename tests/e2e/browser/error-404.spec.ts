import { test, expect } from '@playwright/test'
import { makeIdentity, registerViaUi, waitForHydration } from './helpers'

/**
 * Browser E2E — the retro 8-bit error page (kanban:t_a3990dec@deckless-games).
 *
 * A real unknown URL gets a 404 status and the self-contained error screen
 * (no NavBar/footer shell): kicker, big code, label, 16x12 pixel-skull sprite
 * (114 painted cells), GAME OVER, message, failed path, and both recovery
 * controls (PRESS START / GO HOME). An unknown game id (/game/<bogus>) 404s
 * for a signed-in player the same way.
 */
const SUITE = 'error404'

test.describe('browser e2e — retro error page', () => {
  test('an unknown route renders the 404 error page; PRESS START recovers to the landing page', async ({ page }) => {
    const response = await page.goto('/no-such-cartridge')
    expect(response?.status()).toBe(404)

    await expect(page.locator('[data-error-page]')).toBeVisible()
    await expect(page.locator('[data-error-page]')).toHaveClass(/gg-error--missing/)
    await expect(page.locator('[data-error-kicker]')).toHaveText('> ERROR 404')
    await expect(page.locator('[data-error-code]')).toHaveText('404')
    await expect(page.locator('[data-error-label]')).toHaveText('NOT FOUND')
    await expect(page.locator('[data-error-gameover]')).toHaveText('GAME OVER')
    await expect(page.locator('[data-error-message]')).toHaveText('THIS PAGE IS NOT IN THE CARTRIDGE. IT MAY HAVE BEEN MOVED, RENAMED, OR NEVER EXISTED.')
    await expect(page.locator('[data-error-path]')).toContainText('/no-such-cartridge')

    // The pixel skull: 16x12 grid, 114 painted cells, crisp single-unit rects.
    await expect(page.locator('[data-error-sprite] rect')).toHaveCount(114)
    await expect(page.locator('[data-error-sprite]')).toHaveAttribute('shape-rendering', 'crispEdges')

    // Self-contained: no app shell (NavBar/footer) leaks into the error screen.
    await expect(page.locator('.gg-nav')).toHaveCount(0)
    await expect(page.locator('.gg-shell__footer')).toHaveCount(0)

    await expect(page).toHaveTitle('404 NOT FOUND — Deckless Card Bored Games')
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex')

    // PRESS START clears the error and lands on the landing page (after the
    // error root has hydrated so the click handler is attached).
    await waitForHydration(page)
    await page.click('[data-error-start]')
    await page.waitForURL(url => new URL(url).pathname === '/')
    await waitForHydration(page)
    await expect(page.locator('.gg-hero__title')).toHaveText('DECKLESS CARD BORED GAMES')
    await expect(page.locator('.gg-nav')).toBeVisible()
  })

  test('GO HOME recovers, the query string is shown, and an unknown game id 404s for a player', async ({ page }) => {
    await page.goto('/missing?x=1')
    await expect(page.locator('[data-error-code]')).toHaveText('404')
    await expect(page.locator('[data-error-path]')).toContainText('/missing?x=1')

    await page.click('[data-error-home]')
    await page.waitForURL(url => new URL(url).pathname === '/')
    await waitForHydration(page)
    await expect(page.locator('.gg-hero__title')).toBeVisible()

    // Signed-in player opening a game id that is not in the registry → 404.
    const user = makeIdentity(SUITE)
    await registerViaUi(page, user)
    const response = await page.goto('/game/not-a-real-game')
    expect(response?.status()).toBe(404)
    await expect(page.locator('[data-error-page]')).toBeVisible()
    await expect(page.locator('[data-error-code]')).toHaveText('404')
    await expect(page.locator('[data-error-label]')).toHaveText('NOT FOUND')
    await expect(page.locator('[data-error-path]')).toContainText('/game/not-a-real-game')
  })
})
