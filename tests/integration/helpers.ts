/**
 * Integration test helpers — ported from tappdraw's server/utils/testHelpers.ts
 * and trimmed to the deckless-games schema (packs · tags · questions · decks ·
 * deck_slots · game_sessions · game_results + users).
 *
 * Contract (same as tappdraw):
 *  - Every fixture you create carries the suite's unique `TEST-<SUITE>-` prefix
 *    in the field the cleanup matches on (user email / name, deck name / slug,
 *    deck_name on sessions/results, question external_id / prompt, pack slug /
 *    name, tag name / label).
 *  - Teardown is prefix-based: `cleanTestRecordsByPrefix(pb, CLEANUP_PREFIX)`
 *    matches with PocketBase's `~` operator, which is CONTAINS, not equals. So
 *    each suite owns a namespace no other suite's fixtures can contain.
 *  - Suites CREATE every row they assert on (never rely on seeded demo data),
 *    so a fresh PocketBase with only the migrations applied still passes.
 *  - The PocketBase instance is REAL (never mocked).
 */
import PocketBase from 'pocketbase'
import type { RecordModel } from 'pocketbase'
import type { Question } from '../../app/types/game'

export const PB_URL = (process.env.NUXT_PUBLIC_POCKETBASE_URL || 'http://127.0.0.1:8090').replace(/\/+$/, '')
export const ADMIN_EMAIL = process.env.NUXT_POCKETBASE_ADMIN_EMAIL || 'admin@example.com'
export const ADMIN_PASSWORD = process.env.NUXT_POCKETBASE_ADMIN_PASSWORD || 'admin123'

/** Known password for every test user fixture (documented in docs/integration-testing.md). */
export const TEST_USER_PASSWORD = 'GgTestUser123!'

/** Reserved `.test` TLD (RFC 6761) — test-only addresses, can never receive real mail. */
export const TEST_EMAIL_DOMAIN = 'deckless-games.test'

/** Stable cleanup prefix for a suite, e.g. `TEST-AUTH-`. Unique per suite. */
export function testPrefix(suite: string): string {
  return `TEST-${suite.toUpperCase()}-`
}

/** Unique run prefix, e.g. `TEST-AUTH-<salt>`. Fixture names start with this. */
export function runPrefix(suite: string): string {
  return `${testPrefix(suite)}${Date.now().toString(36)}`
}

/** An unauthenticated PocketBase client pointed at the integration instance. */
export async function newPocketBaseClient(): Promise<PocketBase> {
  const pb = new PocketBase(PB_URL)
  pb.autoCancellation(false)
  return pb
}

/** Superuser PocketBase client — the fixture/admin client for every suite. */
export async function ensurePocketBase(): Promise<PocketBase> {
  const pb = await newPocketBaseClient()
  try {
    await pb.collection('_superusers').authWithPassword(ADMIN_EMAIL, ADMIN_PASSWORD)
  }
  catch (err) {
    const detail = err instanceof Error ? err.message : String(err)
    throw new Error(
      `Could not sign in to PocketBase at ${PB_URL} as superuser ${ADMIN_EMAIL} (${detail}). `
      + `Is PocketBase running and does \`bash scripts/dev-pb-setup.sh\` exist? `
      + `Override with NUXT_PUBLIC_POCKETBASE_URL / NUXT_POCKETBASE_ADMIN_EMAIL / NUXT_POCKETBASE_ADMIN_PASSWORD.`,
      { cause: err }
    )
  }
  return pb
}

/* -------------------------------------------------------------------------- */
/* Test users                                                                 */
/* -------------------------------------------------------------------------- */

let userSeq = 0

export interface TestUser {
  id: string
  email: string
  name: string
  password: string
  record: RecordModel
}

/**
 * Create a users row owned by the suite. Email is lowercase and begins with the
 * suite prefix (cleanup matches `email ~ prefix`), on the reserved `.test` TLD.
 * Password is the known `TEST_USER_PASSWORD`.
 */
export async function createTestUser(
  admin: PocketBase,
  prefix: string,
  overrides: Record<string, unknown> = {}
): Promise<TestUser> {
  userSeq++
  const slug = prefix.toLowerCase().replace(/[^a-z0-9-]/g, '-')
  const email = `${slug}-user-${userSeq}@${TEST_EMAIL_DOMAIN}`
  const password = TEST_USER_PASSWORD
  const record = await admin.collection('users').create({
    email,
    password,
    passwordConfirm: password,
    name: `${prefix} user ${userSeq}`,
    emailVisibility: false,
    ...overrides
  })
  return { id: record.id, email, name: String(record.name ?? ''), password, record }
}

/** A PocketBase client signed in as the test user (real auth-with-password). */
export async function clientForUser(user: TestUser): Promise<PocketBase> {
  const pb = await newPocketBaseClient()
  await pb.collection('users').authWithPassword(user.email, user.password)
  return pb
}

/**
 * The `pb_auth` cookie a signed-in browser would carry: the URI-safe JSON
 * `{ token, record }` shape the PB SDK exports (app/utils/pb-auth.ts parses it).
 */
