// @vitest-environment nuxt
/**
 * useGameSessions() — PocketBase game-session persistence, resume list, results.
 *
 * $fetch is mocked (mockNuxtImport) so the API is deterministic — no PocketBase
 * or Nuxt server has to be running. The state is the shared `gg-game-sessions`
 * state (reset per test) and the auth user is the shared `gg-auth-user` state
 * (null = guest, an object = signed in).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h } from 'vue'
import { flushPromises } from '@vue/test-utils'
import { mountSuspended, mockNuxtImport } from '@nuxt/test-utils/runtime'
import { useGameSessions } from '../../app/composables/useGameSessions'
import type { GameSessionsState } from '../../app/composables/useGameSessions'
import { resultSummaryFromRecord, sessionSummaryFromRecord } from '../../layers/trivia/app/utils/session-records'
import type {
  PbGameResultRecord,
  PbGameSessionRecord,
  ResultSummary,
  ResultWritePayload,
  SessionSummary,
  SessionWritePayload
} from '../../layers/trivia/app/utils/session-records'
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

/* -------------------------------------------------------------------------- */
/* Fake PocketBase-backed API                                                 */
/* -------------------------------------------------------------------------- */

interface FakeRequest {
  path: string
  method: string
  body?: unknown
  query?: Record<string, unknown>
}

let requests: FakeRequest[] = []
let records = new Map<string, Record<string, unknown>>()
let results: Array<Record<string, unknown>> = []
let nextId = 0
let failOn: 'create' | 'patch' | 'finish' | null = null

function pbId(): string {
  nextId += 1
  return `ses${String(nextId).padStart(12, '0')}`
}

function fakeApi(path: string, options: { method?: string, body?: unknown, query?: Record<string, unknown> } = {}) {
  const method = String(options.method ?? 'GET').toUpperCase()
  requests.push({ path, method, body: options.body, query: options.query })

  if (path === '/api/sessions' && method === 'POST') {
    if (failOn === 'create') return Promise.reject(new Error('create failed'))
    const id = pbId()
    const record = { id, ...(options.body as Record<string, unknown>) }
    records.set(id, record)
    return Promise.resolve({ session: record })
  }
  if (path === '/api/sessions' && method === 'GET') {
    const status = String(options.query?.status ?? 'playing')
    // The real route maps records → SessionSummary rows (sessionSummaryFromRecord).
    const sessions: SessionSummary[] = [...records.values()]
      .filter(record => record.status === status)
      .map(record => sessionSummaryFromRecord(record as unknown as PbGameSessionRecord))
      .filter((row): row is SessionSummary => row !== null)
    return Promise.resolve({ sessions })
  }
  if (path.startsWith('/api/sessions/') && path.endsWith('/finish') && method === 'POST') {
    if (failOn === 'finish') return Promise.reject(new Error('finish failed'))
    const id = path.slice('/api/sessions/'.length, -'/finish'.length)
    const body = options.body as { session: Record<string, unknown>, result: Record<string, unknown> }
    const session = { ...(records.get(id) ?? {}), ...body.session, status: 'finished' }
    records.set(id, session)
    const result = { id: `res${String(records.size).padStart(12, '0')}`, ...body.result, session: id }
    results = [result, ...results.filter(row => row.session !== id)]
    return Promise.resolve({ session, result })
  }
  if (path.startsWith('/api/sessions/') && method === 'PATCH') {
    if (failOn === 'patch') return Promise.reject(new Error('patch failed'))
    const id = path.slice('/api/sessions/'.length)
    if (!records.has(id)) return Promise.reject(Object.assign(new Error('not found'), { status: 404 }))
    const session = { ...records.get(id), ...(options.body as Record<string, unknown>) }
    records.set(id, session)
    return Promise.resolve({ session })
  }
  if (path.startsWith('/api/sessions/') && method === 'DELETE') {
    const id = path.slice('/api/sessions/'.length)
    if (!records.has(id)) return Promise.reject(Object.assign(new Error('not found'), { status: 404 }))
    records.delete(id)
    results = results.filter(row => row.session !== id)
    return Promise.resolve({ ok: true, id })
  }
  if (path.startsWith('/api/sessions/') && method === 'GET') {
    const id = path.slice('/api/sessions/'.length)
    const session = records.get(id)
    return session ? Promise.resolve({ session }) : Promise.reject(Object.assign(new Error('not found'), { status: 404 }))
  }
  if (path === '/api/results' && method === 'GET') {
    // The real route maps records → ResultSummary rows (resultSummaryFromRecord).
    const rows = results
      .map(row => resultSummaryFromRecord(row as unknown as PbGameResultRecord))
      .filter((row): row is ResultSummary => row !== null)
    return Promise.resolve({ results: rows })
  }
  return Promise.reject(new Error(`unexpected request ${method} ${path}`))
}

