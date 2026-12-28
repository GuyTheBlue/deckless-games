// @vitest-environment nuxt
/**
 * useDecks() — PocketBase-backed deck storage with a localStorage cache.
 *
 * $fetch is mocked (mockNuxtImport) so the API is deterministic — no PocketBase
 * or Nuxt server has to be running. The deck state is shared app state
 * (`gg-decks-state`), reset fresh in each test; the auth user is the shared
 * `gg-auth-user` state (null = guest, an object = signed in).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h } from 'vue'
import { flushPromises } from '@vue/test-utils'
import { mountSuspended, mockNuxtImport } from '@nuxt/test-utils/runtime'
import { useDecks } from '../../app/composables/useDecks'
import type { DecksState } from '../../app/composables/useDecks'
import {
  CARD_READING_DECKS_KEY,
  defaultCardReadingDecks,
  defaultCardReadingSettings,
  normaliseCardReadingSettings,
  readCustomDecks,
  writeCustomDecks
} from '../../layers/trivia/app/utils/card-reading-settings'
import type {
  CardReadingDeck,
  CardReadingSettings,
  StoredCardReadingDeck
} from '../../layers/trivia/app/utils/card-reading-settings'
import type { AuthUser } from '../../app/utils/pb-auth'

const { fetchMock } = vi.hoisted(() => ({ fetchMock: vi.fn() }))
mockNuxtImport('$fetch', () => fetchMock)

const SIGNED_IN: AuthUser = {
  id: 'user0000000001',
  email: 'player@example.com',
  name: 'Player One',
  avatar: '',
  avatarUrl: '',
  verified: false
}

/** The decks the fake PocketBase "holds". */
let remote: CardReadingDeck[] = []
let nextId = 0
let requests: Array<{ path: string, method: string, body?: unknown }> = []

function pbId(): string {
  nextId += 1
  return `pb${String(nextId).padStart(13, '0')}`
}

function remoteDeckFromBody(id: string, body: { name: string, description?: string, mode?: string, settings: CardReadingSettings }): CardReadingDeck {
  return {
    id,
    name: body.name,
    description: body.description ?? '',
    mode: body.mode === 'multiple-choice' ? 'multiple-choice' : 'card-reading',
    settings: normaliseCardReadingSettings(body.settings),
    isDefault: false,
    createdAt: Date.now(),
    updatedAt: Date.now()
  }
}

function fakeApi(path: string, options: { method?: string, body?: { name: string, description?: string, mode?: string, settings: CardReadingSettings } } = {}) {
  const method = String(options.method ?? 'GET').toUpperCase()
  requests.push({ path, method, body: options.body })

  if (path === '/api/decks' && method === 'GET') {
    return Promise.resolve({ decks: remote, authenticated: useAuth().isSignedIn.value })
  }
  if (path === '/api/decks' && method === 'POST' && options.body) {
    const created = remoteDeckFromBody(pbId(), options.body)
    remote = [...remote, created]
    return Promise.resolve({ deck: created })
  }
  if (path.startsWith('/api/decks/') && method === 'PUT' && options.body) {
    const id = decodeURIComponent(path.slice('/api/decks/'.length))
    const updated = remoteDeckFromBody(id, options.body)
    remote = remote.map(deck => (deck.id === id ? updated : deck))
    return Promise.resolve({ deck: updated })
  }
  if (path.startsWith('/api/decks/') && method === 'DELETE') {
    const id = decodeURIComponent(path.slice('/api/decks/'.length))
    remote = remote.filter(deck => deck.id !== id)
    return Promise.resolve({ ok: true, id })
  }
  return Promise.reject(new Error(`unexpected request ${method} ${path}`))
}

