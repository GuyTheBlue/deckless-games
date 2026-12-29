import { test, expect } from '@playwright/test'
import {
  TEST_USER_PASSWORD,
  cleanupE2ESuite,
  findPbUserByEmail,
  loginViaUi,
  makeIdentity,
  pbAdmin,
  pbAdminList,
  waitForHydration,
  waitForValue
} from './helpers'
import type { Locator, Page } from '@playwright/test'

/**
 * Browser E2E — the full player journey against the real PocketBase
 * (kanban:t_44072903@deckless-games):
 *
 *   register → login → questions → decks → game → results → resume
 *
 * One serial journey: guards → register through the form → sign in again →
 * pick the Friends Trivia 6 system deck → deal → play turn 1 → leave → the
 * landing CONTINUE list offers RESUME → resume rebuilds the deal with the mark
 * intact → finish the remaining turns (one marked WRONG) → SEE FINAL SCORE →
 * GAME OVER → the landing GAME HISTORY shows the game_results row and the
 * CONTINUE list is empty. Every persistence step is checked against
 * PocketBase through its admin API.
 */
const SUITE = 'flow'

async function currentUserSession(userId: string): Promise<Record<string, unknown> | null> {
  const rows = await pbAdminList<Record<string, unknown>>('game_sessions', `owner = "${userId}"`)
  return rows.sort((a, b) => String(b.created).localeCompare(String(a.created)))[0] ?? null
}

async function playTurn(page: Page, verdict: 'correct' | 'wrong'): Promise<void> {
  await page.locator('[aria-label="Pick question 1 on this card"]').click()
  await page.getByRole('button', { name: 'REVEAL ANSWER' }).click()
  await page.locator(`[data-mark="${verdict}"]`).click()
}

async function nextCard(page: Page): Promise<void> {
  await page.locator('[aria-label="Next turn"]').click()
}