/* -------------------------------------------------------------------------- */

function payload(overrides: Partial<SessionWritePayload> = {}): SessionWritePayload {
  return {
    game_type: 'one-for-one',
    status: 'playing',
    questions_per_card: 3,
    turns_planned: 2,
    difficulty: 'all',
    slot_config: { colours: ['#F44336', '#2196F3', '#4CAF50'], slotTitles: ['', '', ''], slotTags: [[], [], []] },
    players: [{ name: 'Alice', colour: '#F44336' }],
    player_order: 'default',
    reader_mode: 'rotate',
    reader_index: 1,
    answerer_index: 1,
    current_turn: 1,
    current_question_index: 1,
    started_at: '2026-12-28T16:00:00.000Z',
    finished_at: '',
    deck: 'friends-6',
    deck_name: 'Friends Trivia 6',
    state: { v: 1, cards: [{ id: 'card-1', pickedQuestionIndex: null, questions: [{ id: 'friends-001', revealed: false, answerState: 'unanswered' }] }] },
    ...overrides
  }
}

function result(overrides: Partial<ResultWritePayload> = {}): ResultWritePayload {
  return {
    deck: 'friends-6',
    deck_name: 'Friends Trivia 6',
    game_type: 'one-for-one',
    started_at: '2026-12-28T16:00:00.000Z',
    finished_at: '2026-12-28T16:05:00.000Z',
    duration_seconds: 300,
    turns_played: 2,
    questions_played: 2,
    correct: 2,
    wrong: 0,
    unanswered: 0,
    players: [{ name: 'Alice', colour: '#F44336', asked: 2, correct: 2, wrong: 0 }],
    ...overrides
  }
}

async function mountSessions() {
  const holder: { api: ReturnType<typeof useGameSessions> | null } = { api: null }
  const Probe = defineComponent({
    setup() {
      holder.api = useGameSessions()
      return () => h('div')
    }
  })
  await mountSuspended(Probe)
  if (!holder.api) throw new Error('probe never called useGameSessions()')
  return holder.api
}

function signedIn(as: AuthUser | null) {
  useState<AuthUser | null>('gg-auth-user').value = as
}

/** Let the queue + promises run to completion. */
async function settle() {
  for (let i = 0; i < 6; i++) await flushPromises()
}

beforeEach(async () => {
  await settle()
  fetchMock.mockReset()
  fetchMock.mockImplementation(fakeApi)
  requests = []
  records = new Map()
  results = []
  nextId = 0
  failOn = null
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
  signedIn(null)
})

describe('useGameSessions() — guests', () => {
  it('saves nothing and sends no request for a guest', async () => {
    const api = await mountSessions()
    api.save(payload())
    api.finish(payload({ status: 'finished' }), result())
    api.abandon(payload({ status: 'abandoned' }))
    await settle()

    expect(requests).toEqual([])
    expect(api.activeId.value).toBeNull()
  })

  it('loads nothing for a guest', async () => {
    const api = await mountSessions()
    await api.loadPlaying(true)
    await api.loadResults(true)

    expect(requests).toEqual([])
    expect(api.playing.value).toEqual([])
    expect(api.results.value).toEqual([])
  })
})

