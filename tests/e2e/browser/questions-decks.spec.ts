import { test, expect } from '@playwright/test'
import {
  cleanupE2ESuite,
  expectEventually,
  findPbUserByEmail,
  makeIdentity,
  pbAdmin,
  pbAdminList,
  registerViaUi,
  waitForHydration,
  waitForValue
} from './helpers'
import type { Page } from '@playwright/test'

/**
 * Browser E2E — questions + decks on the real PocketBase bank
 * (kanban:t_44072903@deckless-games).
 *
 *  - system decks from PB render with real question totals (1180 Friends bank)
 *  - a system deck is read-only and DEAL THE CARDS writes a game_sessions row
 *    whose snapshot ids are real PB question external_ids
 *  - a custom deck is created, renamed, tag-filtered and deleted through the
 *    UI, each step verified against PocketBase
 */
const SUITE = 'decks'

const SYSTEM_DECKS = ['friends-6', 'friends-10', 'mixed-6', 'friends-trivia-mc', 'bbt-6', 'bbt-10', 'bbt-trivia-mc']
const TOTAL_QUESTIONS = 2575

async function openCardReading(page: Page): Promise<void> {
  await page.goto('/game/clever-decks')
  await waitForHydration(page)
  await page.waitForSelector('[data-deck="friends-6"]')
}

async function userDecks(page: Page): Promise<Array<{ id: string, name: string, isDefault?: boolean, settings?: { slotTags?: string[][], turns?: number, questionsPerCard?: number } }>> {
  const res = await page.request.get('/api/decks')
  expect(res.status()).toBe(200)
  const body = await res.json() as { decks: Array<{ id: string, name: string, isDefault?: boolean, settings?: { slotTags?: string[][], turns?: number, questionsPerCard?: number } }> }
  return body.decks
}

