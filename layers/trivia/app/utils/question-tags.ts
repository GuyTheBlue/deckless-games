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
 *   pack        friends, bbt, lotr ...        (SERIES_TAGS)
 *   season      "season 1" (legacy) / friends-s1 (pack-scoped)
 *   episode     "episode 5" (legacy) / friends-s1e5 (pack-scoped) — IDENTIFICATION ONLY
 *   name        episode-title slug (the-one-with-the-thumb)     — IDENTIFICATION ONLY
 *   difficulty  easy | medium | hard
 *   format      open | multiple-choice
 *   genre / theme — filter axes of the tags collection; a tag that arrives
 *                 without either shape groups under topic
 *   topic       everything else (relationships, jobs, apartments, ...)
 *
 * The filter UI offers the 7 filter axes only (FILTER_TAG_CATEGORIES: pack,
 * season, topic, genre, theme, difficulty, format). Episode and name tags are
 * restored on every question and in the `tags` collection for display and
 * identification, but they are NEVER offered as filters.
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

export type TagCategory =
  | 'pack'
  | 'season'
  | 'genre'
  | 'theme'
  | 'episode'
  | 'name'
  | 'difficulty'
  | 'format'
  | 'topic'

/** Every category the tag catalogue knows about (picker order: filters first). */
export const TAG_CATEGORIES: readonly TagCategory[] = [
  'pack',
  'season',
  'topic',
  'genre',
  'theme',
  'difficulty',
  'format',
  'episode',
  'name'
]

/**
 * The 7 filter axes the filter UI offers — pack, season, topic, genre, theme,
 * difficulty, format. `episode` and `name` are identification tags
 * (friends-s1e5, the-one-with-the-thumb) kept on the question and in the tags
 * collection for display — never filterable.
 */
export const FILTER_TAG_CATEGORIES: readonly TagCategory[] = [
  'pack',
  'season',
  'topic',
  'genre',
  'theme',
  'difficulty',
  'format'
]

/** Categories that are identification-only — hidden from the filter UI. */
export const HIDDEN_TAG_CATEGORIES: readonly TagCategory[] = ['episode', 'name']

