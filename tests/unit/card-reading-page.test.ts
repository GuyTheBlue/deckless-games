// @vitest-environment nuxt
/**
 * Card-reading PAGE lifecycle: the "active deck" is playing-time state, not a
 * saved preference. Client-side navigation keeps Nuxt's useState alive across
 * routes, so leaving the page has to drop the deck selection — coming back
 * must never show a stale deck pre-selected. And the EXIT button in the game
 * view cancels the game and goes back to the landing page, deck still saved.
 */
import { describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import CardReadingPage from '../../app/pages/game/card-reading.vue'

/** Mount the page and wait for the question bank (PocketBase) to arrive. */
async function mountPage() {
  const wrapper = await mountSuspended(CardReadingPage)
  await vi.waitFor(() => {
    expect(wrapper.find('.gg-pick').exists()).toBe(true)
  }, { timeout: 15000 })
  return wrapper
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

describe('card-reading page — active deck', () => {
  it('drops the active deck when the player leaves the page', async () => {
    const wrapper = await mountPage()
    await nextTick()

    // The page opens on the template picker — no deck is active yet.
    expect(wrapper.find('.gg-pick').exists()).toBe(true)
    expect(wrapper.find('.gg-deck').exists()).toBe(false)

    // Picking a template opens its deck card: that deck is now the active one.
    await wrapper.find('[aria-label="Open Friends Trivia 6"]').trigger('click')
    await nextTick()
    expect(wrapper.find('.gg-deck').attributes('data-deck-card')).toBe('friends-6')
    expect(wrapper.find('[data-section="title"]').text()).toContain('FRIENDS TRIVIA 6')

    // Leaving the page: client-side navigation unmounts it.
    wrapper.unmount()
    await nextTick()

    const returned = await mountPage()
    await nextTick()

    // Coming back starts at the templates again — no stale deck pre-selected.
    expect(returned.find('.gg-pick').exists()).toBe(true)
    expect(returned.find('.gg-deck').exists()).toBe(false)
    expect(returned.find('.gg-pick__card--active').exists()).toBe(false)
  })
})

describe('card-reading page — EXIT in the game view', () => {
  it('cancels the game, goes back to the flow and leaves the deck saved', async () => {
    const wrapper = await mountPage()
    await nextTick()

    // Save a deck of our own, open it, and deal the cards.
    await wrapper.find('[aria-label="Make your own deck"]').trigger('click')
    await nextTick()
    await typeInDialog('#gg-name-input', 'Sunday Night')
    dialogEl<HTMLButtonElement>('.gg-name__save').click()
    await nextTick()

    expect(wrapper.find('.gg-deck').exists()).toBe(true)
    await wrapper.find('[aria-label="Deal the cards"]').trigger('click')
    await nextTick()

    // In the game view: an EXIT control sits on the table.
    const exit = wrapper.find('[data-exit-game]')
    expect(exit.exists()).toBe(true)
    expect(exit.text()).toContain('EXIT')

    await exit.trigger('click')
    await nextTick()

    // Back at the deck flow — not still mid-game.
    expect(wrapper.find('.gg-pick').exists() || wrapper.find('.gg-deck').exists()).toBe(true)
    expect(wrapper.find('[data-exit-game]').exists()).toBe(false)

    // The deck is still saved: it is in the deck list, playable again.
    expect(wrapper.text()).toContain('SUNDAY NIGHT')
  })
})
