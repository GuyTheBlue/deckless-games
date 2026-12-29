import { test, expect } from '@playwright/test'
import {
  cleanupE2ESuite,
  makeIdentity,
  pbAdminList,
  registerViaUi,
  waitForHydration,
  waitForValue
} from './helpers'

/**
 * Browser E2E — golden deck (favourite) quick access (kanban:t_a3990dec@deckless-games).
 *
 * A custom deck is starred from its deck card (MAKE GOLDEN → ★ GOLDEN DECK),
 * the star lands on the PocketBase `decks.favourite` field and the /api/decks
 * payload, the landing page lists it under GOLDEN DECKS with its card count,
 * the golden shortcut opens that deck's card directly (`?deck=<id>`), and
 * un-starring removes it from the landing page.
 */
const SUITE = 'golden'

interface DeckRow {
  id: string
  name: string
  favourite?: boolean
}

async function apiDeck(page: Parameters<typeof registerViaUi>[0], id: string): Promise<DeckRow | null> {
  const res = await page.request.get('/api/decks')
  expect(res.status()).toBe(200)
  const body = await res.json() as { decks: DeckRow[] }
  return body.decks.find(deck => deck.id === id) ?? null
}

test.describe('browser e2e — golden decks', () => {
  test.afterAll(async () => {
    await cleanupE2ESuite(SUITE)
  })

  test('star a custom deck → golden deck on the landing page → quick access opens it → unstar removes it', async ({ page }) => {
    test.setTimeout(180_000)
    const user = makeIdentity(SUITE)
    await registerViaUi(page, user)

    await page.goto('/game/clever-decks')
    await waitForHydration(page)
    await page.waitForSelector('[data-deck="friends-6"]')

    /* ---- create a custom deck ------------------------------------------- */
    const deckName = `TEST-E2E-${Date.now().toString(36)} Golden`
    await page.click('[aria-label="Make your own deck"]')
    await page.waitForSelector('#gg-name-input')
    await page.fill('#gg-name-input', deckName)
    await page.fill('#gg-name-desc-input', 'golden deck e2e')
    await page.getByRole('button', { name: 'SAVE', exact: true }).click()
    await page.waitForSelector('[data-deck-card]')

    const created = await waitForValue(async () => {
      const rows = await pbAdminList<DeckRow>('decks', `name = "${deckName}"`)
      return rows[0] ?? null
    }, 'custom deck row in PocketBase')
    expect(created.favourite).toBeFalsy()

    /* ---- star it: MAKE GOLDEN → ★ GOLDEN DECK ---------------------------- */
    const favButton = page.locator('[data-deck-favourite]')
    await expect(favButton).toContainText('MAKE GOLDEN')
    await expect(favButton).toHaveAttribute('aria-pressed', 'false')
    await favButton.click()
    await expect(favButton).toContainText('★ GOLDEN DECK')
    await expect(favButton).toHaveAttribute('aria-pressed', 'true')

    // Persisted on the PB decks row and in the /api/decks payload.
    await waitForValue(async () => {
      const rows = await pbAdminList<DeckRow>('decks', `name = "${deckName}"`)
      return rows[0]?.favourite === true ? rows[0] : null
    }, 'favourite persisted on the PB deck row')
    await waitForValue(async () => {
      const deck = await apiDeck(page, created.id)
      return deck?.favourite === true ? deck : null
    }, 'favourite in /api/decks')

    /* ---- landing GOLDEN DECKS shelf -------------------------------------- */
    await page.goto('/')
    await waitForHydration(page)
    const goldenSection = page.locator('[data-golden-decks]')
    await expect(goldenSection).toBeVisible()
    await expect(goldenSection.locator('.gg-clever__golden-title')).toHaveText('★ GOLDEN DECKS')

    const goldenLink = page.locator(`[data-golden-decks] [data-golden-deck="${created.id}"]`)
    await expect(goldenLink).toBeVisible()
    await expect(goldenLink.locator('.gg-golden__name')).toHaveText(deckName)
    await expect(goldenLink.locator('[data-golden-count]')).toHaveText('6 CARDS')
    await expect(goldenLink).toHaveAttribute('href', `/game/clever-decks?deck=${created.id}`)

    /* ---- quick access opens the deck card straight away ------------------ */
    await goldenLink.click()
    await page.waitForURL(url => new URL(url).pathname === '/game/clever-decks' && new URL(url).searchParams.get('deck') === created.id)
    await waitForHydration(page)
    await page.waitForSelector(`[data-deck-card="${created.id}"]`)
    await expect(page.locator(`[data-deck-card="${created.id}"]`)).toContainText(deckName.toUpperCase())

    /* ---- unstar: back to MAKE GOLDEN, gone from the landing page --------- */
    await page.click('[data-deck-favourite]')
    await expect(page.locator('[data-deck-favourite]')).toContainText('MAKE GOLDEN')
    await expect(page.locator('[data-deck-favourite]')).toHaveAttribute('aria-pressed', 'false')

    await waitForValue(async () => {
      const rows = await pbAdminList<DeckRow>('decks', `name = "${deckName}"`)
      return rows[0]?.favourite === false ? rows[0] : null
    }, 'favourite cleared on the PB deck row')
    await waitForValue(async () => {
      const deck = await apiDeck(page, created.id)
      return deck && deck.favourite !== true ? deck : null
    }, 'favourite cleared in /api/decks')

    await page.goto('/')
    await waitForHydration(page)
    await expect(page.locator('[data-golden-decks]')).toHaveCount(0)
  })
})
