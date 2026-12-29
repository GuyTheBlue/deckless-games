import { test, expect } from '@playwright/test'
import {
  BASE_URL,
  cleanupE2ESuite,
  findPbUserByEmail,
  makeIdentity,
  pbAdminToken,
  waitForHydration
} from './helpers'
import type { TestIdentity } from './helpers'
import type { Page } from '@playwright/test'

/**
 * Browser E2E — auth flow against the real PocketBase (kanban:t_44072903@deckless-games).
 * Covers: guard redirects · register · /api/auth/me · admin gate · logout ·
 * wrong password · login · duplicate email.
 */
const SUITE = 'auth'

async function registerOnPage(page: Page, user: TestIdentity): Promise<void> {
  await page.goto('/register')
  await waitForHydration(page)
  await page.fill('#register-name', user.name)
  await page.fill('#register-email', user.email)
  await page.fill('#register-password', user.password)
  await page.fill('#register-confirm', user.password)
  await page.click('[data-register-submit]')
  await page.waitForURL(url => new URL(url).pathname === '/')
  await waitForHydration(page)
}

test.describe('browser e2e — auth flow', () => {
  test.afterAll(async () => {
    await cleanupE2ESuite(SUITE)
  })

  test('anonymous visitors are bounced from every guarded route to /login with a redirect', async ({ page }) => {
    for (const path of ['/game/clever-decks', '/account', '/admin']) {
      await page.goto(path)
      await page.waitForURL(url => new URL(url).pathname === '/login')
      expect(new URL(page.url()).searchParams.get('redirect')).toBe(path)
      await expect(page.locator('[data-login-form]')).toBeVisible()
    }
  })

  test('register → me → admin gate → logout → wrong password → login', async ({ page, context }) => {
    const user = makeIdentity(SUITE)

    // Guard bounces to /login, CREATE ONE carries the redirect into /register.
    await page.goto('/game/clever-decks')
    await page.waitForURL(url => new URL(url).pathname === '/login')
    await waitForHydration(page)
    await page.click('[data-register-link]')
    await page.waitForURL(url => new URL(url).pathname === '/register')
    expect(new URL(page.url()).searchParams.get('redirect')).toBe('/game/clever-decks')
    await waitForHydration(page)

    await page.fill('#register-name', user.name)
    await page.fill('#register-email', user.email)
    await page.fill('#register-password', user.password)
    await page.fill('#register-confirm', user.password)
    await page.click('[data-register-submit]')
    // Registration signs the player in and honours ?redirect=.
    await page.waitForURL(url => new URL(url).pathname === '/game/clever-decks')
    await waitForHydration(page)

    // The session cookie is real and /api/auth/me reads the user back.
    const me = await page.request.get('/api/auth/me')
    expect(me.status()).toBe(200)
    const meBody = await me.json() as { user: { email: string, name: string, role: string } }
    expect(meBody.user.email).toBe(user.email)
    expect(meBody.user.name).toBe(user.name)
    expect(meBody.user.role).toBe('player')

    // A real users row exists in PocketBase (admin creds from the stack env work).
    const pbUser = await findPbUserByEmail(user.email)
    expect(pbUser, `users row for ${user.email}`).not.toBeNull()
    expect(pbUser?.role).toBe('player')
    expect(pbUser?.name).toBe(user.name)
    // Superuser credentials configured for the stack authenticate too.
    expect((await pbAdminToken()).length).toBeGreaterThan(10)

    // A normal player cannot open /admin — bounced to / with ?forbidden=admin.
    await page.goto('/admin')
    await page.waitForURL(url => new URL(url).pathname === '/')
    expect(new URL(page.url()).searchParams.get('forbidden')).toBe('admin')

    // Account page shows the registered identity.
    await page.goto('/account')
    await waitForHydration(page)
    await expect(page.locator('[data-account-email]')).toHaveText(user.email)

    // Sign out clears the cookie; /api/auth/me then answers 401.
    await page.click('[data-account-logout]')
    await page.waitForURL(url => new URL(url).pathname === '/login')
    expect((await context.cookies()).filter(cookie => cookie.name === 'pb_auth' && cookie.value)).toHaveLength(0)
    expect((await page.request.get('/api/auth/me')).status()).toBe(401)

    // The guard is back for /game routes.
    await page.goto('/game/clever-decks')
    await page.waitForURL(url => new URL(url).pathname === '/login')
    expect(new URL(page.url()).searchParams.get('redirect')).toBe('/game/clever-decks')
    await waitForHydration(page)

    // Wrong password shows the form error and stays on /login.
    await page.fill('#login-email', user.email)
    await page.fill('#login-password', 'WrongPassword1!')
    await page.click('[data-login-submit]')
    await expect(page.locator('[data-auth-error]')).toBeVisible()
    expect(new URL(page.url()).pathname).toBe('/login')

    // Right password signs in; /api/auth/me is 200 again.
    await page.fill('#login-password', user.password)
    await page.click('[data-login-submit]')
    await page.waitForURL(url => new URL(url).pathname !== '/login')
    expect((await page.request.get('/api/auth/me')).status()).toBe(200)
  })

  test('a duplicate email is refused in the register form and creates no second row', async ({ browser, page }) => {
    const user = makeIdentity(SUITE)
    await registerOnPage(page, user)
    await page.goto('/account')
    await waitForHydration(page)
    await page.click('[data-account-logout]')
    await page.waitForURL(url => new URL(url).pathname === '/login')

    // Fresh context = signed out; registering the same email again is refused.
    const other = await browser.newContext()
    const second = await other.newPage()
    await second.goto(`${BASE_URL}/register`)
    await waitForHydration(second)
    await second.fill('#register-name', `${user.name} again`)
    await second.fill('#register-email', user.email)
    await second.fill('#register-password', user.password)
    await second.fill('#register-confirm', user.password)
    await second.click('[data-register-submit]')
    await expect(second.locator('[data-auth-error]')).toBeVisible()
    expect(new URL(second.url()).pathname).toBe('/register')

    const row = await findPbUserByEmail(user.email)
    expect(row, 'registration row from the first signup').not.toBeNull()
    expect(row?.name).toBe(user.name)
    await other.close()
  })

  test('a fresh browser context can sign in with the registered credentials', async ({ browser, page }) => {
    const user = makeIdentity(SUITE)
    await registerOnPage(page, user)

    // A clean browser context has no cookie — login form must work end-to-end.
    const other = await browser.newContext()
    const second = await other.newPage()
    await second.goto(`${BASE_URL}/login`)
    await waitForHydration(second)
    await second.fill('#login-email', user.email)
    await second.fill('#login-password', user.password)
    await second.click('[data-login-submit]')
    await second.waitForURL(url => new URL(url).pathname === '/')
    expect((await second.request.get('/api/auth/me')).status()).toBe(200)
    await other.close()
  })
})
