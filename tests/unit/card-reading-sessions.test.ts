// @vitest-environment nuxt
/**
 * Card-reading page ↔ PocketBase game sessions.
 *
 * Drives the real page: deal → the session row is created (POST /api/sessions)
 * with the resume snapshot; picking/revealing/marking → queued PATCHes carrying
 * the new pointers + snapshot; SEE FINAL SCORE → POST /api/sessions/:id/finish
 * with the result; EXIT mid-game → PATCH status abandoned.
 *
 * Only the /api/sessions + /api/results routes are mocked — the question bank
 * and decks go to the real endpoints, exactly as the page does in the app.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import { flushPromises } from '@vue/test-utils'
import { mountSuspended, mockNuxtImport } from '@nuxt/test-utils/runtime'
import CardReadingPage from '../../app/pages/game/card-reading.vue'
import {
  defaultCardReadingDecks,
  defaultCardReadingSettings,
  writeCardReadingSettings,
  writeCustomDecks
} from '../../layers/trivia/app/utils/card-reading-settings'
import type { DecksState } from '../../app/composables/useDecks'
import type { GameSessionsState } from '../../app/composables/useGameSessions'
import type { AuthUser } from '../../app/utils/pb-auth'
import type { ResultWritePayload, SessionWritePayload } from '../../layers/trivia/app/utils/session-records'

const { fetchMock } = vi.hoisted(() => ({ fetchMock: vi.fn() }))
mockNuxtImport('$fetch', () => fetchMock)

const SIGNED_IN: AuthUser = {
  id: 'user0000000001',
  email: 'player@example.com',
  name: 'Player One',
  avatar: '',
  verified: false
}

/** A session write body: a save payload, and — on a finish — its `session` + `result` halves. */
type WrittenBody = SessionWritePayload & {
  session: SessionWritePayload
  result: ResultWritePayload
}

interface Write {
  path: string
  method: string
  body: WrittenBody
}

/** The `$fetch` options the page hands over (the subset the fake reads). */
interface FetchOptions {
  method?: string
  body?: unknown
  query?: Record<string, unknown>
}

let writes: Write[] = []
let createdId = 0

/** The question bank hits real PocketBase; the session routes are faked here; the deck route is down (offline cache path). */
function fakeFetch(path: string, options: FetchOptions = {}) {
  const url = String(path)
  const method = String(options.method ?? 'GET').toUpperCase()

  if (url.startsWith('/api/sessions') || url.startsWith('/api/results')) {
    writes.push({ path: url, method, body: (options.body ?? {}) as WrittenBody })
    if (url === '/api/sessions' && method === 'POST') {
      createdId += 1
      return Promise.resolve({ session: { id: `ses${String(createdId).padStart(12, '0')}`, ...options.body } })
    }
    if (url.endsWith('/finish') && method === 'POST') {
      return Promise.resolve({ session: { id: 'ses000000000001', status: 'finished' }, result: { id: 'res000000000001' } })
    }
    if (url.startsWith('/api/sessions/') && method === 'PATCH') {
      return Promise.resolve({ session: { id: url.split('/').pop(), ...options.body } })
    }
    if (url === '/api/sessions' && method === 'GET') return Promise.resolve({ sessions: [] })
    if (url === '/api/results' && method === 'GET') return Promise.resolve({ results: [] })
    return Promise.resolve({})
  }

  // The question bank (absolute PocketBase URLs) — real fetch, query included.
  if (url.startsWith('http')) {
    const target = new URL(url)
    for (const [key, value] of Object.entries(options.query ?? {})) {
      if (value !== undefined && value !== null && value !== '') target.searchParams.set(key, String(value))
    }
    return globalThis.fetch(target.toString(), { method }).then(res => res.json())
  }

  // The decks route is down in this test → useDecks falls back to the local cache.
  return Promise.reject(new Error(`no handler for ${method} ${url}`))
}

let wrappers: Array<{ unmount: () => void }> = []

async function mountPage() {
  const wrapper = await mountSuspended(CardReadingPage)
  wrappers.push(wrapper)
  await vi.waitFor(() => {
    expect(wrapper.find('.gg-pick').exists()).toBe(true)
  }, { timeout: 15000 })
  return wrapper
}

function buttonWithText(wrapper: Awaited<ReturnType<typeof mountPage>>, text: string) {
  return wrapper.findAll('button').find(button => button.text().includes(text))
}

