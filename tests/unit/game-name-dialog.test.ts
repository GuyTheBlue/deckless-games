// @vitest-environment nuxt
/**
 * Deal dialog — game name + info summary + CANCEL / CONTINUE
 * (kanban:t_59282425@deckless-games).
 *
 * Covers the dialog on its own (info, name, cancel/continue) and inside the
 * setup flow: DEAL THE CARDS opens the dialog instead of dealing straight
 * away, CANCEL returns to the deck card, CONTINUE deals with the typed name.
 */
import { describe, expect, it } from 'vitest'
import { nextTick } from 'vue'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import CardReadingGameNameDialog from '../../app/components/card-reading/GameNameDialog.vue'
import CardReadingSetup from '../../app/components/card-reading/Setup.vue'
import type { CardReadingSetupPayload } from '../../app/components/card-reading/Setup.vue'
import { defaultCardReadingDecks, defaultCardReadingSettings } from '../../layers/trivia/app/utils/card-reading-settings'

/** The newest element in document.body matching `selector` (UModal teleports there). */
function dialogEl<T extends HTMLElement>(selector: string): T {
  const all = Array.from(document.querySelectorAll(selector))
  const el = all[all.length - 1] as T | undefined
  if (!el) throw new Error(`no dialog element matching "${selector}"`)
  return el
}

async function typeName(value: string) {
  const input = dialogEl<HTMLInputElement>('[data-deal-name]')
  input.value = value
  input.dispatchEvent(new Event('input'))
  await nextTick()
}

describe('card-reading/GameNameDialog.vue', () => {
  it('shows the game info summary and the rules, and takes a name', async () => {
    const wrapper = await mountSuspended(CardReadingGameNameDialog, {
      props: {
        open: true,
        deckName: 'Friends Trivia 6',
        cards: 6,
        questionsPerCard: 6,
        questionsInPack: 720,
        difficulty: 'hard',
        players: [{ name: 'Alice' }, { name: 'Bob' }],
        gameType: 'one-for-one'
      }
    })
    await nextTick()

    expect(dialogEl('[data-deal-dialog]').textContent).toContain('DEAL THE CARDS')
    const info = dialogEl<HTMLElement>('[data-deal-info]')
    expect(info.textContent).toContain('Friends Trivia 6')
    expect(dialogEl('[data-info="cards"]').textContent?.trim()).toBe('6')
    expect(dialogEl('[data-info="questions-per-card"]').textContent?.trim()).toBe('6')
    expect(dialogEl('[data-info="questions-in-pack"]').textContent?.trim()).toBe('720')
    expect(dialogEl('[data-info="difficulty"]').textContent?.trim()).toBe('HARD')
    expect(dialogEl('[data-info="players"]').textContent?.trim()).toBe('ALICE · BOB')
    expect(dialogEl('[data-info="rules"]').textContent).toContain('ONE CARD PER TURN')

    // The input is present and optional.
    expect(dialogEl('[data-deal-name]')).toBeTruthy()

    await typeName('  Sunday   Night ')
    dialogEl<HTMLButtonElement>('[data-deal-continue]').click()
    await nextTick()

    expect(wrapper.emitted('continue')).toEqual([['Sunday Night']])
    expect(wrapper.emitted('cancel')).toBeUndefined()
  })

  it('CONTINUE with a blank name emits an empty name (deck name is the default)', async () => {
    const wrapper = await mountSuspended(CardReadingGameNameDialog, {
      props: { open: true, deckName: 'Friends Trivia 6', cards: 6, questionsPerCard: 6, questionsInPack: 36 }
    })
    await nextTick()

    dialogEl<HTMLButtonElement>('[data-deal-continue]').click()
    await nextTick()

    expect(wrapper.emitted('continue')).toEqual([['']])
  })

  it('CANCEL emits cancel and never continue', async () => {
    const wrapper = await mountSuspended(CardReadingGameNameDialog, {
      props: { open: true, deckName: 'Friends Trivia 6', cards: 6, questionsPerCard: 6, questionsInPack: 36 }
    })
    await nextTick()

    await typeName('Never Dealt')
    dialogEl<HTMLButtonElement>('[data-deal-cancel]').click()
    await nextTick()

    expect(wrapper.emitted('cancel')).toHaveLength(1)
    expect(wrapper.emitted('continue')).toBeUndefined()
  })

  it('prints the Free Play rules for a Free Play deal', async () => {
    await mountSuspended(CardReadingGameNameDialog, {
      props: {
        open: true,
        deckName: 'Free Play Run',
        cards: 2,
        questionsPerCard: 3,
        questionsInPack: 100,
        players: [{ name: 'Solo' }],
        gameType: 'free-play'
      }
    })
    await nextTick()

    expect(dialogEl('[data-info="rules"]').textContent).toContain('ONE CARD SITS IN THE MIDDLE')
    expect(dialogEl('[data-info="players"]').textContent?.trim()).toBe('SOLO')
  })
})

