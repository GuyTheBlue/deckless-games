/**
 * Admin data layer (kanban:t_06b92687@deckless-games) — the behind-the-scenes
 * reads/writes behind /api/admin/*.
 *
 * Every function takes a PocketBase client; the routes hand in the superuser
 * client returned by `requireAdmin(event)`, because the admin area works
 * across all users (user list, system decks, question content, everyone's
 * game sessions) which PocketBase's player-scoped rules restrict to the owner.
 *
 *   users      listAdminUsers / updateAdminUserRole / deleteAdminUser
 *   decks      listAdminDecks / updateAdminDeck / deleteAdminDeck
 *   questions  listAdminQuestions / createAdminQuestion / updateAdminQuestion /
 *              deleteAdminQuestion
 *   games      listAdminSessions / listAdminResults
 *
 * Pure mapping/validation helpers (adminUserFromRecord, adminQuestionInputFromBody,
 * normaliseAdminRole) are exported for unit tests.
 */
import type PocketBase from 'pocketbase'
import { userRole } from '~~/app/utils/pb-auth'
import type { PbUserRecord, UserRole } from '~~/app/utils/pb-auth'
import { deckTagIdIndex, deckTagNameIndex, deckFromRecords, deckWritePayload } from '~~/layers/trivia/app/utils/deck-records'
import type { DeckWriteDraft, PbDeckRecord, PbDeckSlotRecord } from '~~/layers/trivia/app/utils/deck-records'
import type { CardReadingDeck } from '~~/layers/trivia/app/utils/card-reading-settings'
import { sessionSummaryFromRecord, resultSummaryFromRecord } from '~~/layers/trivia/app/utils/session-records'
import type {
  PbGameResultRecord,
  PbGameSessionRecord,
  ResultSummary,
  SessionSummary
} from '~~/layers/trivia/app/utils/session-records'
import { loadDeckTags, syncDeckSlots } from './deck-store'

/* -------------------------------------------------------------------------- */
/* Errors                                                                     */
/* -------------------------------------------------------------------------- */

function isH3Error(err: unknown): boolean {
  return Boolean(err && typeof err === 'object' && 'statusCode' in err)
}

/**
 * Convert a thrown error from an admin store call into the route's HTTP error:
 * an h3 error passes through untouched; a PocketBase 404 stays 404; other
 * PocketBase 4xx become 400/403 with PocketBase's own message; anything else
 * is a 502. Always throws.
 */
export function rethrowAdminError(err: unknown, action: string): never {
  if (isH3Error(err)) throw err
  const status = pocketBaseErrorStatus(err)
  if (status === 404) {
    throw createError({ statusCode: 404, statusMessage: 'Not found', message: 'Not found.' })
  }
  if (status === 403) {
    throw createError({ statusCode: 403, statusMessage: 'Forbidden', message: pocketBaseErrorMessage(err, `Could not ${action}.`) })
  }
  if (status !== null && status < 500) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid request', message: pocketBaseErrorMessage(err, `Could not ${action}.`) })
  }
  throw createError({ statusCode: 502, statusMessage: 'PocketBase unavailable', message: pocketBaseErrorMessage(err, `Could not ${action}.`) })
}

/* -------------------------------------------------------------------------- */
/* Users                                                                      */
/* -------------------------------------------------------------------------- */

export interface AdminUser {
  id: string
  email: string
  name: string
  role: UserRole
  verified: boolean
  created: string
  updated: string
}

export function adminUserFromRecord(record: PbUserRecord | null | undefined): AdminUser | null {
  if (!record || typeof record.id !== 'string' || !record.id) return null
  return {
    id: record.id,
    email: typeof record.email === 'string' ? record.email : '',
    name: typeof record.name === 'string' ? record.name : '',
    role: userRole(record.role),
    verified: record.verified === true,
    created: typeof record.created === 'string' ? record.created : '',
    updated: typeof record.updated === 'string' ? record.updated : ''
  }
}

/** Clean a requested role — only `player` or `admin` are valid. Throws 400. */
export function normaliseAdminRole(value: unknown): UserRole {
  const role = String(value ?? '').trim().toLowerCase()
  if (role === 'admin' || role === 'player') return role
  throw createError({ statusCode: 400, statusMessage: 'Invalid role', message: 'Role must be "player" or "admin".' })
}

export async function listAdminUsers(pb: PocketBase): Promise<AdminUser[]> {
  const rows = await pb.collection('users').getFullList<PbUserRecord>({ sort: '-created', requestKey: null })
  const users: AdminUser[] = []
  for (const row of rows) {
    const user = adminUserFromRecord(row)
    if (user) users.push(user)
  }
  return users
}

