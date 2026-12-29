/**
 * Integration — game sessions end to end through the REAL route handlers
 * against REAL PocketBase: create → list → fetch → patch (turn 2) → resume →
 * finish (result row + upsert) → results → delete (cascade).
 *
 * A session is built with the app's own engine (`createCardReadingSession`,
 * `cardReadingPayload`, `cardReadingResult`) and resumed with
 * `resumeCardReading`, so the data written to PocketBase is the exact shape
 * the game writes in production.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type PocketBase from 'pocketbase'
import {
  cleanTestRecordsByPrefix,
  createTestUser,
  ensurePocketBase,
  makeQuestionBank,
  runPrefix,
  sessionCookieFor,
  testPrefix,
  type TestUser
} from './helpers'
import { installNitroShims, request, type Handler } from './nitro-shim'
import {
  createCardReadingSession,
  finishSession,
  goToCard,
  pickQuestion,
  revealAnswer,
  setMark
} from '../../layers/trivia/app/utils/card-reading'
import {
  cardReadingPayload,
  cardReadingResult,
  resumeCardReading,
  type SessionMeta
} from '../../layers/trivia/app/utils/session-records'

const CLEANUP_PREFIX = testPrefix('SESSIONS')
const prefix = runPrefix('SESSIONS')

const START = new Date('2026-12-28T16:00:00.000Z')
const END = new Date('2026-12-28T16:12:00.000Z')
const SLOT_TAGS = [['test-slot'], ['test-slot']]
const PLAYER_COLOURS = ['#F44336', '#2196F3']

let admin: PocketBase
let userA: TestUser
let userB: TestUser
let cookieA: Record<string, string>
let cookieB: Record<string, string>

let deckId = ''
let deckName = ''
const bank = makeQuestionBank(prefix, 8, ['test-slot'])
let meta: SessionMeta
const live = createCardReadingSession(bank, {
  name: 'Integration Sunday Night',
  questionsPerCard: 2,
  turns: 2,
  players: [{ name: 'Alice' }, { name: 'Bob' }],
  slotTags: SLOT_TAGS,
  slotTitles: ['Slot 1', 'Slot 2'],
  colours: PLAYER_COLOURS,
  now: START
})

let listHandler: Handler
let createHandler: Handler
let getHandler: Handler
let patchHandler: Handler
let deleteHandler: Handler
let finishHandler: Handler
let resultsHandler: Handler

let sessionId = ''
let turned = live

beforeAll(async () => {
  installNitroShims()
  admin = await ensurePocketBase()
  await cleanTestRecordsByPrefix(admin, CLEANUP_PREFIX)

  listHandler = (await import('../../server/api/sessions/index.get')).default as Handler
  createHandler = (await import('../../server/api/sessions/index.post')).default as Handler
  getHandler = (await import('../../server/api/sessions/[id].get')).default as Handler
  patchHandler = (await import('../../server/api/sessions/[id].patch')).default as Handler
  deleteHandler = (await import('../../server/api/sessions/[id].delete')).default as Handler
  finishHandler = (await import('../../server/api/sessions/[id]/finish.post')).default as Handler
  resultsHandler = (await import('../../server/api/results/index.get')).default as Handler

  userA = await createTestUser(admin, prefix)
  userB = await createTestUser(admin, prefix)
  cookieA = await sessionCookieFor(userA)
  cookieB = await sessionCookieFor(userB)

  // A deck owned by userA (created straight through PocketBase as the fixture).
  const deck = await admin.collection('decks').create({
    owner: userA.id,
    slug: '',
    name: `${prefix} deck`,
    description: 'integration sessions deck',
    mode: 'card-reading',
    game_type: 'one-for-one',
    questions_per_card: 2,
    turns: 2,
    difficulty: 'all',
    player_mode: 'group',
    player_count: 2,
    player_order: 'default',
    players: [{ name: 'Alice', colour: PLAYER_COLOURS[0] }, { name: 'Bob', colour: PLAYER_COLOURS[1] }],
    is_system: false
  })
  deckId = deck.id
  deckName = String(deck.name)

  meta = {
    deckId,
    deckName,
    difficulty: 'all',
    slotTags: SLOT_TAGS,
    playerColours: PLAYER_COLOURS
  }
})

afterAll(async () => {
  await cleanTestRecordsByPrefix(admin, CLEANUP_PREFIX)
})

describe('POST /api/sessions — create', () => {
  it('rejects an unauthenticated call with 401', async () => {
    const res = await request({}, createHandler, { body: cardReadingPayload(live, meta) })
    expect(res.status).toBe(401)
  })

  it('persists the dealt game with owner, resolved deck relation, pointers and snapshot', async () => {
    expect(live.cards).toHaveLength(2)

    const res = await request(cookieA, createHandler, { body: cardReadingPayload(live, meta) })
    expect(res.status).toBe(200)

    const session = res.body?.session as Record<string, unknown>
    expect(typeof session.id).toBe('string')
    sessionId = String(session.id)

    expect(session.owner).toBe(userA.id)
    expect(session.deck).toBe(deckId)
    expect(session.deck_name).toBe(deckName)
    expect(session.name).toBe('Integration Sunday Night')
    expect(session.status).toBe('playing')
    expect(session.game_type).toBe('one-for-one')
    expect(session.questions_per_card).toBe(2)
    expect(session.turns_planned).toBe(2)
    expect(session.reader_index).toBe(1)
    expect(session.current_turn).toBe(1)
    expect(session.players).toEqual([
      { name: 'Alice', colour: '#F44336' },
      { name: 'Bob', colour: '#2196F3' }
    ])
    const slotConfig = session.slot_config as { slotTitles: string[], slotTags: string[][] }
    expect(slotConfig.slotTitles.slice(0, 2)).toEqual(['Slot 1', 'Slot 2'])
    expect(slotConfig.slotTags.slice(0, 2)).toEqual(SLOT_TAGS)

    const state = session.state as { v: number, cards: Array<{ questions: Array<{ id: string }> }> }
    expect(state.v).toBe(1)
    expect(state.cards).toHaveLength(2)
    expect(state.cards[0]!.questions).toHaveLength(2)
    expect(session.started_at).toBeTruthy()
  })
})

describe('GET /api/sessions — list, fetch, resume', () => {
  it('lists the playing session as a light summary on the CONTINUE list', async () => {
    const res = await request(cookieA, listHandler)
    expect(res.status).toBe(200)
    expect(res.body?.status).toBe('playing')

    const rows = res.body?.sessions as Array<Record<string, unknown>>
    const row = rows.find(r => r.id === sessionId)
    expect(row).toMatchObject({
      id: sessionId,
      name: 'Integration Sunday Night',
      deckName,
      gameType: 'one-for-one',
      status: 'playing',
      players: ['Alice', 'Bob'],
      currentTurn: 1,
      turnsPlanned: 2,
      questionsPerCard: 2
    })
    // The list row never carries the resume snapshot.
    expect(row).not.toHaveProperty('state')
  })

  it('fetches the session record (snapshot included) and resumes it with the bank', async () => {
    const res = await request(cookieA, getHandler, { params: { id: sessionId } })
    expect(res.status).toBe(200)

    const record = res.body?.session as Record<string, unknown>
    expect(record.id).toBe(sessionId)
    expect(record.state).toBeTruthy()

    const resumed = resumeCardReading(record, bank)
    expect(resumed).not.toBeNull()
    expect(resumed!.session.name).toBe('Integration Sunday Night')
    expect(resumed!.config.name).toBe('Integration Sunday Night')
    expect(resumed!.session.cards).toHaveLength(2)
    expect(resumed!.session.players.map(p => p.name)).toEqual(['Alice', 'Bob'])
    expect(resumed!.config.questionsPerCard).toBe(2)
    expect(resumed!.config.slotTitles.slice(0, 2)).toEqual(['Slot 1', 'Slot 2'])
    expect(resumed!.session.cards[0]!.questions.map(q => q.question.id))
      .toEqual((record.state as { cards: Array<{ questions: Array<{ id: string }> }> }).cards[0]!.questions.map(q => q.id))
  })

  it('hides the session from another user (fetch 404, list empty)', async () => {
    const get = await request(cookieB, getHandler, { params: { id: sessionId } })
    expect(get.status).toBe(404)

    const list = await request(cookieB, listHandler)
    expect(list.status).toBe(200)
    expect((list.body?.sessions as Array<{ id: string }>).map(r => r.id)).not.toContain(sessionId)
  })
})

describe('PATCH /api/sessions/:id — advance a turn', () => {
  it('writes the turn-2 pointers and snapshot back to PocketBase', async () => {
    turned = setMark(revealAnswer(pickQuestion(goToCard(live, 1), 1)), 'correct')

    const res = await request(cookieA, patchHandler, {
      params: { id: sessionId },
      body: cardReadingPayload(turned, meta)
    })
    expect(res.status).toBe(200)

    const session = res.body?.session as Record<string, unknown>
    expect(session.current_turn).toBe(2)
    expect(session.current_question_index).toBe(2)
    expect(session.reader_index).toBe(2)

    const state = session.state as { cards: Array<{ pickedQuestionIndex: number | null, questions: Array<{ id: string, revealed: boolean, answerState: string }> }> }
    expect(state.cards[1]!.pickedQuestionIndex).toBe(1)
    expect(state.cards[1]!.questions[1]!.answerState).toBe('correct')
    expect(state.cards[1]!.questions[1]!.revealed).toBe(true)

    // …and it really landed (read it back).
    const stored = await request(cookieA, getHandler, { params: { id: sessionId } })
    expect((stored.body?.session as Record<string, unknown>).current_turn).toBe(2)
  })

  it('answers 400 when the body has no usable started_at', async () => {
    const res = await request(cookieA, patchHandler, {
      params: { id: sessionId },
      body: { ...cardReadingPayload(turned, meta), started_at: '' }
    })
    expect(res.status).toBe(400)
  })

  it('keeps the existing deck relation when the deck reference does not resolve', async () => {
    const res = await request(cookieA, patchHandler, {
      params: { id: sessionId },
      body: { ...cardReadingPayload(turned, meta), deck: `${prefix}-no-such-deck` }
    })
    expect(res.status).toBe(200)
    expect((res.body?.session as Record<string, unknown>).deck).toBe(deckId)
  })

  it('refuses another user\'s patch (404) and leaves the session untouched', async () => {
    const before = await admin.collection('game_sessions').getOne(sessionId)
    const res = await request(cookieB, patchHandler, {
      params: { id: sessionId },
      body: { ...cardReadingPayload(live, meta), current_turn: 9 }
    })
    expect(res.status).toBe(404)

    const after = await admin.collection('game_sessions').getOne(sessionId)
    expect(after.current_turn).toBe(before.current_turn)
  })

  it('rejects an unauthenticated patch with 401', async () => {
    const res = await request({}, patchHandler, { params: { id: sessionId }, body: cardReadingPayload(turned, meta) })
    expect(res.status).toBe(401)
  })
})

describe('POST /api/sessions/:id/finish — result row', () => {
  let finishedResult: Record<string, unknown>

  it('marks the session finished and creates exactly one game_results row', async () => {
    const finished = finishSession(
      setMark(revealAnswer(pickQuestion(goToCard(turned, 0), 0)), 'wrong'),
      END
    )
    const result = cardReadingResult(finished, meta)

    const res = await request(cookieA, finishHandler, {
      params: { id: sessionId },
      body: { session: cardReadingPayload(finished, meta), result }
    })
    expect(res.status).toBe(200)

    const session = res.body?.session as Record<string, unknown>
    expect(session.status).toBe('finished')
    expect(session.finished_at).toBeTruthy()

    const row = res.body?.result as Record<string, unknown>
    finishedResult = row
    expect(row.session).toBe(sessionId)
    expect(row.owner).toBe(userA.id)
    expect(row.name).toBe('Integration Sunday Night')
    expect(row.game_type).toBe('one-for-one')
    expect(row.turns_played).toBe(2)
    expect(row.questions_played).toBe(2)
    expect(row.correct).toBe(1)
    expect(row.wrong).toBe(1)
    expect(row.unanswered).toBe(0)
    expect(Array.isArray(row.players)).toBe(true)
    expect((row.players as Array<{ name: string }>)[0]!.name).toBe('Alice')

    const rows = await admin.collection('game_results').getFullList({
      filter: `session = "${sessionId}"`,
      requestKey: null
    })
    expect(rows).toHaveLength(1)
  })

  it('is idempotent — finishing again updates the same result row, never a second one', async () => {
    const finished = finishSession(
      setMark(revealAnswer(pickQuestion(goToCard(turned, 0), 0)), 'wrong'),
      END
    )
    const result = { ...cardReadingResult(finished, meta), correct: 2, wrong: 0 }

    const res = await request(cookieA, finishHandler, {
      params: { id: sessionId },
      body: { session: cardReadingPayload(finished, meta), result }
    })
    expect(res.status).toBe(200)
    expect((res.body?.result as Record<string, unknown>).id).toBe(finishedResult.id)

    const rows = await admin.collection('game_results').getFullList({
      filter: `session = "${sessionId}"`,
      requestKey: null
    })
    expect(rows).toHaveLength(1)
    expect(rows[0]!.correct).toBe(2)
  })

  it('removes the finished game from the CONTINUE list and shows it on results', async () => {
    const playing = await request(cookieA, listHandler, { query: { status: 'playing' } })
    expect(playing.status).toBe(200)
    expect((playing.body?.sessions as Array<{ id: string }>).map(r => r.id)).not.toContain(sessionId)

    const finishedList = await request(cookieA, listHandler, { query: { status: 'finished' } })
    expect(finishedList.status).toBe(200)
    const finishedIds = (finishedList.body?.sessions as Array<{ id: string }>).map(r => r.id)
    expect(finishedIds).toContain(sessionId)

    const results = await request(cookieA, resultsHandler)
    expect(results.status).toBe(200)
    const history = results.body?.results as Array<Record<string, unknown>>
    const row = history.find(r => r.sessionId === sessionId)
    expect(row).toMatchObject({
      sessionId,
      name: 'Integration Sunday Night',
      deckName,
      gameType: 'one-for-one',
      correct: 2,
      wrong: 0
    })
  })
})

describe('DELETE /api/sessions/:id — cascade', () => {
  it('rejects another user\'s delete (404) and unauthenticated delete (401)', async () => {
    const other = await request(cookieB, deleteHandler, { params: { id: sessionId } })
    expect(other.status).toBe(404)

    const anon = await request({}, deleteHandler, { params: { id: sessionId } })
    expect(anon.status).toBe(401)

    await admin.collection('game_sessions').getOne(sessionId)
  })

  it('deletes the owner\'s session, cascades its result row, and 404s afterwards', async () => {
    const res = await request(cookieA, deleteHandler, { params: { id: sessionId } })
    expect(res.status).toBe(200)
    expect(res.body?.ok).toBe(true)

    await expect(admin.collection('game_sessions').getOne(sessionId)).rejects.toThrow()
    const results = await admin.collection('game_results').getFullList({
      filter: `session = "${sessionId}"`,
      requestKey: null
    })
    expect(results).toHaveLength(0)

    const get = await request(cookieA, getHandler, { params: { id: sessionId } })
    expect(get.status).toBe(404)

    const again = await request(cookieA, deleteHandler, { params: { id: sessionId } })
    expect(again.status).toBe(404)
  })
})