function legacyDeck(name = 'Friday Night'): StoredCardReadingDeck {
  const now = 1_700_000_000_000
  return {
    id: `custom-${name.toLowerCase().replace(/\s+/g, '-')}`,
    name,
    description: 'Saved before PocketBase',
    mode: 'card-reading',
    settings: normaliseCardReadingSettings({ questionsPerCard: 3, turns: 4 }),
    createdAt: now,
    updatedAt: now
  }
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

function signedIn(as: AuthUser | null) {
  useState<AuthUser | null>('gg-auth-user').value = as
}

beforeEach(() => {
  fetchMock.mockReset()
  fetchMock.mockImplementation(fakeApi)
  requests = []
  remote = defaultCardReadingDecks()
  nextId = 0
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
  signedIn(null)
})

describe('useDecks() — load from PocketBase', () => {
  it('loads the system decks from the API for a guest and posts nothing', async () => {
    const api = await mountDecks()
    await api.loadDecks()

    expect(api.source.value).toBe('pocketbase')
    expect(api.decks.value.filter(deck => deck.isDefault).map(deck => deck.id))
      .toEqual(['friends-6', 'friends-10', 'mixed-6', 'friends-trivia-mc'])
    expect(api.customDecks.value).toEqual([])
    expect(requests.filter(req => req.method !== 'GET')).toEqual([])
  })

  it('shows this device\'s pending decks to a guest and never sends them to the API', async () => {
    writeCustomDecks(window.localStorage, [legacyDeck()])
    const api = await mountDecks()
    await api.loadDecks()

    expect(api.customDecks.value.map(deck => deck.id)).toEqual(['custom-friday-night'])
    expect(api.decks.value.some(deck => deck.id === 'custom-friday-night')).toBe(true)
    expect(requests.filter(req => req.method !== 'GET')).toEqual([])
  })

  it('migrates a legacy localStorage deck to PocketBase on the first signed-in load', async () => {
    writeCustomDecks(window.localStorage, [legacyDeck()])
    signedIn(SIGNED_IN)
    const api = await mountDecks()

    await api.loadDecks()

    const posts = requests.filter(req => req.method === 'POST')
    expect(posts).toHaveLength(1)
    expect((posts[0]!.body as { name: string }).name).toBe('Friday Night')

    const custom = api.customDecks.value
    expect(custom).toHaveLength(1)
    expect(custom[0]!.id).toBe('pb0000000000001')
    expect(custom[0]!.settings.questionsPerCard).toBe(3)
    // The cache is rewritten with the PocketBase id and the old id resolves to it.
    expect(readCustomDecks(window.localStorage).map(deck => deck.id)).toEqual(['pb0000000000001'])
    expect(api.resolveDeckId('custom-friday-night')).toBe('pb0000000000001')
  })

  it('does not duplicate a deck the account already has under the same name', async () => {
    const existing = remoteDeckFromBody('pb0000000000999', {
      name: 'Friday Night',
      settings: normaliseCardReadingSettings({ turns: 9 })
    })
    remote = [...remote, existing]
    writeCustomDecks(window.localStorage, [legacyDeck()])
    signedIn(SIGNED_IN)
    const api = await mountDecks()

    await api.loadDecks()

    expect(requests.filter(req => req.method === 'POST')).toEqual([])
    expect(api.customDecks.value.map(deck => deck.id)).toEqual(['pb0000000000999'])
    expect(api.customDecks.value[0]!.settings.turns).toBe(9)
  })

  it('falls back to the code defaults + local cache when the API is unreachable', async () => {
    fetchMock.mockRejectedValue(new Error('network down'))
    writeCustomDecks(window.localStorage, [legacyDeck()])
    const api = await mountDecks()

    await api.loadDecks()

    expect(api.source.value).toBe('local')
    expect(api.warning.value).toBeTruthy()
    expect(api.decks.value.filter(deck => deck.isDefault).map(deck => deck.id))
      .toEqual(['friends-6', 'friends-10', 'mixed-6', 'friends-trivia-mc'])
    expect(api.customDecks.value.map(deck => deck.id)).toEqual(['custom-friday-night'])
  })

  it('does not refetch for the same user', async () => {
    const api = await mountDecks()
    await api.loadDecks()
    await api.loadDecks()

    expect(requests.filter(req => req.method === 'GET')).toHaveLength(1)

    await api.loadDecks(true)
    expect(requests.filter(req => req.method === 'GET')).toHaveLength(2)
  })

  it('drops a previous account\'s synced decks when a guest loads', async () => {
    const accountDeck = remoteDeckFromBody('pb0000000000555', {
      name: 'Account Deck',
      settings: defaultCardReadingSettings()
    })
    writeCustomDecks(window.localStorage, [accountDeck])
    window.localStorage.setItem(CARD_READING_DECKS_KEY, JSON.stringify([accountDeck]))
    const api = await mountDecks()

    await api.loadDecks()

    expect(api.customDecks.value).toEqual([])
  })
})

describe('useDecks() — signed-in writes through the API', () => {
  it('saves a new deck optimistically, POSTs it and swaps in the PocketBase id', async () => {
    signedIn(SIGNED_IN)
    const api = await mountDecks()
    await api.loadDecks()

    const saved = api.createDeck({ name: 'Friday Night', description: 'Test', settings: defaultCardReadingSettings() })
    expect(saved).not.toBeNull()
    expect(saved!.id).toBe('custom-friday-night')
    // Optimistic: the deck is in the list straight away.
    expect(api.customDecks.value.map(deck => deck.id)).toEqual([saved!.id])

    await vi.waitFor(() => {
      expect(api.customDecks.value[0]!.id).toBe('pb0000000000001')
    })
    expect(requests.filter(req => req.method === 'POST')).toHaveLength(1)
    expect(api.resolveDeckId(saved!.id)).toBe('pb0000000000001')
    expect(readCustomDecks(window.localStorage).map(deck => deck.id)).toEqual(['pb0000000000001'])
  })

  it('saving the same name twice updates one deck instead of creating a second', async () => {
    signedIn(SIGNED_IN)
    const api = await mountDecks()
    await api.loadDecks()

    api.createDeck({ name: 'Friday Night', settings: normaliseCardReadingSettings({ turns: 3 }) })
    api.createDeck({ name: 'Friday Night', settings: normaliseCardReadingSettings({ turns: 7 }) })

    await vi.waitFor(() => {
      expect(requests.some(req => req.method === 'PUT')).toBe(true)
    })
    await flushPromises()

    expect(api.customDecks.value).toHaveLength(1)
    expect(api.customDecks.value[0]!.settings.turns).toBe(7)
    expect(requests.filter(req => req.method === 'POST')).toHaveLength(1)
    expect(requests.filter(req => req.method === 'PUT')).toHaveLength(1)
    expect(remote.filter(deck => !deck.isDefault)).toHaveLength(1)
  })

  it('updates a synced deck in place with PUT (id stays the PocketBase record id)', async () => {
    const existing = remoteDeckFromBody('pb0000000000444', { name: 'Old Name', settings: defaultCardReadingSettings() })
    remote = [...remote, existing]
    signedIn(SIGNED_IN)
    const api = await mountDecks()
    await api.loadDecks()

    api.updateDeck('pb0000000000444', { name: 'New Name', description: 'Renamed', settings: normaliseCardReadingSettings({ turns: 2 }) })

    await vi.waitFor(() => {
      expect(requests.filter(req => req.method === 'PUT')).toHaveLength(1)
    })
    expect(api.customDecks.value[0]!.name).toBe('New Name')
    expect(api.customDecks.value[0]!.settings.turns).toBe(2)
    expect(requests[requests.length - 1]!.path).toBe('/api/decks/pb0000000000444')
  })

  it('deletes a synced deck on the account (DELETE + removed from the list)', async () => {
    const existing = remoteDeckFromBody('pb0000000000777', { name: 'Synced', settings: defaultCardReadingSettings() })
    remote = [...remote, existing]
    signedIn(SIGNED_IN)
    const api = await mountDecks()
    await api.loadDecks()

    api.removeDeck('pb0000000000777')
    expect(api.customDecks.value).toEqual([])
    await vi.waitFor(() => {
      expect(requests.some(req => req.method === 'DELETE')).toBe(true)
    })
    expect(remote.filter(deck => !deck.isDefault)).toEqual([])
  })

  it('deletes a pending local deck without calling the API', async () => {
    writeCustomDecks(window.localStorage, [legacyDeck()])
    const api = await mountDecks()
    await api.loadDecks()

    api.removeDeck('custom-friday-night')

    expect(api.customDecks.value).toEqual([])
    expect(readCustomDecks(window.localStorage)).toEqual([])
    expect(requests.filter(req => req.method !== 'GET')).toEqual([])
  })
})
