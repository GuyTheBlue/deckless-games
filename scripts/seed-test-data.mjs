#!/usr/bin/env node
/**
 * Seed test data for local development + tests (kanban:t_6431c433@deckless-games).
 *
 * Gives Batman a known player, a known admin, a custom test deck and a few
 * game sessions/results so he never has to recreate a player after a wipe.
 *
 * What it seeds (all idempotent — re-running converges on the same state):
 *
 *   users        batman-test@guygames.local  / TestPlayer123!   (regular player)
 *                batman-admin@guygames.local / TestAdmin123!    (role = admin)
 *                Batman's own account        (BATMAN_PB_ADMIN_EMAIL, default
 *                guy.meaker@gmail.com; password read from .env
 *                BATMAN_PB_ADMIN_PASSWORD when present) — role = admin. This
 *                is the account that can open /admin (kanban t_06b92687).
 *   decks        "Test Deck" — custom deck owned by the test player, 4 slots with
 *                mixed tag filters (Season 1 / Multiple Choice / Open / any friends)
 *                (the 4 system decks are already seeded by the migrations — this
 *                script only checks they are present)
 *   game_sessions  1 in-progress card-reading (one-for-one, turn 2 of 3)
 *                  1 in-progress free-play (turn 2 of 3)
 *                  1 finished card-reading (turn 3 of 3, all marks set)
 *   game_results   the finished session's summary row (scores + per-seat tallies)
 *   questions    verifies the 1,180 Friends questions from the XLSX import are
 *                present; the session snapshots are built from real question
 *                external_ids so the seeded games actually resume in the app.
 *
 * Idempotency keys:
 *   users          email (unique)
 *   deck           slug = "test-deck" (the legacy/localStorage id)
 *   deck_slots     (deck, position) — unique index, reconciled per position
 *   game_sessions  owner + deck_name + started_at (deterministic fixtures)
 *   game_results   session (unique index)
 *
 * Usage:  pnpm db:seed-test-data   (or: node scripts/seed-test-data.mjs)
 * Env:    NUXT_PUBLIC_POCKETBASE_URL, NUXT_POCKETBASE_ADMIN_EMAIL,
 *         NUXT_POCKETBASE_ADMIN_PASSWORD
 *         (defaults: local dev instance + admin@example.com / admin123)
 *         BATMAN_PB_ADMIN_EMAIL / BATMAN_PB_ADMIN_PASSWORD — Batman's account
 *         (read from the repo .env too; the password is never printed).
 */
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import PocketBase from 'pocketbase'

