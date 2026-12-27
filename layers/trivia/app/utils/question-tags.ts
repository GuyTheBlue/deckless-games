/**
 * Question tag model — pure, dependency-free.
 *
 * Every question carries `tags: string[]` (e.g. ["friends", "season 1",
 * "episode 5"]). Difficulty and format are their own fields on the question,
 * but they read as tags too: `questionTags()` folds `difficulty` and `type`
 * into the tag list so a slot filter can say ["friends", "hard"] or
 * ["multiple-choice"] without a second filter mechanism.
 *
 * Tag categories (derived from the tag string — no separate table):
 *   series      friends, bbt, lotr ...        (SERIES_TAGS)
 *   season      "season 1", "season 2", ...
 *   episode     "episode 5", "episode: the one with ..."
 *   difficulty  easy | medium | hard
 *   format      open | multiple-choice
 *   topic       everything else (relationships, jobs, apartments, ...)
 *
 * Slot matching is AND logic: a question has to carry EVERY tag assigned to
 * the slot. An empty slot (no tags) means "no filter — every question".
 *
 * Nothing in here touches Vue or Nuxt, so it is unit tested directly
 * (tests/unit/question-tags.test.ts). The shared Question type lives in
 * app/types/game.ts and is imported by relative path because `~` inside a
 * layer points at the LAYER's srcDir, not the root app's.
 */
import type { Question, QuestionDifficulty } from '../../../../app/types/game'

export type TagCategory = 'series' | 'season' | 'episode' | 'difficulty' | 'format' | 'topic'

/** Display order of tag categories in the tag picker. */
export const TAG_CATEGORIES: readonly TagCategory[] = [
  'series',
  'season',
  'episode',
  'difficulty',
  'format',
  'topic'
]

export const TAG_CATEGORY_LABELS: Record<TagCategory, string> = {
  series: 'SERIES',
  season: 'SEASON',
  episode: 'EPISODE',
  difficulty: 'DIFFICULTY',
  format: 'FORMAT',
  topic: 'TOPIC'
}

/** Series tags a question can belong to. One dataset per series. */
export const SERIES_TAGS: readonly string[] = ['friends', 'bbt', 'lotr']

/** Difficulty tags — mirrors QuestionDifficulty. */
export const DIFFICULTY_TAGS: readonly QuestionDifficulty[] = ['easy', 'medium', 'hard']

/** Format tags — mirrors QuestionType ('open' | 'multiple-choice'). */
export const FORMAT_TAGS: readonly string[] = ['open', 'multiple-choice']

const SEASON_PATTERN = /^season\s+\d+$/
const EPISODE_PATTERN = /^episode(?:\s+\d+|\b)/

/** Trim, lowercase and collapse internal whitespace — the canonical tag form. */
export function normaliseTag(value: unknown): string {
  if (typeof value !== 'string') return ''
  return value.trim().toLowerCase().replace(/\s+/g, ' ')
}

/** Clean a tag list: normalise, drop blanks, drop duplicates, keep order. */
export function normaliseTags(input: readonly unknown[] | null | undefined): string[] {
  const out: string[] = []
  for (const raw of Array.isArray(input) ? input : []) {
    const tag = normaliseTag(raw)
    if (tag.length > 0 && !out.includes(tag)) out.push(tag)
  }
  return out
}

/** Which category a tag belongs to — the tag string alone decides. */
export function tagCategory(tag: unknown): TagCategory {
  const value = normaliseTag(tag)
  if ((DIFFICULTY_TAGS as readonly string[]).includes(value)) return 'difficulty'
  if (FORMAT_TAGS.includes(value)) return 'format'
  if (SEASON_PATTERN.test(value)) return 'season'
  if (EPISODE_PATTERN.test(value)) return 'episode'
  if (SERIES_TAGS.includes(value)) return 'series'
  return 'topic'
}

/**
 * Every tag a question answers to: its own `tags` plus its difficulty and
 * format (so ["friends"] + hard + multiple-choice is filterable as
 * ["friends", "hard", "multiple-choice"]).
 */
export function questionTags(question: Pick<Question, 'tags' | 'difficulty' | 'type'>): string[] {
  const tags = normaliseTags(question.tags)
  const extra = [normaliseTag(question.difficulty), normaliseTag(question.type)].filter(Boolean)
  return normaliseTags([...tags, ...extra])
}