/** Click DEAL THE CARDS and confirm the deal dialog's CONTINUE (optional name). */
async function dealCards(wrapper: Awaited<ReturnType<typeof mountPage>>, name = '') {
  await wrapper.find('[aria-label="Deal the cards"]').trigger('click')
  await nextTick()
  if (name) {
    const all = Array.from(document.querySelectorAll<HTMLInputElement>('[data-deal-name]'))
    const input = all.at(-1)
    if (!input) throw new Error('deal dialog did not open')
    input.value = name
    input.dispatchEvent(new Event('input'))
    await nextTick()
  }
  const buttons = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-deal-continue]'))
  const confirm = buttons.at(-1)
  if (!confirm) throw new Error('deal dialog did not open')
  confirm.click()
  await nextTick()
}

/** A custom Free Play deck in this device's cache, one question on one card. */
function cacheFreePlayDeck() {
  writeCustomDecks(window.localStorage, [{
    id: 'custom-free-play-run',
    name: 'Free Play Run',
    description: '',
    mode: 'card-reading',
    settings: {
      ...defaultCardReadingSettings(),
      gameType: 'free-play',
      turns: 1,
      questionsPerCard: 1
    },
    createdAt: 1_700_000_000_000,
    updatedAt: 1_700_000_000_000
  }])
}

beforeEach(async () => {
  for (let i = 0; i < 4; i++) await flushPromises()
  // a mounted page keeps its watchers alive — never let an earlier test's page persist a later test's game
  for (const wrapper of wrappers) wrapper.unmount()
  wrappers = []
  fetchMock.mockReset()
  fetchMock.mockImplementation(fakeFetch)
  writes = []
  createdId = 0
  window.localStorage.clear()

  useState('gg-card-reading-settings').value = defaultCardReadingSettings()
  useState<boolean>('gg-card-reading-settings-hydrated').value = false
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
  useState<string | null>('gg-card-reading-playing-type').value = null
  useState<string | null>('gg-card-reading-active-deck').value = null
  useState('gg-card-reading-session').value = null
  useState('gg-card-reading-config').value = null
  useState('gg-free-play-session').value = null
  useState('gg-free-play-config').value = null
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
  useState<AuthUser | null>('gg-auth-user').value = SIGNED_IN

  writeCardReadingSettings(window.localStorage, defaultCardReadingSettings())
})

