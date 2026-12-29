/**
 * Game-session storage on the server — the session PocketBase client reads
 * and writes `game_sessions` + `game_results`
 * (docs/pocketbase-schema.md §9).
 *
 *   listSessionsForOwner(pb, ownerId, status)     the caller's games (resume list)
 *   getSessionForOwner(pb, ownerId, id)           one record, snapshot included
 *   createSessionForOwner(pb, ownerId, body)      a dealt game → one row
 *   updateSessionForOwner(pb, ownerId, id, body)  pointers + snapshot after a turn
 *   finishSessionForOwner(pb, ownerId, id, body)  mark finished + upsert the result row
 *   deleteSessionForOwner(pb, ownerId, id)        drop a game (its result cascades)
 *   listResultsForOwner(pb, ownerId)              the history list
 *
 * Every call runs with the caller's own session token, so PocketBase's API
 * rules (owner = @request.auth.id) are the access control; the explicit owner
 * checks here only turn a rule denial into a clear 403/404.
 *
 * `deck` arrives from the client as a REFERENCE — a system deck's seeded slug
 * (`friends-6`) or a custom deck's record id — and is resolved to the decks
 * record id here (resolveDeckRecordId). An unknown reference leaves the
 * relation alone rather than clearing it.
 */
import type PocketBase from 'pocketbase'
import {
  resultRecordFromBody,
  resultSummaryFromRecord,
  sessionRecordFromBody,
  sessionSummaryFromRecord
} from '~~/layers/trivia/app/utils/session-records'
import { sessionCategory } from '~~/layers/trivia/app/utils/game-category'
import type {
  PbGameResultRecord,
  PbGameSessionRecord,
  ResultSummary,
  SessionStatus,
  SessionSummary
} from '~~/layers/trivia/app/utils/session-records'

/** PocketBase record ids are 15 lowercase alphanumerics ([a-z0-9]{15}). */
const PB_RECORD_ID = /^[a-z0-9]{15}$/

/** A string made safe inside a PocketBase filter expression. */
function quoteFilter(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"')
}

function notFound(): never {
  throw createError({ statusCode: 404, statusMessage: 'Session not found', message: 'Session not found.' })
}

function badRequest(message: string): never {
  throw createError({ statusCode: 400, statusMessage: 'Invalid session', message })
}

/**
 * Resolve a deck reference to the `decks` record id: a system deck arrives as
 * its slug (`friends-6`), a custom deck as its record id. '' when the deck is
 * unknown (the game still saves — `deck_name` keeps it readable).
 */
export async function resolveDeckRecordId(pb: PocketBase, deckRef: unknown): Promise<string> {
  const ref = String(deckRef ?? '').trim()
  if (!ref) return ''

  if (PB_RECORD_ID.test(ref)) {
    try {
      const deck = await pb.collection('decks').getOne<{ id: string }>(ref, { fields: 'id' })
      if (deck?.id) return deck.id
    }
    catch {
      // not a record id — try the slug lookup below
    }
  }

  try {
    const deck = await pb.collection('decks').getFirstListItem<{ id: string }>(
      `slug = "${quoteFilter(ref)}"`,
      { fields: 'id' }
    )
    return deck?.id ?? ''
  }
  catch {
    return ''
  }
}

/** The caller's sessions, newest activity first. `status: 'all'` = every status. */
export async function listSessionsForOwner(
  pb: PocketBase,
  ownerId: string,
  status: SessionStatus | 'all' = 'playing'
): Promise<SessionSummary[]> {
  const filter = status === 'all'
    ? `owner = "${quoteFilter(ownerId)}"`
    : `owner = "${quoteFilter(ownerId)}" && status = "${quoteFilter(status)}"`

  const records = await pb.collection('game_sessions').getFullList<PbGameSessionRecord>({ filter, sort: '-updated' })
  const out: SessionSummary[] = []
  for (const record of records) {
    const row = sessionSummaryFromRecord(record)
    if (row) out.push(row)
  }
  return out
}