/**
 * Change one user's role. An admin may not demote themselves — that would
 * leave the behind-the-scenes area without its current operator.
 */
export async function updateAdminUserRole(
  pb: PocketBase,
  userId: string,
  role: UserRole,
  callerId: string
): Promise<AdminUser> {
  if (userId === callerId && role !== 'admin') {
    throw createError({ statusCode: 400, statusMessage: 'Cannot demote yourself', message: 'You cannot remove your own admin role.' })
  }
  const updated = await pb.collection('users').update<PbUserRecord>(userId, { role })
  const user = adminUserFromRecord(updated)
  if (!user) {
    throw createError({ statusCode: 502, statusMessage: 'User unreadable', message: 'The updated user could not be read back.' })
  }
  return user
}

/** Delete a user account (their decks / sessions / results cascade). Not yourself. */
export async function deleteAdminUser(pb: PocketBase, userId: string, callerId: string): Promise<{ ok: true, id: string }> {
  if (userId === callerId) {
    throw createError({ statusCode: 400, statusMessage: 'Cannot delete yourself', message: 'You cannot delete your own account here.' })
  }
  await pb.collection('users').getOne(userId)
  await pb.collection('users').delete(userId)
  return { ok: true, id: userId }
}

/* -------------------------------------------------------------------------- */
/* Decks                                                                      */
/* -------------------------------------------------------------------------- */

export interface AdminDeck extends CardReadingDeck {
  /** PocketBase record id — what PATCH/DELETE /api/admin/decks/:id take. */
  recordId: string
  slug: string
  isSystem: boolean
  ownerId: string
  ownerName: string
  ownerEmail: string
}

interface OwnerRow {
  id: string
  email?: string
  name?: string
}

async function loadOwnerIndex(pb: PocketBase): Promise<Map<string, OwnerRow>> {
  const rows = await pb.collection('users').getFullList<OwnerRow>({ fields: 'id,email,name', requestKey: null })
  return new Map(rows.map(row => [row.id, row]))
}

function adminDeckFromRecord(
  record: PbDeckRecord,
  slots: readonly PbDeckSlotRecord[],
  tagNames: Map<string, string>,
  owners: Map<string, OwnerRow>
): AdminDeck | null {
  const deck = deckFromRecords(record, slots, tagNames)
  if (!deck) return null
  const owner = record.owner ? owners.get(String(record.owner)) : undefined
  return {
    ...deck,
    recordId: String(record.id ?? ''),
    slug: String(record.slug ?? ''),
    isSystem: record.is_system === true,
    ownerId: String(record.owner ?? ''),
    ownerName: owner?.name ?? '',
    ownerEmail: owner?.email ?? ''
  }
}

/** Every deck (system + every player's custom decks) with slots resolved. */
export async function listAdminDecks(pb: PocketBase): Promise<AdminDeck[]> {
  const [records, slots, tags, owners] = await Promise.all([
    pb.collection('decks').getFullList<PbDeckRecord>({ sort: 'created', requestKey: null }),
    pb.collection('deck_slots').getFullList<PbDeckSlotRecord>({ sort: 'position', requestKey: null }),
    loadDeckTags(pb),
    loadOwnerIndex(pb)
  ])

  const tagNames = deckTagNameIndex(tags)
  const slotsByDeck = new Map<string, PbDeckSlotRecord[]>()
  for (const slot of slots) {
    const deckId = String(slot.deck ?? '')
    if (!deckId) continue
    const list = slotsByDeck.get(deckId) ?? []
    list.push(slot)
    slotsByDeck.set(deckId, list)
  }

  const out: AdminDeck[] = []
  for (const record of records) {
    const deck = adminDeckFromRecord(record, slotsByDeck.get(record.id) ?? [], tagNames, owners)
    if (deck) out.push(deck)
  }
  return out
}

export async function fetchAdminDeck(pb: PocketBase, recordId: string): Promise<AdminDeck> {
  const record = await pb.collection('decks').getOne<PbDeckRecord>(recordId)
  const [slots, tags, owners] = await Promise.all([
    pb.collection('deck_slots').getFullList<PbDeckSlotRecord>({ filter: `deck = "${recordId}"`, sort: 'position', requestKey: null }),
    loadDeckTags(pb),
    loadOwnerIndex(pb)
  ])
  const deck = adminDeckFromRecord(record, slots, deckTagNameIndex(tags), owners)
  if (!deck) {
    throw createError({ statusCode: 502, statusMessage: 'Deck unreadable', message: 'The deck could not be read back.' })
  }
  return deck
}