describe('card-reading page — session persistence', () => {
  it('creates the session on deal, patches every turn and finishes with a result', async () => {
    const wrapper = await mountPage()

    // Open the Friends Trivia 6 template (6 cards × 6 questions) and deal it.
    await wrapper.find('[aria-label="Open Friends Trivia 6"]').trigger('click')
    await nextTick()
    await dealCards(wrapper)

    // 1. the deal creates the session row with the resume snapshot
    await vi.waitFor(() => {
      expect(writes.filter(write => write.method === 'POST' && write.path === '/api/sessions')).toHaveLength(1)
    })
    const created = writes.find(write => write.method === 'POST' && write.path === '/api/sessions')!
    expect(created.body).toMatchObject({
      game_type: 'one-for-one',
      status: 'playing',
      questions_per_card: 6,
      turns_planned: 6,
      difficulty: 'all',
      deck: 'friends-6',
      deck_name: 'Friends Trivia 6',
      current_turn: 1,
      current_question_index: 1,
      reader_index: 1,
      answerer_index: 1,
      player_order: 'default',
      reader_mode: 'rotate'
    })
    expect(created.body.started_at).toBeTruthy()
    expect(created.body.state.v).toBe(1)
    expect(created.body.state.cards).toHaveLength(6)
    expect(created.body.state.cards[0].questions).toHaveLength(6)
    expect(created.body.state.cards[0].pickedQuestionIndex).toBeNull()
    expect(created.body.players).toHaveLength(1)

    // 2. every turn: pick the first question, reveal, mark it — each change patches
    for (let turn = 1; turn <= 6; turn++) {
      await wrapper.find('[aria-label="Pick question 1 on this card"]').trigger('click')
      await nextTick()
      await buttonWithText(wrapper, 'REVEAL ANSWER')!.trigger('click')
      await nextTick()
      await wrapper.find('[data-mark="correct"]').trigger('click')
      await nextTick()
      if (turn < 6) {
        await wrapper.find('[aria-label="Next turn"]').trigger('click')
        await nextTick()
      }
    }

    await vi.waitFor(() => {
      const patches = writes.filter(write => write.method === 'PATCH' && write.path === '/api/sessions/ses000000000001')
      const last = patches[patches.length - 1]?.body
      expect(last?.current_turn).toBe(6)
      expect(last?.state?.cards.every(card => card.questions[0]?.answerState === 'correct')).toBe(true)
    })
    const patches = writes.filter(write => write.method === 'PATCH' && write.path === '/api/sessions/ses000000000001')
    const lastPatch = patches[patches.length - 1]!.body
    expect(lastPatch.current_question_index).toBe(1)
    expect(lastPatch.game_type).toBe('one-for-one')
    expect(lastPatch.deck_name).toBe('Friends Trivia 6')
    expect(lastPatch.state.cards[0].pickedQuestionIndex).toBe(0)

    // 3. SEE FINAL SCORE finishes the session and writes the result row
    const finishButton = buttonWithText(wrapper, 'SEE FINAL SCORE')
    expect(finishButton).toBeTruthy()
    await finishButton!.trigger('click')
    await nextTick()
    await vi.waitFor(() => {
      expect(writes.some(write => write.path === '/api/sessions/ses000000000001/finish')).toBe(true)
    })
    const finish = writes.find(write => write.path === '/api/sessions/ses000000000001/finish')!
    expect(finish.method).toBe('POST')
    expect(finish.body.session).toMatchObject({ status: 'finished', game_type: 'one-for-one', current_turn: 6 })
    expect(finish.body.session.finished_at).toBeTruthy()
    expect(finish.body.result).toMatchObject({
      game_type: 'one-for-one',
      deck_name: 'Friends Trivia 6',
      correct: 6,
      wrong: 0,
      unanswered: 0,
      turns_played: 6,
      questions_played: 6
    })
    expect(finish.body.result.players[0]).toMatchObject({ correct: 6, wrong: 0, asked: 6 })
    expect(finish.body.result.duration_seconds).toBeGreaterThanOrEqual(0)
  })

  it('stores the game name typed in the deal dialog on the session and the result', async () => {
    const wrapper = await mountPage()

    await wrapper.find('[aria-label="Open Friends Trivia 6"]').trigger('click')
    await nextTick()
    await dealCards(wrapper, 'Sunday Night Trivia')
    await vi.waitFor(() => {
      expect(writes.some(write => write.method === 'POST' && write.path === '/api/sessions')).toBe(true)
    })
    const created = writes.find(write => write.method === 'POST' && write.path === '/api/sessions')!
    expect(created.body.name).toBe('Sunday Night Trivia')
    expect(created.body.deck_name).toBe('Friends Trivia 6')

    // The in-game title shows the custom name.
    expect(wrapper.find('[data-game-name]').text()).toBe('Sunday Night Trivia')

    // Finishing copies the name onto the result row.
    for (let turn = 1; turn <= 6; turn++) {
      await wrapper.find('[aria-label="Pick question 1 on this card"]').trigger('click')
      await nextTick()
      await buttonWithText(wrapper, 'REVEAL ANSWER')!.trigger('click')
      await nextTick()
      await wrapper.find('[data-mark="correct"]').trigger('click')
      await nextTick()
      if (turn < 6) {
        await wrapper.find('[aria-label="Next turn"]').trigger('click')
        await nextTick()
      }
    }
    await buttonWithText(wrapper, 'SEE FINAL SCORE')!.trigger('click')
    await nextTick()
    await vi.waitFor(() => {
      expect(writes.some(write => write.path === '/api/sessions/ses000000000001/finish')).toBe(true)
    })
    const finish = writes.find(write => write.path === '/api/sessions/ses000000000001/finish')!
    expect(finish.body.session.name).toBe('Sunday Night Trivia')
    expect(finish.body.result.name).toBe('Sunday Night Trivia')
  })

  it('abandons the session in flight on EXIT → DON\'T SAVE', async () => {
    const wrapper = await mountPage()

    await wrapper.find('[aria-label="Open Friends Trivia 6"]').trigger('click')
    await nextTick()
    await dealCards(wrapper)
    await vi.waitFor(() => {
      expect(writes.some(write => write.method === 'POST' && write.path === '/api/sessions')).toBe(true)
    })

    // EXIT asks SAVE GAME? — DON'T SAVE marks the session abandoned.
    await wrapper.find('[data-exit-game]').trigger('click')
    await nextTick()
    expect(document.querySelector('[data-exit-dialog]')?.textContent).toContain('SAVE GAME?')
    const discard = document.querySelector<HTMLButtonElement>('[data-exit-discard]')
    expect(discard).toBeTruthy()
    discard!.click()
    await nextTick()
    await flushPromises()

    await vi.waitFor(() => {
      const abandonPatches = writes.filter(write => write.method === 'PATCH' && write.path === '/api/sessions/ses000000000001')
      expect(abandonPatches.some(patch => patch.body.status === 'abandoned')).toBe(true)
    })
    // an abandoned game never writes a result
    expect(writes.some(write => write.path.endsWith('/finish'))).toBe(false)
  })

  it('EXIT → SAVE keeps the session playing (resumable), with no abandoned write', async () => {
    const wrapper = await mountPage()

    await wrapper.find('[aria-label="Open Friends Trivia 6"]').trigger('click')
    await nextTick()
    await dealCards(wrapper)
    await vi.waitFor(() => {
      expect(writes.some(write => write.method === 'POST' && write.path === '/api/sessions')).toBe(true)
    })

    await wrapper.find('[data-exit-game]').trigger('click')
    await nextTick()
    const save = document.querySelector<HTMLButtonElement>('[data-exit-save]')
    expect(save).toBeTruthy()
    save!.click()
    await nextTick()
    await flushPromises()

    await vi.waitFor(() => {
      const patches = writes.filter(write => write.method === 'PATCH' && write.path === '/api/sessions/ses000000000001')
      expect(patches.some(patch => patch.body.status === 'playing')).toBe(true)
    })
    const patches = writes.filter(write => write.method === 'PATCH' && write.path === '/api/sessions/ses000000000001')
    expect(patches.some(patch => patch.body.status === 'abandoned')).toBe(false)

    // back at the flow — the game page left the table
    await vi.waitFor(() => {
      expect(wrapper.find('[data-exit-game]').exists()).toBe(false)
    })
    expect(wrapper.find('.gg-pick').exists() || wrapper.find('.gg-deck').exists()).toBe(true)
  })

  it('allows several open games on the same deck (no one-active-game restriction)', async () => {
    const wrapper = await mountPage()

    // First game on Friends Trivia 6: deal, then EXIT → SAVE.
    await wrapper.find('[aria-label="Open Friends Trivia 6"]').trigger('click')
    await nextTick()
    await dealCards(wrapper)
    await vi.waitFor(() => {
      expect(writes.filter(write => write.method === 'POST' && write.path === '/api/sessions')).toHaveLength(1)
    })
    await wrapper.find('[data-exit-game]').trigger('click')
    await nextTick()
    document.querySelector<HTMLButtonElement>('[data-exit-save]')!.click()
    await nextTick()
    await flushPromises()

    // Second game on the SAME deck: deal again — a second session row is created.
    await wrapper.find('[aria-label="Open Friends Trivia 6"]').trigger('click')
    await nextTick()
    await dealCards(wrapper)
    await vi.waitFor(() => {
      expect(writes.filter(write => write.method === 'POST' && write.path === '/api/sessions')).toHaveLength(2)
    })
    const posts = writes.filter(write => write.method === 'POST' && write.path === '/api/sessions')
    expect(posts.every(post => post.body.deck === 'friends-6' && post.body.status === 'playing')).toBe(true)
  })

  it('persists a Free Play deal as game_type free-play', async () => {
    cacheFreePlayDeck()
    const wrapper = await mountPage()

    // the cached deck joins the picker once the deck list has loaded (offline path)
    await vi.waitFor(() => {
      expect(wrapper.find('[aria-label="Open Free Play Run"]').exists()).toBe(true)
    })
    await wrapper.find('[aria-label="Open Free Play Run"]').trigger('click')
    await nextTick()
    await dealCards(wrapper)

    await vi.waitFor(() => {
      expect(writes.some(write => write.method === 'POST' && write.path === '/api/sessions')).toBe(true)
    }, { timeout: 5000 })
    const created = writes.find(write => write.method === 'POST' && write.path === '/api/sessions')!
    expect(created.body).toMatchObject({
      game_type: 'free-play',
      status: 'playing',
      questions_per_card: 1,
      turns_planned: 1,
      deck_name: 'Free Play Run',
      reader_mode: 'stay',
      player_order: 'default'
    })
    expect(created.body.state.cards).toHaveLength(1)
    expect(created.body.state.cards[0].questions[0].answeredBy).toBeUndefined()
  })
})