/** One session record (snapshot included) — the caller's own only. */
export async function getSessionForOwner(
  pb: PocketBase,
  ownerId: string,
  id: string
): Promise<PbGameSessionRecord> {
  let record: PbGameSessionRecord
  try {
    record = await pb.collection('game_sessions').getOne<PbGameSessionRecord>(id)
  }
  catch (err) {
    const status = pocketBaseErrorStatus(err)
    if (status === 404 || status === 400) notFound()
    throw createError({ statusCode: 502, statusMessage: 'PocketBase unavailable', message: 'Could not reach PocketBase to load the session.' })
  }
  if (record.owner !== ownerId) notFound()
  return record
}

/** Create one game session owned by `ownerId`; the deck reference is resolved first. */
export async function createSessionForOwner(
  pb: PocketBase,
  ownerId: string,
  body: unknown
): Promise<PbGameSessionRecord> {
  const source = (body && typeof body === 'object' ? body : {}) as { deck?: unknown }
  const deckId = await resolveDeckRecordId(pb, source.deck)
  const fields = sessionRecordFromBody(body)
  if (!fields) badRequest('A session needs a valid started_at.')

  try {
    return await pb.collection('game_sessions').create<PbGameSessionRecord>({
      ...fields,
      owner: ownerId,
      ...(deckId ? { deck: deckId } : {})
    })
  }
  catch (err) {
    const status = pocketBaseErrorStatus(err)
    if (status !== null && status < 500) {
      badRequest(pocketBaseErrorMessage(err, 'The session could not be created.'))
    }
    throw createError({ statusCode: 502, statusMessage: 'PocketBase unavailable', message: 'Could not reach PocketBase to create the session.' })
  }
}

/** Patch the pointers + snapshot of one of the caller's sessions. */
export async function updateSessionForOwner(
  pb: PocketBase,
  ownerId: string,
  id: string,
  body: unknown
): Promise<PbGameSessionRecord> {
  const existing = await getSessionForOwner(pb, ownerId, id)
  const source = (body && typeof body === 'object' ? body : {}) as { deck?: unknown }
  const deckId = await resolveDeckRecordId(pb, source.deck)
  const fields = sessionRecordFromBody(body)
  if (!fields) badRequest('A session needs a valid started_at.')

  // The deck relation is only rewritten when the reference resolved: a
  // transient lookup miss must never wipe a relation that is already set.
  const write: Record<string, unknown> = { ...fields }
  if (deckId) write.deck = deckId
  if (existing.id) write.id = existing.id

  try {
    return await pb.collection('game_sessions').update<PbGameSessionRecord>(id, write)
  }
  catch (err) {
    const status = pocketBaseErrorStatus(err)
    if (status === 404 || status === 400) notFound()
    throw createError({ statusCode: 502, statusMessage: 'PocketBase unavailable', message: 'Could not reach PocketBase to save the session.' })
  }
}

/**
 * Finish a session: the session row goes to status `finished`, and its
 * `game_results` row is created — or overwritten when one already exists
 * (unique (session), so a repeated finish is idempotent, not a second row).
 */
