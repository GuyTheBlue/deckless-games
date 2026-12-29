import { test, expect } from '@playwright/test'
import type { Page } from '@playwright/test'
import {
  cleanupE2ESuite,
  findPbUserByEmail,
  makeIdentity,
  pbAdminList,
  registerViaUi,
  waitForHydration,
  waitForValue
} from './helpers'

/**
 * Browser E2E — session UX (kanban:t_d3976c1f@deckless-games):
 *
 *   refresh mid-game → back in the same game (URL ?session + stored pointer)
 *   EXIT → SAVE GAME? → SAVE keeps the row playing on the CONTINUE list
 *   EXIT → DON'T SAVE marks it abandoned (off the list)
 *   the CONTINUE card carries the OPEN badge, RESUME navigates back in
 *   several open games on the SAME deck are allowed
 *   the creator can DELETE an open game (confirm) → row gone from UI + PB
 */
const SUITE = 'session-ux'

async function sessionsForUser(userId: string): Promise<Array<Record<string, unknown>>> {
  return await pbAdminList<Record<string, unknown>>('game_sessions', `owner = "${userId}"`)
}

async function dealFriends6(page: Page): Promise<string> {
  await page.goto('/game/clever-decks')
  await waitForHydration(page)
  await page.waitForSelector('[data-deck="friends-6"]')
  await page.click('[data-deck="friends-6"] button.gg-pick__open')
  await page.waitForSelector('[data-deck-card="friends-6"]')
  await page.click('[aria-label="Deal the cards"]')
  await page.click('[data-deal-continue]')
  await page.waitForSelector('.gg-rcard')
  await expect(page.locator('.gg-cr__sub').first()).toContainText('CARD 1 OF 6')
  // The deal mirrors the session id into the URL so a refresh can resume it.
  await page.waitForURL(url => Boolean(new URL(url).searchParams.get('session')))
  return String(new URL(page.url()).searchParams.get('session'))
}