describe('card-reading/Setup.vue — deal dialog flow', () => {
  const counts = { all: 727, easy: 182, medium: 240, hard: 305 }

  async function openFriends6() {
    const wrapper = await mountSuspended(CardReadingSetup, {
      props: { counts, settings: defaultCardReadingSettings(), decks: defaultCardReadingDecks() }
    })
    await wrapper.find('[aria-label="Open Friends Trivia 6"]').trigger('click')
    await wrapper.setProps({ activeDeckId: 'friends-6' })
    await nextTick()
    return wrapper
  }

  it('DEAL THE CARDS opens the dialog with the deal summary and deals nothing yet', async () => {
    const wrapper = await openFriends6()

    await wrapper.find('[aria-label="Deal the cards"]').trigger('click')
    await nextTick()

    expect(dialogEl('[data-deal-dialog]').textContent).toContain('DEAL THE CARDS')
    expect(dialogEl('[data-info="cards"]').textContent?.trim()).toBe('6')
    expect(dialogEl('[data-info="questions-per-card"]').textContent?.trim()).toBe('6')
    expect(dialogEl('[data-info="questions-in-pack"]').textContent?.trim()).toBe('727')
    expect(dialogEl('[data-info="difficulty"]').textContent?.trim()).toBe('ALL')
    expect(dialogEl('[data-info="players"]').textContent?.trim()).toBe('YOU')
    expect(dialogEl('[data-info="rules"]').textContent).toContain('ONE CARD PER TURN')
    expect(wrapper.emitted('start')).toBeUndefined()
  })

  it('CANCEL closes the dialog and stays on the deck card without emitting start', async () => {
    const wrapper = await openFriends6()

    await wrapper.find('[aria-label="Deal the cards"]').trigger('click')
    await nextTick()
    dialogEl<HTMLButtonElement>('[data-deal-cancel]').click()
    await nextTick()

    expect(wrapper.emitted('start')).toBeUndefined()
    expect(wrapper.find('[data-deck-card="friends-6"]').exists()).toBe(true)
    expect(wrapper.find('.gg-deck').exists()).toBe(true)
  })

  it('CONTINUE deals the cards with the typed game name', async () => {
    const wrapper = await openFriends6()

    await wrapper.find('[aria-label="Deal the cards"]').trigger('click')
    await nextTick()
    await typeName('Sunday Night')
    dialogEl<HTMLButtonElement>('[data-deal-continue]').click()
    await nextTick()

    const payload = wrapper.emitted('start')?.[0]?.[0] as CardReadingSetupPayload
    expect(payload).toBeTruthy()
    expect(payload.name).toBe('Sunday Night')
    expect(payload.turns).toBe(6)
    expect(payload.questionsPerCard).toBe(6)
    expect(payload.players).toEqual([{ name: 'You' }])
  })

  it('CONTINUE with a blank name deals without a custom name', async () => {
    const wrapper = await openFriends6()

    await wrapper.find('[aria-label="Deal the cards"]').trigger('click')
    await nextTick()
    dialogEl<HTMLButtonElement>('[data-deal-continue]').click()
    await nextTick()

    const payload = wrapper.emitted('start')?.[0]?.[0] as CardReadingSetupPayload
    expect(payload).toBeTruthy()
    expect(payload.name).toBeUndefined()
    expect(payload.turns).toBe(6)
  })
})