export async function finishSessionForOwner(
  pb: PocketBase,
  ownerId: string,
  id: string,
  body: unknown
): Promise<{ session: PbGameSessionRecord, result: PbGameResultRecord }> {
  const existing = await getSessionForOwner(pb, ownerId, id)
  const payload = (body && typeof body === 'object' ? body : {}) as { session?: unknown, result?: unknown }
  const sessionBody = (payload.session && typeof payload.session === 'object' ? payload.session : {}) as { deck?: unknown }

  const deckId = await resolveDeckRecordId(pb, sessionBody.deck) || String(existing.deck ?? '').trim()
  const fields = sessionRecordFromBody(payload.session)
  if (!fields) badRequest('A finish needs the session state with a valid started_at.')

  const finishedAt = fields.finished_at || new Date().toISOString()
  const sessionWrite: Record<string, unknown> = {
    ...fields,
    status: 'finished',
    finished_at: finishedAt
  }
  if (deckId) sessionWrite.deck = deckId

  let session: PbGameSessionRecord
  try {
    session = await pb.collection('game_sessions').update<PbGameSessionRecord>(id, sessionWrite)
  }
  catch (err) {
    const status = pocketBaseErrorStatus(err)
    if (status === 404 || status === 400) notFound()
    throw createError({ statusCode: 502, statusMessage: 'PocketBase unavailable', message: 'Could not reach PocketBase to finish the session.' })
  }

  const resultFields = resultRecordFromBody(payload.result)
  if (!resultFields) badRequest('A result needs started_at and finished_at.')
  // Older clients send no name on the result — keep the session's own name.
  if (!resultFields.name && fields.name) resultFields.name = fields.name

  const resultWrite: Record<string, unknown> = {
    ...resultFields,
    session: id,
    owner: ownerId,
    ...(deckId ? { deck: deckId } : {})
  }
  // normalise the status field of the result's game_type to the session's own
  resultWrite.game_type = normaliseGameTypeFromRecord(session)
  // the result sits on the same shelf as its session (derived for rows that predate the column)
  resultWrite.category = sessionCategory(session.category, normaliseGameTypeFromRecord(session))

  const existingResult = await pb.collection('game_results')
    .getFirstListItem<PbGameResultRecord>(`session = "${quoteFilter(id)}"`)
    .catch(() => null)

  try {
    const result = existingResult?.id
      ? await pb.collection('game_results').update<PbGameResultRecord>(existingResult.id, resultWrite)
      : await pb.collection('game_results').create<PbGameResultRecord>(resultWrite)
    return { session, result }
  }
  catch (err) {
    const status = pocketBaseErrorStatus(err)
    if (status !== null && status < 500) {
      badRequest(pocketBaseErrorMessage(err, 'The result could not be saved.'))
    }
    throw createError({ statusCode: 502, statusMessage: 'PocketBase unavailable', message: 'Could not reach PocketBase to save the result.' })
  }
}

/** The session's own game type (the result row mirrors it, never contradicts it). */
function normaliseGameTypeFromRecord(session: PbGameSessionRecord | null | undefined): 'one-for-one' | 'free-play' {
  return session?.game_type === 'free-play' ? 'free-play' : 'one-for-one'
}

/** Delete one of the caller's sessions (its result row cascades away). */
export async function deleteSessionForOwner(pb: PocketBase, ownerId: string, id: string): Promise<void> {
  await getSessionForOwner(pb, ownerId, id)

  // Drop the result rows explicitly BEFORE the session: PocketBase's relation
  // cascade would do it, but the explicit order keeps the delete correct for
  // any store (and inside a single transaction-like sequence) and guarantees
  // an owner deleting an open/finished game never leaves a history orphan.
  try {
    const results = await pb.collection('game_results').getFullList<PbGameResultRecord>({
      filter: `session = "${quoteFilter(id)}"`,
      fields: 'id'
    })
    for (const row of results) {
      if (row.id) await pb.collection('game_results').delete(row.id)
    }
  }
  catch (err) {
    const status = pocketBaseErrorStatus(err)
    if (status === 404 || status === 400) notFound()
    throw createError({ statusCode: 502, statusMessage: 'PocketBase unavailable', message: 'Could not reach PocketBase to delete the session results.' })
  }

  try {
    await pb.collection('game_sessions').delete(id)
  }
  catch (err) {
    const status = pocketBaseErrorStatus(err)
    if (status === 404 || status === 400) notFound()
    throw createError({ statusCode: 502, statusMessage: 'PocketBase unavailable', message: 'Could not reach PocketBase to delete the session.' })
  }
}

/** The caller's finished games, newest first. */
export async function listResultsForOwner(pb: PocketBase, ownerId: string): Promise<ResultSummary[]> {
  const records = await pb.collection('game_results').getFullList<PbGameResultRecord>({
    filter: `owner = "${quoteFilter(ownerId)}"`,
    sort: '-finished_at'
  })
  const out: ResultSummary[] = []
  for (const record of records) {
    const row = resultSummaryFromRecord(record)
    if (row) out.push(row)
  }
  return out
}

/** The `?status=` query of GET /api/sessions — anything unknown means 'playing'. */
export function parseStatusQuery(value: unknown): SessionStatus | 'all' {
  const text = String(value ?? '').trim().toLowerCase()
  if (text === 'all' || text === 'finished' || text === 'abandoned' || text === 'playing') return text
  return 'playing'
}
