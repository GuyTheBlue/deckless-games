import { test, expect } from '@playwright/test'
import {
  cleanupE2ESuite,
  fillStable,
  loginViaUi,
  logoutViaUi,
  makeIdentity,
  pbAdmin,
  pbAdminList,
  registerViaUi,
  waitForHydration,
  waitForValue
} from './helpers'

/**
 * Browser E2E — password recovery (kanban:t_a3990dec@deckless-games).
 *
 * /reset-password without a token → INVALID LINK screen.
 * /forgot-password → neutral success screen + PENDING password_reset row in
 * PocketBase's email_queue. The token is pulled out of the rendered email and
 * used on /reset-password: mismatch is refused, the new password saves, the
 * old one stops working and the new one signs in. An unknown address gets the
 * same neutral screen and writes no queue row.
 */
const SUITE = 'recovery'
const NEW_PASSWORD = 'GgResetPass456!'

interface QueueRow {
  id: string
  to: string
  status: string
  emailType: string
  html: string
}

async function queueRows(email: string): Promise<QueueRow[]> {
  return await pbAdminList<QueueRow>('email_queue', `to = "${email}"`)
}

async function clearQueueRows(): Promise<void> {
  const rows = await pbAdminList<QueueRow>('email_queue', `to ~ "test-e2e-recovery-"`).catch(() => [] as QueueRow[])
  for (const row of rows) {
    await pbAdmin(`/api/collections/email_queue/records/${row.id}`, { method: 'DELETE' }).catch(() => {})
  }
}

test.describe('browser e2e — password recovery', () => {
  test.afterAll(async () => {
    await clearQueueRows()
    await cleanupE2ESuite(SUITE)
  })

  test('forgot-password queues a reset email; the token resets the password; only the new password signs in', async ({ page }) => {
    test.setTimeout(180_000)
    const user = makeIdentity(SUITE)
    await registerViaUi(page, user)
    await logoutViaUi(page)

    /* ---- 1. /reset-password with no token → INVALID LINK --------------- */
    await page.goto('/reset-password')
    await waitForHydration(page)
    await expect(page.locator('[data-reset-invalid]')).toBeVisible()
    await expect(page.locator('[data-reset-invalid]')).toContainText('INVALID LINK')
    await expect(page.locator('[data-reset-form]')).toHaveCount(0)

    /* ---- 2. /forgot-password → neutral success + queued email ---------- */
    await page.goto('/forgot-password')
    await waitForHydration(page)
    await expect(page.locator('[data-forgot-form]')).toBeVisible()
    await fillStable(page, '#forgot-email', user.email)
    await page.click('[data-forgot-submit]')
    await expect(page.locator('[data-forgot-sent]')).toBeVisible()
    await expect(page.locator('[data-forgot-message]')).toContainText('If the email matches an active account, a password reset link has been sent.')
    await expect(page.locator('[data-forgot-back]')).toBeVisible()

    const row = await waitForValue(async () => (await queueRows(user.email))[0] ?? null, 'email_queue row for the password reset')
    expect(row.status).toBe('PENDING')
    expect(row.emailType).toBe('password_reset')
    const html = String(row.html)
    const match = html.match(/reset-password\?token=([A-Za-z0-9_.~-]+)/)
    expect(match, 'reset link token inside the rendered email').not.toBeNull()
    const token = match![1]!

    /* ---- 3. unknown address: same screen, no queue row ------------------ */
    const unknown = `test-e2e-recovery-unknown-${Date.now().toString(36)}@deckless-games.test`
    await page.goto('/forgot-password')
    await waitForHydration(page)
    await fillStable(page, '#forgot-email', unknown)
    await page.click('[data-forgot-submit]')
    await expect(page.locator('[data-forgot-sent]')).toBeVisible()
    expect(await queueRows(unknown)).toHaveLength(0)

    /* ---- 4. /reset-password?token=… → mismatch refused, then saves ------ */
    await page.goto(`/reset-password?token=${encodeURIComponent(token)}`)
    await waitForHydration(page)
    await expect(page.locator('[data-reset-form]')).toBeVisible()

    await fillStable(page, '#reset-password', NEW_PASSWORD)
    await fillStable(page, '#reset-confirm', `${NEW_PASSWORD}x`)
    await page.click('[data-reset-submit]')
    await expect(page.locator('[data-auth-error]')).toContainText('Passwords do not match.')
    expect(new URL(page.url()).pathname).toBe('/reset-password')

    await fillStable(page, '#reset-password', NEW_PASSWORD)
    await fillStable(page, '#reset-confirm', NEW_PASSWORD)
    await page.click('[data-reset-submit]')
    await page.waitForURL(url => new URL(url).pathname === '/login')
    expect(new URL(page.url()).searchParams.get('reset')).toBe('1')

    /* ---- 5. old password fails, new password signs in ------------------- */
    await waitForHydration(page)
    await fillStable(page, '#login-email', user.email)
    await fillStable(page, '#login-password', user.password)
    await page.click('[data-login-submit]')
    await expect(page.locator('[data-auth-error]')).toBeVisible()
    expect(new URL(page.url()).pathname).toBe('/login')

    await loginViaUi(page, { email: user.email, password: NEW_PASSWORD })
    expect((await page.request.get('/api/auth/me')).status()).toBe(200)
  })
})