/** Pull KEY=VALUE pairs from the repo .env for keys not already in the env. */
function loadDotEnv() {
  const file = resolve(process.cwd(), '.env')
  if (!existsSync(file)) return
  for (const line of readFileSync(file, 'utf-8').split('\n')) {
    const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/)
    if (!match) continue
    const [, key, rawValue] = match
    if (process.env[key] !== undefined) continue
    process.env[key] = rawValue.replace(/^["']|["']$/g, '')
  }
}

loadDotEnv()

const PB_URL = (process.env.NUXT_PUBLIC_POCKETBASE_URL || 'http://127.0.0.1:8090').replace(/\/+$/, '')
const ADMIN_EMAIL = process.env.NUXT_POCKETBASE_ADMIN_EMAIL || 'admin@example.com'
const ADMIN_PASSWORD = process.env.NUXT_POCKETBASE_ADMIN_PASSWORD || 'admin123'

/** Batman's own app account — gets role = admin so he can open /admin. */
const BATMAN_ACCOUNT = {
  email: (process.env.BATMAN_PB_ADMIN_EMAIL || 'guy.meaker@gmail.com').trim(),
  password: process.env.BATMAN_PB_ADMIN_PASSWORD || '',
  name: 'Batman'
}

/* -------------------------------------------------------------------------- */
/* Fixture definitions                                                        */
/* -------------------------------------------------------------------------- */

const TEST_PLAYER = {
  email: 'batman-test@guygames.local',
  password: 'TestPlayer123!',
  name: 'Batman Test Player',
  role: 'player'
}

const TEST_ADMIN = {
  email: 'batman-admin@guygames.local',
  password: 'TestAdmin123!',
  name: 'Batman Test Admin',
  role: 'admin'
}

const DECK_SLUG = 'test-deck'
const DECK_NAME = 'Test Deck'
const SLOT_PALETTE = ['#F44336', '#2196F3', '#4CAF50', '#FFEB3B']

/** 4 slots, mixed tag filters — every filter matches real Friends questions. */
const DECK_SLOTS = [
  { position: 1, colour: SLOT_PALETTE[0], title: 'Season 1', tags: ['friends', 'friends-s1'] },
  { position: 2, colour: SLOT_PALETTE[1], title: 'Multiple Choice', tags: ['friends', 'multiple-choice'] },
  { position: 3, colour: SLOT_PALETTE[2], title: 'Open', tags: ['friends', 'open'] },
  { position: 4, colour: SLOT_PALETTE[3], title: '', tags: ['friends'] }
]

const DECK_PLAYERS = [
  { name: 'Batman', colour: '#F44336' },
  { name: 'Robin', colour: '#2196F3' }
]

const SLOT_CONFIG = {
  colours: DECK_SLOTS.map(slot => slot.colour),
  slotTitles: DECK_SLOTS.map(slot => slot.title),
  slotTags: DECK_SLOTS.map(slot => slot.tags)
}

/** Deterministic fixture timestamps — the idempotency key for sessions. */
const SESSION_CARD_READING_PLAYING = '2026-12-27 18:00:00.000Z'
const SESSION_FREE_PLAY_PLAYING = '2026-12-27 19:00:00.000Z'
const SESSION_FINISHED_START = '2026-12-26 20:00:00.000Z'
const SESSION_FINISHED_END = '2026-12-26 20:12:00.000Z'

const XLSX_QUESTION_COUNT = 2575
const SYSTEM_DECK_SLUGS = [
  'friends-6',
  'friends-10',
  'mixed-6',
  'friends-trivia-mc',
  'bbt-6',
  'bbt-10',
  'bbt-trivia-mc'
]

/* -------------------------------------------------------------------------- */
/* Small helpers                                                              */
/* -------------------------------------------------------------------------- */

function quote(value) {
  return String(value).replace(/\\/g, '\\\\').replace(/"/g, '\\"')
}

function isoOf(value) {
  const text = String(value ?? '').trim()
  if (!text) return ''
  const parsed = Date.parse(text.includes('T') ? text : text.replace(' ', 'T'))
  return Number.isFinite(parsed) ? new Date(parsed).toISOString() : ''
}

async function findOne(pb, collection, filter) {
  try {
    return await pb.collection(collection).getFirstListItem(filter, { requestKey: null })
  }
  catch {
    return null
  }
}

/** Total items matching `filter` (the SDK has no getTotalItems). */
async function count(pb, collection, filter = '') {
  const list = await pb.collection(collection).getList(1, 1, {
    filter,
    fields: 'id',
    requestKey: null
  })
  return list.totalItems
}

/* -------------------------------------------------------------------------- */
/* Users                                                                      */
/* -------------------------------------------------------------------------- */

/** Does the users collection carry a `role` field yet (admin-role card)? */
async function detectRoleField(pb) {
  try {
    const collection = await pb.collections.getOne('users')
    const field = collection.fields.find(f => f.name === 'role')
    if (!field) return { present: false }
    const values = Array.isArray(field.values) ? field.values : []
    return { present: true, values }
  }
  catch {
    return { present: false }
  }
}

async function ensureUser(pb, spec, roleField) {
  const existing = await findOne(pb, 'users', `email = "${quote(spec.email)}"`)

  const write = {
    name: spec.name,
    emailVisibility: false
  }
  if (roleField.present && (roleField.values.length === 0 || roleField.values.includes(spec.role))) {
    write.role = spec.role
  }

  let record
  let action
  if (!existing) {
    record = await pb.collection('users').create({
      email: spec.email,
      password: spec.password,
      passwordConfirm: spec.password,
      ...write
    }, { requestKey: null })
    action = 'created'
  }
  else {
    record = await pb.collection('users').update(existing.id, write, { requestKey: null })
    action = 'updated'
  }

  // Guarantee the documented test password works (heal a drifted password).
  const probe = new PocketBase(PB_URL)
  probe.autoCancellation(false)
  let passwordOk = false
  try {
    await probe.collection('users').authWithPassword(spec.email, spec.password)
    passwordOk = true
  }
  catch {
    passwordOk = false
  }
  if (!passwordOk) {
    record = await pb.collection('users').update(record.id, {
      password: spec.password,
      passwordConfirm: spec.password
    }, { requestKey: null })
    if (action === 'updated') action = 'password reset'
  }

  const roleNote = roleField.present
    ? `role=${record.role ?? '(unset)'}`
    : 'role field not in schema yet (admin-role card t_06b92687)'

  return { id: record.id, action, roleNote }
}

/**
 * Batman's own app account with role = admin (kanban t_06b92687). Idempotent by
 * email: an existing row is promoted to admin; a missing row is created with
 * BATMAN_PB_ADMIN_PASSWORD (from env / .env). The password is never printed.
 */
async function ensureBatmanAdmin(pb, roleField) {
  const existing = await findOne(pb, 'users', `email = "${quote(BATMAN_ACCOUNT.email)}"`)
  const adminRole = roleField.present && (roleField.values.length === 0 || roleField.values.includes('admin'))

  if (existing) {
    const write = {
      name: existing.name || BATMAN_ACCOUNT.name,
      emailVisibility: false
    }
    if (adminRole) write.role = 'admin'
    const updated = await pb.collection('users').update(existing.id, write, { requestKey: null })
    return {
      id: updated.id,
      action: adminRole ? `role=${updated.role ?? 'admin'}` : 'role field missing (admin-role card t_06b92687)'
    }
  }

  if (!BATMAN_ACCOUNT.password) {
    return { id: '', action: 'skipped — no BATMAN_PB_ADMIN_PASSWORD in env/.env' }
  }

  const created = await pb.collection('users').create({
    email: BATMAN_ACCOUNT.email,
    password: BATMAN_ACCOUNT.password,
    passwordConfirm: BATMAN_ACCOUNT.password,
    name: BATMAN_ACCOUNT.name,
    emailVisibility: false,
    ...(adminRole ? { role: 'admin' } : {})
  }, { requestKey: null })
  return {
    id: created.id,
    action: adminRole ? 'created role=admin (password from BATMAN_PB_ADMIN_PASSWORD)' : 'created (role field missing)'
  }
}

/* -------------------------------------------------------------------------- */
/* Tags + questions                                                           */
/* -------------------------------------------------------------------------- */

async function loadTagIndex(pb) {
  const tags = await pb.collection('tags').getFullList({ fields: 'id,name', requestKey: null })
  const byName = new Map()
  for (const tag of tags) {
    const name = String(tag.name ?? '').trim().toLowerCase()
    if (name) byName.set(name, tag.id)
  }
  return byName
}

async function verifyQuestions(pb) {
  const total = await count(pb, 'questions')
  const friendsPack = await findOne(pb, 'packs', `slug = "friends"`)
  const sample = await pb.collection('questions').getList(1, 24, {
    filter: friendsPack ? `pack = "${quote(friendsPack.id)}"` : '',
    sort: 'external_id',
    fields: 'id,external_id,type',
    requestKey: null
  })
  return {
    total,
    friendsPackId: friendsPack?.id ?? '',
    questionIds: sample.items.map(q => String(q.external_id))
  }
}

async function verifySystemDecks(pb) {
  const decks = await pb.collection('decks').getFullList({
    filter: 'is_system = true',
    fields: 'id,slug,name',
    requestKey: null
  })
  const bySlug = new Map(decks.map(deck => [String(deck.slug), deck]))
  return {
    present: SYSTEM_DECK_SLUGS.filter(slug => bySlug.has(slug)),
    missing: SYSTEM_DECK_SLUGS.filter(slug => !bySlug.has(slug))
  }
}

/* -------------------------------------------------------------------------- */
/* Test deck                                                                  */
/* -------------------------------------------------------------------------- */

async function ensureTestDeck(pb, ownerId, tagIdByName) {
  const existing = await findOne(pb, 'decks', `slug = "${quote(DECK_SLUG)}"`)

  const fields = {
    slug: DECK_SLUG,
    name: DECK_NAME,
    description: 'Seeded test deck — 4 slots with mixed tag filters. Rebuild with pnpm db:seed-test-data.',
    mode: 'card-reading',
    game_type: 'one-for-one',
    questions_per_card: DECK_SLOTS.length,
    turns: 3,
    difficulty: 'all',
    player_mode: 'group',
    player_count: DECK_PLAYERS.length,
    player_order: 'default',
    players: DECK_PLAYERS,
    is_system: false,
    owner: ownerId
  }

  const deck = existing
    ? await pb.collection('decks').update(existing.id, fields, { requestKey: null })
    : await pb.collection('decks').create(fields, { requestKey: null })

  // Reconcile deck_slots by (deck, position).
  const current = await pb.collection('deck_slots').getFullList({
    filter: `deck = "${quote(deck.id)}"`,
    requestKey: null
  })
  const existingByPosition = new Map(current.map(slot => [Number(slot.position), slot]))
  const wantedPositions = new Set(DECK_SLOTS.map(slot => slot.position))
  const missingTags = []

  for (const slot of DECK_SLOTS) {
    const tagIds = []
    for (const name of slot.tags) {
      const id = tagIdByName.get(name.toLowerCase())
      if (id) tagIds.push(id)
      else missingTags.push(name)
    }
    const payload = {
      deck: deck.id,
      position: slot.position,
      colour: slot.colour,
      title: slot.title,
      tags: tagIds
    }
    const existingSlot = existingByPosition.get(slot.position)
    if (existingSlot) await pb.collection('deck_slots').update(existingSlot.id, payload, { requestKey: null })
    else await pb.collection('deck_slots').create(payload, { requestKey: null })
  }

  // Drop leftover slots beyond the seeded positions.
  for (const slot of current) {
    if (!wantedPositions.has(Number(slot.position))) {
      await pb.collection('deck_slots').delete(slot.id, { requestKey: null })
    }
  }

  return { id: deck.id, action: existing ? 'updated' : 'created', missingTags }
}

/* -------------------------------------------------------------------------- */
/* Sessions + results                                                         */
/* -------------------------------------------------------------------------- */

/**
 * Snapshot of a dealt game — `cards` is one array per turn (card), each a list
 * of { id, revealed, answerState, answeredBy? } (the question snapshot shape).
 * `pickedQuestionIndex` is 0-based and only meaningful for one-for-one.
 */
function buildSnapshot(cards, picked, gameType) {
  return {
    v: 1,
    cards: cards.map((questions, index) => ({
      id: `card-${index + 1}`,
      pickedQuestionIndex: gameType === 'free-play' ? null : (picked?.[index] ?? null),
      questions
    }))
  }
}

function q(id, revealed, answerState, answeredBy) {
  const out = { id, revealed, answerState }
  if (answeredBy) out.answeredBy = answeredBy
  return out
}

/** Session write fields shared by every fixture (owner + deck added by caller). */
function baseSession({ gameType, status, startedAt, finishedAt, readerMode, readerIndex, answererIndex, currentTurn, currentQuestionIndex, cards, picked, questionsPerCard = 2 }) {
  const snapshot = buildSnapshot(cards, picked, gameType)
  return {
    game_type: gameType,
    status,
    questions_per_card: questionsPerCard,
    turns_planned: cards.length,
    difficulty: 'all',
    slot_config: {
      colours: SLOT_CONFIG.colours.slice(0, questionsPerCard),
      slotTitles: SLOT_CONFIG.slotTitles.slice(0, questionsPerCard),
      slotTags: SLOT_CONFIG.slotTags.slice(0, questionsPerCard)
    },
    players: DECK_PLAYERS,
    player_order: 'default',
    reader_mode: readerMode,
    reader_index: readerIndex,
    answerer_index: answererIndex,
    current_turn: currentTurn,
    current_question_index: currentQuestionIndex,
    started_at: startedAt,
    finished_at: finishedAt || '',
    deck_name: DECK_NAME,
    state: snapshot
  }
}

function sessionFixtures(ids) {
  // ids: 12 question external_ids (friends-001.. friends-012 in sort order)
  const [q1, q2, q3, q4, q5, q6, q7, q8, q9, q10, q11, q12] = ids

  // 1. In-progress card-reading (one-for-one): turn 2 of 3, card 2 picked Q2 revealed.
  const cardReadingPlaying = baseSession({
    gameType: 'one-for-one',
    status: 'playing',
    startedAt: SESSION_CARD_READING_PLAYING,
    finishedAt: '',
    readerMode: 'rotate',
    readerIndex: 2, // rotate, 2 seats: card index 1 (turn 2) is read by seat 2 (Robin)
    answererIndex: 2, // seat after the reader (Batman)
    currentTurn: 2,
    currentQuestionIndex: 2, // pickedQuestionIndex 1 + 1
    picked: [0, 1, null],
    cards: [
      [q(q1, true, 'correct'), q(q2, false, 'unanswered')],
      [q(q3, false, 'unanswered'), q(q4, true, 'unanswered')],
      [q(q5, false, 'unanswered'), q(q6, false, 'unanswered')]
    ]
  })

  // 2. In-progress free-play: turn 2 of 3, question 2 on the current card.
  const freePlayPlaying = baseSession({
    gameType: 'free-play',
    status: 'playing',
    startedAt: SESSION_FREE_PLAY_PLAYING,
    finishedAt: '',
    readerMode: 'stay',
    readerIndex: 1,
    answererIndex: 1,
    currentTurn: 2,
    currentQuestionIndex: 2,
    cards: [
      [q(q1, true, 'correct', 'player-1'), q(q2, true, 'incorrect', 'player-2')],
      [q(q3, true, 'correct', 'player-1'), q(q4, false, 'unanswered')],
      [q(q5, false, 'unanswered'), q(q6, false, 'unanswered')]
    ]
  })

  // 3. Finished card-reading: 3 turns, 2 correct + 1 wrong, one mark per card.
  const cardReadingFinished = baseSession({
    gameType: 'one-for-one',
    status: 'finished',
    startedAt: SESSION_FINISHED_START,
    finishedAt: SESSION_FINISHED_END,
    readerMode: 'rotate',
    readerIndex: 1, // turn 3 (card index 2) is read by seat 1 (Batman)
    answererIndex: 2,
    currentTurn: 3,
    currentQuestionIndex: 1, // pickedQuestionIndex 0 + 1
    picked: [0, 1, 0],
    cards: [
      [q(q1, true, 'correct'), q(q2, false, 'unanswered')],
      [q(q3, false, 'unanswered'), q(q4, true, 'incorrect')],
      [q(q5, true, 'correct'), q(q6, false, 'unanswered')]
    ]
  })

  // The result row matching cardReadingFinished (card-readingResult):
  //   turn 1 (answerer Robin) correct, turn 2 (answerer Batman) wrong, turn 3 (answerer Robin) correct.
  const finishedResult = {
    game_type: 'one-for-one',
    deck_name: DECK_NAME,
    started_at: SESSION_FINISHED_START,
    finished_at: SESSION_FINISHED_END,
    duration_seconds: 720,
    turns_played: 3,
    questions_played: 3,
    correct: 2,
    wrong: 1,
    unanswered: 3,
    players: [
      { name: 'Batman', colour: '#F44336', asked: 1, correct: 0, wrong: 1 },
      { name: 'Robin', colour: '#2196F3', asked: 2, correct: 2, wrong: 0 }
    ]
  }

  return [
    { key: 'card-reading (playing)', spec: cardReadingPlaying },
    { key: 'free-play (playing)', spec: freePlayPlaying },
    { key: 'card-reading (finished)', spec: cardReadingFinished, result: finishedResult }
  ]
}

async function ensureSession(pb, { ownerId, deckId, spec, result }) {
  const existingAll = await pb.collection('game_sessions').getFullList({
    filter: `owner = "${quote(ownerId)}" && deck_name = "${quote(DECK_NAME)}"`,
    requestKey: null
  })
  const existing = existingAll.find(row => isoOf(row.started_at) === isoOf(spec.started_at)) ?? null

  const write = { ...spec, owner: ownerId, deck: deckId }
  const session = existing
    ? await pb.collection('game_sessions').update(existing.id, write, { requestKey: null })
    : await pb.collection('game_sessions').create(write, { requestKey: null })

  let resultAction = 'n/a'
  if (result) {
    const existingResult = await findOne(pb, 'game_results', `session = "${quote(session.id)}"`)
    const resultWrite = { ...result, session: session.id, owner: ownerId, deck: deckId }
    if (existingResult) {
      await pb.collection('game_results').update(existingResult.id, resultWrite, { requestKey: null })
      resultAction = 'updated'
    }
    else {
      await pb.collection('game_results').create(resultWrite, { requestKey: null })
      resultAction = 'created'
    }
  }

  return { id: session.id, action: existing ? 'updated' : 'created', resultAction }
}

/* -------------------------------------------------------------------------- */
/* Main                                                                       */
/* -------------------------------------------------------------------------- */

async function main() {
  const pb = new PocketBase(PB_URL)
  pb.autoCancellation(false)

  try {
    await pb.collection('_superusers').authWithPassword(ADMIN_EMAIL, ADMIN_PASSWORD)
    console.log(`✓ Connected to PocketBase at ${PB_URL} as ${ADMIN_EMAIL}`)
  }
  catch (err) {
    console.error(`✗ Failed to authenticate against ${PB_URL}. Is PocketBase running and is the superuser set up?`)
    console.error('  Run `bash scripts/dev-pb-setup.sh` (or set NUXT_POCKETBASE_ADMIN_EMAIL / NUXT_POCKETBASE_ADMIN_PASSWORD).')
    console.error(`  Error: ${err instanceof Error ? err.message : err}`)
    process.exit(1)
  }

  // 1. Users ---------------------------------------------------------------
  const roleField = await detectRoleField(pb)
  if (!roleField.present) {
    console.log('⚠ users.role field is not in the schema yet — admin user created without a role (admin-role card t_06b92687).')
  }

  const player = await ensureUser(pb, TEST_PLAYER, roleField)
  console.log(`  Test player: ${TEST_PLAYER.email} / ${TEST_PLAYER.password} — ${player.action} [${player.roleNote}]`)

  const admin = await ensureUser(pb, TEST_ADMIN, roleField)
  console.log(`  Test admin:  ${TEST_ADMIN.email} / ${TEST_ADMIN.password} — ${admin.action} [${admin.roleNote}]`)

  const batman = await ensureBatmanAdmin(pb, roleField)
  console.log(`  Batman account: ${BATMAN_ACCOUNT.email} — ${batman.action}`)

  // 2. Questions (the XLSX import must already be there) --------------------
  const questions = await verifyQuestions(pb)
  if (questions.total < 24) {
    console.error(`✗ Only ${questions.total} questions in PocketBase — run the XLSX import first (see pocketbase/README.md).`)
    process.exit(1)
  }
  if (questions.total !== XLSX_QUESTION_COUNT) {
    console.log(`  Questions: ${questions.total} in PocketBase (expected ${XLSX_QUESTION_COUNT} from the XLSX import)`)
  }
  else {
    console.log(`  Questions: ${questions.total} ✓`)
  }

  // 3. System decks (seeded by the migrations — verify only) ----------------
  const systemDecks = await verifySystemDecks(pb)
  if (systemDecks.missing.length > 0) {
    console.log(`  ⚠ System decks missing: ${systemDecks.missing.join(', ')} — apply pocketbase migrations`)
  }
  else {
    console.log(`  System decks: ${systemDecks.present.length}/${SYSTEM_DECK_SLUGS.length} present ✓`)
  }

  // 4. Custom test deck -----------------------------------------------------
  const tagIdByName = await loadTagIndex(pb)
  const deck = await ensureTestDeck(pb, player.id, tagIdByName)
  console.log(`  Test deck: "${DECK_NAME}" (${DECK_SLOTS.length} slots, mixed tags) — ${deck.action}`)
  if (deck.missingTags.length > 0) {
    console.log(`  ⚠ Tag names not found (skipped): ${[...new Set(deck.missingTags)].join(', ')}`)
  }

  // 5. Game sessions + results ---------------------------------------------
  for (const fixture of sessionFixtures(questions.questionIds)) {
    const out = await ensureSession(pb, { ownerId: player.id, deckId: deck.id, spec: fixture.spec, result: fixture.result })
    const resultNote = fixture.result ? `, result ${out.resultAction}` : ''
    console.log(`  Session ${fixture.key}: ${out.action}${resultNote} (${out.id})`)
  }

  // 6. Read-back summary ----------------------------------------------------
  const ownerFilter = `owner = "${quote(player.id)}"`
  const sessionCount = await count(pb, 'game_sessions', ownerFilter)
  const resultCount = await count(pb, 'game_results', ownerFilter)
  const slotCount = await count(pb, 'deck_slots', `deck = "${quote(deck.id)}"`)

  console.log('')
  console.log(`✅ Seed complete — ${sessionCount} session(s), ${resultCount} result(s), ${slotCount} deck slot(s) for ${TEST_PLAYER.email}`)
  console.log(`   Sign in as the test player to see: 1 in-progress card-reading, 1 in-progress free-play, 1 finished game in GAME HISTORY.`)
}

main().catch((err) => {
  console.error('Fatal error:', err)
  process.exit(1)
})
