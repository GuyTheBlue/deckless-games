// @vitest-environment nuxt
/**
 * Card-reading COPY & EDIT — the copy is a NEW, INDEPENDENT deck built from
 * the SOURCE template's own settings and deck mode, never from the table's
 * live settings.
 *
 * The bug this pins: copying the multiple-choice template saved a card-reading
 * deck carrying whatever settings happened to be on the table (the player's
 * own custom deck) instead of the template's — so "copy & edit" looked like it
 * had converted the player's custom deck rather than making a new copy.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import CardReadingPage from '../../app/pages/game/clever-decks.vue'

/** Mount the page and wait for the question bank (PocketBase) to arrive. */
async function mountPage() {
  const wrapper = await mountSuspended(CardReadingPage)
  await vi.waitFor(() => {
    expect(wrapper.find('.gg-pick').exists()).toBe(true)
  }, { timeout: 15000 })
  return wrapper
}

interface StoredDeck {
  id: string
  name: string
  description: string
  mode: string
  settings: {
    questionsPerCard: number
    turns: number
    difficulty: string
    slotTags: string[][]
  }
}

/** The newest element in document.body matching `selector` (UModal teleports there). */
function dialogEl<T extends HTMLElement>(selector: string): T {
  const all = Array.from(document.querySelectorAll(selector))
  const el = all[all.length - 1] as T | undefined
  if (!el) throw new Error(`no dialog element matching "${selector}"`)
  return el
}

async function typeInDialog(selector: string, value: string) {
  const el = dialogEl<HTMLInputElement>(selector)
  el.value = value
  el.dispatchEvent(new Event('input'))
  await nextTick()
}

function storedDecks(): StoredDeck[] {
  return JSON.parse(window.localStorage.getItem('deckless-games:card-reading:decks') ?? '[]') as StoredDeck[]
}

async function makeOwnDeck(wrapper: Awaited<ReturnType<typeof mountSuspended>>, name: string) {
  await wrapper.find('[aria-label="Make your own deck"]').trigger('click')
  await nextTick()
  await typeInDialog('#gg-name-input', name)
  dialogEl<HTMLButtonElement>('.gg-name__save').click()
  await nextTick()
}

async function backToTemplates(wrapper: Awaited<ReturnType<typeof mountSuspended>>) {
  await wrapper.find('[data-trail="decks"] button').trigger('click')
  await nextTick()
}

async function openAndCopy(wrapper: Awaited<ReturnType<typeof mountSuspended>>, deckName: string, copyName: string) {
  await wrapper.find(`[aria-label="Open ${deckName}"]`).trigger('click')
  await nextTick()
  await wrapper.find('[aria-label="Copy deck and edit"]').trigger('click')
  await nextTick()
  await typeInDialog('#gg-name-input', copyName)
  dialogEl<HTMLButtonElement>('.gg-name__save').click()
  await nextTick()
  await nextTick()
}

describe('card-reading page — copy & edit makes an independent copy', () => {
  beforeEach(() => {
    window.localStorage.clear()
  })

  it('copying the multiple-choice template copies ITS settings + mode, not the table\'s', async () => {
    const wrapper = await mountPage()
    await nextTick()

    // The player already owns a deck (6 per card, 3 turns, hard).
    await makeOwnDeck(wrapper, 'My Friends')
    await wrapper.find('[data-section="questions"]').trigger('click')
    await nextTick()
    const turns = dialogEl<HTMLInputElement>('#gg-qdlg-turns')
    turns.value = '3'
    turns.dispatchEvent(new Event('input'))
    await nextTick()
    dialogEl<HTMLButtonElement>('.gg-qdlg__save').click()
    await nextTick()
    const ownedBefore = JSON.stringify(storedDecks().find(deck => deck.id === 'custom-my-friends'))

    await backToTemplates(wrapper)
    await openAndCopy(wrapper, 'Friends Trivia — Multiple Choice', 'MC Copy')

    const decks = storedDecks()
    const copy = decks.find(deck => deck.id === 'custom-mc-copy')!
    expect(copy).toBeTruthy()
    expect(copy.mode).toBe('multiple-choice')
    expect(copy.settings.questionsPerCard).toBe(1)
    expect(copy.settings.turns).toBe(10)
    expect(copy.settings.slotTags[0]).toEqual(['friends', 'multiple-choice'])

    // The player's own deck is untouched, byte for byte.
    expect(JSON.stringify(decks.find(deck => deck.id === 'custom-my-friends'))).toBe(ownedBefore)

    // The flow opens the copy, which is now fully editable.
    expect(wrapper.find('.gg-deck').attributes('data-deck-card')).toBe('custom-mc-copy')
    expect(wrapper.find('[aria-label="Delete deck"]').exists()).toBe(true)
  }, 30000)

  it('copying a card-reading template carries the template\'s settings, not the table\'s', async () => {
    const wrapper = await mountPage()
    await nextTick()

    await makeOwnDeck(wrapper, 'My Friends')
    await wrapper.find('[data-section="questions"]').trigger('click')
    await nextTick()
    const turns = dialogEl<HTMLInputElement>('#gg-qdlg-turns')
    turns.value = '3'
    turns.dispatchEvent(new Event('input'))
    await nextTick()
    dialogEl<HTMLButtonElement>('.gg-qdlg__save').click()
    await nextTick()
    const ownedBefore = JSON.stringify(storedDecks().find(deck => deck.id === 'custom-my-friends'))

    await backToTemplates(wrapper)
    await openAndCopy(wrapper, 'Friends Trivia 10', 'Ten Copy')

    const decks = storedDecks()
    const copy = decks.find(deck => deck.id === 'custom-ten-copy')!
    expect(copy.mode).toBe('card-reading')
    expect(copy.settings.questionsPerCard).toBe(10)
    expect(copy.settings.turns).toBe(10)
    expect(copy.settings.slotTags[0]).toEqual(['friends'])
    expect(JSON.stringify(decks.find(deck => deck.id === 'custom-my-friends'))).toBe(ownedBefore)
    expect(decks).toHaveLength(2)
  }, 30000)

  it('editing the copy afterwards leaves the original deck alone', async () => {
    const wrapper = await mountPage()
    await nextTick()

    await makeOwnDeck(wrapper, 'My Friends')
    const ownedBefore = JSON.stringify(storedDecks().find(deck => deck.id === 'custom-my-friends'))

    await backToTemplates(wrapper)
    await openAndCopy(wrapper, 'Friends Trivia 6', 'Six Copy')

    // Change the copy's turns on its own deck card.
    await wrapper.find('[data-section="questions"]').trigger('click')
    await nextTick()
    const turns = dialogEl<HTMLInputElement>('#gg-qdlg-turns')
    turns.value = '2'
    turns.dispatchEvent(new Event('input'))
    await nextTick()
    dialogEl<HTMLButtonElement>('.gg-qdlg__save').click()
    await nextTick()

    const decks = storedDecks()
    expect(decks.find(deck => deck.id === 'custom-six-copy')!.settings.turns).toBe(2)
    expect(JSON.stringify(decks.find(deck => deck.id === 'custom-my-friends'))).toBe(ownedBefore)
  }, 30000)
})