test.describe('browser e2e — session UX', () => {
  test.afterAll(async () => {
    await cleanupE2ESuite(SUITE)
  })

  test('refresh mid-game resumes; EXIT → SAVE / DON\'T SAVE; RESUME navigates', async ({ page }) => {
    test.setTimeout(180_000)
    const user = makeIdentity(SUITE)
    await registerViaUi(page, user)
    const pbUser = await findPbUserByEmail(user.email)
    expect(pbUser).not.toBeNull()
    const userId = String(pbUser?.id)

    const sessionId = await dealFriends6(page)

    // Turn 1: pick Q1, reveal, mark CORRECT, then advance to card 2.
    await page.locator('[aria-label="Pick question 1 on this card"]').click()
    await page.getByRole('button', { name: 'REVEAL ANSWER' }).click()
    await page.locator('[data-mark="correct"]').click()
    await page.locator('[aria-label="Next turn"]').click()
    await expect(page.locator('.gg-cr__sub').first()).toContainText('CARD 2 OF 6')
    await waitForValue(async () => {
      const row = (await sessionsForUser(userId)).find(entry => entry.id === sessionId)
      return row?.current_turn === 2 ? row : null
    }, 'turn 2 persisted')

    /* ---- refresh mid-game: stays in the same open game ------------------ */
    await page.reload()
    await waitForHydration(page)
    await page.waitForSelector('.gg-rcard')
    await expect(page.locator('.gg-cr__sub').first()).toContainText('CARD 2 OF 6')
    // The turn-1 mark is intact after the refresh.
    await page.locator('[aria-label="Previous turn"]').click()
    await expect(page.locator('[data-mark="correct"]')).toHaveClass(/gg-rcard__btn--on/)
    await page.locator('[aria-label="Next turn"]').click()
    await expect(page.locator('.gg-cr__sub').first()).toContainText('CARD 2 OF 6')

    /* ---- EXIT asks SAVE GAME? → SAVE keeps it on CONTINUE --------------- */
    await page.click('[data-exit-game]')
    await expect(page.locator('[data-exit-dialog]')).toContainText('SAVE GAME?')
    await page.click('[data-exit-save]')
    await page.waitForURL(url => new URL(url).pathname === '/')
    await waitForHydration(page)

    const card = page.locator(`[data-resume-games] [data-session="${sessionId}"]`)
    await expect(card).toBeVisible()
    await expect(card).toContainText('● OPEN')
    await expect(card).toContainText('TURN 2 OF 6')
    const saved = (await sessionsForUser(userId)).find(entry => entry.id === sessionId)
    expect(saved?.status).toBe('playing')

    // Landing refresh: the open game is still tracked in the list.
    await page.reload()
    await waitForHydration(page)
    await expect(page.locator(`[data-resume-games] [data-session="${sessionId}"]`)).toBeVisible()

    /* ---- RESUME navigates back into the game ----------------------------- */
    await page.locator(`[data-session="${sessionId}"] a`).filter({ hasText: 'RESUME' }).click()
    await page.waitForURL(url => new URL(url).pathname === '/game/clever-decks' && new URL(url).searchParams.get('session') === sessionId)
    await page.waitForSelector('.gg-rcard')
    await expect(page.locator('.gg-cr__sub').first()).toContainText('CARD 2 OF 6')

    /* ---- EXIT → DON'T SAVE marks it abandoned --------------------------- */
    await page.click('[data-exit-game]')
    await page.click('[data-exit-discard]')
    await page.waitForURL(url => new URL(url).pathname === '/')
    await waitForHydration(page)
    await expect(page.locator(`[data-resume-games] [data-session="${sessionId}"]`)).toHaveCount(0)
    await waitForValue(async () => {
      const row = (await sessionsForUser(userId)).find(entry => entry.id === sessionId)
      return row?.status === 'abandoned' ? row : null
    }, 'session abandoned after EXIT → DON\'T SAVE')
  })

  test('multiple open games on one deck, and the creator can delete an open game', async ({ page }) => {
    test.setTimeout(180_000)
    const user = makeIdentity(SUITE)
    await registerViaUi(page, user)
    const pbUser = await findPbUserByEmail(user.email)
    const userId = String(pbUser?.id)

    // Two open games on the same deck (Friends Trivia 6) — allowed.
    const firstId = await dealFriends6(page)
    await page.click('[data-exit-game]')
    await page.click('[data-exit-save]')
    await page.waitForURL(url => new URL(url).pathname === '/')
    await waitForHydration(page)

    const secondId = await dealFriends6(page)
    await page.click('[data-exit-game]')
    await page.click('[data-exit-save]')
    await page.waitForURL(url => new URL(url).pathname === '/')
    await waitForHydration(page)

    expect(firstId).not.toBe(secondId)
    await expect(page.locator(`[data-resume-games] [data-session="${firstId}"]`)).toBeVisible()
    await expect(page.locator(`[data-resume-games] [data-session="${secondId}"]`)).toBeVisible()
    await expect(page.locator(`[data-session="${firstId}"]`)).toContainText('● OPEN')

    // DELETE the first open game (confirm dialog) → gone from the list and PB.
    await page.click(`[data-delete-session="${firstId}"]`)
    await expect(page.locator('[data-delete-confirm-text]')).toContainText('DELETE THE OPEN GAME')
    await page.click('[data-confirm-delete]')

    await expect(page.locator(`[data-resume-games] [data-session="${firstId}"]`)).toHaveCount(0)
    await expect(page.locator(`[data-resume-games] [data-session="${secondId}"]`)).toBeVisible()
    await waitForValue(async () => {
      const rows = await sessionsForUser(userId)
      return rows.some(entry => entry.id === firstId) ? null : 'deleted'
    }, 'deleted session gone from PocketBase')

    // The other open game survives, still resumable.
    await page.locator(`[data-session="${secondId}"] a`).filter({ hasText: 'RESUME' }).click()
    await page.waitForSelector('.gg-rcard')
  })
})
