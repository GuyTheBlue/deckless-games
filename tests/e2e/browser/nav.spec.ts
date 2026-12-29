import { test, expect } from '@playwright/test'
import {
  cleanupE2ESuite,
  loginViaUi,
  makeIdentity,
  registerViaUi,
  waitForHydration
} from './helpers'

/**
 * Browser E2E — nav bar, auth-aware links and the mobile drawer
 * (kanban:t_a3990dec@deckless-games).
 *
 *  guest (desktop):   LOGIN link, no ACCOUNT/SIGN OUT, MENU hidden
 *  guest (mobile):    MENU button replaces the inline actions; the drawer holds
 *                     HOME / PLAY / LOGIN, and PLAY hits the /game guard
 *  signed in:         ACCOUNT + SIGN OUT inline on desktop, same actions in the
 *                     mobile drawer, SIGN OUT clears the session and lands home
 */
const SUITE = 'nav'

test.describe('browser e2e — nav', () => {
  test.afterAll(async () => {
    await cleanupE2ESuite(SUITE)
  })

  test('guest nav: LOGIN on desktop; MENU drawer on mobile with HOME / PLAY / LOGIN', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    await page.goto('/')
    await waitForHydration(page)

    // Desktop: inline LOGIN only, MENU button hidden by CSS.
    await expect(page.locator('[data-nav-login]')).toBeVisible()
    await expect(page.locator('[data-nav-account]')).toHaveCount(0)
    await expect(page.locator('[data-nav-signout]')).toHaveCount(0)
    await expect(page.locator('[data-nav-menu]')).toBeHidden()

    // Mobile: MENU replaces the inline actions.
    await page.setViewportSize({ width: 390, height: 740 })
    await expect(page.locator('[data-nav-menu]')).toBeVisible()
    await expect(page.locator('[data-nav-login]')).toBeHidden()
    await expect(page.locator('.gg-nav__logo')).toBeVisible()

    // Drawer opens with the guest links only.
    await page.click('[data-nav-menu]')
    await expect(page.locator('#gg-nav-drawer')).toBeVisible()
    await expect(page.locator('[data-drawer-home]')).toHaveText('HOME')
    await expect(page.locator('[data-drawer-play]')).toHaveText('PLAY')
    await expect(page.locator('[data-drawer-login]')).toBeVisible()
    await expect(page.locator('[data-drawer-account]')).toHaveCount(0)
    await expect(page.locator('[data-drawer-signout]')).toHaveCount(0)

    // HOME closes the drawer and stays on the landing page.
    await page.click('[data-drawer-home]')
    await expect(page.locator('#gg-nav-drawer')).toBeHidden()
    expect(new URL(page.url()).pathname).toBe('/')

    // PLAY is guarded for a guest → /login?redirect=/game/clever-decks.
    await page.click('[data-nav-menu]')
    await page.click('[data-drawer-play]')
    await page.waitForURL(url => new URL(url).pathname === '/login')
    expect(new URL(page.url()).searchParams.get('redirect')).toBe('/game/clever-decks')
    await expect(page.locator('[data-login-form]')).toBeVisible()
  })

  test('signed-in nav: ACCOUNT + SIGN OUT inline on desktop and inside the mobile drawer', async ({ page }) => {
    test.setTimeout(180_000)
    await page.setViewportSize({ width: 1280, height: 800 })
    const user = makeIdentity(SUITE)
    await registerViaUi(page, user)

    /* ---- desktop: ACCOUNT + SIGN OUT replace LOGIN ----------------------- */
    await page.goto('/')
    await waitForHydration(page)
    await expect(page.locator('[data-nav-account]')).toBeVisible()
    await expect(page.locator('[data-nav-account]')).toContainText('ACCOUNT')
    await expect(page.locator('[data-nav-signout]')).toBeVisible()
    await expect(page.locator('[data-nav-login]')).toHaveCount(0)

    // ACCOUNT navigates to the account page.
    await page.click('[data-nav-account]')
    await page.waitForURL(url => new URL(url).pathname === '/account')
    await expect(page.locator('[data-account-email]')).toHaveText(user.email)

    // SIGN OUT from the nav clears the session and lands on the landing page.
    await page.click('[data-nav-signout]')
    await page.waitForURL(url => new URL(url).pathname === '/')
    await waitForHydration(page)
    await expect(page.locator('[data-nav-login]')).toBeVisible()
    await expect(page.locator('[data-nav-account]')).toHaveCount(0)
    expect((await page.request.get('/api/auth/me')).status()).toBe(401)

    /* ---- mobile drawer: ACCOUNT + SIGN OUT ------------------------------ */
    await loginViaUi(page, { email: user.email, password: user.password })
    await page.setViewportSize({ width: 390, height: 740 })
    await page.goto('/')
    await waitForHydration(page)

    await page.click('[data-nav-menu]')
    await expect(page.locator('[data-drawer-account]')).toBeVisible()
    await expect(page.locator('[data-drawer-signout]')).toBeVisible()
    await expect(page.locator('[data-drawer-login]')).toHaveCount(0)

    // Drawer ACCOUNT navigates to /account.
    await page.click('[data-drawer-account]')
    await page.waitForURL(url => new URL(url).pathname === '/account')

    // Drawer SIGN OUT clears the session and closes the drawer.
    await page.click('[data-nav-menu]')
    await page.click('[data-drawer-signout]')
    await page.waitForURL(url => new URL(url).pathname === '/')
    await waitForHydration(page)
    expect((await page.request.get('/api/auth/me')).status()).toBe(401)
    await expect(page.locator('[data-nav-menu]')).toBeVisible()
    await page.click('[data-nav-menu]')
    await expect(page.locator('[data-drawer-login]')).toBeVisible()
    await expect(page.locator('[data-drawer-account]')).toHaveCount(0)
  })
})
