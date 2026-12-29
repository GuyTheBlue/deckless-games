import { test, expect } from '@playwright/test'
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
 * Browser E2E — the deal dialog + game name (kanban:t_59282425@deckless-games):
 *
 *   DEAL THE CARDS → dialog with the game info summary + rules + name input
 *   CANCEL → back on the deck card, nothing dealt
 *   CONTINUE with a name → in-game title, PocketBase session row, CONTINUE list,
 *   RESUME and GAME HISTORY all carry the name
 *   blank name → falls back to the deck name
 */
const SUITE = 'game-name'

async function sessionsForUser(userId: string): Promise<Array<Record<string, unknown>>> {
  return await pbAdminList<Record<string, unknown>>('game_sessions', `owner = "${userId}"`)
}

test.describe('browser e2e — game name dialog', () => {
  test.afterAll(async () => {
    await cleanupE2ESuite(SUITE)
  })

  test('deal dialog: info, cancel, named deal flows into session, title, CONTINUE and history', async ({ page }) => {
    test.setTimeout(240_000)
    const user = makeIdentity(SUITE)
    await registerViaUi(page, user)
    const pbUser = await findPbUserByEmail(user.email)
    expect(pbUser).not.toBeNull()
    const userId = String(pbUser?.id)

    await page.goto('/game/clever-decks')
    await waitForHydration(page)
    await page.waitForSelector('[data-deck="friends-6"]')
    await page.click('[data-deck="friends-6"] button.gg-pick__open')
    await page.waitForSelector('[data-deck-card="friends-6"]')

    /* ---- 1. DEAL opens the dialog; nothing dealt until CONTINUE ---------- */
    await page.click('[aria-label="Deal the cards"]')
    await expect(page.locator('[data-deal-dialog]')).toBeVisible()
    await expect(page.locator('[data-deal-info]')).toContainText('Friends Trivia 6')
    await expect(page.locator('[data-info="cards"]')).toHaveText('6')
    await expect(page.locator('[data-info="questions-per-card"]')).toHaveText('6')
    await expect(page.locator('[data-info="questions-in-pack"]')).toHaveText('1180')
    await expect(page.locator('[data-info="difficulty"]')).toHaveText('ALL')
    await expect(page.locator('[data-info="players"]')).toHaveText('YOU')
    await expect(page.locator('[data-info="rules"]')).toContainText('ONE CARD PER TURN')
    expect((await sessionsForUser(userId)).length).toBe(0)

    /* ---- 2. CANCEL returns to the deck card, still nothing dealt -------- */
    await page.click('[data-deal-cancel]')
    await expect(page.locator('[data-deal-dialog]')).toHaveCount(0)
    await expect(page.locator('[data-deck-card="friends-6"]')).toBeVisible()
    expect((await sessionsForUser(userId)).length).toBe(0)

    /* ---- 3. CONTINUE with a name deals and stores the name ------------- */
    await page.click('[aria-label="Deal the cards"]')
    await page.fill('[data-deal-name]', 'Sunday Night Trivia')
    await page.click('[data-deal-continue]')
    await page.waitForSelector('.gg-rcard')
    await expect(page.locator('[data-game-name]')).toHaveText('Sunday Night Trivia')
    await page.waitForURL(url => Boolean(new URL(url).searchParams.get('session')))
    const sessionId = String(new URL(page.url()).searchParams.get('session'))

    const saved = await waitForValue(async () => {
      const row = (await sessionsForUser(userId)).find(entry => entry.id === sessionId)
      return row?.name === 'Sunday Night Trivia' ? row : null
    }, 'session row carries the game name')
    expect(saved.name).toBe('Sunday Night Trivia')
    expect(saved.deck_name).toBe('Friends Trivia 6')

    /* ---- 4. EXIT → SAVE; landing CONTINUE shows the game name ----------- */
    await page.click('[data-exit-game]')
    await page.click('[data-exit-save]')
    await page.waitForURL(url => new URL(url).pathname === '/')
    await waitForHydration(page)

    const card = page.locator(`[data-resume-games] [data-session="${sessionId}"]`)
    await expect(card).toBeVisible()
    await expect(card.locator('[data-resume-name]')).toHaveText('Sunday Night Trivia')
    await expect(card).toContainText('Friends Trivia 6')

    /* ---- 5. RESUME restores the name in the in-game title --------------- */
    await card.locator('a').filter({ hasText: 'RESUME' }).click()
    await page.waitForSelector('.gg-rcard')
    await expect(page.locator('[data-game-name]')).toHaveText('Sunday Night Trivia')

    /* ---- 6. Play through → GAME OVER; result row carries the name ------- */
    for (let turn = 1; turn <= 6; turn++) {
      await page.locator('[aria-label="Pick question 1 on this card"]').click()
      await page.getByRole('button', { name: 'REVEAL ANSWER' }).click()
      await page.locator('[data-mark="correct"]').click()
      if (turn < 6) await page.locator('[aria-label="Next turn"]').click()
    }
    await page.getByRole('button', { name: 'SEE FINAL SCORE' }).click()
    await expect(page.locator('.gg-cr__over-title')).toHaveText('GAME OVER')
    await expect(page.locator('[data-game-name]')).toHaveText('Sunday Night Trivia')

    const result = await waitForValue(async () => {
      const rows = await pbAdminList<Record<string, unknown>>('game_results', `session = "${sessionId}"`)
      return rows[0] ?? null
    }, 'game_results row written')
    expect(result.name).toBe('Sunday Night Trivia')
    expect(result.deck_name).toBe('Friends Trivia 6')

    /* ---- 7. GAME HISTORY shows the game name ---------------------------- */
    await page.goto('/')
    await waitForHydration(page)
    const historyRow = page.locator(`[data-game-history] [data-result="${String(result.id)}"]`)
    await expect(historyRow).toBeVisible()
    await expect(historyRow.locator('[data-history-name]')).toHaveText('Sunday Night Trivia')
    await expect(historyRow).toContainText('Friends Trivia 6')
  })

  test('a blank name falls back to the deck name in-game and on the lists', async ({ page }) => {
    test.setTimeout(180_000)
    const user = makeIdentity(SUITE)
    await registerViaUi(page, user)
    const pbUser = await findPbUserByEmail(user.email)
    const userId = String(pbUser?.id)

    await page.goto('/game/clever-decks')
    await waitForHydration(page)
    await page.waitForSelector('[data-deck="friends-6"]')
    await page.click('[data-deck="friends-6"] button.gg-pick__open')
    await page.waitForSelector('[data-deck-card="friends-6"]')

    await page.click('[aria-label="Deal the cards"]')
    await page.click('[data-deal-continue]')
    await page.waitForSelector('.gg-rcard')
    // No custom name → the deck name is the title.
    await expect(page.locator('[data-game-name]')).toHaveText('Friends Trivia 6')
    await page.waitForURL(url => Boolean(new URL(url).searchParams.get('session')))
    const sessionId = String(new URL(page.url()).searchParams.get('session'))

    const saved = await waitForValue(async () => {
      const row = (await sessionsForUser(userId)).find(entry => entry.id === sessionId)
      return row ?? null
    }, 'session row created for the unnamed deal')
    expect(saved.name).toBe('')

    await page.click('[data-exit-game]')
    await page.click('[data-exit-save]')
    await page.waitForURL(url => new URL(url).pathname === '/')
    await waitForHydration(page)

    const card = page.locator(`[data-resume-games] [data-session="${sessionId}"]`)
    await expect(card).toBeVisible()
    await expect(card.locator('[data-resume-name]')).toHaveText('Friends Trivia 6')
  })
})
