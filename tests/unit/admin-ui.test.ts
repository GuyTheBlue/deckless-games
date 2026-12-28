// @vitest-environment nuxt
/**
 * Admin page UI tests (Nuxt test environment) — /admin renders the four
 * behind-the-scenes panels against mocked /api/admin/* responses:
 *   - USERS: rows load, role toggle PATCHes the role and updates the badge
 *   - DECKS / QUESTIONS / GAMES: switching tabs loads + renders each panel
 *
 * `$fetch` is mocked via mockNuxtImport so no PocketBase or server is needed;
 * the route-level guard (middleware `admin`) and the server-side gate are
 * covered by the unit guards test + tests/integration/admin.integration.test.ts.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import { mountSuspended, mockNuxtImport } from '@nuxt/test-utils/runtime'
import AdminPage from '../../app/pages/admin.vue'

const { fetchMock } = vi.hoisted(() => ({ fetchMock: vi.fn() }))
mockNuxtImport('$fetch', () => fetchMock)

const mounted: Array<{ unmount: () => void }> = []

afterEach(() => {
  while (mounted.length) mounted.pop()!.unmount()
})

const adminUser = {
  id: 'admin1',
  email: 'admin@example.com',
  name: 'Admin',
  avatar: '',
  avatarUrl: '',
  role: 'admin',
  verified: true
}

const otherUser = {
  id: 'player1',
  email: 'player@example.com',
  name: 'Player One',
  role: 'player',
  verified: false,
  created: '2026-12-28 10:00:00.000Z',
  updated: '2026-12-28 10:00:00.000Z'
}

const deck = {
  recordId: 'deckrecord0001',
  id: 'friends-6',
  name: 'Friends Trivia 6',
  description: 'Six per card',
  mode: 'card-reading',
  slug: 'friends-6',
  isSystem: true,
  ownerId: '',
  ownerName: '',
  ownerEmail: '',
  isDefault: true,
  createdAt: 1,
  updatedAt: 1,
  settings: {
    gameType: 'one-for-one',
    playerOrder: 'default',
    questionsPerCard: 6,
    turns: 1,
    difficulty: 'all',
    playerMode: 'solo',
    playerCount: 1,
    playerNames: [],
    playerColours: [],
    colours: [],
    slotTags: [],
    slotTitles: []
  }
}

const questionPage = {
  items: [{
    id: 'q0000000000001',
    externalId: 'friends-001',
    question: 'Who was Ross married to first?',
    answer: 'Carol',
    type: 'open',
    options: [],
    pack: 'pack1',
    packName: 'Friends',
    tags: ['tag1'],
    tagNames: ['friends'],
    created: '2026-12-28 10:00:00.000Z',
    updated: '2026-12-28 10:00:00.000Z'
  }],
  totalItems: 1,
  page: 1,
  perPage: 25,
  totalPages: 1,
  packs: [{ id: 'pack1', name: 'Friends', slug: 'friends' }],
  tags: [{ id: 'tag1', name: 'friends', label: 'Friends', category: 'pack' }]
}

const sessions = [{
  id: 'sess00000000001',
  deckName: 'Friends Trivia 6',
  gameType: 'one-for-one',
  status: 'playing',
  players: ['Batman'],
  currentTurn: 1,
  turnsPlanned: 1,
  questionsPerCard: 6,
  startedAt: '2026-12-28 10:00:00.000Z',
  updatedAt: '2026-12-28 10:00:00.000Z',
  ownerId: 'player1',
  ownerName: 'Player One',
  ownerEmail: 'player@example.com'
}]

const results = [{
  id: 'res000000000001',
  sessionId: 'sess00000000001',
  deckName: 'Friends Trivia 6',
  gameType: 'one-for-one',
  startedAt: '2026-12-28 10:00:00.000Z',
  finishedAt: '2026-12-28 10:05:00.000Z',
  durationSeconds: 300,
  turnsPlayed: 1,
  questionsPlayed: 1,
  correct: 1,
  wrong: 0,
  unanswered: 0,
  players: [{ name: 'Batman', colour: '#F44336', asked: 1, correct: 1, wrong: 0 }],
  ownerId: 'player1',
  ownerName: 'Player One',
  ownerEmail: 'player@example.com'
}]

beforeEach(() => {
  fetchMock.mockReset()
  useState<unknown>('gg-auth-user').value = adminUser
  fetchMock.mockImplementation(async (url: string, options?: { method?: string }) => {
    if (url === '/api/admin/users') return { users: [adminUser, otherUser] }
    if (url === '/api/admin/users/player1' && options?.method === 'PATCH') {
      return { user: { ...otherUser, role: 'admin' } }
    }
    if (url === '/api/admin/decks') return { decks: [deck] }
    if (url === '/api/admin/questions') return questionPage
    if (url === '/api/admin/sessions') return { sessions }
    if (url === '/api/admin/results') return { results }
    throw new Error(`unexpected $fetch ${options?.method ?? 'GET'} ${url}`)
  })
})

describe('/admin page', () => {
  it('renders the admin shell and lists users, excluding the self row actions', async () => {
    const wrapper = await mountSuspended(AdminPage)
    mounted.push(wrapper)

    expect(wrapper.find('[data-admin-who]').text()).toContain('admin@example.com')
    expect(wrapper.text()).toContain('ADMIN')
    expect(wrapper.findAll('[data-admin-tab]').length).toBe(4)

    await vi.waitFor(() => {
      expect(wrapper.findAll('[data-admin-user]').length).toBe(2)
    })
    expect(wrapper.find('[data-admin-user="player1"]').text()).toContain('PLAYER')
    expect(wrapper.find('[data-admin-user="admin1"]').text()).toContain('YOU')
    expect(wrapper.find('[data-admin-user="admin1"] [data-admin-role-toggle]').exists()).toBe(false)
  })

  it('promotes a player via the role toggle button', async () => {
    const wrapper = await mountSuspended(AdminPage)
    mounted.push(wrapper)

    await vi.waitFor(() => {
      expect(wrapper.find('[data-admin-role-toggle="player1"]').exists()).toBe(true)
    })
    await wrapper.find('[data-admin-role-toggle="player1"]').trigger('click')

    await vi.waitFor(() => {
      expect(wrapper.find('[data-admin-user="player1"]').text()).toContain('ADMIN')
    })
    expect(fetchMock).toHaveBeenCalledWith('/api/admin/users/player1', {
      method: 'PATCH',
      body: { role: 'admin' }
    })
    expect(wrapper.find('[data-admin-users-notice]').text()).toContain('ADMIN')
  })

  it('loads and renders the decks, questions and games panels on tab switch', async () => {
    const wrapper = await mountSuspended(AdminPage)
    mounted.push(wrapper)

    await wrapper.find('[data-admin-tab="decks"]').trigger('click')
    await vi.waitFor(() => {
      expect(wrapper.find('[data-admin-deck="deckrecord0001"]').exists()).toBe(true)
    })
    expect(wrapper.find('[data-admin-deck="deckrecord0001"]').text()).toContain('SYSTEM')

    await wrapper.find('[data-admin-tab="questions"]').trigger('click')
    await nextTick()
    await vi.waitFor(() => {
      expect(wrapper.find('[data-admin-question="q0000000000001"]').exists()).toBe(true)
    })
    expect(wrapper.find('[data-admin-question="q0000000000001"]').text()).toContain('Who was Ross married to first?')
    expect(wrapper.find('[data-admin-q-total]').text()).toContain('1 QUESTION')

    await wrapper.find('[data-admin-tab="games"]').trigger('click')
    await vi.waitFor(() => {
      expect(wrapper.find('[data-admin-session="sess00000000001"]').exists()).toBe(true)
      expect(wrapper.find('[data-admin-result="res000000000001"]').exists()).toBe(true)
    })
    expect(wrapper.find('[data-admin-session="sess00000000001"]').text()).toContain('player@example.com')
  })

  it('saves a deck edit through PATCH /api/admin/decks/:id', async () => {
    fetchMock.mockImplementation(async (url: string, options?: { method?: string, body?: Record<string, unknown> }) => {
      if (url === '/api/admin/users') return { users: [adminUser] }
      if (url === '/api/admin/decks') return { decks: [deck] }
      if (url === '/api/admin/decks/deckrecord0001' && options?.method === 'PATCH') {
        return { deck: { ...deck, name: 'Friends Trivia 6 Edited' } }
      }
      throw new Error(`unexpected $fetch ${options?.method ?? 'GET'} ${url}`)
    })

    const wrapper = await mountSuspended(AdminPage)
    mounted.push(wrapper)

    await wrapper.find('[data-admin-tab="decks"]').trigger('click')
    await vi.waitFor(() => {
      expect(wrapper.find('[data-admin-deck-edit="deckrecord0001"]').exists()).toBe(true)
    })
    await wrapper.find('[data-admin-deck-edit="deckrecord0001"]').trigger('click')
    await nextTick()

    const nameInput = wrapper.find('[data-admin-deck-name]')
    expect(nameInput.exists()).toBe(true)
    await nameInput.setValue('Friends Trivia 6 Edited')
    await wrapper.find('.gg-admin-decks__form').trigger('submit')

    await vi.waitFor(() => {
      expect(wrapper.find('[data-admin-decks-notice]').text()).toContain('Friends Trivia 6 Edited')
    })
    const patchCall = fetchMock.mock.calls.find(([url]) => url === '/api/admin/decks/deckrecord0001')
    expect(patchCall?.[1]).toMatchObject({ method: 'PATCH' })
    expect((patchCall?.[1]?.body as { name: string }).name).toBe('Friends Trivia 6 Edited')
  })
})
