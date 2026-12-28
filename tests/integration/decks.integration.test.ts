/**
 * Integration — decks CRUD through the REAL route handlers
 * (GET/POST /api/decks, PUT/DELETE /api/decks/:id) against REAL PocketBase.
 *
 * Covers the ownership rules too: system decks are readable by everyone and
 * writable by nobody but the superuser; a custom deck is visible to and
 * editable by its owner only.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type PocketBase from 'pocketbase'
import {
  cleanTestRecordsByPrefix,
  createTestUser,
  ensurePocketBase,
  runPrefix,
  sessionCookieFor,
  testPrefix,
  type TestUser
} from './helpers'
import { installNitroShims, request, type Handler } from './nitro-shim'
import {
  createCardReadingSession,
  isDeckComplete,
  pickQuestion,
  scoreSummary,
  setMark
} from '../../layers/trivia/app/utils/card-reading'
import { cardReadingResult } from '../../layers/trivia/app/utils/session-records'
import type { Question } from '../../app/types/game'

const CLEANUP_PREFIX = testPrefix('DECKS')
const prefix = runPrefix('DECKS')
const slug = prefix.toLowerCase()

let admin: PocketBase
let friendTagId = ''
let userA: TestUser
let userB: TestUser
let cookieA: Record<string, string>
let cookieB: Record<string, string>
let systemDeckId = ''

let listHandler: Handler
let createHandler: Handler
let updateHandler: Handler
let deleteHandler: Handler

function deckBody(name: string, settings: Record<string, unknown> = {}) {
  return {
    name,
    description: 'integration deck',
    mode: 'card-reading',
    settings: {
      gameType: 'one-for-one',
      playerOrder: 'default',
      answersPerCard: 'single',
      questionsPerCard: 3,
      turns: 2,
      difficulty: 'all',
      playerMode: 'group',
      playerCount: 2,
      playerNames: ['Alice', 'Bob'],
      playerColours: ['#F44336', '#2196F3'],
      colours: ['#F44336', '#2196F3', '#4CAF50'],
      slotTags: [['friends'], [], ['friends']],
      slotTitles: ['Season 1', '', 'Season 2'],
      ...settings
    }
  }
}

beforeAll(async () => {
  installNitroShims()
  admin = await ensurePocketBase()
  await cleanTestRecordsByPrefix(admin, CLEANUP_PREFIX)

  listHandler = (await import('../../server/api/decks/index.get')).default as Handler
  createHandler = (await import('../../server/api/decks/index.post')).default as Handler
  updateHandler = (await import('../../server/api/decks/[id].put')).default as Handler
  deleteHandler = (await import('../../server/api/decks/[id].delete')).default as Handler

  const friendsTag = await admin.collection('tags').getFirstListItem('name = "friends"', { requestKey: null })
  friendTagId = friendsTag.id

  userA = await createTestUser(admin, prefix)
  userB = await createTestUser(admin, prefix)
  cookieA = await sessionCookieFor(userA)
  cookieB = await sessionCookieFor(userB)

  // A suite-owned system deck (ownerless, is_system = true) rows are seeded by
  // migrations, but creating our own keeps the assertions self-contained.
  const systemDeck = await admin.collection('decks').create({
    owner: '',
    slug: `${slug}-system`,
    name: `${prefix} system deck`,
    description: 'integration system deck',
    mode: 'card-reading',
    game_type: 'one-for-one',
    questions_per_card: 2,
    turns: 2,
    difficulty: 'all',
    player_mode: 'solo',
    player_count: 1,
    player_order: 'default',
    players: [],
    is_system: true
  })
  systemDeckId = systemDeck.id
  await admin.collection('deck_slots').create({
    deck: systemDeck.id,
    position: 1,
    colour: '#F44336',
    title: '',
    tags: []
  })
})

afterAll(async () => {
  await cleanTestRecordsByPrefix(admin, CLEANUP_PREFIX)
})

describe('GET /api/decks — list', () => {
  it('shows guests the system decks only (no custom decks)', async () => {
    const res = await request({}, listHandler)
    expect(res.status).toBe(200)
    expect(res.body?.authenticated).toBe(false)

    const decks = res.body?.decks as Array<{ id: string, name: string }>
    const ids = decks.map(d => d.id)
    // Seeded system deck (migrations) + our suite-owned system deck (id = slug).
    expect(ids).toContain('friends-6')
    expect(ids).toContain(`${slug}-system`)
    expect(decks.find(d => d.id === `${slug}-system`)?.name).toBe(`${prefix} system deck`)
  })
})

describe('POST /api/decks — create + list + ownership', () => {
  let createdDeckId = ''

  it('rejects an unauthenticated create with 401', async () => {
    const res = await request({}, createHandler, { body: deckBody(`${prefix} guest`) })
    expect(res.status).toBe(401)
  })

  it('creates a custom deck owned by the caller with its slot rows', async () => {
    const res = await request(cookieA, createHandler, { body: deckBody(`${prefix} deck`) })
    expect(res.status).toBe(200)

    const deck = res.body?.deck as {
      id: string
      name: string
      mode: string
      isDefault: boolean
      settings: {
        questionsPerCard: number
        turns: number
        gameType: string
        answersPerCard: string
        slotTags: string[][]
        slotTitles: string[]
        playerNames: string[]
      }
    }
    expect(deck.id).toMatch(/^[a-z0-9]{15}$/)
    expect(deck.name).toBe(`${prefix} deck`)
    expect(deck.mode).toBe('card-reading')
    expect(deck.isDefault).toBe(false)
    expect(deck.settings.questionsPerCard).toBe(3)
    expect(deck.settings.turns).toBe(2)
    expect(deck.settings.gameType).toBe('one-for-one')
    expect(deck.settings.answersPerCard).toBe('single')
    expect(deck.settings.slotTags[0]).toEqual(['friends'])
    expect(deck.settings.slotTitles[0]).toBe('Season 1')
    expect(deck.settings.playerNames[0]).toBe('Alice')
    createdDeckId = deck.id

    // Persisted in PocketBase: owner, no slug, 3 slot rows with relations.
    const record = await admin.collection('decks').getOne(createdDeckId)
    expect(record.owner).toBe(userA.id)
    expect(record.is_system).toBe(false)
    expect(record.slug).toBe('')
    expect(record.questions_per_card).toBe(3)
    expect(record.game_type).toBe('one-for-one')
    expect(record.answers_per_card).toBe('single')

    const slots = await admin.collection('deck_slots').getFullList({
      filter: `deck = "${createdDeckId}"`,
      sort: 'position',
      requestKey: null
    })
    expect(slots).toHaveLength(3)
    expect(slots.map(s => s.position)).toEqual([1, 2, 3])
    expect(slots[0]!.title).toBe('Season 1')
    expect(slots[0]!.tags).toEqual([friendTagId])
    expect(slots[1]!.tags).toEqual([])
  })

  it('returns the system decks plus the caller\'s own decks when signed in', async () => {
    const resA = await request(cookieA, listHandler)
    expect(resA.status).toBe(200)
    expect(resA.body?.authenticated).toBe(true)
    const idsA = (resA.body?.decks as Array<{ id: string }>).map(d => d.id)
    expect(idsA).toContain(createdDeckId)
    expect(idsA).toContain(`${slug}-system`)

    const resB = await request(cookieB, listHandler)
    expect(resB.status).toBe(200)
    const idsB = (resB.body?.decks as Array<{ id: string }>).map(d => d.id)
    expect(idsB).not.toContain(createdDeckId)
    expect(idsB).toContain(`${slug}-system`)
  })

  it('refuses another user\'s update and leaves the deck untouched', async () => {
    const res = await request(cookieB, updateHandler, {
      params: { id: createdDeckId },
      body: deckBody(`${prefix} hijacked`)
    })
    expect([403, 404]).toContain(res.status)

    const record = await admin.collection('decks').getOne(createdDeckId)
    expect(record.name).toBe(`${prefix} deck`)
  })

  it('updates the owner\'s deck in place and reconciles its slot rows', async () => {
    const res = await request(cookieA, updateHandler, {
      params: { id: createdDeckId },
      body: deckBody(`${prefix} deck v2`, {
        answersPerCard: 'multiple',
        questionsPerCard: 2,
        turns: 3,
        colours: ['#F44336', '#2196F3'],
        slotTitles: ['T1', 'T2'],
        slotTags: [[], ['friends']]
      })
    })
    expect(res.status).toBe(200)

    const deck = res.body?.deck as {
      name: string
      settings: {
        questionsPerCard: number
        turns: number
        answersPerCard: string
        slotTitles: string[]
        slotTags: string[][]
      }
    }
    expect(deck.name).toBe(`${prefix} deck v2`)
    expect(deck.settings.questionsPerCard).toBe(2)
    expect(deck.settings.turns).toBe(3)
    expect(deck.settings.answersPerCard).toBe('multiple')
    expect(deck.settings.slotTitles.slice(0, 2)).toEqual(['T1', 'T2'])
    expect(deck.settings.slotTags[0]).toEqual([])
    expect(deck.settings.slotTags[1]).toEqual(['friends'])

    const record = await admin.collection('decks').getOne(createdDeckId)
    expect(record.name).toBe(`${prefix} deck v2`)
    expect(record.turns).toBe(3)
    expect(record.answers_per_card).toBe('multiple')

    const slots = await admin.collection('deck_slots').getFullList({
      filter: `deck = "${createdDeckId}"`,
      sort: 'position',
      requestKey: null
    })
    expect(slots).toHaveLength(2)
    expect(slots.map(s => s.position)).toEqual([1, 2])
    expect(slots[0]!.title).toBe('T1')
    expect(slots[0]!.tags).toEqual([])
    expect(slots[1]!.title).toBe('T2')
    expect(slots[1]!.tags).toEqual([friendTagId])
  })

  it('refuses edits and deletes of a system deck (403)', async () => {
    const put = await request(cookieA, updateHandler, {
      params: { id: systemDeckId },
      body: deckBody(`${prefix} hacked system`)
    })
    expect(put.status).toBe(403)

    const del = await request(cookieA, deleteHandler, { params: { id: systemDeckId } })
    expect(del.status).toBe(403)

    const record = await admin.collection('decks').getOne(systemDeckId)
    expect(record.name).toBe(`${prefix} system deck`)
  })

  it('rejects unauthenticated update and delete with 401', async () => {
    const put = await request({}, updateHandler, { params: { id: createdDeckId }, body: deckBody(`${prefix} anon`) })
    expect(put.status).toBe(401)

    const del = await request({}, deleteHandler, { params: { id: createdDeckId } })
    expect(del.status).toBe(401)
  })

  it('refuses another user\'s delete and leaves the deck in place', async () => {
    const res = await request(cookieB, deleteHandler, { params: { id: createdDeckId } })
    expect([403, 404]).toContain(res.status)

    const record = await admin.collection('decks').getOne(createdDeckId)
    expect(record.name).toBe(`${prefix} deck v2`)
  })

  it('deletes the owner\'s deck, cascading its slots, and 404s afterwards', async () => {
    const res = await request(cookieA, deleteHandler, { params: { id: createdDeckId } })
    expect(res.status).toBe(200)
    expect(res.body?.ok).toBe(true)

    await expect(admin.collection('decks').getOne(createdDeckId)).rejects.toThrow()
    const slots = await admin.collection('deck_slots').getFullList({
      filter: `deck = "${createdDeckId}"`,
      requestKey: null
    })
    expect(slots).toHaveLength(0)

    const again = await request(cookieA, deleteHandler, { params: { id: createdDeckId } })
    expect(again.status).toBe(404)
  })
})

/* -------------------------------------------------------------------------- */
/* answers per card — the saved deck drives the deal (single vs multiple)      */
/* -------------------------------------------------------------------------- */