describe('useGameSessions() — save', () => {
  it('creates the record on the first save and PATCHes the same id afterwards', async () => {
    signedIn(SIGNED_IN)
    const api = await mountSessions()
    api.begin()

    api.save(payload({ current_turn: 1 }))
    await settle()
    const id = api.activeId.value
    expect(id).toBe('ses000000000001')
    expect(requests.filter(req => req.method === 'POST')).toHaveLength(1)
    expect(requests.filter(req => req.method === 'PATCH')).toHaveLength(0)

    api.save(payload({ current_turn: 2, current_question_index: 2 }))
    await settle()
    const patches = requests.filter(req => req.method === 'PATCH')
    expect(patches).toHaveLength(1)
    expect(patches[0]!.path).toBe(`/api/sessions/${id}`)
    expect((patches[0]!.body as SessionWritePayload).current_turn).toBe(2)
    expect((records.get(id!)!.current_turn)).toBe(2)
    expect(api.warning.value).toBeNull()
  })

  it('coalesces a rapid run of saves into queued patches that carry the latest state', async () => {
    signedIn(SIGNED_IN)
    const api = await mountSessions()
    api.begin()

    api.save(payload({ current_turn: 1 }))
    await settle() // created

    // three quick changes before the queue drains
    api.save(payload({ current_turn: 2 }))
    api.save(payload({ current_turn: 3 }))
    api.save(payload({ current_turn: 4, current_question_index: 3 }))
    await settle()

    const patches = requests.filter(req => req.method === 'PATCH')
    expect(patches.length).toBeLessThanOrEqual(2)
    expect(patches[patches.length - 1]!.body).toMatchObject({ current_turn: 4, current_question_index: 3 })
    expect(records.get(api.activeId.value!)!.current_turn).toBe(4)
  })

  it('sends a change that arrived while the create was in flight', async () => {
    signedIn(SIGNED_IN)
    const api = await mountSessions()
    api.begin()

    // no await between them: the second save lands mid-POST
    api.save(payload({ current_turn: 1 }))
    api.save(payload({ current_turn: 2, current_question_index: 2 }))
    await settle()

    expect(requests.filter(req => req.method === 'POST')).toHaveLength(1)
    expect(requests.filter(req => req.method === 'PATCH')).toHaveLength(1)
    expect(records.get(api.activeId.value!)!.current_turn).toBe(2)
  })

  it('sets a warning and keeps the game playable when the save fails', async () => {
    signedIn(SIGNED_IN)
    failOn = 'create'
    const api = await mountSessions()
    api.begin()

    api.save(payload())
    await settle()
    expect(api.activeId.value).toBeNull()
    expect(api.warning.value).toBeTruthy()

    // PocketBase comes back: the next save creates the record
    failOn = null
    api.save(payload({ current_turn: 2 }))
    await settle()
    expect(api.activeId.value).toBe('ses000000000001')
    expect(api.warning.value).toBeNull()
  })

  it('PATCHes an adopted record (the resume path)', async () => {
    signedIn(SIGNED_IN)
    records.set('ses000000000009', { id: 'ses000000000009', status: 'playing' })
    const api = await mountSessions()
    api.adopt('ses000000000009')

    api.save(payload({ current_turn: 3 }))
    await settle()

    expect(requests.filter(req => req.method === 'POST')).toHaveLength(0)
    const patches = requests.filter(req => req.method === 'PATCH')
    expect(patches).toHaveLength(1)
    expect(patches[0]!.path).toBe('/api/sessions/ses000000000009')
    expect(records.get('ses000000000009')!.current_turn).toBe(3)
  })
})

