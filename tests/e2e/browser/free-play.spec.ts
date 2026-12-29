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
 * Browser E2E — Free Play mode (kanban:t_a3990dec@deckless-games).
 *
 * On the real PocketBase stack:
 *   a custom deck is switched to FREE PLAY + 2 players (ALICE / BOB), the deal
 *   dialog prints the free-play rules, the board shows one card in the middle
 *   with the roster, marks are per question and attributed to the current
 *   answerer (tapping a player switches turns, END TURN walks the answerer on),
 *   the session persists (game_type free-play + answeredBy), EXIT → SAVE keeps
 *   it resumable with marks intact, FINISH DECK shows the stats summary and
 *   writes a game_results row, and RESHUFFLE deals a fresh game.
 */
const SUITE = 'freeplay'

async function sessionsForUser(userId: string): Promise<Array<Record<string, unknown>>> {
  return await pbAdminList<Record<string, unknown>>('game_sessions', `owner = "${userId}"`)
}

test.describe('browser e2e — free play mode', () => {
  test.afterAll(async () => {
    await cleanupE2ESuite(SUITE)
  })

  test('free play: 2 players, per-question marks with answerer stats, resume, finish + reshuffle', async ({ page }) => {
    test.setTimeout(240_000)
    const user = makeIdentity(SUITE)
    await registerViaUi(page, user)
    const pbUser = await findPbUserByEmail(user.email)
    expect(pbUser?.id).toBeTruthy()
    const userId = String(pbUser?.id)

    await page.goto('/game/clever-decks')
    await waitForHydration(page)
    await page.waitForSelector('[data-deck="friends-6"]')

    /* ------------------------------------------------------------------ */
    /* 1. Custom deck → 2 players → FREE PLAY style                        */
    /* ------------------------------------------------------------------ */
    const deckName = `TEST-E2E-${Date.now().toString(36)} Freestyle`
    await page.click('[aria-label="Make your own deck"]')
    await page.waitForSelector('#gg-name-input')
    await page.fill('#gg-name-input', deckName)
    await page.fill('#gg-name-desc-input', 'free play e2e')
    await page.getByRole('button', { name: 'SAVE', exact: true }).click()
    await page.waitForSelector('[data-deck-card]')

    await page.click('[data-section="players"]')
    await page.waitForSelector('[data-player="1"]')
    await page.click('[aria-label="More players"]')
    await expect(page.locator('[data-player-count]')).toContainText('2')
    await page.fill('[aria-label="Player 1 name"]', 'ALICE')
    await page.fill('[aria-label="Player 2 name"]', 'BOB')
    await page.click('[aria-label="Save players"]')
    await expect(page.locator('[aria-label="Save players"]')).toHaveCount(0)

    await page.click('[data-section="style"]')
    await page.waitForSelector('[data-game-type="free-play"]')
    await page.click('[data-game-type="free-play"]')
    await expect(page.locator('[data-answers-free-play-note]')).toBeVisible()
    await page.click('.gg-sdlg__save')
    await expect(page.locator('[data-section="style"]')).toContainText('FREE PLAY')

    // The style + seats are persisted on the custom deck row.
    const savedDeck = await waitForValue(async () => {
      const rows = await pbAdminList<Record<string, unknown>>('decks', `name = "${deckName}"`)
      const row = rows[0]
      return row && row.game_type === 'free-play' && row.player_count === 2 ? row : null
    }, 'deck persisted as free-play with 2 players')
    expect(savedDeck.player_count).toBe(2)

    /* ------------------------------------------------------------------ */
    /* 2. DEAL — the deal dialog quotes the free-play rules                */
    /* ------------------------------------------------------------------ */
    await page.click('[aria-label="Deal the cards"]')
    await expect(page.locator('[data-deal-info]')).toContainText(deckName)
    await expect(page.locator('[data-info="rules"]')).toContainText('ONE CARD SITS IN THE MIDDLE')
    await expect(page.locator('[data-info="players"]')).toHaveText('ALICE · BOB')
    await page.click('[data-deal-continue]')
    await page.waitForSelector('.gg-fpb')
    await expect(page.locator('.gg-cr__sub').first()).toContainText('2 PLAYERS')
    await expect(page.locator('.gg-cr__sub').first()).toContainText('FREE PLAY')
    await expect(page.locator('.gg-cr__sub').first()).toContainText('CARD 1 OF 6')
    await page.waitForURL(url => Boolean(new URL(url).searchParams.get('session')))
    const sessionId = String(new URL(page.url()).searchParams.get('session'))

    /* ------------------------------------------------------------------ */
    /* 3. ROSTER + manual turn switching + per-question marks              */
    /* ------------------------------------------------------------------ */
    await expect(page.locator('[data-player-answerer="0"]')).toContainText('ALICE')
    await expect(page.locator('[data-player-answerer="1"]')).toContainText('BOB')

    // Tap ALICE to make her the answerer (manual switch, no forced rotation).
    await page.click('[data-player-answerer="0"]')
    await expect(page.locator('[data-player-answerer="0"]')).toHaveAttribute('aria-pressed', 'true')
    await expect(page.locator('[data-player-answerer="1"]')).toHaveAttribute('aria-pressed', 'false')
    await expect(page.locator('[data-player-answerer="0"]')).toContainText('ANSWERING')

    // Q1: reveal, mark CORRECT (attributed to ALICE).
    await expect(page.locator('[data-question-counter]')).toContainText('QUESTION 1 OF')
    await page.getByRole('button', { name: 'REVEAL ANSWER' }).click()
    await page.locator('[data-mark="correct"]').click()
    await expect(page.locator('.gg-fpcard__q').first()).toHaveAttribute('data-answer', 'correct')
    await expect(page.locator('.gg-fpcard__q').first().locator('[data-answer-mark="correct"]')).toBeVisible()

    // Switch to BOB, walk to Q2, mark WRONG.
    await page.click('[data-player-answerer="1"]')
    await page.click('[aria-label="Next question"]')
    await expect(page.locator('[data-question-counter]')).toContainText('QUESTION 2 OF')
    await page.getByRole('button', { name: 'REVEAL ANSWER' }).click()
    await page.locator('[data-mark="wrong"]').click()
    await expect(page.locator('.gg-fpcard__q').nth(1)).toHaveAttribute('data-answer', 'incorrect')
    await expect(page.locator('.gg-fpcard__q').nth(1).locator('[data-answer-mark="wrong"]')).toBeVisible()

    // Totals + per-player stats split by who was answering.
    await expect(page.locator('[data-total-correct]')).toHaveText('1')
    await expect(page.locator('[data-total-wrong]')).toHaveText('1')
    await expect(page.locator('[data-stat-player]').filter({ hasText: 'ALICE' }).locator('[data-stat-correct]')).toHaveText('1')
    await expect(page.locator('[data-stat-player]').filter({ hasText: 'BOB' }).locator('[data-stat-wrong]')).toHaveText('1')

    // END TURN walks the answerer on (BOB → ALICE) and resets to Q1.
    await page.locator('[aria-label="End turn"]').click()
    await expect(page.locator('[data-player-answerer="0"]')).toHaveAttribute('aria-pressed', 'true')
    await expect(page.locator('[data-question-counter]')).toContainText('QUESTION 1 OF')

    /* ------------------------------------------------------------------ */
    /* 4. Persisted session row: game_type free-play + answeredBy          */
    /* ------------------------------------------------------------------ */
    const session = await waitForValue(async () => {
      const row = (await sessionsForUser(userId)).find(entry => entry.id === sessionId) ?? null
      if (!row || row.game_type !== 'free-play') return null
      const state = row.state as { cards?: Array<{ questions?: Array<{ answerState?: string, answeredBy?: string }> }> }
      const questions = state.cards?.[0]?.questions ?? []
      const q1 = questions[0]
      const q2 = questions[1]
      return q1?.answerState === 'correct' && q1?.answeredBy && q2?.answerState === 'incorrect' && q2?.answeredBy
        ? row
        : null
    }, 'free-play session persisted with marks + answeredBy')
    expect(session.game_type).toBe('free-play')
    expect((session.players as unknown[]).length).toBe(2)
    expect(session.answerer_index).toBe(1)

    /* ------------------------------------------------------------------ */
    /* 5. EXIT → SAVE → landing CONTINUE → RESUME keeps the board + marks  */
    /* ------------------------------------------------------------------ */
    await page.click('[data-exit-game]')
    await expect(page.locator('[data-exit-dialog]')).toContainText('SAVE GAME?')
    await page.click('[data-exit-save]')
    await page.waitForURL(url => new URL(url).pathname === '/')
    await waitForHydration(page)

    const continueCard = page.locator(`[data-resume-games] [data-session="${sessionId}"]`)
    await expect(continueCard).toBeVisible()
    await expect(continueCard).toContainText(deckName)
    await continueCard.getByRole('link', { name: /RESUME/ }).click()
    await page.waitForURL(url => new URL(url).pathname === '/game/clever-decks' && new URL(url).searchParams.get('session') === sessionId)
    await page.waitForSelector('.gg-fpb')

    // Both marks survive the resume with their verdicts on the dots.
    await expect(page.locator('.gg-fpcard__q').first()).toHaveAttribute('data-answer', 'correct')
    await expect(page.locator('.gg-fpcard__q').nth(1)).toHaveAttribute('data-answer', 'incorrect')
    await expect(page.locator('[data-stat-player]').filter({ hasText: 'ALICE' }).locator('[data-stat-correct]')).toHaveText('1')
    await expect(page.locator('[data-stat-player]').filter({ hasText: 'BOB' }).locator('[data-stat-wrong]')).toHaveText('1')

    /* ------------------------------------------------------------------ */
    /* 6. FINISH DECK — stats summary + game_results row                   */
    /* ------------------------------------------------------------------ */
    for (let step = 0; step < 8 && (await page.locator('[data-finish-deck]').count()) === 0; step++) {
      await page.locator('[aria-label="Next card"]').click()
    }
    await expect(page.locator('[data-finish-deck]')).toBeVisible()
    await page.locator('[data-finish-deck]').click()
    await expect(page.locator('.gg-fpb__over-title')).toHaveText('DECK COMPLETE — STATS')
    await expect(page.locator('[data-summary-final]')).toHaveText('1 / 2 CORRECT')
    await expect(page.locator('.gg-cr__sub').first()).toContainText('DECK COMPLETE')

    const result = await waitForValue(async () => {
      const rows = await pbAdminList<Record<string, unknown>>('game_results', `session = "${sessionId}"`)
      return rows[0] ?? null
    }, 'game_results row for the free-play deck')
    expect(result.game_type).toBe('free-play')
    expect(result.correct).toBe(1)
    expect(result.wrong).toBe(1)
    expect(result.questions_played).toBe(2)
    expect(result.turns_played).toBe(1)
    const seats = result.players as Array<{ name: string, correct: number, wrong: number }>
    expect(seats.map(seat => seat.name)).toEqual(['ALICE', 'BOB'])
    expect(seats[0]?.correct).toBe(1)
    expect(seats[1]?.wrong).toBe(1)

    await waitForValue(async () => {
      const row = (await sessionsForUser(userId)).find(entry => entry.id === sessionId)
      return row?.status === 'finished' ? row : null
    }, 'free-play session marked finished')

    /* ------------------------------------------------------------------ */
    /* 7. RESHUFFLE — same deck/setup, fresh game (new session id)         */
    /* ------------------------------------------------------------------ */
    await page.locator('[data-reshuffle]').click()
    await page.waitForSelector('.gg-fpb')
    await expect(page.locator('[data-question-counter]')).toContainText('QUESTION 1 OF')
    await expect(page.locator('.gg-fpcard__q').first()).toHaveAttribute('data-answer', 'unanswered')
    await page.waitForURL(url => {
      const id = new URL(url).searchParams.get('session')
      return Boolean(id) && id !== sessionId
    })
    expect(String(new URL(page.url()).searchParams.get('session'))).not.toBe(sessionId)

    // The fresh game is its own playing row in PocketBase.
    const reshuffled = await waitForValue(async () => {
      const rows = (await sessionsForUser(userId)).filter(entry => entry.id !== sessionId)
      return rows.find(row => row.status === 'playing' && row.game_type === 'free-play') ?? null
    }, 'reshuffled free-play session is playing')
    expect(String(reshuffled.id)).not.toBe(sessionId)

    // Leave the reshuffled game without saving.
    await page.click('[data-exit-game]')
    await page.click('[data-exit-discard]')
    await page.waitForURL(url => new URL(url).pathname === '/')
  })
})