/** A small open-question bank the deal can draw from (ids are unique per pack). */
function flowBank(count: number): Question[] {
  return Array.from({ length: count }, (_, index) => ({
    id: `flow-q${index + 1}`,
    question: `Flow question ${index + 1}?`,
    answer: `Answer ${index + 1}`,
    difficulty: index % 3 === 0 ? 'easy' as const : index % 3 === 1 ? 'medium' as const : 'hard' as const,
    type: 'open' as const,
    options: null,
    tags: ['friends'],
    color: '#4CAF50'
  }))
}

/** Deterministic RNG so the deal is reproducible. */
function seededRng(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0
    return state / 0x100000000
  }
}

describe('answers per card — deck → deal → marks (single vs multiple)', () => {
  /** Create a deck through the API with the given answers-per-card setting. */
  async function savedDeck(answersPerCard: 'single' | 'multiple') {
    const res = await request(cookieA, createHandler, {
      body: deckBody(`${prefix} ${answersPerCard} answers`, {
        answersPerCard,
        questionsPerCard: 3,
        turns: 1
      })
    })
    expect(res.status).toBe(200)
    return res.body!.deck as {
      id: string
      settings: {
        answersPerCard: 'single' | 'multiple'
        questionsPerCard: number
        turns: number
        slotTags: string[][]
        colours: string[]
        slotTitles: string[]
      }
    }
  }

  /** Deal a session off a saved deck's settings, exactly like the play page does. */
  function dealFrom(deck: Awaited<ReturnType<typeof savedDeck>>) {
    return createCardReadingSession(flowBank(9), {
      questionsPerCard: deck.settings.questionsPerCard,
      turns: deck.settings.turns,
      answersPerCard: deck.settings.answersPerCard,
      slotTags: deck.settings.slotTags,
      colours: deck.settings.colours,
      slotTitles: deck.settings.slotTitles,
      players: [{ name: 'Alice' }],
      rng: seededRng(3)
    })
  }

  it('multiple: the deal freezes the setting and every question on the card can be marked', async () => {
    const deck = await savedDeck('multiple')
    expect(deck.settings.answersPerCard).toBe('multiple')

    let session = dealFrom(deck)
    expect(session.answersPerCard).toBe('multiple')
    expect(session.cards[0]?.questions).toHaveLength(3)

    session = setMark(pickQuestion(session, 0), 'correct')
    session = setMark(pickQuestion(session, 1), 'wrong')
    session = setMark(pickQuestion(session, 2), 'correct')

    expect(scoreSummary(session)).toEqual({ total: 3, correct: 2, wrong: 1, unanswered: 0 })
    expect(isDeckComplete(session)).toBe(true)

    const result = cardReadingResult(session, { deckId: deck.id, deckName: `${prefix} multiple answers` })
    expect(result.questions_played).toBe(3)
    expect(result.correct).toBe(2)
    expect(result.wrong).toBe(1)
    expect(result.turns_played).toBe(1)

    const del = await request(cookieA, deleteHandler, { params: { id: deck.id } })
    expect(del.status).toBe(200)
  })

  it('single: one mark per card — a second answer on the card replaces the first', async () => {
    const deck = await savedDeck('single')
    expect(deck.settings.answersPerCard).toBe('single')

    let session = dealFrom(deck)
    expect(session.answersPerCard).toBe('single')

    session = setMark(pickQuestion(session, 0), 'correct')
    session = setMark(pickQuestion(session, 1), 'wrong')

    expect(scoreSummary(session)).toEqual({ total: 1, correct: 0, wrong: 1, unanswered: 0 })
    expect(isDeckComplete(session)).toBe(true)

    const result = cardReadingResult(session, { deckId: deck.id, deckName: `${prefix} single answers` })
    expect(result.questions_played).toBe(1)
    expect(result.correct).toBe(0)
    expect(result.wrong).toBe(1)

    const del = await request(cookieA, deleteHandler, { params: { id: deck.id } })
    expect(del.status).toBe(200)
  })
})

