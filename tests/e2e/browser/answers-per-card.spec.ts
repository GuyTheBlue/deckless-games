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
import type { Page } from '@playwright/test'

/**
 * Browser E2E — the deck setting "answers per card" (kanban:t_7ab0a4ec@deckless-games).
 *
 * On a real PocketBase backend: a custom deck starts as ONE ANSWER PER CARD,
 * the GAME STYLE dialog's ANSWERS PER CARD toggle is switched to MULTIPLE and
 * SAVEd, the decks row is checked for answers_per_card = multiple, DEAL THE
 * CARDS freezes it into game_sessions.slot_config, and two questions on the
 * SAME card are marked (CORRECT then WRONG) — both dots keep their own verdict
 * and both marks persist in the session snapshot.
 */
const SUITE = 'answerspercard'

async function openCardReading(page: Page): Promise<void> {
  await page.goto('/game/clever-decks')
  await waitForHydration(page)
  await page.waitForSelector('[data-deck="friends-6"]')
}

test.describe('browser e2e — answers per card', () => {
  test.afterAll(async () => {
    await cleanupE2ESuite(SUITE)
  })

  test('a deck set to MULTIPLE ANSWERS PER CARD marks every question on a card', async ({ page }) => {
    test.setTimeout(180_000)
    const user = makeIdentity(SUITE)
    await registerViaUi(page, user)
    const pbUser = await findPbUserByEmail(user.email)
    expect(pbUser?.id).toBeTruthy()
    const userId = String(pbUser?.id)
    await openCardReading(page)

    /* ------------------------------------------------------------------ */
    /* 1. A fresh custom deck prints the default: one answer per card       */
    /* ------------------------------------------------------------------ */
    const deckName = `TEST-E2E-${Date.now().toString(36)} Multi`
    await page.click('[aria-label="Make your own deck"]')
    await page.waitForSelector('#gg-name-input')
    await page.fill('#gg-name-input', deckName)
    await page.fill('#gg-name-desc-input', 'answers per card e2e')
    await page.getByRole('button', { name: 'SAVE', exact: true }).click()
    await page.waitForSelector('[data-deck-card]')

    await expect(page.locator('[data-section="style"]')).toContainText('ONE ANSWER PER CARD')
    await expect(page.locator('[data-section="style"]')).toHaveAttribute('data-answers-per-card', 'single')

    /* ------------------------------------------------------------------ */
    /* 2. GAME STYLE → ANSWERS PER CARD → MULTIPLE → SAVE                   */
    /* ------------------------------------------------------------------ */
    await page.click('[data-section="style"]')
    await page.waitForSelector('[data-answers-per-card="multiple"]')
    await page.click('[data-answers-per-card="multiple"]')
    await page.click('.gg-sdlg__save')

    await expect(page.locator('[data-section="style"]')).toContainText('MULTIPLE ANSWERS PER CARD')
    await expect(page.locator('[data-section="style"]')).toHaveAttribute('data-answers-per-card', 'multiple')

    // The deck row in PocketBase carries answers_per_card = multiple.
    const savedDeck = await waitForValue(async () => {
      const rows = await pbAdminList<Record<string, unknown>>('decks', `name = "${deckName}"`)
      return rows.find(row => row.answers_per_card === 'multiple') ?? null
    }, 'answers_per_card=multiple persisted on the decks row')
    expect(savedDeck.answers_per_card).toBe('multiple')

    /* ------------------------------------------------------------------ */
    /* 3. DEAL THE CARDS freezes the setting into the session record        */
    /* ------------------------------------------------------------------ */
    await page.click('[aria-label="Deal the cards"]')
    await page.click('[data-deal-continue]')
    await page.waitForSelector('.gg-rcard')
    const session = await waitForValue(async () => {
      const rows = await pbAdminList<Record<string, unknown>>('game_sessions', `owner = "${userId}"`)
      return rows.find(row => row.deck_name === deckName) ?? null
    }, 'game_sessions row for the multiple-answers deal')
    const slotConfig = session.slot_config as { answersPerCard?: string }
    expect(slotConfig.answersPerCard).toBe('multiple')

    /* ------------------------------------------------------------------ */
    /* 4. Mark TWO questions on the same card — both verdicts stick         */
    /* ------------------------------------------------------------------ */
    await page.locator('[aria-label="Pick question 1 on this card"]').click()
    await page.getByRole('button', { name: 'REVEAL ANSWER' }).click()
    await page.locator('[data-mark="correct"]').click()

    await page.locator('[aria-label="Pick question 2 on this card"]').click()
    await page.getByRole('button', { name: 'REVEAL ANSWER' }).click()
    await page.locator('[data-mark="wrong"]').click()

    // Each question dot keeps its own mark (the card carries both verdicts).
    await expect(page.locator('[aria-label="Pick question 1 on this card"]')).toHaveClass(/gg-rcard__q--correct/)
    await expect(page.locator('[aria-label="Pick question 2 on this card"]')).toHaveClass(/gg-rcard__q--wrong/)

    // ... and both marks are in the persisted session snapshot.
    await waitForValue(async () => {
      const rows = await pbAdminList<Record<string, unknown>>('game_sessions', `owner = "${userId}"`)
      const row = rows.find(entry => entry.id === session.id)
      const state = row?.state as { cards?: Array<{ questions?: Array<{ answerState?: string }> }> } | undefined
      const questions = state?.cards?.[0]?.questions ?? []
      const hasCorrect = questions.some(question => question.answerState === 'correct')
      const hasWrong = questions.some(question => question.answerState === 'incorrect')
      return hasCorrect && hasWrong ? row : null
    }, 'both marks persisted on the same card')

    await page.click('[data-exit-game]')
    await page.click('[data-exit-discard]')
    await page.waitForURL(url => new URL(url).pathname === '/')
  })
})