export async function sessionCookieFor(user: TestUser): Promise<Record<string, string>> {
  const pb = await clientForUser(user)
  return {
    pb_auth: JSON.stringify({ token: pb.authStore.token, record: pb.authStore.record })
  }
}

/* -------------------------------------------------------------------------- */
/* Bank fixture                                                               */
/* -------------------------------------------------------------------------- */

/** Deterministic in-memory question bank owned by the suite (ids carry `prefix`). */
export function makeQuestionBank(prefix: string, count: number, tags: string[] = ['test-slot']): Question[] {
  return Array.from({ length: count }, (_, index) => {
    const number = String(index + 1).padStart(2, '0')
    return {
      id: `${prefix}-q${number}`,
      question: `${prefix} question ${number}?`,
      answer: `${prefix} answer ${number}`,
      difficulty: 'medium' as const,
      type: 'open' as const,
      options: null,
      tags,
      color: ''
    }
  })
}

/* -------------------------------------------------------------------------- */
/* Cleanup                                                                    */
/* -------------------------------------------------------------------------- */

export interface CleanupReport {
  users: number
  decks: number
  deckSlots: number
  sessions: number
  results: number
  questions: number
  tags: number
  packs: number
}

function quote(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"')
}

function orEquals(field: string, ids: readonly string[]): string {
  return ids.map(id => `${field} = "${quote(id)}"`).join(' || ')
}

/**
 * Delete every record created under `prefix` — children first so PocketBase
 * relation constraints / the cascade direction never strand rows:
 *
 *   game_results → game_sessions → deck_slots → decks
 *   questions → tags (children then parents) → packs → users
 *
 * Call in beforeAll (heals leftovers from an aborted run) and afterAll.
 */
export async function cleanTestRecordsByPrefix(pb: PocketBase, prefix: string): Promise<CleanupReport> {
  const report: CleanupReport = { users: 0, decks: 0, deckSlots: 0, sessions: 0, results: 0, questions: 0, tags: 0, packs: 0 }
  const lower = prefix.toLowerCase()
  const safe = quote(prefix)
  const safeLower = quote(lower)

  async function list(collection: string, filter: string): Promise<RecordModel[]> {
    return pb.collection(collection).getFullList({ filter, requestKey: null }).catch(() => [] as RecordModel[])
  }

  async function remove(collection: string, filter: string): Promise<number> {
    const rows = await list(collection, filter)
    for (const row of rows) {
      await pb.collection(collection).delete(row.id).catch(() => {})
    }
    return rows.length
  }

  async function removeByIds(collection: string, ids: string[]): Promise<number> {
    if (ids.length === 0) return 0
    return remove(collection, orEquals('id', ids))
  }

  // 1. Users owned by the suite (by email prefix or name prefix).
  const users = await list('users', `email ~ "${safeLower}" || name ~ "${safe}"`)
  const userIds = users.map(u => u.id)

  // 2. game_results → game_sessions (children of users / named with the prefix).
  const resultFilter = userIds.length
    ? `(deck_name ~ "${safe}") || ${orEquals('owner', userIds)}`
    : `deck_name ~ "${safe}"`
  report.results = await remove('game_results', resultFilter)

  const sessionFilter = userIds.length
    ? `(deck_name ~ "${safe}") || ${orEquals('owner', userIds)}`
    : `deck_name ~ "${safe}"`
  report.sessions = await remove('game_sessions', sessionFilter)

  // 3. deck_slots → decks (owned by the test users or named/slugged with prefix).
  const deckFilter = userIds.length
    ? `name ~ "${safe}" || slug ~ "${safeLower}" || ${orEquals('owner', userIds)}`
    : `name ~ "${safe}" || slug ~ "${safeLower}"`
  const decks = await list('decks', deckFilter)
  const deckIds = decks.map(d => d.id)
  if (deckIds.length > 0) {
    report.deckSlots = await remove('deck_slots', orEquals('deck', deckIds))
  }
  report.decks = await removeByIds('decks', deckIds)

  // 4. questions (by external_id / prompt / answer prefix, or in a test pack).
  const packs = await list('packs', `slug ~ "${safeLower}" || name ~ "${safe}"`)
  const packIds = packs.map(p => p.id)
  const questionFilter = packIds.length > 0
    ? `external_id ~ "${safe}" || question ~ "${safe}" || answer ~ "${safe}" || ${orEquals('pack', packIds)}`
    : `external_id ~ "${safe}" || question ~ "${safe}" || answer ~ "${safe}"`
  report.questions = await remove('questions', questionFilter)

  // 5. tags — child rows (parent points at a test tag) before their parents.
  const tags = await list('tags', `name ~ "${safeLower}" || label ~ "${safe}"`)
  const tagIds = tags.map(t => t.id)
  if (tagIds.length > 0) {
    await remove('tags', orEquals('parent', tagIds))
    report.tags = await removeByIds('tags', tagIds)
  }

  // 6. packs.
  report.packs = await remove('packs', `slug ~ "${safeLower}" || name ~ "${safe}"`)

  // 7. users last (everything that referenced them is gone).
  report.users = await removeByIds('users', userIds)

  return report
}
