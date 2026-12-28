/**
 * PocketBase records → the app's Question shape — pure, dependency-free.
 *
 * PocketBase stores the bank relationally (see docs/pocketbase-schema.md):
 * a question row carries its prompt/answer/type/options and its tag vocabulary
 * as a `tags` many-to-many relation (ids into the `tags` collection), plus a
 * `pack` relation. The rest of the app wants one flat `Question`:
 *
 *   PB record                                   Question
 *   ---------                                   --------
 *   external_id (or id)                         id
 *   question / answer                           question / answer
 *   type ('open' | 'multiple-choice')           type
 *   options (json array or null)                options
 *   tags: [tagIds]  ── tags collection names →  tags: ['friends', 'friends-s1', ...]
 *   difficulty tag (easy|medium|hard)           difficulty
 *   season_number / episode_number / episode_name → same (display-only)
 *
 * There are no difficulty / season / episode columns used for filtering:
 * difficulty is a tag ('easy' | 'medium' | 'hard'), seasons are tags
 * (`friends-s3`), and the pack is itself a tag (`friends`). season_number,
 * episode_number and episode_name are display-only coordinates carried onto
 * the Question for the UI. This module walks the tag relation back into the
 * exact tag strings the bank has always carried, so the slot filters, the tag
 * picker and the card-reading engines behave identically whether the bank
 * came from PocketBase or from the offline JSON fallback.
 *
 * Nothing here touches Vue, Nuxt or the network, so it is unit tested directly
 * (tests/unit/question-records.test.ts). The shared Question type lives in
 * app/types/game.ts and is imported by relative path because `~` inside a
 * layer points at the LAYER's srcDir, not the root app's.
 */
import type { Question, QuestionDifficulty, QuestionType } from '../../../../app/types/game'
import { DIFFICULTY_TAGS } from './question-tags'

/** One row of PocketBase's `tags` collection (fields we read). */
export interface PbTagRecord {
  id: string
  name?: string
  label?: string
  category?: string
}

/** One row of PocketBase's `questions` collection (fields we read). */
export interface PbQuestionRecord {
  id: string
  external_id?: string
  question?: string
  answer?: string
  type?: string
  options?: unknown
  pack?: string
  tags?: unknown
  season_number?: number | null
  episode_number?: number | null
  episode_name?: string | null
}

/** Difficulty given to a row that carries no difficulty tag at all. */
export const DEFAULT_DIFFICULTY: QuestionDifficulty = 'medium'

/** Question cards take their colour from the slot; the bank itself carries none. */
export const DEFAULT_QUESTION_COLOR = ''

/** `Map<tag id, tag name>` — the lookup that turns a question's tag ids into names. */
export function indexTagNames(tags: readonly PbTagRecord[]): Map<string, string> {
  const map = new Map<string, string>()
  for (const tag of Array.isArray(tags) ? tags : []) {
    if (!tag || typeof tag.id !== 'string' || !tag.id) continue
    const name = String(tag.name ?? '').trim().toLowerCase()
    if (name) map.set(tag.id, name)
  }
  return map
}

function cleanOptions(value: unknown): string[] | null {
  if (!Array.isArray(value)) return null
  const options = value
    .map(option => String(option ?? '').trim())
    .filter(option => option.length > 0)
  return options.length > 0 ? options : null
}

/** Positive whole number or null — PocketBase stores "unset" as 0. */
function positiveInt(value: unknown): number | null {
  const n = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(n) && n > 0 ? Math.trunc(n) : null
}

/**
 * Map one PocketBase question row to a Question, or null when the row is not
 * usable (no id, empty prompt or empty answer — PocketBase enforces these on
 * write, so a null here means a broken/hand-edited row and the caller skips it).
 *
 * `tagNames` is `indexTagNames(tags)`; an id missing from it is dropped rather
 * than leaked as a raw id, so a dangling relation can never become a phantom tag.
 */
export function questionFromRecord(
  record: PbQuestionRecord | null | undefined,
  tagNames: Map<string, string>
): Question | null {
  if (!record || typeof record !== 'object') return null

  const id = String(record.external_id ?? '').trim() || String(record.id ?? '').trim()
  const question = String(record.question ?? '').trim()
  const answer = String(record.answer ?? '').trim()
  if (!id || !question || !answer) return null

  const tags: string[] = []
  for (const rawId of Array.isArray(record.tags) ? record.tags : []) {
    const name = tagNames.get(String(rawId))
    if (name && !tags.includes(name)) tags.push(name)
  }

  const type: QuestionType = record.type === 'multiple-choice' ? 'multiple-choice' : 'open'
  const difficulty = DIFFICULTY_TAGS.find(tag => tags.includes(tag)) ?? DEFAULT_DIFFICULTY

  return {
    id,
    question,
    answer,
    difficulty,
    type,
    options: type === 'multiple-choice' ? cleanOptions(record.options) : null,
    tags,
    color: DEFAULT_QUESTION_COLOR,
    season_number: positiveInt(record.season_number),
    episode_number: positiveInt(record.episode_number),
    episode_name: String(record.episode_name ?? '').trim() || null
  }
}

/**
 * Map a page (or the whole set) of PocketBase question rows into the bank,
 * sorted by question id so the bank order is stable between loads (and matches
 * the offline JSON order: friends-001, friends-002, ...). Unusable rows are
 * skipped; a duplicate id keeps the first row (external_id is unique in the DB,
 * so this can only fire on hand-made rows with a repeated id).
 */
export function questionsFromRecords(
  records: readonly PbQuestionRecord[],
  tags: readonly PbTagRecord[]
): Question[] {
  const tagNames = indexTagNames(tags)
  const out: Question[] = []
  const seen = new Set<string>()

  for (const record of Array.isArray(records) ? records : []) {
    const question = questionFromRecord(record, tagNames)
    if (!question || seen.has(question.id)) continue
    seen.add(question.id)
    out.push(question)
  }

  return out.sort((a, b) => a.id.localeCompare(b.id))
}

/** Every question of one pack (matched on the pack tag every packed question carries). */
export function questionsOfPack(questions: readonly Question[], pack: string | null | undefined): Question[] {
  const want = String(pack ?? '').trim().toLowerCase()
  if (!want) return [...questions]
  return questions.filter(question => question.tags.includes(want))
}
