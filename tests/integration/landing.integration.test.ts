/**
 * Integration — what the landing page reads: the CONTINUE list
 * (GET /api/sessions?status=playing), the GAME HISTORY list (GET /api/results)
 * and the resume target (GET /api/sessions/:id) — all through the REAL
 * handlers against REAL PocketBase.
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
  pickQuestion,
  revealAnswer,
  setMark
} from '../../layers/trivia/app/utils/card-reading'
import {
  cardReadingPayload,
  cardReadingResult,
  type SessionMeta
} from '../../layers/trivia/app/utils/session-records'

const CLEANUP_PREFIX = testPrefix('LANDING')
const prefix = runPrefix('LANDING')

const START = new Date('2026-12-28T17:00:00.000Z')
const END = new Date('2026-12-28T17:05:00.000Z')
const SLOT_TAGS = [['test-slot'], ['test-slot']]
const PLAYER_COLOURS = ['#F44336', '#2196F3']
const BANK = makeQuestionBank(prefix, 8, ['test-slot'])

let admin: PocketBase
let userA: TestUser
let userB: TestUser
let cookieA: Record<string, string>
let cookieB: Record<string, string>
let meta: SessionMeta

let listSessionsHandler: Handler
let createSessionHandler: Handler
let getSessionHandler: Handler
let finishSessionHandler: Handler
let resultsHandler: Handler

let playingId = ''
let finishedId = ''

beforeAll(async () => {
  installNitroShims()
  admin = await ensurePocketBase()
  await cleanTestRecordsByPrefix(admin, CLEANUP_PREFIX)

  listSessionsHandler = (await import('../../server/api/sessions/index.get')).default as Handler
  createSessionHandler = (await import('../../server/api/sessions/index.post')).default as Handler
  getSessionHandler = (await import('../../server/api/sessions/[id].get')).default as Handler
  finishSessionHandler = (await import('../../server/api/sessions/[id]/finish.post')).default as Handler
  resultsHandler = (await import('../../server/api/results/index.get')).default as Handler

  userA = await createTestUser(admin, prefix)
  userB = await createTestUser(admin, prefix)
  cookieA = await sessionCookieFor(userA)
  cookieB = await sessionCookieFor(userB)

  const deck = await admin.collection('decks').create({
    owner: userA.id,
    slug: '',
    name: `${prefix} deck`,
    description: 'landing fixture deck',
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
  meta = {
    deckId: deck.id,
    deckName: String(deck.name),
    difficulty: 'all',
    slotTags: SLOT_TAGS,
    playerColours: PLAYER_COLOURS
  }

  const build = () => createCardReadingSession(BANK, {
    questionsPerCard: 2,
    turns: 2,
    players: [{ name: 'Alice' }, { name: 'Bob' }],
    slotTags: SLOT_TAGS,
    slotTitles: ['Slot 1', 'Slot 2'],
    colours: PLAYER_COLOURS,
    now: START
  })

  // 1. A game still in progress (the CONTINUE list).
  const playing = build()
  const createdPlaying = await request(cookieA, createSessionHandler, {
    body: cardReadingPayload(playing, meta)
  })
  playingId = String((createdPlaying.body?.session as { id: string }).id)

  // 2. A finished game (the GAME HISTORY list).
  const toFinish = setMark(revealAnswer(pickQuestion(build(), 0)), 'correct')
  const createdFinished = await request(cookieA, createSessionHandler, {
    body: cardReadingPayload(toFinish, meta)
  })
  finishedId = String((createdFinished.body?.session as { id: string }).id)

  const finished = finishSession(toFinish, END)
  const finishRes = await request(cookieA, finishSessionHandler, {
    params: { id: finishedId },
    body: { session: cardReadingPayload(finished, meta), result: cardReadingResult(finished, meta) }
  })
  if (finishRes.status !== 200) {
    throw new Error(`landing fixture: finish failed ${finishRes.status} ${finishRes.statusMessage}`)
  }
})

afterAll(async () => {
  await cleanTestRecordsByPrefix(admin, CLEANUP_PREFIX)
})

describe('landing — auth guards', () => {
  it('answers 401 to guests on both the session list and the results history', async () => {
    const sessions = await request({}, listSessionsHandler)
    expect(sessions.status).toBe(401)

    const results = await request({}, resultsHandler)
    expect(results.status).toBe(401)
  })
})

describe('landing — CONTINUE list (sessions)', () => {
  it('lists only unfinished games by default, with the resume summary shape', async () => {
    const res = await request(cookieA, listSessionsHandler)
    expect(res.status).toBe(200)
    expect(res.body?.status).toBe('playing')

    const rows = res.body?.sessions as Array<Record<string, unknown>>
    const ids = rows.map(r => r.id)
    expect(ids).toContain(playingId)
    expect(ids).not.toContain(finishedId)

    const row = rows.find(r => r.id === playingId)!
    expect(row).toMatchObject({
      id: playingId,
      deckName: meta.deckName,
      gameType: 'one-for-one',
      status: 'playing',
      players: ['Alice', 'Bob'],
      currentTurn: 1,
      turnsPlanned: 2,
      questionsPerCard: 2
    })
  })

  it('widens with ?status=all and narrows with ?status=finished', async () => {
    const all = await request(cookieA, listSessionsHandler, { query: { status: 'all' } })
    expect(all.status).toBe(200)
    const allIds = (all.body?.sessions as Array<{ id: string }>).map(r => r.id)
    expect(allIds).toContain(playingId)
    expect(allIds).toContain(finishedId)

    const finishedOnly = await request(cookieA, listSessionsHandler, { query: { status: 'finished' } })
    expect(finishedOnly.status).toBe(200)
    const finishedIds = (finishedOnly.body?.sessions as Array<{ id: string }>).map(r => r.id)
    expect(finishedIds).toContain(finishedId)
    expect(finishedIds).not.toContain(playingId)
  })

  it('serves the resume target (GET /api/sessions/:id) with the snapshot', async () => {
    const res = await request(cookieA, getSessionHandler, { params: { id: playingId } })
    expect(res.status).toBe(200)

    const record = res.body?.session as Record<string, unknown>
    expect(record.id).toBe(playingId)
    const state = record.state as { v: number, cards: unknown[] }
    expect(state.v).toBe(1)
    expect(state.cards).toHaveLength(2)
  })
})

describe('landing — GAME HISTORY (results)', () => {
  it('lists the finished game in the history shape', async () => {
    const res = await request(cookieA, resultsHandler)
    expect(res.status).toBe(200)

    const rows = res.body?.results as Array<Record<string, unknown>>
    const row = rows.find(r => r.sessionId === finishedId)
    expect(row).toBeTruthy()
    expect(row).toMatchObject({
      sessionId: finishedId,
      deckName: meta.deckName,
      gameType: 'one-for-one',
      turnsPlayed: 1,
      correct: 1,
      wrong: 0,
      unanswered: 1
    })
    const seats = row!.players as Array<{ name: string, asked: number, correct: number, wrong: number }>
    // Reader for card 0 is seat 0 (Alice), so the answering seat (Bob) gets the mark.
    expect(seats[0]).toMatchObject({ name: 'Alice', correct: 0, asked: 0 })
    expect(seats[1]).toMatchObject({ name: 'Bob', correct: 1, asked: 1 })
    // The still-playing game is not in the history.
    expect(rows.map(r => r.sessionId)).not.toContain(playingId)
  })

  it('shows another user neither the session list nor the history', async () => {
    const sessions = await request(cookieB, listSessionsHandler, { query: { status: 'all' } })
    expect(sessions.status).toBe(200)
    expect(sessions.body?.sessions).toEqual([])

    const results = await request(cookieB, resultsHandler)
    expect(results.status).toBe(200)
    expect(results.body?.results).toEqual([])
  })
})
