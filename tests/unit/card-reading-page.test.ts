// @vitest-environment nuxt
/**
 * Card-reading PAGE lifecycle: the "active deck" is playing-time state, not a
 * saved preference. Client-side navigation keeps Nuxt's useState alive across
 * routes, so leaving the page has to drop the deck selection — coming back
 * must never show a stale deck pre-selected.
 */
import { describe, expect, it } from 'vitest'
import { nextTick } from 'vue'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import CardReadingPage from '../../app/pages/game/card-reading.vue'

describe('card-reading page — active deck', () => {
  it('drops the active deck when the player leaves the page', async () => {
    const wrapper = await mountSuspended(CardReadingPage)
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

    const returned = await mountSuspended(CardReadingPage)
    await nextTick()

    // Coming back starts at the templates again — no stale deck pre-selected.
    expect(returned.find('.gg-pick').exists()).toBe(true)
    expect(returned.find('.gg-deck').exists()).toBe(false)
    expect(returned.find('.gg-pick__card--active').exists()).toBe(false)
  })
})