/**
 * Tag matching for a slot filter. Tags are grouped by category (series,
 * season, episode, difficulty, format, topic) and the match is AND across
 * categories, OR within one: ["friends", "bbt"] means EITHER series,
 * ["friends", "bbt", "hard", "multiple-choice"] means (Friends or BBT) AND
 * hard AND multiple-choice. A question belongs to one series, one difficulty
 * and one format, so this is the only reading that lets a slot say "from both
 * series" while a plain single-tag slot stays an exact AND. Empty = matches.
 */
export function questionMatchesTags(
  question: Pick<Question, 'tags' | 'difficulty' | 'type'>,
  tags: readonly unknown[] | null | undefined
): boolean {
  const wanted = normaliseTags(tags)
  if (wanted.length === 0) return true

  const owned = questionTags(question)
  const groups = new Map<TagCategory, string[]>()
  for (const tag of wanted) {
    const category = tagCategory(tag)
    const group = groups.get(category) ?? []
    group.push(tag)
    groups.set(category, group)
  }

  for (const group of groups.values()) {
    if (!group.some(tag => owned.includes(tag))) return false
  }
  return true
}

/** Bank questions matching a slot's tags AND the deck's difficulty filter. */
export function filterQuestionsByTags(
  questions: readonly Question[],
  tags: readonly unknown[] | null | undefined,
  difficulty: QuestionDifficulty | 'all' = 'all'
): Question[] {
  const wantDifficulty = difficulty && difficulty !== 'all' ? difficulty : null
  return questions.filter((q) => {
    if (wantDifficulty && q.difficulty !== wantDifficulty) return false
    return questionMatchesTags(q, tags)
  })
}

export interface TagCatalog {
  /** Every tag in play, sorted. */
  all: string[]
  /** Tags grouped by category, each list sorted. */
  byCategory: Record<TagCategory, string[]>
}

/** Every tag the loaded bank offers (explicit tags + difficulty + format). */
export function tagCatalog(questions: readonly Question[]): TagCatalog {
  const all = new Set<string>()
  for (const q of questions) {
    for (const tag of questionTags(q)) all.add(tag)
  }

  const byCategory = Object.fromEntries(
    TAG_CATEGORIES.map(category => [category, [] as string[]])
  ) as Record<TagCategory, string[]>

  for (const tag of [...all].sort()) byCategory[tagCategory(tag)].push(tag)

  return { all: [...all].sort(), byCategory }
}

/**
 * The questions a single slot can draw from: slot tags (AND) + deck difficulty.
 * An empty tag list on the slot means "all questions" (no filter).
 */
export function slotPool(
  questions: readonly Question[],
  slotTags: readonly unknown[] | null | undefined,
  difficulty: QuestionDifficulty | 'all' = 'all'
): Question[] {
  return filterQuestionsByTags(questions, slotTags, difficulty)
}

/**
 * Union of the questions matching ANY slot's filter (deck difficulty applied):
 * the pool the whole pack is drawn from. A slot with no tags can deal ANY
 * question, so it opens the union back up to the whole bank. When no slot
 * filters anything, this is simply every question at the deck's difficulty.
 */
export function questionsMatchingAnySlot(
  questions: readonly Question[],
  slotTags: readonly (readonly unknown[])[] | null | undefined,
  difficulty: QuestionDifficulty | 'all' = 'all'
): Question[] {
  const slots = (Array.isArray(slotTags) ? slotTags : []).map(tags => normaliseTags(tags))
  const active = slots.filter(tags => tags.length > 0)
  if (active.length === 0 || active.length < slots.length) {
    return filterQuestionsByTags(questions, [], difficulty)
  }

  const seen = new Set<string>()
  const out: Question[] = []
  for (const tags of active) {
    for (const q of filterQuestionsByTags(questions, tags, difficulty)) {
      if (seen.has(q.id)) continue
      seen.add(q.id)
      out.push(q)
    }
  }
  return out
}

/** True when a question belongs to the named series (by its tags). */
export function questionSeries(question: Pick<Question, 'tags'>): string[] {
  return normaliseTags(question.tags).filter(tag => SERIES_TAGS.includes(tag))
}
