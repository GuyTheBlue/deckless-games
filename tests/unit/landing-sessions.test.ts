// @vitest-environment nuxt
/**
 * Landing page — CONTINUE GAME (unfinished sessions) + GAME HISTORY (results).
 *
 * The two sections only exist for a signed-in player with something to show:
 * a guest sees the menu alone, and a signed-in player with no games sees no
 * empty panels either. The RESUME link carries `?session=<id>` to the game page.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { mountSuspended, mockNuxtImport } from '@nuxt/test-utils/runtime'
import LandingPage from '../../app/pages/index.vue'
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

const PLAYING = [{
  id: 'ses000000000001',
  deckName: 'Friends Trivia 6',
  gameType: 'one-for-one',
  category: 'clever-decks',
  status: 'playing',
  players: ['Alice', 'Bob'],
  currentTurn: 3,
  turnsPlanned: 6,
  questionsPerCard: 6,
  startedAt: '2026-12-28T16:00:00.000Z',
  updatedAt: '2026-12-28T16:05:00.000Z'
}]

const HISTORY = [{
  id: 'res000000000001',
  sessionId: 'ses000000000002',
  deckName: 'Mixed Trivia 6',
  gameType: 'free-play',
  category: 'clever-decks',
  startedAt: '2026-12-28T15:00:00.000Z',
  finishedAt: '2026-12-28T15:10:00.000Z',
  durationSeconds: 600,
  turnsPlayed: 3,
  questionsPlayed: 9,
  correct: 7,
  wrong: 2,
  unanswered: 0,
  players: [
    { name: 'Alice', colour: '#F44336', asked: 5, correct: 4, wrong: 1 },
    { name: 'Bob', colour: '#2196F3', asked: 4, correct: 3, wrong: 1 }
  ]
}]

beforeEach(() => {
  fetchMock.mockReset()
  fetchMock.mockImplementation((path: string, options: { method?: string } = {}) => {
    const method = String(options.method ?? 'GET').toUpperCase()
    if (path === '/api/sessions' && method === 'GET') return Promise.resolve({ sessions: PLAYING, status: 'playing' })
    if (path.startsWith('/api/sessions/') && method === 'DELETE') return Promise.resolve({ ok: true, id: path.split('/').pop() })
    if (path === '/api/results') return Promise.resolve({ results: HISTORY })
    return Promise.reject(new Error(`unexpected request ${method} ${path}`))
  })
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
  useState<AuthUser | null>('gg-auth-user').value = null
})

describe('landing page — resume + history', () => {
  it('renders the CONTINUE list with a RESUME link into the game for a signed-in player', async () => {
    useState<AuthUser | null>('gg-auth-user').value = SIGNED_IN
    const wrapper = await mountSuspended(LandingPage)
    await vi.waitFor(() => {
      expect(wrapper.find('[data-resume-games]').exists()).toBe(true)
    })

    const section = wrapper.find('[data-resume-games]')
    expect(section.text()).toContain('CONTINUE GAME')
    expect(section.text()).toContain('CLEVER DECKS')
    expect(section.text()).toContain('Friends Trivia 6')
    expect(section.text()).toContain('ONE FOR ONE')
    expect(section.text()).toContain('2 PLAYERS')
    expect(section.text()).toContain('TURN 3 OF 6')

    const link = section.find(`a[href="/game/clever-decks?session=${PLAYING[0]!.id}"]`)
    expect(link.exists()).toBe(true)
    expect(link.text()).toContain('RESUME')
  })

  it('renders the GAME HISTORY list with the score, the seats and the date', async () => {
    useState<AuthUser | null>('gg-auth-user').value = SIGNED_IN
    const wrapper = await mountSuspended(LandingPage)
    await vi.waitFor(() => {
      expect(wrapper.find('[data-game-history]').exists()).toBe(true)
    })

    const section = wrapper.find('[data-game-history]')
    expect(section.text()).toContain('GAME HISTORY')
    expect(section.text()).toContain('Mixed Trivia 6')
    expect(section.text()).toContain('FREE PLAY')
    expect(section.text()).toContain('7 / 9 CORRECT')
    expect(section.text()).toContain('ALICE 4 · BOB 3')
    expect(section.text()).toContain('28 DEC 2026')
  })

  it('shows no session sections to a guest and makes no session request', async () => {
    const wrapper = await mountSuspended(LandingPage)
    await flushPromises()

    expect(wrapper.find('[data-resume-games]').exists()).toBe(false)
    expect(wrapper.find('[data-game-history]').exists()).toBe(false)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('shows no empty panels for a signed-in player with nothing on record', async () => {
    useState<AuthUser | null>('gg-auth-user').value = SIGNED_IN
    fetchMock.mockImplementation((path: string) => {
      if (path === '/api/sessions') return Promise.resolve({ sessions: [], status: 'playing' })
      if (path === '/api/results') return Promise.resolve({ results: [] })
      return Promise.reject(new Error(`unexpected request ${path}`))
    })
    const wrapper = await mountSuspended(LandingPage)
    await flushPromises()

    expect(fetchMock).toHaveBeenCalledWith('/api/sessions', expect.objectContaining({ query: { status: 'playing' } }))
    expect(wrapper.find('[data-resume-games]').exists()).toBe(false)
    expect(wrapper.find('[data-game-history]').exists()).toBe(false)
  })

  it('marks every list row OPEN (continue) or CLOSED (history)', async () => {
    useState<AuthUser | null>('gg-auth-user').value = SIGNED_IN
    const wrapper = await mountSuspended(LandingPage)
    await vi.waitFor(() => {
      expect(wrapper.find('[data-resume-games]').exists()).toBe(true)
      expect(wrapper.find('[data-game-history]').exists()).toBe(true)
    })

    const openBadge = wrapper.find(`[data-session="${PLAYING[0]!.id}"] [data-session-status="playing"]`)
    expect(openBadge.exists()).toBe(true)
    expect(openBadge.text()).toContain('● OPEN')
    expect(openBadge.attributes('aria-label')).toBe('Open game')

    const closedBadge = wrapper.find(`[data-result="${HISTORY[0]!.id}"] [data-session-status="finished"]`)
    expect(closedBadge.exists()).toBe(true)
    expect(closedBadge.text()).toContain('■ CLOSED')
    expect(closedBadge.attributes('aria-label')).toBe('Closed game')
  })

  it('lists several open games on the same deck, each with its own RESUME and DELETE', async () => {
    useState<AuthUser | null>('gg-auth-user').value = SIGNED_IN
    const twoOpen = [
      PLAYING[0]!,
      { ...PLAYING[0]!, id: 'ses000000000009', currentTurn: 1 }
    ]
    fetchMock.mockImplementation((path: string, options: { method?: string } = {}) => {
      const method = String(options.method ?? 'GET').toUpperCase()
      if (path === '/api/sessions' && method === 'GET') return Promise.resolve({ sessions: twoOpen, status: 'playing' })
      if (path === '/api/results') return Promise.resolve({ results: HISTORY })
      return Promise.reject(new Error(`unexpected request ${method} ${path}`))
    })
    const wrapper = await mountSuspended(LandingPage)
    await vi.waitFor(() => {
      expect(wrapper.findAll('[data-resume-games] [data-session]')).toHaveLength(2)
    })

    for (const row of twoOpen) {
      expect(wrapper.find(`[data-session="${row.id}"] a[href="/game/clever-decks?session=${row.id}"]`).exists()).toBe(true)
      expect(wrapper.find(`[data-delete-session="${row.id}"]`).exists()).toBe(true)
    }
  })

  it('lets the creator delete an open game after confirming', async () => {
    useState<AuthUser | null>('gg-auth-user').value = SIGNED_IN
    const wrapper = await mountSuspended(LandingPage)
    await vi.waitFor(() => {
      expect(wrapper.find(`[data-delete-session="${PLAYING[0]!.id}"]`).exists()).toBe(true)
    })

    await wrapper.find(`[data-delete-session="${PLAYING[0]!.id}"]`).trigger('click')
    await flushPromises()
    expect(document.body.textContent).toContain('DELETE GAME?')

    const confirm = document.querySelector<HTMLButtonElement>('[data-confirm-delete]')
    expect(confirm).toBeTruthy()
    confirm!.click()
    await flushPromises()

    await vi.waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        `/api/sessions/${PLAYING[0]!.id}`,
        expect.objectContaining({ method: 'DELETE' })
      )
    })
    await vi.waitFor(() => {
      expect(wrapper.find(`[data-session="${PLAYING[0]!.id}"]`).exists()).toBe(false)
    })
  })
})