test.describe('browser e2e — full game flow', () => {
  test.afterAll(async () => {
    await cleanupE2ESuite(SUITE)
  })

  test('register → login → questions → decks → game → results → resume', async ({ page }) => {
    test.setTimeout(180_000)
    const user = makeIdentity(SUITE)

    /* ------------------------------------------------------------------ */
    /* 1. REGISTER through the guarded flow                                 */
    /* ------------------------------------------------------------------ */
    await page.goto('/game/clever-decks')
    await page.waitForURL(url => new URL(url).pathname === '/login')
    await waitForHydration(page)
    await page.click('[data-register-link]')
    await page.waitForURL(url => new URL(url).pathname === '/register')
    await waitForHydration(page)
    await page.fill('#register-name', user.name)
    await page.fill('#register-email', user.email)
    await page.fill('#register-password', user.password)
    await page.fill('#register-confirm', user.password)
    await page.click('[data-register-submit]')
    await page.waitForURL(url => new URL(url).pathname === '/game/clever-decks')
    await waitForHydration(page)

    const pbUser = await findPbUserByEmail(user.email)
    expect(pbUser, 'users row created by register').not.toBeNull()
    const userId = String(pbUser?.id)

    /* ------------------------------------------------------------------ */
    /* 2. LOGIN with email + password (after signing out)                   */
    /* ------------------------------------------------------------------ */
    await page.goto('/account')
    await waitForHydration(page)
    await page.click('[data-account-logout]')
    await page.waitForURL(url => new URL(url).pathname === '/login')
    expect((await page.request.get('/api/auth/me')).status()).toBe(401)
    await loginViaUi(page, { email: user.email, password: TEST_USER_PASSWORD })
    expect((await page.request.get('/api/auth/me')).status()).toBe(200)

    /* ------------------------------------------------------------------ */
    /* 3. QUESTIONS + DECKS — land on the game page, real PB bank + deck    */
    /* ------------------------------------------------------------------ */
    await page.goto('/game/clever-decks')
    await waitForHydration(page)
    await page.waitForSelector('[data-deck="friends-6"]')
    await expect(page.locator('.gg-cr__sub', { hasText: 'OFFLINE QUESTION BANK' })).toHaveCount(0)

    // System decks come from PocketBase (friends-6 is one of the seeded seven).
    const decks = await (await page.request.get('/api/decks')).json() as { decks: Array<{ id: string, name: string }> }
    expect(decks.decks.some(deck => deck.id === 'friends-6' && deck.name === 'Friends Trivia 6')).toBe(true)
    const bankCount = await pbAdmin<{ totalItems: number }>('/api/collections/questions/records?perPage=1&fields=id')
    expect(bankCount.data.totalItems).toBe(2575)

    /* ------------------------------------------------------------------ */
    /* 4. GAME — open the deck card, deal the cards, play turn 1            */
    /* ------------------------------------------------------------------ */
    await page.click('[data-deck="friends-6"] button.gg-pick__open')
    await page.waitForSelector('[data-deck-card="friends-6"]')
    await expect(page.locator('[data-deck-summary]')).toContainText('36 QUESTIONS')
    await page.click('[aria-label="Deal the cards"]')
    await page.click('[data-deal-continue]')
    await page.waitForSelector('.gg-rcard')
    await expect(page.locator('.gg-cr__sub').first()).toContainText('CARD 1 OF 6')

    await playTurn(page, 'correct')
    await nextCard(page)
    await expect(page.locator('.gg-cr__sub').first()).toContainText('CARD 2 OF 6')

    // Turn 1's state is saved to PocketBase (turn 2, mark correct on card 1).
    const session = await waitForValue(async () => {
      const record = await currentUserSession(userId)
      if (!record || record.status !== 'playing') return null
      const state = record.state as { cards?: Array<{ pickedQuestionIndex?: number, questions?: Array<{ answerState?: string }> }> }
      const firstPicked = state.cards?.[0]?.pickedQuestionIndex
      const firstState = firstPicked === 0 ? state.cards?.[0]?.questions?.[0]?.answerState : undefined
      return record.current_turn === 2 && firstState === 'correct' ? record : null
    }, 'turn 1 persisted to game_sessions')
    const sessionId = String(session.id)
    expect(session.deck_name).toBe('Friends Trivia 6')

    /* ------------------------------------------------------------------ */
    /* 5. RESUME — leave the game; landing CONTINUE list → RESUME rebuilds  */
    /* ------------------------------------------------------------------ */
    await page.goto('/')
    await waitForHydration(page)
    const continueCard = page.locator(`[data-resume-games] [data-session="${sessionId}"]`)
    await expect(continueCard).toBeVisible()
    await expect(continueCard).toContainText('Friends Trivia 6')
    await expect(continueCard).toContainText('TURN 2 OF 6')
    await expect(page.locator('[data-game-history]')).toHaveCount(0)

    await continueCard.getByRole('link', { name: /RESUME/ }).click()
    await page.waitForURL(url => new URL(url).pathname === '/game/clever-decks' && new URL(url).searchParams.get('session') === sessionId)
    await page.waitForSelector('.gg-rcard')
    await expect(page.locator('.gg-cr__sub').first()).toContainText('CARD 2 OF 6')

    // The resumed card is card 2; going back shows turn 1's mark still set.
    await page.locator('[aria-label="Previous turn"]').click()
    await expect(page.locator('[aria-label="Pick question 1 on this card"]')).toHaveAttribute('aria-pressed', 'true')
    await expect(page.locator('[data-mark="correct"]')).toHaveClass(/gg-rcard__btn--on/)
    await nextCard(page)
    await expect(page.locator('.gg-cr__sub').first()).toContainText('CARD 2 OF 6')

    /* ------------------------------------------------------------------ */
    /* 6. PLAY OUT THE DECK — turn 2 wrong, turns 3-6 correct               */
    /* ------------------------------------------------------------------ */
    await playTurn(page, 'wrong')
    for (let turn = 3; turn <= 6; turn++) {
      await nextCard(page)
      await expect(page.locator('.gg-cr__sub').first()).toContainText(`CARD ${turn} OF 6`)
      await playTurn(page, 'correct')
    }

    // Every card is marked → SEE FINAL SCORE.
    const finalScore: Locator = page.getByRole('button', { name: 'SEE FINAL SCORE' })
    await finalScore.click()
    await expect(page.locator('.gg-cr__over-title')).toHaveText('GAME OVER')
    await expect(page.locator('.gg-cr__final')).toHaveText('5 / 6 CORRECT')
    await expect(page.locator('.gg-cr__over-sub')).toContainText('1 WRONG')
    await expect(page.locator('.gg-cr__over-sub')).toContainText('0 UNANSWERED')

    /* ------------------------------------------------------------------ */
    /* 7. RESULTS — game_sessions finished + one game_results row           */
    /* ------------------------------------------------------------------ */
    const finished = await waitForValue(async () => {
      const record = await currentUserSession(userId)
      return record?.status === 'finished' ? record : null
    }, 'session marked finished')
    expect(finished.id).toBe(sessionId)

    const result = await waitForValue(async () => {
      const rows = await pbAdminList<Record<string, unknown>>('game_results', `session = "${sessionId}"`)
      return rows[0] ?? null
    }, 'game_results row for the finished session')
    expect(result.correct).toBe(5)
    expect(result.wrong).toBe(1)
    expect(result.unanswered).toBe(0)
    expect(result.questions_played).toBe(6)
    expect(result.turns_played).toBe(6)
    expect(result.deck_name).toBe('Friends Trivia 6')
    expect(result.owner).toBe(userId)

    /* ------------------------------------------------------------------ */
    /* 8. LANDING — GAME HISTORY lists it, CONTINUE no longer does          */
    /* ------------------------------------------------------------------ */
    await page.goto('/')
    await waitForHydration(page)
    const history = page.locator('[data-game-history]')
    await expect(history).toBeVisible()
    const historyRow = history.locator(`[data-result="${result.id}"]`)
    await expect(historyRow).toContainText('Friends Trivia 6')
    await expect(historyRow).toContainText('5 / 6 CORRECT')
    await expect(page.locator('[data-resume-games]')).toHaveCount(0)

    // Both persisted rows still read back from PocketBase at the end.
    expect((await pbAdmin(`/api/collections/game_sessions/records/${sessionId}`)).status).toBe(200)
    expect((await pbAdmin(`/api/collections/game_results/records/${String(result.id)}`)).status).toBe(200)
  })
})