/* -------------------------------------------------------------------------- */
/* Resume                                                                     */
/* -------------------------------------------------------------------------- */

const PB_URL = 'http://127.0.0.1:8090'

/** Real question ids off the bank the page loads — the snapshot resolves against them. */
async function bankQuestionIds(count: number): Promise<string[]> {
  const res = await globalThis.fetch(`${PB_URL}/api/collections/questions/records?perPage=${count}&sort=external_id&fields=external_id`)
  const data = await res.json() as { items?: Array<{ external_id?: string }> }
  return (data.items ?? []).map(item => String(item.external_id ?? '')).filter(Boolean)
}

/** A saved One for One game: two cards, card 1 marked correct, card 2 in play with a WRONG mark. */
function savedRecord(ids: string[]): Record<string, unknown> {
  return {
    id: 'ses000000000001',
    owner: SIGNED_IN.id,
    deck: 'deck00000000001',
    deck_name: 'Friends Trivia 6',
    game_type: 'one-for-one',
    status: 'playing',
    questions_per_card: 2,
    turns_planned: 2,
    difficulty: 'all',
    slot_config: { colours: ['#F44336', '#2196F3'], slotTitles: ['', ''], slotTags: [[], []] },
    players: [{ name: 'Alice', colour: '#F44336' }, { name: 'Bob', colour: '#2196F3' }],
    player_order: 'default',
    reader_mode: 'rotate',
    reader_index: 2,
    answerer_index: 1,
    current_turn: 2,
    current_question_index: 2,
    started_at: '2026-12-28 16:00:00.000Z',
    finished_at: '',
    state: {
      v: 1,
      cards: [
        {
          id: 'card-1',
          pickedQuestionIndex: 0,
          questions: [
            { id: ids[0], revealed: true, answerState: 'correct' },
            { id: ids[1], revealed: false, answerState: 'unanswered' }
          ]
        },
        {
          id: 'card-2',
          pickedQuestionIndex: 1,
          questions: [
            { id: ids[2], revealed: false, answerState: 'unanswered' },
            { id: ids[0], revealed: true, answerState: 'incorrect' }
          ]
        }
      ]
    }
  }
}