test.describe('browser e2e — questions + decks', () => {
  test.afterAll(async () => {
    await cleanupE2ESuite(SUITE)
  })

  test('questions load from PocketBase and the system decks show real totals', async ({ page }) => {
    const user = makeIdentity(SUITE)
    await registerViaUi(page, user)

    // The real PocketBase bank: 1180 Friends + 1395 Big Bang Theory questions.
    const questions = await pbAdmin<{ totalItems: number }>('/api/collections/questions/records?perPage=1&fields=id')
    expect(questions.status).toBe(200)
    expect(questions.data.totalItems).toBe(TOTAL_QUESTIONS)
    const packs = await pbAdminList('packs', 'slug = "friends"')
    expect(packs).toHaveLength(1)
    const bbtPacks = await pbAdminList('packs', 'slug = "bbt"')
    expect(bbtPacks).toHaveLength(1)

    await openCardReading(page)

    // No offline fallback warning — the bank came from PocketBase.
    await expect(page.locator('.gg-cr__sub', { hasText: 'OFFLINE QUESTION BANK' })).toHaveCount(0)

    // System decks seeded by the migrations (not just the code defaults):
    // the API and the UI agree on the same seven templates.
    const apiDecks = (await userDecks(page)).filter(deck => SYSTEM_DECKS.includes(deck.id))
    expect(apiDecks.map(deck => deck.id).sort()).toEqual([...SYSTEM_DECKS].sort())
    for (const id of SYSTEM_DECKS) {
      await expect(page.locator(`[data-deck="${id}"]`)).toBeVisible()
    }
    await expect(page.locator('[data-deck-group="system"]')).toBeVisible()
    await expect(page.locator('[data-deck-group="custom"]')).toHaveCount(0)

    // Open Friends Trivia 6 — the forecast is computed off the PB question bank.
    await page.click('[data-deck="friends-6"] button.gg-pick__open')
    await page.waitForSelector('[data-deck-card="friends-6"]')
    await expect(page.locator('[data-deck-summary]')).toContainText('6 CARDS')
    await expect(page.locator('[data-deck-summary]')).toContainText('36 QUESTIONS')
  })

  test('a system deck is read-only and dealing writes a PB session snapshot with real question ids', async ({ page }) => {
    const user = makeIdentity(SUITE)
    await registerViaUi(page, user)
    const pbUser = await findPbUserByEmail(user.email)
    expect(pbUser?.id).toBeTruthy()
    const userId = String(pbUser?.id)

    await openCardReading(page)
    await page.click('[data-deck="friends-6"] button.gg-pick__open')
    await page.waitForSelector('[data-deck-card="friends-6"]')

    // Hard defaults cannot be edited — copy & edit is offered instead.
    await expect(page.locator('[data-locked]')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Copy deck and edit' })).toBeVisible()

    // Deal the cards: the game starts with 6 turns dealt from the PB bank.
    await page.click('[aria-label="Deal the cards"]')
    await page.click('[data-deal-continue]')
    await page.waitForSelector('.gg-rcard')
    await expect(page.locator('.gg-cr__sub').first()).toContainText('CARD 1 OF 6')
    await expect(page.locator('[data-card-count]')).toContainText('6 CARDS IN THE DECK')
    await expect(page.locator('.gg-rcard__q')).toHaveCount(6)

    // The deal is persisted to PocketBase as a playing game_sessions row.
    const session = await waitForValue(async () => {
      const rows = await pbAdminList<Record<string, unknown>>('game_sessions', `owner = "${userId}"`)
      return rows.find(row => row.deck_name === 'Friends Trivia 6') ?? null
    }, 'game_sessions row for the deal')
    expect(session.status).toBe('playing')
    expect(session.turns_planned).toBe(6)

    const state = session.state as { cards?: Array<{ questions?: Array<{ id?: string }> }> }
    const dealtIds = (state.cards ?? []).flatMap(card => (card.questions ?? []).map(q => String(q.id ?? '')))
    expect(state.cards).toHaveLength(6)
    expect(dealtIds).toHaveLength(36)
    expect(dealtIds.every(id => id.startsWith('friends-'))).toBe(true)

    // Every dealt id is a real PocketBase question (external_id is the bank id).
    const bankRows = await pbAdminList<{ external_id: string }>('questions', dealtIds.map(id => `external_id = "${id}"`).join(' || '))
    expect(new Set(bankRows.map(row => row.external_id)).size).toBe(new Set(dealtIds).size)

    // EXIT asks SAVE GAME? → DON'T SAVE abandons the game (leaves CONTINUE).
    await page.click('[data-exit-game]')
    await page.click('[data-exit-discard]')
    await page.waitForURL(url => new URL(url).pathname === '/')
    await expectEventually(
      async () => {
        const rows = await pbAdminList<Record<string, unknown>>('game_sessions', `owner = "${userId}"`)
        return rows.find(row => row.id === session.id)?.status
      },
      'abandoned',
      'session status abandoned after EXIT'
    )
  })

  test('custom deck: create → rename → tag-filter a slot → delete, all persisted to PocketBase', async ({ page }) => {
    const user = makeIdentity(SUITE)
    await registerViaUi(page, user)
    await openCardReading(page)

    const deckName = `TEST-E2E-${Date.now().toString(36)} Deck`
    const renamed = `${deckName} v2`

    // CREATE — MAKE YOUR OWN opens the name dialog, SAVE posts to /api/decks.
    await page.click('[aria-label="Make your own deck"]')
    await page.waitForSelector('#gg-name-input')
    await page.fill('#gg-name-input', deckName)
    await page.fill('#gg-name-desc-input', 'browser e2e custom deck')
    await page.getByRole('button', { name: 'SAVE', exact: true }).click()
    await page.waitForSelector('[data-deck-card]')
    await expect(page.locator('[data-deck-card]')).toContainText(deckName.toUpperCase())

    // It is a real custom deck on the account (PB record with a record id).
    const created = await waitForValue(async () => {
      const decks = await userDecks(page)
      return decks.find(deck => deck.name === deckName && !deck.isDefault) ?? null
    }, 'custom deck saved to /api/decks')
    expect(created.isDefault).toBeFalsy()
    expect(created.settings?.questionsPerCard).toBe(6)
    expect(created.settings?.turns).toBe(6)

    // RENAME — TITLE section dialog saves the new name back to PB.
    await page.click('[data-section="title"]')
    await page.waitForSelector('#gg-deck-title-input')
    await page.fill('#gg-deck-title-input', renamed)
    await page.getByRole('button', { name: 'SAVE', exact: true }).click()
    await expect(page.locator('[data-deck-card]')).toContainText(renamed.toUpperCase())
    await waitForValue(async () => {
      const decks = await userDecks(page)
      return decks.find(deck => deck.id === created.id && deck.name === renamed) ?? null
    }, 'renamed deck saved to /api/decks')

    // TAG FILTER — QUESTIONS dialog: slot 1 picker → SEASON → FRIENDS-S1 → SAVE.
    await page.click('[data-section="questions"]')
    await page.waitForSelector('[data-slot="1"]')
    await page.waitForTimeout(800)
    await page.click('[aria-label="Slot 1 tag filter"]')
    await page.waitForSelector('[data-tag-section-toggle="season"]')
    await page.click('[data-tag-section-toggle="season"]')
    await page.waitForSelector('[aria-label="Slot 1 tag friends-s1"]')
    await page.click('[aria-label="Slot 1 tag friends-s1"]')
    await expect(page.locator('[data-selected-tag="friends-s1"]')).toBeVisible()
    await page.getByRole('button', { name: 'SAVE', exact: true }).click()

    // The slot tag filter is persisted on the PB deck (real tag relation).
    const filtered = await waitForValue(async () => {
      const decks = await userDecks(page)
      const deck = decks.find(entry => entry.id === created.id)
      return deck?.settings?.slotTags?.[0]?.includes('friends-s1') ? deck : null
    }, 'slot tag filter persisted to /api/decks')
    expect(filtered.settings?.slotTags?.[0]).toContain('friends-s1')
    const slotRows = await pbAdminList<Record<string, unknown>>('deck_slots', `deck = "${created.id}" && position = 1`)
    expect(slotRows).toHaveLength(1)
    expect(Array.isArray(slotRows[0]?.tags)).toBe(true)
    expect((slotRows[0]?.tags as string[]).length).toBeGreaterThan(0)

    // DELETE — confirm dialog removes the deck (and its slots cascade).
    await page.click('[aria-label="Delete deck"]')
    await page.getByRole('button', { name: 'DELETE', exact: true }).click()
    await page.waitForSelector('[data-deck="friends-6"]')
    await waitForValue(async () => {
      const decks = await userDecks(page)
      return decks.some(deck => deck.id === created.id) ? null : true
    }, 'deck gone from /api/decks')
    const gone = await pbAdmin(`/api/collections/decks/records/${created.id}`)
    expect(gone.status).toBe(404)
    await expectEventually(
      async () => (await pbAdminList('deck_slots', `deck = "${created.id}"`)).length,
      0,
      'cascaded deck_slots gone'
    )
  })
})