describe('useGameSessions() — finish and abandon', () => {
  it('finishes through /finish, writes one result row and refreshes the history', async () => {
    signedIn(SIGNED_IN)
    const api = await mountSessions()
    api.begin()

    api.save(payload())
    await settle()
    const id = api.activeId.value!

    api.finish(payload({ status: 'finished', finished_at: '2026-12-28T16:05:00.000Z' }), result())
    await settle()

    const finishes = requests.filter(req => req.path.endsWith('/finish'))
    expect(finishes).toHaveLength(1)
    expect(finishes[0]!.path).toBe(`/api/sessions/${id}/finish`)
    expect(finishes[0]!.method).toBe('POST')

    // finish refreshes the results + the playing list
    expect(requests.some(req => req.path === '/api/results')).toBe(true)
    expect(requests.some(req => req.path === '/api/sessions' && req.method === 'GET')).toBe(true)
    expect(api.results.value).toHaveLength(1)
    expect(api.results.value[0]).toMatchObject({ sessionId: id, correct: 2, turnsPlayed: 2 })
  })

  it('creates the record first when the deal never landed, then finishes it', async () => {
    signedIn(SIGNED_IN)
    failOn = 'create'
    const api = await mountSessions()
    api.begin()
    api.save(payload())
    await settle()
    expect(api.activeId.value).toBeNull()

    failOn = null
    api.finish(payload({ status: 'finished', finished_at: '2026-12-28T16:05:00.000Z' }), result())
    await settle()

    expect(requests.filter(req => req.method === 'POST' && req.path === '/api/sessions')).toHaveLength(2)
    expect(requests.filter(req => req.path.endsWith('/finish'))).toHaveLength(1)
    expect(api.results.value).toHaveLength(1)
  })

  it('abandons the session in flight with a PATCH carrying status abandoned', async () => {
    signedIn(SIGNED_IN)
    const api = await mountSessions()
    api.begin()
    api.save(payload())
    await settle()
    const id = api.activeId.value!

    api.abandon(payload({ status: 'abandoned' }))
    await settle()

    const patches = requests.filter(req => req.method === 'PATCH')
    expect(patches).toHaveLength(1)
    expect((patches[0]!.body as SessionWritePayload).status).toBe('abandoned')
    expect(records.get(id)!.status).toBe('abandoned')
  })

  it('warns when the finish call fails', async () => {
    signedIn(SIGNED_IN)
    const api = await mountSessions()
    api.begin()
    api.save(payload())
    await settle()

    failOn = 'finish'
    api.finish(payload({ status: 'finished', finished_at: '2026-12-28T16:05:00.000Z' }), result())
    await settle()

    expect(api.warning.value).toBeTruthy()
    expect(api.results.value).toEqual([])
  })
})

describe('useGameSessions() — lists, resume record', () => {
  it('loads the unfinished games for the CONTINUE list', async () => {
    signedIn(SIGNED_IN)
    records.set('ses000000000001', { id: 'ses000000000001', status: 'playing', deck_name: 'Friends Trivia 6', game_type: 'one-for-one' })
    records.set('ses000000000002', { id: 'ses000000000002', status: 'abandoned', deck_name: 'Other' })
    const api = await mountSessions()

    await api.loadPlaying(true)

    const get = requests.find(req => req.method === 'GET' && req.path === '/api/sessions')
    expect(get?.query).toEqual({ status: 'playing' })
    expect(api.playing.value.map(row => row.id)).toEqual(['ses000000000001'])
  })

  it('does not refetch without force', async () => {
    signedIn(SIGNED_IN)
    const api = await mountSessions()
    await api.loadPlaying()
    await api.loadPlaying()
    expect(requests.filter(req => req.path === '/api/sessions' && req.method === 'GET')).toHaveLength(1)

    await api.loadPlaying(true)
    expect(requests.filter(req => req.path === '/api/sessions' && req.method === 'GET')).toHaveLength(2)
  })

  it('loads the game history from /api/results', async () => {
    signedIn(SIGNED_IN)
    results = [{
      id: 'res000000000001',
      session: 'ses000000000001',
      deck_name: 'Friends Trivia 6',
      game_type: 'one-for-one',
      started_at: '2026-12-28 16:00:00.000Z',
      finished_at: '2026-12-28 16:05:00.000Z',
      duration_seconds: 300,
      turns_played: 2,
      questions_played: 2,
      correct: 2,
      wrong: 0,
      unanswered: 0,
      players: [{ name: 'Alice', colour: '#F44336', asked: 2, correct: 2, wrong: 0 }]
    }]
    const api = await mountSessions()

    await api.loadResults(true)

    expect(api.results.value).toHaveLength(1)
    expect(api.results.value[0]).toMatchObject({ deckName: 'Friends Trivia 6', correct: 2, sessionId: 'ses000000000001' })
  })

  it('fetches one session record for a resume and returns null when it is gone', async () => {
    signedIn(SIGNED_IN)
    records.set('ses000000000001', { id: 'ses000000000001', status: 'playing', state: { v: 1, cards: [] } })
    const api = await mountSessions()

    const record = await api.fetchSession('ses000000000001')
    expect(record).toMatchObject({ id: 'ses000000000001', status: 'playing' })
    expect(requests[0]!.path).toBe('/api/sessions/ses000000000001')

    expect(await api.fetchSession('ses000000000404')).toBeNull()
    expect(await api.fetchSession('')).toBeNull()
  })

  it('a failed list load leaves the state untouched so the next mount retries', async () => {
    signedIn(SIGNED_IN)
    fetchMock.mockRejectedValue(new Error('offline'))
    const api = await mountSessions()

    await api.loadPlaying(true)
    expect(api.playing.value).toEqual([])

    fetchMock.mockImplementation(fakeApi)
    records.set('ses000000000001', { id: 'ses000000000001', status: 'playing', deck_name: 'Friends Trivia 6' })
    await api.loadPlaying()
    expect(api.playing.value.map(row => row.id)).toEqual(['ses000000000001'])
  })
})

