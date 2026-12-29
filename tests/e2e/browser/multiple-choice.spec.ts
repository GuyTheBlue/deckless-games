import { test, expect } from '@playwright/test'
import { cleanupE2ESuite, makeIdentity, registerViaUi, waitForHydration } from './helpers'

/**
 * Browser E2E — the multiple-choice game (kanban:t_542ff01a@deckless-games).
 *
 * Regression for the MC game fixes:
 *  1. MC questions show their four options as A) B) C) D) buttons
 *  2. the revealed answer prints letter + text ("B) Paul"), matching the
 *     highlighted correct option — never the bare answer text
 *  3. the MC game deals ONLY multiple-choice questions (no open question with
 *     a REVEAL ANSWER button leaks into a card)
 */
const SUITE = 'mc'

test.describe('browser e2e — multiple-choice game', () => {
  test.afterAll(async () => {
    await cleanupE2ESuite(SUITE)
  })

  test('shows A) B) C) D) options, prints the answer as letter + text, and deals only MC questions', async ({ page }) => {
    test.setTimeout(120_000)
    const user = makeIdentity(SUITE)
    await registerViaUi(page, user)

    await page.goto('/game/friends-trivia')
    await waitForHydration(page)
    await page.waitForSelector('.gg-answers__btn')

    for (let round = 1; round <= 3; round++) {
      const buttons = page.locator('.gg-answers__btn')
      await expect(buttons).toHaveCount(4)

      // (1) The four options are lettered A) B) C) D) in order.
      const labels = (await buttons.allTextContents()).map(text => text.trim())
      expect(labels.map(text => text.slice(0, 3))).toEqual(['A) ', 'B) ', 'C) ', 'D) '])
      expect(await buttons.evaluateAll(els => els.map(el => el.getAttribute('data-option-letter'))))
        .toEqual(['A', 'B', 'C', 'D'])

      // (3) The card is a multiple-choice question: no open-question reveal button.
      await expect(page.locator('.gg-prompt__chip--type')).toHaveText('multiple-choice')
      await expect(page.getByRole('button', { name: 'REVEAL ANSWER' })).toHaveCount(0)

      // (2) Pick an option → the answer prints letter + text, equal to the
      // highlighted correct option's label.
      await buttons.first().click()
      const answer = page.locator('[data-mc-answer]')
      await expect(answer).toBeVisible()
      const answerText = ((await answer.textContent()) ?? '').trim()
      expect(answerText).toMatch(/^[A-D]\) .+/)

      const correctButton = page.locator('.gg-answers__btn--correct')
      await expect(correctButton).toHaveCount(1)
      const correctLabel = ((await correctButton.textContent()) ?? '').trim()
      expect(answerText).toBe(correctLabel)
      expect(labels).toContain(answerText)

      if (round < 3) {
        await page.getByRole('button', { name: 'NEXT CARD' }).click()
        await expect(page.locator('.gg-answers__btn').first()).toBeEnabled()
      }
    }
  })
})
