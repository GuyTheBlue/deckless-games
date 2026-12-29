/**
 * Integration — favourite (golden) decks through the REAL route handlers and
 * REAL PocketBase (kanban:t_f6304e3f@deckless-games).
 *
 * Verifies the new `decks.favourite` column round-trips through
 * POST /api/decks and PUT /api/decks/:id, that a PUT without the flag keeps
 * the star, and that a second player never sees the deck.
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

const CLEANUP_PREFIX = testPrefix('FAVOURITE')
const prefix = runPrefix('FAVOURITE')

let admin: PocketBase
let userA: TestUser
let userB: TestUser
let cookieA: Record<string, string>
let cookieB: Record<string, string>

let listHandler: Handler
let createHandler: Handler
let updateHandler: Handler

function deckBody(name: string, favourite?: boolean) {
  return {
    name,
    description: 'favourite fixture deck',
    mode: 'card-reading',
    ...(favourite === undefined ? {} : { favourite }),
    settings: {
      gameType: 'one-for-one',
      playerOrder: 'default',
      answersPerCard: 'single',
      questionsPerCard: 1,
      turns: 3,
      difficulty: 'all',
      playerMode: 'solo',
      playerCount: 1,
      playerNames: ['You'],
      playerColours: ['#F44336'],
      colours: ['#F44336'],
      slotTags: [['friends']],
      slotTitles: ['']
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

  userA = await createTestUser(admin, prefix)
  userB = await createTestUser(admin, prefix)
  cookieA = await sessionCookieFor(userA)
  cookieB = await sessionCookieFor(userB)
})

afterAll(async () => {
  await cleanTestRecordsByPrefix(admin, CLEANUP_PREFIX)
})

describe('decks.favourite — golden deck flag', () => {
  let deckId = ''

  it('creates a deck starred via POST /api/decks and returns favourite: true', async () => {
    const res = await request(cookieA, createHandler, { body: deckBody(`${prefix} golden`, true) })
    expect(res.status).toBe(200)

    const deck = res.body?.deck as Record<string, unknown>
    deckId = String(deck.id)
    expect(deck.favourite).toBe(true)

    const row = await admin.collection('decks').getOne(deckId)
    expect(row.favourite).toBe(true)
  })

  it('lists the starred deck back to its owner with the flag set', async () => {
    const res = await request(cookieA, listHandler)
    expect(res.status).toBe(200)

    const rows = res.body?.decks as Array<Record<string, unknown>>
    const row = rows.find(deck => deck.id === deckId)
    expect(row).toBeTruthy()
    expect(row!.favourite).toBe(true)
  })

  it('unstars via PUT and keeps the star when the flag is omitted', async () => {
    const unstarred = await request(cookieA, updateHandler, {
      params: { id: deckId },
      body: deckBody(`${prefix} golden`, false)
    })
    expect(unstarred.status).toBe(200)
    expect((unstarred.body?.deck as Record<string, unknown>).favourite).toBeUndefined()
    expect((await admin.collection('decks').getOne(deckId)).favourite).toBe(false)

    const restarred = await request(cookieA, updateHandler, {
      params: { id: deckId },
      body: deckBody(`${prefix} golden`, true)
    })
    expect(restarred.status).toBe(200)
    expect((restarred.body?.deck as Record<string, unknown>).favourite).toBe(true)

    // A PUT from a client that does not send the column must not clear the star.
    const omitted = await request(cookieA, updateHandler, {
      params: { id: deckId },
      body: deckBody(`${prefix} golden`)
    })
    expect(omitted.status).toBe(200)
    expect((omitted.body?.deck as Record<string, unknown>).favourite).toBe(true)
    expect((await admin.collection('decks').getOne(deckId)).favourite).toBe(true)
  })

  it('never shows the starred deck to another player', async () => {
    const res = await request(cookieB, listHandler)
    expect(res.status).toBe(200)
    const ids = (res.body?.decks as Array<{ id: string }>).map(deck => deck.id)
    expect(ids).not.toContain(deckId)
  })
})