export const TAG_CATEGORY_LABELS: Record<TagCategory, string> = {
  pack: 'PACK',
  season: 'SEASON',
  genre: 'GENRE',
  theme: 'THEME',
  episode: 'EPISODE',
  name: 'NAME',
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
/** Pack-scoped tags: friends-s3 (season) and friends-s1e5 (episode). */
const SCOPED_EPISODE_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*-s\d+e\d+$/
const SCOPED_SEASON_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*-s\d+$/

/** Trim, lowercase and collapse internal whitespace — the canonical tag form. */
export function normaliseTag(value: unknown): string {
  if (typeof value !== 'string') return ''
  return value.trim().toLowerCase().replace(/\s+/g, ' ')
}

/**
 * Episode-title slug — the same rule the parser/importer use for the `name`
 * tag: "The One with the Thumb" → "the-one-with-the-thumb".
 */
export function tagSlug(value: unknown): string {
  return String(value ?? '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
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

/**
 * Which category a tag belongs to — the tag string alone decides, except for
 * episode-name tags which are plain slugs indistinguishable from topics: pass
 * the bank's episode-name slugs (`episodeNameSlugs`, built by `tagCatalog`)
 * and those classify as `name` instead of `topic`.
 */
export function tagCategory(tag: unknown, episodeNameSlugs?: ReadonlySet<string>): TagCategory {
  const value = normaliseTag(tag)
  if ((DIFFICULTY_TAGS as readonly string[]).includes(value)) return 'difficulty'
  if (FORMAT_TAGS.includes(value)) return 'format'
  if (EPISODE_PATTERN.test(value) || SCOPED_EPISODE_PATTERN.test(value)) return 'episode'
  if (SEASON_PATTERN.test(value) || SCOPED_SEASON_PATTERN.test(value)) return 'season'
  if (SERIES_TAGS.includes(value)) return 'pack'
  if (episodeNameSlugs?.has(value) || episodeNameSlugs?.has(tagSlug(value))) return 'name'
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
  /** Tags the filter UI may offer (the 7 filter axes — episode/name excluded), sorted. */
  filterable: string[]
  /** Tags grouped by category, each list sorted. */
  byCategory: Record<TagCategory, string[]>
}

/** One collapsible section of the filter UI: an axis, its label and its tags. */
export interface TagGroup {
  category: TagCategory
  label: string
  tags: string[]
}

/**
 * The filter sections the UI shows: the 7 filter axes in order, each with its
 * tags — and an axis with no tags (or an identification axis like episode/name)
 * is left out entirely, so the picker never renders an empty or hidden section.
 */
export function filterTagGroups(
  byCategory: Partial<Record<TagCategory, readonly string[]>>
): TagGroup[] {
  return FILTER_TAG_CATEGORIES
    .map(category => ({
      category,
      label: TAG_CATEGORY_LABELS[category],
      tags: [...(byCategory[category] ?? [])]
    }))
    .filter(group => group.tags.length > 0)
}

/**
 * Every tag the loaded bank offers (explicit tags + difficulty + format),
 * grouped by category. Episode-name tags are matched against each question's
 * `episode_name` slug so they land in `name` (identification) instead of
 * leaking into `topic`; episode tags (`friends-s1e5`) classify as `episode`.
 * Both are kept in `all` and `byCategory`, and excluded from `filterable`.
 */
export function tagCatalog(questions: readonly Question[]): TagCatalog {
  const all = new Set<string>()
  const episodeNameSlugs = new Set<string>()
  for (const q of questions) {
    for (const tag of questionTags(q)) all.add(tag)
    const slug = tagSlug(q.episode_name)
    if (slug) episodeNameSlugs.add(slug)
  }

  const byCategory = Object.fromEntries(
    TAG_CATEGORIES.map(category => [category, [] as string[]])
  ) as Record<TagCategory, string[]>

  for (const tag of [...all].sort()) byCategory[tagCategory(tag, episodeNameSlugs)].push(tag)

  const filterable = TAG_CATEGORIES
    .filter(category => FILTER_TAG_CATEGORIES.includes(category))
    .flatMap(category => byCategory[category])
    .sort()

  return { all: [...all].sort(), filterable, byCategory }
}

/**
 * "S1 E5 · The One with the Thumb" — the display line for a question, built
 * from its display fields (season_number, episode_number, episode_name). Empty
 * string when the question carries no episode coordinates.
 */
export function questionEpisodeLabel(
  question: Pick<Question, 'season_number' | 'episode_number' | 'episode_name'>
): string {
  const season = question.season_number ?? null
  const episode = question.episode_number ?? null
  const parts: string[] = []
  if (season && episode) parts.push(`S${season} E${episode}`)
  else if (season) parts.push(`S${season}`)
  else if (episode) parts.push(`E${episode}`)
  const name = String(question.episode_name ?? '').trim()
  if (name) parts.push(name)
  return parts.join(' · ')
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

/**
 * Display names for the pack badge shown on question cards — the series tag
 * (`friends`, `bbt`) mapped to the label the table sees. Unknown series tags
 * fall back to their upper-cased tag so a new pack never renders blank.
 */
export const PACK_DISPLAY_NAMES: Record<string, string> = {
  friends: 'FRIENDS',
  bbt: 'THE BIG BANG THEORY'
}

/** The badge label for a series tag ("friends" → "FRIENDS", "bbt" → "THE BIG BANG THEORY"). */
export function packDisplayName(tag: unknown): string {
  const value = normaliseTag(tag)
  if (!value) return ''
  return PACK_DISPLAY_NAMES[value] ?? value.toUpperCase()
}

/**
 * The pack badge label for a question — the series it belongs to, read off
 * its pack tag. '' when the question carries no series tag.
 */
export function questionPackLabel(question: Pick<Question, 'tags'>): string {
  const [series] = questionSeries(question)
  return series ? packDisplayName(series) : ''
}