describe('card-reading page — resume from ?session=<id>', () => {
  it('rebuilds the game: card, reader, picked question and marks come back', async () => {
    const ids = await bankQuestionIds(3)
    expect(ids).toHaveLength(3)
    const record = savedRecord(ids)
    fetchMock.mockImplementation((path: string, options: FetchOptions = {}) => {
      if (path === '/api/sessions/ses000000000001' && String(options.method ?? 'GET').toUpperCase() === 'GET') {
        writes.push({ path, method: 'GET', body: {} as WrittenBody })
        return Promise.resolve({ session: record })
      }
      return fakeFetch(path, options)
    })

    const wrapper = await mountSuspended(CardReadingPage, { route: '/game/card-reading?session=ses000000000001' })
    wrappers.push(wrapper)

    await vi.waitFor(() => {
      expect(wrapper.find('[data-exit-game]').exists()).toBe(true)
    }, { timeout: 15000 })

    // card 2 of 2 is in play, Bob reads it (rotating reader, seat 2)
    expect(wrapper.text()).toContain('CARD 2 OF 2')
    expect(wrapper.text()).toContain('READER: Bob')
    // the picked question's WRONG mark came back and its answer is showing
    const wrong = wrapper.find('[data-mark="wrong"]')
    expect(wrong.exists()).toBe(true)
    expect(wrong.attributes('aria-pressed')).toBe('true')
    expect(wrapper.text()).toContain('ANSWER')

    // the restored game keeps patching the SAME record (no second session row)
    await vi.waitFor(() => {
      const patches = writes.filter(write => write.method === 'PATCH' && write.path === '/api/sessions/ses000000000001')
      expect(patches.length).toBeGreaterThanOrEqual(1)
    })
    const patch = writes.find(write => write.method === 'PATCH')!
    expect(patch.body).toMatchObject({
      game_type: 'one-for-one',
      current_turn: 2,
      deck_name: 'Friends Trivia 6',
      reader_index: 2
    })
    expect(patch.body.state.cards[0].questions[0]).toMatchObject({ answerState: 'correct', revealed: true })
    expect(patch.body.state.cards[1].questions[1]).toMatchObject({ answerState: 'incorrect', revealed: true })
    expect(writes.some(write => write.method === 'POST')).toBe(false)
  })

  it('says so instead of resuming when the snapshot no longer matches the bank', async () => {
    const record = savedRecord(['gone-001', 'gone-002', 'gone-003'])
    fetchMock.mockImplementation((path: string, options: FetchOptions = {}) => {
      if (path === '/api/sessions/ses000000000001') return Promise.resolve({ session: record })
      return fakeFetch(path, options)
    })

    const wrapper = await mountSuspended(CardReadingPage, { route: '/game/card-reading?session=ses000000000001' })
    wrappers.push(wrapper)

    await vi.waitFor(() => {
      expect(wrapper.find('[data-resume-note]').exists()).toBe(true)
    }, { timeout: 15000 })
    expect(wrapper.find('[data-resume-note]').text()).toContain('NO LONGER BE RESUMED')
    // still on the setup flow, not a broken table
    expect(wrapper.find('[data-exit-game]').exists()).toBe(false)
    expect(wrapper.find('.gg-pick').exists()).toBe(true)
  })

  it('says so when the session is gone', async () => {
    fetchMock.mockImplementation((path: string, options: FetchOptions = {}) => {
      if (path === '/api/sessions/ses000000000404') {
        return Promise.reject(Object.assign(new Error('not found'), { status: 404 }))
      }
      return fakeFetch(path, options)
    })

    const wrapper = await mountSuspended(CardReadingPage, { route: '/game/card-reading?session=ses000000000404' })
    wrappers.push(wrapper)

    await vi.waitFor(() => {
      expect(wrapper.find('[data-resume-note]').exists()).toBe(true)
    }, { timeout: 15000 })
    expect(wrapper.find('[data-resume-note]').text()).toContain('GAME NOT FOUND')
  })
})

