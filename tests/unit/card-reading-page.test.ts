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

/** Press a deck card's settings cog (which selects that deck for the table). */
async function selectDeck(wrapper: Awaited<ReturnType<typeof mountSuspended>>, deckId: string) {
  const card = wrapper.find(`[data-deck="${deckId}"]`)
  expect(card.exists()).toBe(true)
  const cog = card.findAll('button').find(b => (b.attributes('aria-label') ?? '').startsWith('Deck settings for'))
  expect(cog).toBeTruthy()
  await cog!.trigger('click')
  await nextTick()
}

describe('card-reading page — active deck', () => {
  it('drops the active deck when the player leaves the page', async () => {
    const wrapper = await mountSuspended(CardReadingPage)
    await nextTick()

    await selectDeck(wrapper, 'friends-6')
    expect(wrapper.find('[data-active-deck]').text()).toContain('ACTIVE: FRIENDS TRIVIA 6')

    // Leaving the page: client-side navigation unmounts it.
    wrapper.unmount()
    await nextTick()

    const returned = await mountSuspended(CardReadingPage)
    await nextTick()

    expect(returned.find('[data-active-deck]').text()).toContain('ACTIVE: CUSTOM SET-UP')
    expect(returned.find('.gg-cset__deck-card--active').exists()).toBe(false)
  })
})
