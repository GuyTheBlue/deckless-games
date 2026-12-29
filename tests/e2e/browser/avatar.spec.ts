import { test, expect } from '@playwright/test'
import {
  cleanupE2ESuite,
  findPbUserByEmail,
  makeIdentity,
  waitForHydration
} from './helpers'
import type { TestIdentity } from './helpers'
import type { Page } from '@playwright/test'

/**
 * Browser E2E — pixel avatar picker (kanban:t_ab545d3b@deckless-games).
 *
 * Against the real Nuxt app + a FRESH PocketBase (the e2e stack runs every
 * migration, so this also proves 1798600000_users_avatar_pixel_id.js turns
 * users.avatar into a text field on a clean database):
 *   register → /account shows the 6 pre-made avatars (no file input) →
 *   pick Phoebe → SAVE → the id lands on the PocketBase user record, the nav
 *   bar shows the preview, and it survives a reload.
 */
const SUITE = 'avatar'

const SAVE_TIMEOUT = 20_000

async function registerOnPage(page: Page, user: TestIdentity): Promise<void> {
  await page.goto('/register')
  await waitForHydration(page)
  await page.fill('#register-name', user.name)
  await page.fill('#register-email', user.email)
  await page.fill('#register-password', user.password)
  await page.fill('#register-confirm', user.password)
  await page.click('[data-register-submit]')
  await page.waitForURL(url => new URL(url).pathname === '/')
}

test.describe('browser e2e — pixel avatar picker', () => {
  test.afterAll(async () => {
    await cleanupE2ESuite(SUITE)
  })

  test('picks a retro avatar, saves the id to the user record and previews it in the nav', async ({ page }) => {
    const user = makeIdentity(SUITE)
    await registerOnPage(page, user)

    await page.goto('/account')
    await waitForHydration(page)

    // Photo upload is gone; the picker shows the 6 Friends characters.
    await expect(page.locator('input[type="file"]')).toHaveCount(0)
    await expect(page.locator('[data-avatar-option]')).toHaveCount(6)
    await expect(page.locator('[data-avatar-option="friends-phoebe"]')).toContainText('Phoebe')

    // A fresh account has no avatar yet → initials, nothing to save.
    await expect(page.locator('[data-account-avatar-pixel]')).toHaveCount(0)
    await expect(page.locator('[data-avatar-save]')).toBeDisabled()

    // Click a tile → header preview follows the pending selection.
    await page.click('[data-avatar-option="friends-phoebe"]')
    await expect(page.locator('[data-avatar-option="friends-phoebe"]')).toHaveAttribute('data-selected', 'true')
    await expect(page.locator('[data-account-avatar-pixel]')).toHaveAttribute('data-account-avatar-pixel', 'friends-phoebe')

    // Save → the id is stored on the PocketBase user record.
    await page.click('[data-avatar-save]')
    await expect(page.locator('[data-avatar-success]')).toBeVisible({ timeout: SAVE_TIMEOUT })

    await expect.poll(async () => {
      const row = await findPbUserByEmail(user.email)
      return row?.avatar
    }, { timeout: SAVE_TIMEOUT }).toBe('friends-phoebe')

    // The nav bar previews the saved avatar next to ACCOUNT.
    await expect(page.locator('[data-nav-account] [data-nav-avatar]')).toHaveAttribute('data-pixel-avatar', 'friends-phoebe')

    // Reload: selection persisted server-side and nothing is left to save.
    await page.reload()
    await waitForHydration(page)
    await expect(page.locator('[data-account-avatar-pixel]')).toHaveAttribute('data-account-avatar-pixel', 'friends-phoebe')
    await expect(page.locator('[data-avatar-option="friends-phoebe"]')).toHaveAttribute('data-selected', 'true')
    await expect(page.locator('[data-avatar-save]')).toBeDisabled()

    // /api/auth/me reports the avatar id, never a file URL.
    const me = await page.request.get('/api/auth/me')
    expect(me.status()).toBe(200)
    const meBody = await me.json() as { user: { avatar: string, avatarUrl?: string } }
    expect(meBody.user.avatar).toBe('friends-phoebe')
    expect(meBody.user.avatarUrl).toBeUndefined()
  })

  test('the server rejects an avatar id that is not in the catalogue', async ({ page }) => {
    const user = makeIdentity(SUITE)
    await registerOnPage(page, user)

    const res = await page.request.post('/api/auth/avatar', { data: { avatar: 'not-a-real-avatar.png' } })
    expect(res.status()).toBe(400)
    const body = await res.json() as { message: string }
    expect(body.message).toBe('Pick one of the pixel avatars.')

    const row = await findPbUserByEmail(user.email)
    expect(row?.avatar ?? '').toBe('')
  })
})