/**
 * Overwrite ANY deck (system decks included) with a deck draft — the same
 * `{ name, description, mode, settings }` shape POST/PUT /api/decks take.
 * Slots are reconciled by position; `owner`, `slug` and `is_system` are left
 * untouched so editing a shipped deck never turns it into a custom one.
 */
export async function updateAdminDeck(pb: PocketBase, recordId: string, draft: DeckWriteDraft): Promise<AdminDeck> {
  await pb.collection('decks').getOne<PbDeckRecord>(recordId)
  const tags = await loadDeckTags(pb)
  const payload = deckWritePayload(draft, deckTagIdIndex(tags))
  await pb.collection('decks').update(recordId, payload.record)
  await syncDeckSlots(pb, recordId, payload.slots)
  return await fetchAdminDeck(pb, recordId)
}

/** Delete any deck (system or custom). Slots cascade; games keep `deck_name`. */
export async function deleteAdminDeck(pb: PocketBase, recordId: string): Promise<{ ok: true, id: string }> {
  await pb.collection('decks').getOne<PbDeckRecord>(recordId)
  await pb.collection('decks').delete(recordId)
  return { ok: true, id: recordId }
}

/* -------------------------------------------------------------------------- */
/* Questions                                                                  */
/* -------------------------------------------------------------------------- */

export type AdminQuestionType = 'open' | 'multiple-choice'

export interface AdminQuestion {
  id: string
  externalId: string
  question: string
  answer: string
  type: AdminQuestionType
  options: string[]
  pack: string
  packName: string
  tags: string[]
  tagNames: string[]
  created: string
  updated: string
}

export interface AdminPack {
  id: string
  name: string
  slug: string
}

export interface AdminTag {
  id: string
  name: string
  label: string
  category: string
}

export interface AdminTaxonomy {
  packs: AdminPack[]
  tags: AdminTag[]
}

export interface AdminQuestionPage extends AdminTaxonomy {
  items: AdminQuestion[]
  totalItems: number
  page: number
  perPage: number
  totalPages: number
}

interface PbAdminQuestionRecord {
  id: string
  external_id?: string
  question?: string
  answer?: string
  type?: string
  options?: unknown
  pack?: string
  tags?: unknown
  created?: string
  updated?: string
}

/** Question options may arrive as an array or as raw JSON text — always a string[]. */
function optionsFromRecord(value: unknown): string[] {
  let parsed = value
  if (typeof parsed === 'string') {
    try {
      parsed = JSON.parse(parsed)
    }
    catch {
      parsed = []
    }
  }
  if (!Array.isArray(parsed)) return []
  return parsed
    .map(option => String(option ?? '').trim())
    .filter(option => option.length > 0)
}

export function adminQuestionFromRecord(
  record: PbAdminQuestionRecord | null | undefined,
  packNames: Map<string, string>,
  tagNames: Map<string, string>
): AdminQuestion | null {
  if (!record || typeof record.id !== 'string' || !record.id) return null
  const type: AdminQuestionType = record.type === 'multiple-choice' ? 'multiple-choice' : 'open'
  const pack = String(record.pack ?? '').trim()
  const tagIds = (Array.isArray(record.tags) ? record.tags : []).map(tag => String(tag ?? '')).filter(Boolean)
  return {
    id: record.id,
    externalId: String(record.external_id ?? '').trim(),
    question: String(record.question ?? '').trim(),
    answer: String(record.answer ?? '').trim(),
    type,
    options: type === 'multiple-choice' ? optionsFromRecord(record.options) : [],
    pack,
    packName: pack ? (packNames.get(pack) ?? '') : '',
    tags: tagIds,
    tagNames: tagIds.map(id => tagNames.get(id) ?? '').filter(Boolean),
    created: String(record.created ?? ''),
    updated: String(record.updated ?? '')
  }
}

/** Packs + tags — the vocabulary the admin question editor picks from. */
export async function loadAdminTaxonomy(pb: PocketBase): Promise<AdminTaxonomy> {
  const [packs, tags] = await Promise.all([
    pb.collection('packs').getFullList<AdminPack>({ fields: 'id,name,slug', sort: 'name', requestKey: null }),
    pb.collection('tags').getFullList<AdminTag>({ fields: 'id,name,label,category', sort: 'name', requestKey: null })
  ])
  return {
    packs: packs.map(pack => ({ id: pack.id, name: String(pack.name ?? ''), slug: String(pack.slug ?? '') })),
    tags: tags.map(tag => ({
      id: tag.id,
      name: String(tag.name ?? ''),
      label: String(tag.label ?? ''),
      category: String(tag.category ?? '')
    }))
  }
}

