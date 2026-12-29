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
import CardReadingPage from '../../app/pages/game/clever-decks.vue'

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

/** Click DEAL THE CARDS and confirm the deal dialog's CONTINUE (or type a name first). */
async function dealCards(wrapper: Awaited<ReturnType<typeof mountPage>>, name = '') {
  await wrapper.find('[aria-label="Deal the cards"]').trigger('click')
  await nextTick()
  if (name) await typeInDialog('[data-deal-name]', name)
  dialogEl<HTMLButtonElement>('[data-deal-continue]').click()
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
    await dealCards(wrapper)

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

describe('card-reading page — game name', () => {
  it('shows the custom name typed in the deal dialog as the in-game title', async () => {
    const wrapper = await mountPage()
    await nextTick()

    await wrapper.find('[aria-label="Open Friends Trivia 6"]').trigger('click')
    await nextTick()
    await dealCards(wrapper, 'Friday Night Quiz')

    expect(wrapper.find('[data-game-name]').exists()).toBe(true)
    expect(wrapper.find('[data-game-name]').text()).toBe('Friday Night Quiz')
    // The game really dealt under that name.
    expect(wrapper.find('[data-exit-game]').exists()).toBe(true)

    // Leave the game so the next test starts from a clean setup screen.
    await wrapper.find('[data-exit-game]').trigger('click')
    await vi.waitFor(() => {
      expect(wrapper.find('[data-exit-game]').exists()).toBe(false)
    })
  })

  it('falls back to the deck name in-game when no custom name was given', async () => {
    const wrapper = await mountPage()
    await nextTick()

    await wrapper.find('[aria-label="Open Friends Trivia 6"]').trigger('click')
    await nextTick()
    await dealCards(wrapper)

    expect(wrapper.find('[data-game-name]').text()).toBe('Friends Trivia 6')
  })
})