describe('card-reading page — refresh mid-game', () => {
  it('auto-resumes the last open game from the stored pointer when there is no ?session query', async () => {
    const ids = await bankQuestionIds(3)
    const record = savedRecord(ids)
    fetchMock.mockImplementation((path: string, options: FetchOptions = {}) => {
      if (path === '/api/sessions/ses000000000001' && String(options.method ?? 'GET').toUpperCase() === 'GET') {
        return Promise.resolve({ session: record })
      }
      return fakeFetch(path, options)
    })
    window.localStorage.setItem('gg-open-session', 'ses000000000001')

    const wrapper = await mountSuspended(CardReadingPage)
    wrappers.push(wrapper)

    await vi.waitFor(() => {
      expect(wrapper.find('[data-exit-game]').exists()).toBe(true)
    }, { timeout: 15000 })

    // Back at card 2 of 2, Bob reading, the WRONG mark intact.
    expect(wrapper.text()).toContain('CARD 2 OF 2')
    expect(wrapper.text()).toContain('READER: Bob')
    expect(wrapper.find('[data-mark="wrong"]').attributes('aria-pressed')).toBe('true')
  })

  it('drops a stored pointer that no longer points at an open game', async () => {
    const ids = await bankQuestionIds(3)
    const record = { ...savedRecord(ids), status: 'abandoned' }
    fetchMock.mockImplementation((path: string, options: FetchOptions = {}) => {
      if (path === '/api/sessions/ses000000000001') return Promise.resolve({ session: record })
      return fakeFetch(path, options)
    })
    window.localStorage.setItem('gg-open-session', 'ses000000000001')

    const wrapper = await mountSuspended(CardReadingPage)
    wrappers.push(wrapper)

    await vi.waitFor(() => {
      expect(wrapper.find('.gg-pick').exists()).toBe(true)
    }, { timeout: 15000 })
    expect(wrapper.find('[data-exit-game]').exists()).toBe(false)
    expect(window.localStorage.getItem('gg-open-session')).toBeNull()
  })
})