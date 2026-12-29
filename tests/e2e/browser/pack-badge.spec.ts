import { test, expect } from '@playwright/test'
import {
  cleanupE2ESuite,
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
 * Browser E2E — pack badge on question cards (kanban:t_4cf14300@deckless-games).
 *
 * Every question carries its series tag (`friends` / `bbt`) and the card shows
 * it as a `[data-pack-badge]` chip — FRIENDS or THE BIG BANG THEORY — so a
 * mixed deck tells the table which series a question came from:
 *
 *  1. Mixed Trivia 6 (no slot tag filter) deals from BOTH series and every
 *     question on every card carries the badge of the question in play,
 *  2. single-series system decks (Friends Trivia 6 / The Big Bang Theory
 *     Trivia 6) badge the one series they deal,
 *  3. a Free Play deck badges the question in play on the free-play card,
 *  4. the multiple-choice prompt (QuestionPrompt) badges the series of the
 *     prompt it is showing.
 *
 * The expected label is always derived from the dealt question's bank id in
 * the PocketBase session snapshot (`friends-…` / `bbt-…`) — never from the UI
 * under test — and for the multiple-choice prompt from the question's own
 * PocketBase row.
 */
const SUITE = 'packbadge'

const PACK_LABELS = { friends: 'FRIENDS', bbt: 'THE BIG BANG THEORY' } as const

function expectedPackLabel(questionId: string): string {
  if (questionId.startsWith('friends-')) return PACK_LABELS.friends
  if (questionId.startsWith('bbt-')) return PACK_LABELS.bbt
  return ''
}

interface SessionRecord extends Record<string, unknown> {
  deck_name?: string
  created?: string
  state?: { cards?: Array<{ questions?: Array<{ id?: string }> }> }
}

async function latestSession(userId: string, deckName: string): Promise<SessionRecord | null> {
  const rows = await pbAdminList<SessionRecord>('game_sessions', `owner = "${userId}" && deck_name = "${deckName}"`)
  return rows.sort((a, b) => String(b.created ?? '').localeCompare(String(a.created ?? '')))[0] ?? null
}

/** Dealt question ids per card, in card order, off the PB session snapshot. */
function dealtCards(session: SessionRecord): string[][] {
  return (session.state?.cards ?? []).map(card => (card.questions ?? []).map(question => String(question.id ?? '')))
}

async function openSetup(page: Page): Promise<void> {
  await page.goto('/game/clever-decks')
  await waitForHydration(page)
  await page.waitForSelector('[data-deck="mixed-6"]')
}

/** Every question prompt (trimmed) → the set of pack badges its PocketBase row allows. */
async function questionPackIndex(): Promise<Map<string, Set<string>>> {
  const index = new Map<string, Set<string>>()
  for (let page = 1; ; page++) {
    const query = new URLSearchParams({ page: String(page), perPage: '500', fields: 'external_id,question' })
    const { status, data } = await pbAdmin<{
      items?: Array<{ external_id?: string, question?: string }>
      totalPages?: number
    }>(`/api/collections/questions/records?${query}`)
    expect(status, 'question bank page from PocketBase').toBe(200)
    for (const item of data.items ?? []) {
      const text = String(item.question ?? '').trim()
      const label = expectedPackLabel(String(item.external_id ?? ''))
      if (!text || !label) continue
      const labels = index.get(text) ?? new Set<string>()
      labels.add(label)
      index.set(text, labels)
    }
    if (page >= Number(data.totalPages ?? 1)) break
  }
  return index
}

test.describe('browser e2e — pack badge on question cards', () => {
  test.afterAll(async () => {
    await cleanupE2ESuite(SUITE)
  })

  test('mixed deck: every question badges the series it was dealt from (FRIENDS / THE BIG BANG THEORY)', async ({ page }) => {
    test.setTimeout(240_000)
    const user = makeIdentity(SUITE)
    await registerViaUi(page, user)
    const pbUser = await findPbUserByEmail(user.email)
    expect(pbUser?.id).toBeTruthy()
    const userId = String(pbUser?.id)

    await openSetup(page)
    await page.click('[data-deck="mixed-6"] button.gg-pick__open')
    await page.waitForSelector('[data-deck-card="mixed-6"]')
    await page.click('[aria-label="Deal the cards"]')
    await page.click('[data-deal-continue]')
    await page.waitForSelector('.gg-rcard')

    // The mixed deck's deal: 6 cards × 6 questions, drawn from the whole bank.
    const session = await waitForValue(() => latestSession(userId, 'Mixed Trivia 6'), 'mixed deck game_sessions row')
    const cards = dealtCards(session)
    expect(cards).toHaveLength(6)
    const allIds = cards.flat()
    expect(allIds).toHaveLength(36)

    // The deal really mixes the two series — the badge has both labels to show.
    const dealtLabels = new Set(allIds.map(expectedPackLabel))
    expect(dealtLabels).toEqual(new Set([PACK_LABELS.friends, PACK_LABELS.bbt]))

    // No question picked yet → no series to badge.
    await expect(page.locator('.gg-rcard [data-pack-badge]')).toHaveCount(0)

    // Card after card, question after question: the badge names the series of
    // the question that was picked off this card.
    for (let cardIndex = 0; cardIndex < cards.length; cardIndex++) {
      const ids = cards[cardIndex] ?? []
      for (let qIndex = 0; qIndex < ids.length; qIndex++) {
        await page.locator(`[aria-label="Pick question ${qIndex + 1} on this card"]`).click()
        const badge = page.locator('.gg-rcard__meta [data-pack-badge]')
        await expect(badge).toHaveCount(1)
        await expect(badge).toBeVisible()
        await expect(badge).toHaveText(expectedPackLabel(ids[qIndex] ?? ''))
      }
      if (cardIndex < cards.length - 1) {
        await page.locator('[aria-label="Next turn"]').click()
      }
    }

    await page.click('[data-exit-game]')
    await page.click('[data-exit-discard]')
    await page.waitForURL(url => new URL(url).pathname === '/')
  })

  test('single-series decks badge FRIENDS on Friends Trivia 6 and THE BIG BANG THEORY on BBT Trivia 6', async ({ page }) => {
    test.setTimeout(240_000)
    const user = makeIdentity(SUITE)
    await registerViaUi(page, user)
    const pbUser = await findPbUserByEmail(user.email)
    expect(pbUser?.id).toBeTruthy()
    const userId = String(pbUser?.id)

    /* ---- Friends Trivia 6 → every question is a Friends question -------- */
    await openSetup(page)
    await page.click('[data-deck="friends-6"] button.gg-pick__open')
    await page.waitForSelector('[data-deck-card="friends-6"]')
    await page.click('[aria-label="Deal the cards"]')
    await page.click('[data-deal-continue]')
    await page.waitForSelector('.gg-rcard')
    await page.locator('[aria-label="Pick question 1 on this card"]').click()
    await expect(page.locator('.gg-rcard__meta [data-pack-badge]')).toHaveText(PACK_LABELS.friends)
    const friendsSession = await waitForValue(() => latestSession(userId, 'Friends Trivia 6'), 'Friends Trivia 6 session')
    expect(dealtCards(friendsSession).flat().every(id => id.startsWith('friends-'))).toBe(true)

    await page.click('[data-exit-game]')
    await page.click('[data-exit-discard]')
    await page.waitForURL(url => new URL(url).pathname === '/')

    /* ---- The Big Bang Theory Trivia 6 → every question is a BBT question - */
    await openSetup(page)
    await page.click('[data-deck="bbt-6"] button.gg-pick__open')
    await page.waitForSelector('[data-deck-card="bbt-6"]')
    await page.click('[aria-label="Deal the cards"]')
    await page.click('[data-deal-continue]')
    await page.waitForSelector('.gg-rcard')
    await page.locator('[aria-label="Pick question 1 on this card"]').click()
    await expect(page.locator('.gg-rcard__meta [data-pack-badge]')).toHaveText(PACK_LABELS.bbt)
    const bbtSession = await waitForValue(() => latestSession(userId, 'The Big Bang Theory Trivia 6'), 'BBT Trivia 6 session')
    expect(dealtCards(bbtSession).flat().every(id => id.startsWith('bbt-'))).toBe(true)

    await page.click('[data-exit-game]')
    await page.click('[data-exit-discard]')
    await page.waitForURL(url => new URL(url).pathname === '/')
  })

  test('free play card badges the question in play', async ({ page }) => {
    test.setTimeout(240_000)
    const user = makeIdentity(SUITE)
    await registerViaUi(page, user)
    const pbUser = await findPbUserByEmail(user.email)
    expect(pbUser?.id).toBeTruthy()
    const userId = String(pbUser?.id)

    await openSetup(page)
    const deckName = `TEST-E2E-${Date.now().toString(36)} Badge Freeplay`
    await page.click('[aria-label="Make your own deck"]')
    await page.waitForSelector('#gg-name-input')
    await page.fill('#gg-name-input', deckName)
    await page.getByRole('button', { name: 'SAVE', exact: true }).click()
    await page.waitForSelector('[data-deck-card]')

    // Flip the custom deck (no slot tag filter → whole bank) to FREE PLAY.
    await page.click('[data-section="style"]')
    await page.waitForSelector('[data-game-type="free-play"]')
    await page.click('[data-game-type="free-play"]')
    await page.click('.gg-sdlg__save')
    await expect(page.locator('[data-section="style"]')).toContainText('FREE PLAY')

    await page.click('[aria-label="Deal the cards"]')
    await page.click('[data-deal-continue]')
    await page.waitForSelector('.gg-fpb')

    const session = await waitForValue(() => latestSession(userId, deckName), 'free-play game_sessions row')
    const ids = dealtCards(session)[0] ?? []
    expect(ids.length).toBeGreaterThan(0)

    // Walk every question on the first card — the badge follows the one in play.
    for (let qIndex = 0; qIndex < ids.length; qIndex++) {
      await page.locator('.gg-fpcard__q').nth(qIndex).click()
      await expect(page.locator('[data-question-counter]')).toContainText(`QUESTION ${qIndex + 1} OF ${ids.length}`)
      const badge = page.locator('.gg-fpcard__meta [data-pack-badge]')
      await expect(badge).toHaveCount(1)
      await expect(badge).toBeVisible()
      await expect(badge).toHaveText(expectedPackLabel(ids[qIndex] ?? ''))
    }

    await page.click('[data-exit-game]')
    await page.click('[data-exit-discard]')
    await page.waitForURL(url => new URL(url).pathname === '/')
  })

  test('multiple-choice prompt badges the series of the prompt it shows', async ({ page }) => {
    test.setTimeout(180_000)
    const index = await questionPackIndex()
    const user = makeIdentity(SUITE)
    await registerViaUi(page, user)

    await page.goto('/game/friends-trivia')
    await waitForHydration(page)
    await page.waitForSelector('.gg-answers__btn')

    for (let round = 1; round <= 3; round++) {
      const prompt = ((await page.locator('.gg-prompt__text').innerText()) || '').trim()
      const badge = page.locator('.gg-prompt__meta [data-pack-badge]')
      await expect(badge).toHaveCount(1)
      await expect(badge).toBeVisible()
      const badgeText = ((await badge.innerText()) || '').trim()
      expect(badgeText === PACK_LABELS.friends || badgeText === PACK_LABELS.bbt, `badge reads ${badgeText}`).toBe(true)

      // The same prompt in the PocketBase bank belongs to exactly that series.
      const expected = index.get(prompt)
      expect(expected, `question in PB bank for prompt: ${prompt.slice(0, 80)}`).toBeTruthy()
      expect(expected?.has(badgeText), `prompt "${prompt.slice(0, 80)}" banked as ${[...(expected ?? [])].join('/')} but badged ${badgeText}`).toBe(true)

      if (round < 3) {
        await page.locator('.gg-answers__btn').first().click()
        await page.getByRole('button', { name: 'NEXT CARD' }).click()
        await expect(page.locator('.gg-answers__btn').first()).toBeEnabled()
      }
    }
  })
})
