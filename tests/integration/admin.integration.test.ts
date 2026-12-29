/**
 * Integration — the admin area: /api/admin/* route handlers + the users.role
 * gate + the PocketBase role-escalation hook, against a REAL PocketBase
 * (kanban:t_06b92687@deckless-games).
 *
 * Covers:
 *   - 401 for anonymous callers, 403 for signed-in players, 200 for admins
 *   - role changes (promote / demote) and the role RE-READ from PocketBase
 *     (a stale cookie cannot keep admin access after a demotion)
 *   - admin self-protection (cannot demote / delete themselves)
 *   - user delete, deck edit/delete (system decks included), question
 *     create/edit/delete + validation, sessions/results listing across users
 *   - the PocketBase hook: a player cannot PATCH their own role=admin, and a
 *     self-registered account with role=admin is forced to role=player
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type PocketBase from 'pocketbase'
import {
  cleanTestRecordsByPrefix,
  clientForUser,
  createTestUser,
  ensurePocketBase,
  newPocketBaseClient,
  runPrefix,
  sessionCookieFor,
  testPrefix,
  TEST_EMAIL_DOMAIN
} from './helpers'
import type { TestUser } from './helpers'
import { installNitroShims, request, type Handler } from './nitro-shim'

const CLEANUP_PREFIX = testPrefix('ADMIN')
const prefix = runPrefix('ADMIN')

let admin: PocketBase
let adminUser: TestUser
let playerUser: TestUser
let extraUser: TestUser
let adminJar: Record<string, string>
let playerJar: Record<string, string>
let extraJar: Record<string, string>

let packId = ''
let tagId = ''
let testDeckId = ''
let systemDeckId = ''
let sessionId = ''

const handlers: Record<string, Handler> = {}

beforeAll(async () => {
  installNitroShims()
  admin = await ensurePocketBase()
  await cleanTestRecordsByPrefix(admin, CLEANUP_PREFIX)

  adminUser = await createTestUser(admin, prefix, { role: 'admin' })
  playerUser = await createTestUser(admin, prefix, { role: 'player' })
  extraUser = await createTestUser(admin, prefix, { role: 'player' })

  adminJar = await sessionCookieFor(adminUser)
  playerJar = await sessionCookieFor(playerUser)
  extraJar = await sessionCookieFor(extraUser)

  handlers.usersList = (await import('../../server/api/admin/users/index.get')).default as Handler
  handlers.userPatch = (await import('../../server/api/admin/users/[id].patch')).default as Handler
  handlers.userDelete = (await import('../../server/api/admin/users/[id].delete')).default as Handler
  handlers.decksList = (await import('../../server/api/admin/decks/index.get')).default as Handler
  handlers.deckPatch = (await import('../../server/api/admin/decks/[id].patch')).default as Handler
  handlers.deckDelete = (await import('../../server/api/admin/decks/[id].delete')).default as Handler
  handlers.questionsList = (await import('../../server/api/admin/questions/index.get')).default as Handler
  handlers.questionsCreate = (await import('../../server/api/admin/questions/index.post')).default as Handler
  handlers.questionPatch = (await import('../../server/api/admin/questions/[id].patch')).default as Handler
  handlers.questionDelete = (await import('../../server/api/admin/questions/[id].delete')).default as Handler
  handlers.sessionsList = (await import('../../server/api/admin/sessions/index.get')).default as Handler
  handlers.resultsList = (await import('../../server/api/admin/results/index.get')).default as Handler

  // Fixtures: a test pack + tag (question writes need both relations).
  const pack = await admin.collection('packs').create({
    name: `${prefix} Pack`,
    slug: `${prefix.toLowerCase()}-pack`,
    content_type: 'tv'
  })
  packId = pack.id
  const tag = await admin.collection('tags').create({
    name: `${prefix.toLowerCase()}-tag`,
    label: `${prefix} Tag`,
    category: 'pack'
  })
  tagId = tag.id

  // Fixtures: a custom deck (owned by the player) + a system deck.
  const customDeck = await admin.collection('decks').create({
    owner: playerUser.id,
    name: `${prefix} Deck`,
    description: 'integration fixture deck',
    mode: 'card-reading',
    game_type: 'one-for-one',
    questions_per_card: 2,
    turns: 2,
    difficulty: 'all',
    player_mode: 'solo',
    player_count: 1,
    player_order: 'default',
    is_system: false
  })
  testDeckId = customDeck.id
  for (const position of [1, 2]) {
    await admin.collection('deck_slots').create({
      deck: customDeck.id,
      position,
      colour: position === 1 ? '#F44336' : '#2196F3',
      title: ''
    })
  }

  const systemDeck = await admin.collection('decks').create({
    slug: `${prefix.toLowerCase()}-system`,
    name: `${prefix} System Deck`,
    description: 'integration system deck fixture',
    mode: 'card-reading',
    game_type: 'one-for-one',
    questions_per_card: 1,
    turns: 1,
    difficulty: 'all',
    player_mode: 'solo',
    player_count: 1,
    player_order: 'default',
    is_system: true
  })
  systemDeckId = systemDeck.id
  await admin.collection('deck_slots').create({
    deck: systemDeck.id,
    position: 1,
    colour: '#F44336',
    title: ''
  })

  // Fixtures: a game session + result owned by the player.
  const session = await admin.collection('game_sessions').create({
    owner: playerUser.id,
    deck_name: `${prefix} Deck`,
    game_type: 'one-for-one',
    status: 'finished',
    questions_per_card: 1,
    turns_planned: 1,
    difficulty: 'all',
    player_order: 'default',
    reader_mode: 'rotate',
    reader_index: 1,
    answerer_index: 1,
    current_turn: 1,
    current_question_index: 1,
    started_at: '2026-12-28 10:00:00.000Z',
    finished_at: '2026-12-28 10:05:00.000Z'
  })
  sessionId = session.id
  await admin.collection('game_results').create({
    session: session.id,
    owner: playerUser.id,
    deck_name: `${prefix} Deck`,
    game_type: 'one-for-one',
    started_at: '2026-12-28 10:00:00.000Z',
    finished_at: '2026-12-28 10:05:00.000Z',
    duration_seconds: 300,
    turns_played: 1,
    questions_played: 1,
    correct: 1,
    wrong: 0,
    unanswered: 0
  })
})

afterAll(async () => {
  await cleanTestRecordsByPrefix(admin, CLEANUP_PREFIX)
})

describe('admin gate — anonymous vs player vs admin', () => {
  const protectedGets: [string, string][] = [
    ['usersList', '/api/admin/users'],
    ['decksList', '/api/admin/decks'],
    ['questionsList', '/api/admin/questions'],
    ['sessionsList', '/api/admin/sessions'],
    ['resultsList', '/api/admin/results']
  ]

  it('answers 401 to anonymous callers on every admin endpoint', async () => {
    for (const [name] of protectedGets) {
      const res = await request({}, handlers[name]!)
      expect(res.status, name).toBe(401)
    }
    const post = await request({}, handlers.questionsCreate!, { body: {} })
    expect(post.status).toBe(401)
  })

  it('answers 403 to a signed-in player on every admin endpoint', async () => {
    for (const [name] of protectedGets) {
      const res = await request({ ...playerJar }, handlers[name]!)
      expect(res.status, name).toBe(403)
    }
    const post = await request({ ...playerJar }, handlers.questionsCreate!, { body: {} })
    expect(post.status).toBe(403)
    const patch = await request({ ...playerJar }, handlers.userPatch!, { params: { id: playerUser.id }, body: { role: 'admin' } })
    expect(patch.status).toBe(403)
  })

  it('lists every user for an admin, with roles', async () => {
    const res = await request({ ...adminJar }, handlers.usersList!)
    expect(res.status).toBe(200)
    const users = res.body?.users as { id: string, email: string, role: string }[]
    expect(users.some(user => user.id === adminUser.id && user.role === 'admin')).toBe(true)
    expect(users.some(user => user.id === playerUser.id && user.role === 'player')).toBe(true)
    expect(JSON.stringify(users)).not.toContain('password')
    expect(JSON.stringify(users)).not.toContain('tokenKey')
  })
})

describe('role management', () => {
  it('re-reads the role from PocketBase: a demoted admin loses access even with an old cookie', async () => {
    // extraUser was created as player → cookie issued while player.
    const before = await request({ ...extraJar }, handlers.usersList!)
    expect(before.status).toBe(403)

    // Promote them: the same (stale) cookie now passes — role comes from the DB.
    const promote = await request({ ...adminJar }, handlers.userPatch!, {
      params: { id: extraUser.id },
      body: { role: 'admin' }
    })
    expect(promote.status).toBe(200)
    expect((promote.body?.user as { role: string }).role).toBe('admin')

    const allowed = await request({ ...extraJar }, handlers.usersList!)
    expect(allowed.status).toBe(200)

    // Demote them again: the cookie still says admin, but the DB says player → 403.
    const demote = await request({ ...adminJar }, handlers.userPatch!, {
      params: { id: extraUser.id },
      body: { role: 'player' }
    })
    expect(demote.status).toBe(200)
    expect((demote.body?.user as { role: string }).role).toBe('player')

    const denied = await request({ ...extraJar }, handlers.usersList!)
    expect(denied.status).toBe(403)
  })

  it('rejects an invalid role with 400', async () => {
    const res = await request({ ...adminJar }, handlers.userPatch!, {
      params: { id: extraUser.id },
      body: { role: 'superuser' }
    })
    expect(res.status).toBe(400)
  })

  it('refuses to let an admin demote or delete themselves', async () => {
    const demoteSelf = await request({ ...adminJar }, handlers.userPatch!, {
      params: { id: adminUser.id },
      body: { role: 'player' }
    })
    expect(demoteSelf.status).toBe(400)

    const deleteSelf = await request({ ...adminJar }, handlers.userDelete!, {
      params: { id: adminUser.id }
    })
    expect(deleteSelf.status).toBe(400)
  })

  it('deletes a user account', async () => {
    const doomed = await createTestUser(admin, prefix, { role: 'player' })
    const res = await request({ ...adminJar }, handlers.userDelete!, { params: { id: doomed.id } })
    expect(res.status).toBe(200)
    expect(res.body).toMatchObject({ ok: true, id: doomed.id })

    const gone = await admin.collection('users').getOne(doomed.id).catch(() => null)
    expect(gone).toBeNull()
  })
})

describe('PocketBase users.role hook — no self-promotion', () => {
  it('a player PATCHing their own role to admin is rejected with 403', async () => {
    const playerClient = await clientForUser(playerUser)
    let status = 0
    try {
      await playerClient.collection('users').update(playerUser.id, { role: 'admin' })
    }
    catch (err) {
      status = (err as { status?: number }).status ?? 0
    }
    expect(status).toBe(403)

    const stored = await admin.collection('users').getOne(playerUser.id)
    expect(stored.role).toBe('player')
  })

  it('a non-superuser editing their own name still works', async () => {
    const playerClient = await clientForUser(playerUser)
    const updated = await playerClient.collection('users').update(playerUser.id, { name: `${prefix} Renamed Player` })
    expect(updated.name).toBe(`${prefix} Renamed Player`)
    expect(updated.role).toBe('player')
  })

  it('a self-registered account asking for role=admin is forced to player', async () => {
    const anon = await newPocketBaseClient()
    const email = `${prefix.toLowerCase()}-sneaky@${TEST_EMAIL_DOMAIN}`
    const password = 'GgTestUser123!'
    const created = await anon.collection('users').create({
      email,
      password,
      passwordConfirm: password,
      name: `${prefix} Sneaky`,
      role: 'admin'
    })
    expect(created.role).toBe('player')
  })
})

describe('admin decks', () => {
  it('lists all decks (system + custom) with recordId, isSystem and owner details', async () => {
    const res = await request({ ...adminJar }, handlers.decksList!)
    expect(res.status).toBe(200)
    const decks = res.body?.decks as { recordId: string, name: string, isSystem: boolean, ownerEmail: string }[]
    const custom = decks.find(deck => deck.recordId === testDeckId)
    const system = decks.find(deck => deck.recordId === systemDeckId)
    expect(custom).toMatchObject({ isSystem: false, ownerEmail: playerUser.email })
    expect(system).toMatchObject({ isSystem: true })
  })

  it('edits a system deck (name, turns, per-card) and keeps is_system + slug', async () => {
    const before = await admin.collection('decks').getOne(systemDeckId)
    const res = await request({ ...adminJar }, handlers.deckPatch!, {
      params: { id: systemDeckId },
      body: {
        name: `${prefix} System Deck Edited`,
        description: 'edited by admin',
        mode: 'card-reading',
        settings: {
          gameType: 'one-for-one',
          playerOrder: 'default',
          questionsPerCard: 2,
          turns: 3,
          difficulty: 'hard',
          playerMode: 'solo',
          playerCount: 1
        }
      }
    })
    expect(res.status).toBe(200)
    const deck = res.body?.deck as { recordId: string, name: string, isSystem: boolean, slug: string, settings: { turns: number, questionsPerCard: number, difficulty: string } }
    expect(deck).toMatchObject({
      recordId: systemDeckId,
      name: `${prefix} System Deck Edited`,
      isSystem: true,
      slug: `${prefix.toLowerCase()}-system`
    })
    expect(deck.settings).toMatchObject({ turns: 3, questionsPerCard: 2, difficulty: 'hard' })

    const stored = await admin.collection('decks').getOne(systemDeckId)
    expect(stored.is_system).toBe(true)
    expect(stored.slug).toBe(before.slug)
    expect(stored.owner).toBe('')
    // Slot rows were reconciled up to the new 2-per-card count.
    const slots = await admin.collection('deck_slots').getFullList({ filter: `deck = "${systemDeckId}"` })
    expect(slots.length).toBe(2)
  })

  it('edits a custom deck and deletes it', async () => {
    const patch = await request({ ...adminJar }, handlers.deckPatch!, {
      params: { id: testDeckId },
      body: {
        name: `${prefix} Deck Edited`,
        description: 'admin edit',
        mode: 'card-reading',
        settings: {
          gameType: 'free-play',
          playerOrder: 'default',
          questionsPerCard: 1,
          turns: 4,
          difficulty: 'medium',
          playerMode: 'solo',
          playerCount: 1
        }
      }
    })
    expect(patch.status).toBe(200)
    expect((patch.body?.deck as { name: string }).name).toBe(`${prefix} Deck Edited`)

    const remove = await request({ ...adminJar }, handlers.deckDelete!, { params: { id: testDeckId } })
    expect(remove.status).toBe(200)
    expect(remove.body).toMatchObject({ ok: true, id: testDeckId })
    const gone = await admin.collection('decks').getOne(testDeckId).catch(() => null)
    expect(gone).toBeNull()
    const slots = await admin.collection('deck_slots').getFullList({ filter: `deck = "${testDeckId}"` })
    expect(slots.length).toBe(0)
  })

  it('deletes the system deck fixture', async () => {
    const remove = await request({ ...adminJar }, handlers.deckDelete!, { params: { id: systemDeckId } })
    expect(remove.status).toBe(200)
    const gone = await admin.collection('decks').getOne(systemDeckId).catch(() => null)
    expect(gone).toBeNull()
  })
})

describe('admin questions', () => {
  let questionId = ''

  it('creates an open question, returns it mapped with pack + tag names', async () => {
    const res = await request({ ...adminJar }, handlers.questionsCreate!, {
      body: {
        externalId: `${prefix}-Q1`,
        question: `${prefix} who said hello?`,
        answer: `${prefix} answer`,
        type: 'open',
        options: [],
        pack: packId,
        tags: [tagId]
      }
    })
    expect(res.status).toBe(200)
    const question = res.body?.question as { id: string, externalId: string, type: string, packName: string, tagNames: string[] }
    expect(question).toMatchObject({
      externalId: `${prefix}-Q1`,
      type: 'open',
      packName: `${prefix} Pack`
    })
    expect(question.tagNames).toEqual([`${prefix.toLowerCase()}-tag`])
    questionId = question.id

    const stored = await admin.collection('questions').getOne(questionId)
    expect(stored.question).toBe(`${prefix} who said hello?`)
    expect(stored.answer).toBe(`${prefix} answer`)
  })

  it('rejects invalid questions with 400 (missing fields, MC with 3 options)', async () => {
    const noAnswer = await request({ ...adminJar }, handlers.questionsCreate!, {
      body: { question: 'q', answer: '', type: 'open', pack: packId, tags: [tagId] }
    })
    expect(noAnswer.status).toBe(400)

    const badMc = await request({ ...adminJar }, handlers.questionsCreate!, {
      body: {
        question: `${prefix} mc?`,
        answer: 'A',
        type: 'multiple-choice',
        options: ['A', 'B', 'C'],
        pack: packId,
        tags: [tagId]
      }
    })
    expect(badMc.status).toBe(400)

    const noTags = await request({ ...adminJar }, handlers.questionsCreate!, {
      body: { question: 'q', answer: 'a', type: 'open', pack: packId, tags: [] }
    })
    expect(noTags.status).toBe(400)
  })

  it('finds the question through search + pack filter', async () => {
    const res = await request({ ...adminJar }, handlers.questionsList!, {
      query: { q: prefix, pack: packId, page: '1', perPage: '10' }
    })
    expect(res.status).toBe(200)
    const items = res.body?.items as { id: string }[]
    expect(items.some(item => item.id === questionId)).toBe(true)
    expect(Array.isArray(res.body?.packs)).toBe(true)
    expect(Array.isArray(res.body?.tags)).toBe(true)
  })

  it('edits the question into a multiple-choice question and keeps external_id', async () => {
    const res = await request({ ...adminJar }, handlers.questionPatch!, {
      params: { id: questionId },
      body: {
        question: `${prefix} who said hello? (MC)`,
        answer: 'Option B',
        type: 'multiple-choice',
        options: ['Option A', 'Option B', 'Option C', 'Option D'],
        pack: packId,
        tags: [tagId]
      }
    })
    expect(res.status).toBe(200)
    const question = res.body?.question as { externalId: string, type: string, options: string[] }
    expect(question).toMatchObject({
      externalId: `${prefix}-Q1`,
      type: 'multiple-choice',
      options: ['Option A', 'Option B', 'Option C', 'Option D']
    })
  })

  it('deletes the question', async () => {
    const res = await request({ ...adminJar }, handlers.questionDelete!, { params: { id: questionId } })
    expect(res.status).toBe(200)
    const gone = await admin.collection('questions').getOne(questionId).catch(() => null)
    expect(gone).toBeNull()
  })
})

describe('admin game sessions + results', () => {
  it('lists sessions from every player with owner email', async () => {
    const res = await request({ ...adminJar }, handlers.sessionsList!)
    expect(res.status).toBe(200)
    const sessions = res.body?.sessions as { id: string, ownerEmail: string, deckName: string }[]
    const session = sessions.find(row => row.id === sessionId)
    expect(session).toBeTruthy()
    expect(session?.ownerEmail).toBe(playerUser.email)
    expect(session?.deckName).toBe(`${prefix} Deck`)
  })

  it('lists finished results from every player with owner email', async () => {
    const res = await request({ ...adminJar }, handlers.resultsList!)
    expect(res.status).toBe(200)
    const results = res.body?.results as { sessionId: string, ownerEmail: string, correct: number }[]
    const result = results.find(row => row.sessionId === sessionId)
    expect(result).toBeTruthy()
    expect(result?.ownerEmail).toBe(playerUser.email)
    expect(result?.correct).toBe(1)
  })
})
