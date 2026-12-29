// @vitest-environment nuxt
/**
 * Golden (favourite) decks — the star flag that feeds the landing page's
 * quick-access cards (kanban:t_f6304e3f@deckless-games).
 *
 * Covers the mapping layer (PocketBase record ↔ app deck ↔ write payload),
 * the optimistic `setFavourite` write in useDecks, and the star toggle on
 * the deck card view.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h } from 'vue'
import { flushPromises } from '@vue/test-utils'
import { mountSuspended, mockNuxtImport } from '@nuxt/test-utils/runtime'
import {
  deckFromRecords,
  deckTagNameIndex,
  deckWritePayload,
  storedDeckFromDeck
} from '../../layers/trivia/app/utils/deck-records'
import type { PbDeckRecord } from '../../layers/trivia/app/utils/deck-records'
import {
  defaultCardReadingDecks,
  defaultCardReadingSettings,
  normaliseCardReadingSettings
} from '../../layers/trivia/app/utils/card-reading-settings'
import type { CardReadingDeck } from '../../layers/trivia/app/utils/card-reading-settings'
import { useDecks } from '../../app/composables/useDecks'
import type { DecksState } from '../../app/composables/useDecks'
import CardReadingDeckView from '../../app/components/card-reading/DeckView.vue'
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

const FRIENDS_DECK: PbDeckRecord = {
  id: 'pb0000000000001',
  owner: 'user0000000001',
  slug: '',
  name: 'Friday Night',
  description: '',
  mode: 'card-reading',
  game_type: 'one-for-one',
  questions_per_card: 2,
  turns: 6,
  difficulty: 'all',
  player_mode: 'solo',
  player_count: 1,
  player_order: 'default',
  players: [],
  is_system: false,
  created: '2026-12-28 15:00:00.000Z',
  updated: '2026-12-28 15:00:00.000Z'
}

function remoteDeck(id: string, favourite: boolean): CardReadingDeck {
  return {
    id,
    name: 'Friday Night',
    description: '',
    mode: 'card-reading',
    isDefault: false,
    settings: normaliseCardReadingSettings({ ...defaultCardReadingSettings(), turns: 6 }),
    ...(favourite ? { favourite: true } : {}),
    createdAt: 1,
    updatedAt: 1
  }
}

let remote: CardReadingDeck[] = []
let requests: Array<{ path: string, method: string, body?: Record<string, unknown> }> = []

function fakeDeckApi(path: string, options: { method?: string, body?: Record<string, unknown> } = {}) {
  const method = String(options.method ?? 'GET').toUpperCase()
  requests.push({ path, method, body: options.body })
  if (path === '/api/decks' && method === 'GET') {
    return Promise.resolve({ decks: remote, authenticated: useAuth().isSignedIn.value })
  }
  if (path.startsWith('/api/decks/') && method === 'PUT' && options.body) {
    const id = decodeURIComponent(path.slice('/api/decks/'.length))
    const current = remote.find(deck => deck.id === id)
    const updated: CardReadingDeck = {
      ...(current ?? remoteDeck(id, false)),
      ...(options.body.favourite === true ? { favourite: true } : {}),
      name: String(options.body.name ?? current?.name ?? '')
    }
    if (options.body.favourite !== true) delete updated.favourite
    remote = remote.map(deck => (deck.id === id ? updated : deck))
    return Promise.resolve({ deck: updated })
  }
  return Promise.reject(new Error(`unexpected request ${method} ${path}`))
}

async function mountDecks() {
  const holder: { api: ReturnType<typeof useDecks> | null } = { api: null }
  const Probe = defineComponent({
    setup() {
      holder.api = useDecks()
      return () => h('div')
    }
  })
  await mountSuspended(Probe)
  if (!holder.api) throw new Error('probe never called useDecks()')
  return holder.api
}

beforeEach(() => {
  fetchMock.mockReset()
  fetchMock.mockImplementation(fakeDeckApi)
  remote = []
  requests = []
  window.localStorage.clear()
  useState<DecksState>('gg-decks-state').value = {
    systemDecks: defaultCardReadingDecks(),
    customDecks: [],
    loaded: false,
    loading: false,
    source: null,
    warning: null,
    ownerId: null,
    aliases: {}
  }
  useState<AuthUser | null>('gg-auth-user').value = null
})

describe('deck-records — favourite flag', () => {
  it('maps favourite from the PocketBase row and omits it when unstarred', () => {
    const starred = deckFromRecords({ ...FRIENDS_DECK, favourite: true }, [], deckTagNameIndex([]))!
    expect(starred.favourite).toBe(true)

    const plain = deckFromRecords(FRIENDS_DECK, [], deckTagNameIndex([]))!
    expect(plain.favourite).toBeUndefined()
    expect('favourite' in plain).toBe(false)
  })

  it('writes favourite into the payload and keeps it on the stored shape only when starred', () => {
    const settings = defaultCardReadingSettings()
    const starred = deckWritePayload(
      { name: 'Friday Night', description: '', mode: 'card-reading', favourite: true, settings },
      new Map()
    )
    expect(starred.record.favourite).toBe(true)

    const plain = deckWritePayload({ name: 'Friday Night', description: '', mode: 'card-reading', settings }, new Map())
    expect(plain.record.favourite).toBe(false)

    const deck = deckFromRecords({ ...FRIENDS_DECK, favourite: true }, [], deckTagNameIndex([]))!
    expect(storedDeckFromDeck(deck).favourite).toBe(true)
    const unstarred = deckFromRecords(FRIENDS_DECK, [], deckTagNameIndex([]))!
    expect('favourite' in storedDeckFromDeck(unstarred)).toBe(false)
  })
})

describe('useDecks() — setFavourite', () => {
  it('stars a deck optimistically and PUTs favourite true', async () => {
    remote = [remoteDeck('pb0000000000001', false)]
    useState<AuthUser | null>('gg-auth-user').value = SIGNED_IN
    const api = await mountDecks()
    await api.loadDecks()
    expect(api.customDecks.value[0]!.favourite).toBeUndefined()

    const next = api.setFavourite('pb0000000000001', true)
    expect(next!.favourite).toBe(true)
    expect(api.customDecks.value[0]!.favourite).toBe(true)

    await vi.waitFor(() => {
      expect(requests.some(req => req.method === 'PUT')).toBe(true)
    })
    const put = requests.find(req => req.method === 'PUT')!
    expect(put.path).toBe('/api/decks/pb0000000000001')
    expect(put.body?.favourite).toBe(true)
  })

  it('unstars a deck and removes the flag from the cache', async () => {
    remote = [remoteDeck('pb0000000000001', true)]
    useState<AuthUser | null>('gg-auth-user').value = SIGNED_IN
    const api = await mountDecks()
    await api.loadDecks()
    expect(api.customDecks.value[0]!.favourite).toBe(true)

    api.setFavourite('pb0000000000001', false)
    expect(api.customDecks.value[0]!.favourite).toBeUndefined()

    await vi.waitFor(() => {
      expect(requests.some(req => req.method === 'PUT')).toBe(true)
    })
    expect(requests.find(req => req.method === 'PUT')!.body?.favourite).toBe(false)
  })

  it('updateDeck preserves the star when favourite is not passed', async () => {
    remote = [remoteDeck('pb0000000000001', true)]
    useState<AuthUser | null>('gg-auth-user').value = SIGNED_IN
    const api = await mountDecks()
    await api.loadDecks()

    api.updateDeck('pb0000000000001', { name: 'Renamed', settings: defaultCardReadingSettings() })
    expect(api.customDecks.value[0]!.favourite).toBe(true)
    await flushPromises()
    await vi.waitFor(() => {
      expect(requests.some(req => req.method === 'PUT')).toBe(true)
    })
    expect(requests.find(req => req.method === 'PUT')!.body?.favourite).toBe(true)
  })
})

describe('DeckView — golden deck star toggle', () => {
  function customDeck(favourite: boolean): CardReadingDeck {
    return {
      id: 'pb0000000000001',
      name: 'Friday Night',
      description: '',
      mode: 'card-reading',
      isDefault: false,
      settings: normaliseCardReadingSettings({ ...defaultCardReadingSettings(), turns: 6 }),
      ...(favourite ? { favourite: true } : {}),
      createdAt: 1,
      updatedAt: 1
    }
  }

  async function mountView(deck: CardReadingDeck) {
    return mountSuspended(CardReadingDeckView, {
      props: { deck, settings: deck.settings, decks: [...defaultCardReadingDecks(), deck], available: 20 }
    })
  }

  it('offers MAKE GOLDEN on an unstarred custom deck and emits true on click', async () => {
    const wrapper = await mountView(customDeck(false))
    const button = wrapper.find('[data-deck-favourite]')
    expect(button.exists()).toBe(true)
    expect(button.attributes('aria-pressed')).toBe('false')
    expect(button.text()).toContain('MAKE GOLDEN')

    await button.trigger('click')
    expect(wrapper.emitted('favourite-deck')).toEqual([[true]])
  })

  it('shows GOLDEN DECK on a starred deck and emits false on click', async () => {
    const wrapper = await mountView(customDeck(true))
    const button = wrapper.find('[data-deck-favourite]')
    expect(button.attributes('aria-pressed')).toBe('true')
    expect(button.text()).toContain('GOLDEN DECK')

    await button.trigger('click')
    expect(wrapper.emitted('favourite-deck')).toEqual([[false]])
  })

  it('never offers the star on a hard-default deck', async () => {
    const locked = defaultCardReadingDecks()[0]!
    const wrapper = await mountView(locked)
    expect(wrapper.find('[data-deck-favourite]').exists()).toBe(false)
  })
})