describe('useGameSessions() — delete open games, flush, list upkeep', () => {
  it('deletes an open game (DELETE /api/sessions/:id) and drops it from the list', async () => {
    signedIn(SIGNED_IN)
    records.set('ses000000000001', { id: 'ses000000000001', status: 'playing', deck_name: 'Friends Trivia 6', game_type: 'one-for-one' })
    records.set('ses000000000002', { id: 'ses000000000002', status: 'playing', deck_name: 'Friends Trivia 6', game_type: 'one-for-one' })
    const api = await mountSessions()
    await api.loadPlaying(true)
    expect(api.playing.value).toHaveLength(2)

    const ok = await api.remove('ses000000000001')
    await settle()

    expect(ok).toBe(true)
    expect(requests.some(req => req.method === 'DELETE' && req.path === '/api/sessions/ses000000000001')).toBe(true)
    expect(records.has('ses000000000001')).toBe(false)
    expect(api.playing.value.map(row => row.id)).toEqual(['ses000000000002'])
  })

  it('warns and keeps the list when the delete fails', async () => {
    signedIn(SIGNED_IN)
    records.set('ses000000000001', { id: 'ses000000000001', status: 'playing', deck_name: 'Friends Trivia 6' })
    const api = await mountSessions()
    await api.loadPlaying(true)
    fetchMock.mockRejectedValueOnce(new Error('offline'))

    const ok = await api.remove('ses000000000001')

    expect(ok).toBe(false)
    expect(api.warning.value).toBeTruthy()
    expect(api.playing.value.map(row => row.id)).toEqual(['ses000000000001'])
  })

  it('flush() waits for the queued write to land', async () => {
    signedIn(SIGNED_IN)
    const api = await mountSessions()
    api.begin()
    api.save(payload({ current_turn: 1 }))
    await api.flush()

    expect(api.activeId.value).toBe('ses000000000001')
    expect(records.get('ses000000000001')!.current_turn).toBe(1)
  })

  it('finish() drops the finished game from CONTINUE and puts the result in history immediately', async () => {
    signedIn(SIGNED_IN)
    const api = await mountSessions()
    api.begin()
    api.save(payload())
    await settle()
    await api.loadPlaying(true)
    expect(api.playing.value).toHaveLength(1)

    api.finish(payload({ status: 'finished', finished_at: '2026-12-28T16:05:00.000Z' }), result())
    await settle()

    expect(api.playing.value).toEqual([])
    expect(api.results.value).toHaveLength(1)
    expect(api.results.value[0]).toMatchObject({ sessionId: api.activeId.value, correct: 2 })
  })

  it('abandon() drops the game from CONTINUE immediately', async () => {
    signedIn(SIGNED_IN)
    const api = await mountSessions()
    api.begin()
    api.save(payload())
    await settle()
    await api.loadPlaying(true)
    expect(api.playing.value).toHaveLength(1)

    api.abandon(payload({ status: 'abandoned' }))
    await settle()

    expect(api.playing.value).toEqual([])
  })
})