export interface AdminQuestionQuery {
  search?: string
  pack?: string
  page?: number
  perPage?: number
}

function cleanPage(value: unknown, fallback: number, max: number): number {
  const num = typeof value === 'number' ? value : Number.parseInt(String(value ?? ''), 10)
  if (!Number.isFinite(num) || num < 1) return fallback
  return Math.min(max, Math.trunc(num))
}

/** One page of questions (searchable by prompt/answer/external id, filterable by pack). */
export async function listAdminQuestions(pb: PocketBase, query: AdminQuestionQuery = {}): Promise<AdminQuestionPage> {
  const page = cleanPage(query.page, 1, 10_000)
  const perPage = cleanPage(query.perPage, 25, 100)
  const search = String(query.search ?? '').trim()
  const pack = String(query.pack ?? '').trim()

  const conditions: string[] = []
  const params: Record<string, string> = {}
  if (pack) {
    conditions.push('pack = {:pack}')
    params.pack = pack
  }
  if (search) {
    conditions.push('(question ~ {:search} || answer ~ {:search} || external_id ~ {:search})')
    params.search = search
  }
  const filter = conditions.length ? pb.filter(conditions.join(' && '), params) : ''

  const [list, taxonomy] = await Promise.all([
    pb.collection('questions').getList<PbAdminQuestionRecord>(page, perPage, {
      filter,
      sort: '-created',
      requestKey: null
    }),
    loadAdminTaxonomy(pb)
  ])

  const packNames = new Map(taxonomy.packs.map(entry => [entry.id, entry.name]))
  const tagNames = new Map(taxonomy.tags.map(entry => [entry.id, entry.name]))
  const items: AdminQuestion[] = []
  for (const record of list.items) {
    const question = adminQuestionFromRecord(record, packNames, tagNames)
    if (question) items.push(question)
  }

  return {
    items,
    totalItems: list.totalItems,
    page: list.page,
    perPage: list.perPage,
    totalPages: list.totalPages,
    packs: taxonomy.packs,
    tags: taxonomy.tags
  }
}

export interface AdminQuestionInput {
  externalId?: string
  question: string
  answer: string
  type: AdminQuestionType
  options: string[]
  pack: string
  tags: string[]
}

const MAX_QUESTION_TEXT = 500
const MAX_EXTERNAL_ID = 64
const MIN_MC_OPTIONS = 4

function badQuestion(message: string): never {
  throw createError({ statusCode: 400, statusMessage: 'Invalid question', message })
}

/** Validate + clean an admin question write body into the row's fields. */
export function adminQuestionInputFromBody(body: unknown): AdminQuestionInput {
  const source = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>

  const question = String(source.question ?? '').trim()
  if (!question) badQuestion('Enter the question text.')
  if (question.length > MAX_QUESTION_TEXT) badQuestion(`Question must be ${MAX_QUESTION_TEXT} characters or fewer.`)

  const answer = String(source.answer ?? '').trim()
  if (!answer) badQuestion('Enter the answer.')
  if (answer.length > MAX_QUESTION_TEXT) badQuestion(`Answer must be ${MAX_QUESTION_TEXT} characters or fewer.`)

  const rawType = String(source.type ?? 'open').trim().toLowerCase()
  if (rawType !== 'open' && rawType !== 'multiple-choice') badQuestion('Type must be "open" or "multiple-choice".')
  const type: AdminQuestionType = rawType

  let options: string[] = []
  if (type === 'multiple-choice') {
    const rawOptions = Array.isArray(source.options)
      ? source.options
      : (typeof source.options === 'string' ? source.options.split('\n') : [])
    options = rawOptions.map(option => String(option ?? '').trim()).filter(option => option.length > 0)
    if (options.length < MIN_MC_OPTIONS) {
      badQuestion(`A multiple-choice question needs at least ${MIN_MC_OPTIONS} options.`)
    }
  }

  const pack = String(source.pack ?? '').trim()
  if (!pack) badQuestion('Pick a pack for the question.')

  const tags = (Array.isArray(source.tags) ? source.tags : [])
    .map(tag => String(tag ?? '').trim())
    .filter(Boolean)
  const uniqueTags = [...new Set(tags)]
  if (uniqueTags.length === 0) badQuestion('Pick at least one tag for the question.')

  const externalId = source.externalId === undefined || source.externalId === null
    ? undefined
    : String(source.externalId).trim()
  if (externalId !== undefined && externalId.length > MAX_EXTERNAL_ID) {
    badQuestion(`External id must be ${MAX_EXTERNAL_ID} characters or fewer.`)
  }

  return { externalId, question, answer, type, options, pack, tags: uniqueTags }
}

