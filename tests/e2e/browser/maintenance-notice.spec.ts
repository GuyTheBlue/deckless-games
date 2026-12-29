import { test, expect } from '@playwright/test'
import { pbAdmin, waitForHydration } from './helpers'

/**
 * Browser E2E — deploy maintenance notice (kanban:t_367087d0@deckless-games).
 *
 * Mirrors what box-deploy's `notice` step does before a swap: create ONE
 * record in PocketBase's `maintenance_notices` collection through the
 * superuser API. A visitor with the site open must then see the banner with
 * the record's message and a live grace countdown, and OK must dismiss it.
 *
 * The record is deleted in a finally block so no later spec can see it.
 */
const MESSAGE = 'App updating: services restart in 5 minutes'

async function deleteNotice(id: string): Promise<void> {
  await pbAdmin(`/api/collections/maintenance_notices/records/${id}`, { method: 'DELETE' })
}

test.describe('browser e2e — maintenance notice banner', () => {
  test('a box-deploy notice appears as a countdown banner and OK dismisses it', async ({ page }) => {
    await page.goto('/')
    await waitForHydration(page)

    // Fresh test PocketBase: no notice yet, so no banner.
    await expect(page.locator('[data-maintenance-notice]')).toHaveCount(0)

    const created = await pbAdmin<{ id?: string }>('/api/collections/maintenance_notices/records', {
      method: 'POST',
      body: { message: MESSAGE, graceSeconds: 300, release: 'e2e0001' }
    })
    expect(created.status).toBe(200)
    const noticeId = created.data.id
    expect(noticeId).toBeTruthy()

    try {
      const banner = page.locator('[data-maintenance-notice]')
      // Poll cadence is 10 s — the banner lands within one poll + render.
      await expect(banner).toBeVisible({ timeout: 20_000 })
      await expect(page.locator('[data-maintenance-message]')).toHaveText(MESSAGE)
      await expect(page.locator('[data-maintenance-countdown]')).toHaveText(/^Restarting in [45]:\d\d$/)
      await expect(banner).toHaveAttribute('role', 'alert')

      // The countdown ticks down.
      const first = await page.locator('[data-maintenance-countdown]').innerText()
      await expect.poll(() => page.locator('[data-maintenance-countdown]').innerText(), { timeout: 5_000 }).not.toBe(first)

      // OK dismisses it, and the next poll does not resurrect it.
      await page.click('[data-maintenance-dismiss]')
      await expect(banner).toHaveCount(0)
      await page.waitForTimeout(11_000)
      await expect(banner).toHaveCount(0)
    }
    finally {
      await deleteNotice(noticeId!)
    }
  })
})
