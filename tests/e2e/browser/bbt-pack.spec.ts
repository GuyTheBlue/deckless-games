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
 * Browser E2E — The Big Bang Theory pack (kanban:t_b8901195@deckless-games).
 *
 *  - the landing page carries the "The Big Bang Theory" wordmark beside Friends
 *  - the three seeded BBT system decks are listed and the deck tag filter
 *    narrows to them on `bbt`
 *  - BBT Trivia 6 deals 36 questions, every one a real BBT bank question
 *  - a custom deck with a `bbt-s1` slot tag filter deals only season-1 BBT
 *    questions (tag filtering works for the BBT pack)
 */
const SUITE = 'bbt'

interface DeckRow {
  id: string
  name: string
  isDefault?: boolean
  settings?: { slotTags?: string[][], turns?: number, questionsPerCard?: number }
}

async function userDecks(page: Page): Promise<DeckRow[]> {
  const res = await page.request.get('/api/decks')
  expect(res.status()).toBe(200)
  const body = await res.json() as { decks: DeckRow[] }
  return body.decks
}

async function latestSession(userId: string, deckName: string): Promise<Record<string, unknown> | null> {
  const rows = await pbAdminList<Record<string, unknown>>('game_sessions', `owner = "${userId}" && deck_name = "${deckName}"`)
  return rows.sort((a, b) => String(b.created).localeCompare(String(a.created)))[0] ?? null
}

function dealtIds(session: Record<string, unknown>): string[] {
  const state = session.state as { cards?: Array<{ questions?: Array<{ id?: string }> }> }
  return (state.cards ?? []).flatMap(card => (card.questions ?? []).map(q => String(q.id ?? '')))
}

test.describe('browser e2e — The Big Bang Theory pack', () => {
  test.afterAll(async () => {
    await cleanupE2ESuite(SUITE)
  })

  test('landing wordmark, BBT system decks, deck tag filter and a BBT deal', async ({ page }) => {
    test.setTimeout(180_000)
    const user = makeIdentity(SUITE)
    await registerViaUi(page, user)
    const pbUser = await findPbUserByEmail(user.email)
    expect(pbUser).not.toBeNull()
    const userId = String(pbUser?.id)

    /* ---- landing page: the BBT wordmark alongside Friends --------------- */
    await page.goto('/')
    await waitForHydration(page)
    const lonely = page.locator('[data-deck="lonely"]')
    await expect(lonely.locator('[data-friends-logo]')).toHaveText('F•R•I•E•N•D•S')
    await expect(lonely.locator('[data-bbt-logo]')).toHaveText('The Big Bang Theory')

    /* ---- game page: seeded BBT system decks + tag filter ---------------- */
    await page.goto('/game/clever-decks')
    await waitForHydration(page)
    await page.waitForSelector('[data-deck="bbt-6"]')
    for (const [id, name] of [
      ['bbt-6', 'The Big Bang Theory Trivia 6'],
      ['bbt-10', 'The Big Bang Theory Trivia 10'],
      ['bbt-trivia-mc', 'The Big Bang Theory — Multiple Choice']
    ] as const) {
      await expect(page.locator(`[data-deck="${id}"]`)).toBeVisible()
      const decks = await userDecks(page)
      expect(decks.find(deck => deck.id === id && deck.name === name)).toBeTruthy()
    }

    // The deck picker tag filter carries `bbt`: picking it hides the Friends decks.
    await page.click('[data-deck-tag-filter="bbt"]')
    await expect(page.locator('[data-deck="bbt-6"]')).toBeVisible()
    await expect(page.locator('[data-deck="friends-6"]')).toHaveCount(0)
    await page.click('[data-deck-tag-filter="all"]')
    await expect(page.locator('[data-deck="friends-6"]')).toBeVisible()

    /* ---- BBT Trivia 6 deals only BBT questions -------------------------- */
    await page.click('[data-deck="bbt-6"] button.gg-pick__open')
    await page.waitForSelector('[data-deck-card="bbt-6"]')
    await expect(page.locator('[data-deck-summary]')).toContainText('6 CARDS')
    await expect(page.locator('[data-deck-summary]')).toContainText('36 QUESTIONS')

    await page.click('[aria-label="Deal the cards"]')
    await page.click('[data-deal-continue]')
    await page.waitForSelector('.gg-rcard')
    await expect(page.locator('.gg-cr__sub').first()).toContainText('CARD 1 OF 6')

    const session = await waitForValue(
      () => latestSession(userId, 'The Big Bang Theory Trivia 6'),
      'game_sessions row for the BBT deal'
    )
    const ids = dealtIds(session)
    expect(ids).toHaveLength(36)
    expect(ids.every(id => id.startsWith('bbt-'))).toBe(true)
  })

  test('BBT slot tag filter: custom deck with bbt-s1 deals only season-1 BBT questions', async ({ page }) => {
    test.setTimeout(180_000)
    const user = makeIdentity(SUITE)
    await registerViaUi(page, user)
    const pbUser = await findPbUserByEmail(user.email)
    expect(pbUser).not.toBeNull()
    const userId = String(pbUser?.id)

    await page.goto('/game/clever-decks')
    await waitForHydration(page)
    await page.waitForSelector('[data-deck="bbt-6"]')

    const deckName = `TEST-E2E-${Date.now().toString(36)} BBT Season 1`
    await page.click('[aria-label="Make your own deck"]')
    await page.waitForSelector('#gg-name-input')
    await page.fill('#gg-name-input', deckName)
    await page.getByRole('button', { name: 'SAVE', exact: true }).click()
    await page.waitForSelector('[data-deck-card]')

    // QUESTIONS dialog: 1 question per card, 1 turn, slot 1 tag filter = bbt-s1.
    await page.click('[data-section="questions"]')
    await page.waitForSelector('[data-slot="1"]')
    await page.fill('#gg-qdlg-per-card', '1')
    await page.fill('#gg-qdlg-turns', '1')
    await page.waitForTimeout(500)
    await page.click('[aria-label="Slot 1 tag filter"]')
    await page.waitForSelector('[data-tag-section-toggle="season"]')
    await page.click('[data-tag-section-toggle="season"]')
    await page.waitForSelector('[aria-label="Slot 1 tag bbt-s1"]')
    await page.click('[aria-label="Slot 1 tag bbt-s1"]')
    await expect(page.locator('[data-selected-tag="bbt-s1"]')).toBeVisible()
    await page.getByRole('button', { name: 'SAVE', exact: true }).click()

    // The slot tag filter is persisted on the PB deck.
    const filtered = await waitForValue(async () => {
      const deck = (await userDecks(page)).find(entry => entry.name === deckName)
      return deck?.settings?.slotTags?.[0]?.includes('bbt-s1') ? deck : null
    }, 'bbt-s1 slot tag persisted to /api/decks')
    expect(filtered.settings?.questionsPerCard).toBe(1)

    // Deal 1 card → the dealt question is a season-1 BBT question.
    await page.click('[aria-label="Deal the cards"]')
    await page.click('[data-deal-continue]')
    await page.waitForSelector('.gg-rcard')

    const session = await waitForValue(
      () => latestSession(userId, deckName),
      'game_sessions row for the BBT season-1 deck'
    )
    const ids = dealtIds(session)
    expect(ids).toHaveLength(1)
    expect(ids[0]?.startsWith('bbt-')).toBe(true)
    const rows = await pbAdminList<{ external_id: string, season_number: number }>(
      'questions',
      `external_id = "${ids[0]}"`
    )
    expect(rows).toHaveLength(1)
    expect(rows[0]?.season_number).toBe(1)
  })
})
