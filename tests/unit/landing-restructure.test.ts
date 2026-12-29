// @vitest-environment nuxt
/**
 * Landing page restructure (kanban:t_f6304e3f@deckless-games).
 *
 * Covers the category layout, the golden-deck quick access (max 2, inside the
 * Clever Decks category, signed-in only), the coming-soon categories with
 * their pixel icons, and the Buy Me a Coffee banner (shown once the page
 * scrolls).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { mountSuspended, mockNuxtImport } from '@nuxt/test-utils/runtime'
import LandingPage from '../../app/pages/index.vue'
import LandingCategories from '../../app/components/landing/Categories.vue'
import LandingCoffeeBanner from '../../app/components/landing/CoffeeBanner.vue'
import {
  BBT_LOGO,
  COFFEE_BANNER_COPY,
  COFFEE_URL,
  COMING_SOON_CATEGORIES,
  FRIENDS_LOGO,
  MAX_GOLDEN_DECKS,
  deckCardCountLabel,
  goldenDecksFor
} from '../../app/utils/landing'
import { isPageScrollable } from '../../app/utils/page-scroll'
import { availableGames } from '../../app/utils/games'
import { defaultCardReadingSettings, normaliseCardReadingSettings } from '../../layers/trivia/app/utils/card-reading-settings'
import type { CardReadingDeck } from '../../layers/trivia/app/utils/card-reading-settings'
import type { DecksState } from '../../app/composables/useDecks'
import type { GameSessionsState } from '../../app/composables/useGameSessions'
import type { AuthUser } from '../../app/utils/pb-auth'

const { fetchMock } = vi.hoisted(() => ({ fetchMock: vi.fn() }))
mockNuxtImport('$fetch', () => fetchMock)

const SIGNED_IN: AuthUser = {
  id: 'user0000000001',
  email: 'player@example.com',
  name: 'Player One',
  avatar: '',
  verified: false
}

function customDeck(id: string, name: string, turns: number, favourite = false): CardReadingDeck {
  return {
    id,
    name,
    description: '',
    mode: 'card-reading',
    isDefault: false,
    settings: normaliseCardReadingSettings({ ...defaultCardReadingSettings(), turns }),
    ...(favourite ? { favourite: true } : {}),
    createdAt: 1,
    updatedAt: 1
  }
}

const mounted: Array<{ unmount: () => void }> = []

function track<T extends { unmount: () => void }>(wrapper: T): T {
  mounted.push(wrapper)
  return wrapper
}

beforeEach(() => {
  fetchMock.mockReset()
  window.localStorage.clear()
  useState<AuthUser | null>('gg-auth-user').value = null
  useState<DecksState>('gg-decks-state').value = {
    systemDecks: [],
    customDecks: [],
    loaded: false,
    loading: false,
    source: null,
    warning: null,
    ownerId: null,
    aliases: {}
  }
  useState<GameSessionsState>('gg-game-sessions').value = {
    activeId: null,
    playing: [],
    results: [],
    loadedPlaying: false,
    loadedResults: false,
    loadingPlaying: false,
    loadingResults: false,
    warning: null
  }
})

afterEach(() => {
  while (mounted.length) mounted.pop()!.unmount()
})

describe('landing utils — golden decks + copy', () => {
  it('keeps at most two starred decks and hides them from a guest', () => {
    const decks = [
      customDeck('pb0000000000001', 'One', 3, true),
      customDeck('pb0000000000002', 'Two', 6, true),
      customDeck('pb0000000000003', 'Three', 9, true),
      customDeck('pb0000000000004', 'Plain', 4, false)
    ]

    expect(MAX_GOLDEN_DECKS).toBe(2)
    expect(goldenDecksFor(decks, true).map(deck => deck.name)).toEqual(['One', 'Two'])
    expect(goldenDecksFor(decks, false)).toEqual([])
  })

  it('formats the card count and carries the card-body copy verbatim', () => {
    expect(deckCardCountLabel(customDeck('pb0000000000001', 'One', 6))).toBe('6 CARDS')
    expect(deckCardCountLabel(customDeck('pb0000000000001', 'One', 1))).toBe('1 CARD')
    expect(FRIENDS_LOGO).toBe('F•R•I•E•N•D•S')
    expect(BBT_LOGO).toBe('The Big Bang Theory')
    expect(COFFEE_BANNER_COPY).toBe('Someone needs to stay awake to make all this. And free. Please buy me a coffee :)')
    expect(COFFEE_URL).toBe('https://buymeacoffee.com/guymeaker')
  })

  it('lists the four coming-soon categories with their icons', () => {
    expect(COMING_SOON_CATEGORIES.map(cat => cat.id)).toEqual([
      'decks-weve-seen',
      'odd-decks',
      'big-decks',
      'naughty-decks'
    ])
    expect(COMING_SOON_CATEGORIES.map(cat => cat.icon)).toEqual(['cards', 'odd', 'fancy', 'naughty'])
  })
})

describe('LandingCategories — layout', () => {
  it('renders Trivia → Clever Decks with the brain icon, Lonely Decks (1 device, Friends pack) and Popular Decks (2+ coming soon)', async () => {
    const wrapper = track(await mountSuspended(LandingCategories, {
      props: { games: availableGames({}) }
    }))

    expect(wrapper.find('[data-category="trivia"]').exists()).toBe(true)
    expect(wrapper.find('[data-category="clever-decks"]').exists()).toBe(true)
    expect(wrapper.find('[data-category="clever-decks"] [data-pixel-icon="brain"]').exists()).toBe(true)
    expect(wrapper.find('[data-category="clever-decks"]').text()).toContain('Trivia games, one device — all current games fit here.')

    const lonely = wrapper.find('[data-deck="lonely"]')
    expect(lonely.exists()).toBe(true)
    expect(lonely.attributes('href')).toBe('/game/clever-decks')
    // "Lonely Decks" is the card's main title (h4), not a pill badge; the
    // badge carries the small "1 DEVICE" label instead.
    expect(lonely.find('h4').text()).toBe('LONELY DECKS')
    expect(lonely.find('[data-device-count]').text()).toBe('1 DEVICE')
    expect(lonely.find('[data-device-count]').attributes('aria-label')).toBe('1 device')
    expect(lonely.text()).not.toContain('Clever Decks')
    expect(lonely.find('[data-friends-logo]').text()).toBe('F•R•I•E•N•D•S')
    expect(lonely.find('[data-bbt-logo]').text()).toBe('The Big Bang Theory')

    const popular = wrapper.find('[data-deck="popular"]')
    expect(popular.exists()).toBe(true)
    expect(popular.find('.gg-deckchoice__label').text()).toBe('2+ devices')
    expect(popular.text()).toContain('Invite other players to a game on their own device.')
    expect(popular.find('[data-coming-soon]').text()).toContain('COMING SOON')
  })

  it('renders the coming-soon categories with icons and labels', async () => {
    const wrapper = track(await mountSuspended(LandingCategories, {
      props: { games: availableGames({}) }
    }))

    for (const cat of COMING_SOON_CATEGORIES) {
      const row = wrapper.find(`[data-category="${cat.id}"]`)
      expect(row.exists()).toBe(true)
      expect(row.text()).toContain(cat.title)
      expect(row.find(`[data-pixel-icon="${cat.icon}"]`).exists()).toBe(true)
      expect(row.find('[data-coming-soon]').text()).toBe('COMING SOON')
    }
  })

  it('shows golden decks INSIDE the Clever Decks category box, with deck name + card count', async () => {
    const wrapper = track(await mountSuspended(LandingCategories, {
      props: {
        games: availableGames({}),
        goldenDecks: [
          customDeck('pb0000000000001', 'Friday Night', 6, true),
          customDeck('pb0000000000002', 'Sunday Roast', 12, true)
        ]
      }
    }))

    // Inside the category box — not a separate top section.
    expect(wrapper.find('[data-category="clever-decks"] [data-golden-decks]').exists()).toBe(true)

    const card = wrapper.find('[data-golden-deck="pb0000000000001"]')
    expect(card.exists()).toBe(true)
    expect(card.attributes('href')).toBe('/game/clever-decks?deck=pb0000000000001')
    expect(card.text()).toContain('Friday Night')
    expect(card.find('[data-golden-count]').text()).toBe('6 CARDS')
    expect(wrapper.find('[data-golden-deck="pb0000000000002"] [data-golden-count]').text()).toBe('12 CARDS')
  })

  it('hides the golden section when there are no starred decks', async () => {
    const wrapper = track(await mountSuspended(LandingCategories, {
      props: { games: availableGames({}) }
    }))

    expect(wrapper.find('[data-golden-decks]').exists()).toBe(false)
  })
})

describe('LandingPage — favourites + coffee banner', () => {
  it('shows no golden decks to a guest and makes no request', async () => {
    const wrapper = track(await mountSuspended(LandingPage))
    await flushPromises()

    expect(wrapper.find('[data-golden-decks]').exists()).toBe(false)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('shows the signed-in player’s starred decks (max 2) inside the Clever Decks category', async () => {
    useState<AuthUser | null>('gg-auth-user').value = SIGNED_IN
    fetchMock.mockImplementation((path: string) => {
      if (path === '/api/decks') {
        return Promise.resolve({
          decks: [
            customDeck('pb0000000000001', 'Friday Night', 6, true),
            customDeck('pb0000000000002', 'Sunday Roast', 4, true),
            customDeck('pb0000000000003', 'Third Star', 9, true),
            customDeck('pb0000000000004', 'Not Starred', 2, false)
          ],
          authenticated: true
        })
      }
      if (path === '/api/sessions') return Promise.resolve({ sessions: [], status: 'playing' })
      if (path === '/api/results') return Promise.resolve({ results: [] })
      return Promise.reject(new Error(`unexpected request ${path}`))
    })

    const wrapper = track(await mountSuspended(LandingPage))
    await vi.waitFor(() => {
      expect(wrapper.find('[data-golden-decks]').exists()).toBe(true)
    })

    const box = wrapper.find('[data-category="clever-decks"] [data-golden-decks]')
    expect(box.exists()).toBe(true)
    const cards = wrapper.findAll('[data-golden-deck]')
    expect(cards).toHaveLength(2)
    expect(cards.map(card => card.text())).toEqual([
      expect.stringContaining('Friday Night'),
      expect.stringContaining('Sunday Roast')
    ])
    expect(wrapper.text()).not.toContain('Third Star')
    expect(wrapper.text()).not.toContain('Not Starred')
  })

  it('shows the Buy Me a Coffee banner only when the page has more rows than the viewport', async () => {
    const original = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'scrollHeight')

    Object.defineProperty(document.documentElement, 'scrollHeight', { value: 2000, configurable: true })
    try {
      const wrapper = track(await mountSuspended(LandingPage))
      await flushPromises()
      expect(wrapper.find('[data-coffee-banner]').exists()).toBe(true)
    }
    finally {
      delete (document.documentElement as unknown as Record<string, unknown>).scrollHeight
      if (original) Object.defineProperty(HTMLElement.prototype, 'scrollHeight', original)
    }

    Object.defineProperty(document.documentElement, 'scrollHeight', { value: 0, configurable: true })
    try {
      const wrapper = track(await mountSuspended(LandingPage))
      await flushPromises()
      expect(wrapper.find('[data-coffee-banner]').exists()).toBe(false)
    }
    finally {
      delete (document.documentElement as unknown as Record<string, unknown>).scrollHeight
    }
  })

  it('places the coffee banner right after the Clever Decks section, before the coming-soon categories', async () => {
    Object.defineProperty(document.documentElement, 'scrollHeight', { value: 2000, configurable: true })
    try {
      const wrapper = track(await mountSuspended(LandingPage))
      await flushPromises()

      const banner = wrapper.find('[data-coffee-banner]').element
      const clever = wrapper.find('[data-category="clever-decks"]').element
      const comingSoon = wrapper.find('.gg-cats__soon').element
      const coin = wrapper.find('[data-coffee-coin]').element

      expect(clever.compareDocumentPosition(banner) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
      expect(banner.compareDocumentPosition(comingSoon) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
      // Mid-page now — not parked after the coin block at the bottom.
      expect(banner.compareDocumentPosition(coin) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    }
    finally {
      delete (document.documentElement as unknown as Record<string, unknown>).scrollHeight
    }
  })
})

describe('LandingCoffeeBanner — copy + link', () => {
  it('renders the exact ask and links out to buymeacoffee.com/guymeaker', async () => {
    const wrapper = track(await mountSuspended(LandingCoffeeBanner))

    expect(wrapper.find('[data-coffee-banner-copy]').text()).toBe(COFFEE_BANNER_COPY)
    const link = wrapper.find('[data-coffee-banner-link]')
    expect(link.attributes('href')).toBe('https://buymeacoffee.com/guymeaker')
    expect(link.attributes('target')).toBe('_blank')
    expect(link.attributes('rel')).toContain('noopener')
    // Not a second INSERT COIN — that stays the one coin button on the page.
    expect(wrapper.text().toUpperCase()).not.toContain('INSERT COIN')
  })
})

describe('page scroll helper', () => {
  it('is true only when the document is taller than the viewport', () => {
    expect(isPageScrollable(1200, 800)).toBe(true)
    expect(isPageScrollable(800, 800)).toBe(false)
    expect(isPageScrollable(400, 800)).toBe(false)
    expect(isPageScrollable(Number.NaN, 800)).toBe(false)
  })
})