function questionWriteFields(input: AdminQuestionInput, externalId: string): Record<string, unknown> {
  return {
    external_id: externalId,
    question: input.question,
    answer: input.answer,
    type: input.type,
    options: input.type === 'multiple-choice' ? input.options : null,
    pack: input.pack,
    tags: input.tags
  }
}

export async function createAdminQuestion(pb: PocketBase, input: AdminQuestionInput): Promise<AdminQuestion> {
  const created = await pb.collection('questions').create<PbAdminQuestionRecord>(
    questionWriteFields(input, input.externalId ?? '')
  )
  const taxonomy = await loadAdminTaxonomy(pb)
  const question = adminQuestionFromRecord(
    created,
    new Map(taxonomy.packs.map(pack => [pack.id, pack.name])),
    new Map(taxonomy.tags.map(tag => [tag.id, tag.name]))
  )
  if (!question) {
    throw createError({ statusCode: 502, statusMessage: 'Question unreadable', message: 'The new question could not be read back.' })
  }
  return question
}

export async function updateAdminQuestion(pb: PocketBase, id: string, input: AdminQuestionInput): Promise<AdminQuestion> {
  const existing = await pb.collection('questions').getOne<PbAdminQuestionRecord>(id)
  const externalId = input.externalId !== undefined
    ? input.externalId
    : String(existing.external_id ?? '')
  const updated = await pb.collection('questions').update<PbAdminQuestionRecord>(
    id,
    questionWriteFields(input, externalId)
  )
  const taxonomy = await loadAdminTaxonomy(pb)
  const question = adminQuestionFromRecord(
    updated,
    new Map(taxonomy.packs.map(pack => [pack.id, pack.name])),
    new Map(taxonomy.tags.map(tag => [tag.id, tag.name]))
  )
  if (!question) {
    throw createError({ statusCode: 502, statusMessage: 'Question unreadable', message: 'The updated question could not be read back.' })
  }
  return question
}

export async function deleteAdminQuestion(pb: PocketBase, id: string): Promise<{ ok: true, id: string }> {
  await pb.collection('questions').getOne(id)
  await pb.collection('questions').delete(id)
  return { ok: true, id }
}

/* -------------------------------------------------------------------------- */
/* Game sessions + results (every player)                                     */
/* -------------------------------------------------------------------------- */

export interface AdminSessionSummary extends SessionSummary {
  ownerId: string
  ownerName: string
  ownerEmail: string
}

export interface AdminResultSummary extends ResultSummary {
  ownerId: string
  ownerName: string
  ownerEmail: string
}

function ownerMeta(ownerId: string, owners: Map<string, OwnerRow>) {
  const owner = ownerId ? owners.get(ownerId) : undefined
  return {
    ownerId,
    ownerName: owner?.name ?? '',
    ownerEmail: owner?.email ?? ''
  }
}

/** Newest 200 game sessions across ALL users (in progress + finished). */
export async function listAdminSessions(pb: PocketBase, limit = 200): Promise<AdminSessionSummary[]> {
  const [list, owners] = await Promise.all([
    pb.collection('game_sessions').getList<PbGameSessionRecord>(1, limit, { sort: '-updated', requestKey: null }),
    loadOwnerIndex(pb)
  ])
  const sessions: AdminSessionSummary[] = []
  for (const record of list.items) {
    const summary = sessionSummaryFromRecord(record)
    if (!summary) continue
    sessions.push({ ...summary, ...ownerMeta(String(record.owner ?? ''), owners) })
  }
  return sessions
}

/** Newest 200 finished games across ALL users (game_results rows). */
export async function listAdminResults(pb: PocketBase, limit = 200): Promise<AdminResultSummary[]> {
  const [list, owners] = await Promise.all([
    pb.collection('game_results').getList<PbGameResultRecord>(1, limit, { sort: '-finished_at', requestKey: null }),
    loadOwnerIndex(pb)
  ])
  const results: AdminResultSummary[] = []
  for (const record of list.items) {
    const summary = resultSummaryFromRecord(record)
    if (!summary) continue
    results.push({ ...summary, ...ownerMeta(String(record.owner ?? ''), owners) })
  }
  return results
}
