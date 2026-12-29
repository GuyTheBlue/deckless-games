/**
 * PocketBase deck records ↔ the app's deck shapes — pure, dependency-free.
 *
 * PocketBase stores a deck relationally (docs/pocketbase-schema.md §8):
 *
 *   decks       one row per deck — questions_per_card, turns, difficulty,
 *               mode, game_type, answers_per_card, player_mode /
 *               player_count / player_order, the `players` seat snapshot,
 *               is_system, owner, slug
 *   deck_slots  one row per question slot — position (1-based), colour, the
 *               optional title label and the slot's tag filter as a `tags`
 *               relation (tag ids, never a JSON array)
 *
 * The rest of the app wants a CardReadingDeck: `settings` is a flat
 * CardReadingSettings (colours / slotTags / slotTitles arrays, playerNames /
 * playerColours arrays) with the slot tag filters as tag NAMES — the same
 * vocabulary the slot picker and the engines already speak.
 *
 * Identity rules:
 *   - system deck (is_system = true)  id = slug  ('friends-6', 'mixed-6', …)
 *     so the DB decks keep the ids the code defaults and the tests use.
 *   - custom deck (owner = user)      id = PocketBase record id (15 chars).
 *     Custom decks leave `slug` EMPTY: the unique index on slug is global
 *     across users, so two players both naming a deck "Friday Night" must not
 *     collide on it.
 *   - a deck saved while signed out (or when PocketBase was unreachable) keeps
 *     a local id (`local-…`, or the legacy `custom-…` localStorage id) until it
 *     is pushed to the account — see isPendingDeckId().
 *
 * Nothing here touches Vue, Nuxt or the network, so it is unit tested directly
 * (tests/unit/deck-records.test.ts).
 */
import type { AnswersPerCard, GameType, PlayerOrder, QuestionDifficulty } from '../../../../app/types/game'
import {
  MAX_PLAYERS,
  MAX_QUESTIONS_PER_CARD,
  defaultPlayerColours,
  defaultSlotColours,
  isHexColour,
  normalisePlayerName,
  normaliseSlotTitle
} from './card-reading'
import {
  normaliseCardReadingSettings,
  normaliseDeckDescription,
  normaliseDeckMode,
  normaliseDeckName
} from './card-reading-settings'
import type {
  CardReadingDeck,
  CardReadingSettings,
  DeckMode,
  PlayerMode,
  StoredCardReadingDeck
} from './card-reading-settings'

/** One row of PocketBase's `decks` collection (the fields we read). */
export interface PbDeckRecord {
  id: string
  owner?: string
  slug?: string
  name?: string
  description?: string
  mode?: string
  game_type?: string
  questions_per_card?: number
  turns?: number
  difficulty?: string
  player_mode?: string
  player_count?: number
  player_order?: string
  answers_per_card?: string
  players?: unknown
  is_system?: boolean
  favourite?: boolean
  created?: string
  updated?: string
}

/** One row of PocketBase's `deck_slots` collection. */
export interface PbDeckSlotRecord {
  id?: string
  deck?: string
  position?: number
  colour?: string
  title?: string
  tags?: unknown
}

/** One row of PocketBase's `tags` collection (fields we read). */
export interface PbDeckTagRecord {
  id: string
  name?: string
}

/** A deck payload ready to POST/PUT to PocketBase (deck row + its slot rows). */
export interface DeckWritePayload {
  record: {
    name: string
    description: string
    mode: DeckMode
    game_type: GameType
    questions_per_card: number
    turns: number
    difficulty: QuestionDifficulty | 'all'
    player_mode: PlayerMode
    player_count: number
    player_order: PlayerOrder
    answers_per_card: AnswersPerCard
    players: { name: string, colour: string }[]
    favourite: boolean
  }
  slots: DeckSlotPayload[]
}

/** One slot row of a deck payload — `tags` are tag ids (resolved on write). */
export interface DeckSlotPayload {
  position: number
  colour: string
  title: string
  tags: string[]
}

/** What the API accepts when saving a deck (name + deck-level settings). */
export interface DeckWriteDraft {
  name: string
  description: string
  mode: DeckMode
  /** Starred (golden) deck. Missing / false = not starred. */
  favourite?: boolean
  settings: CardReadingSettings
}

/** PocketBase record ids are 15 lowercase alphanumerics ([a-z0-9]{15}). */
const PB_RECORD_ID = /^[a-z0-9]{15}$/

/**
 * Is this deck id a LOCAL (not yet in PocketBase) id? True for the
 * `local-…` ids minted while offline/signed out and for the legacy
 * `custom-…` localStorage ids — false only for a PocketBase record id.
 */
export function isPendingDeckId(id: string | null | undefined): boolean {
  const value = String(id ?? '').trim()
  return value.length > 0 && !PB_RECORD_ID.test(value)
}

/** `Map<tag id, tag name>` — turns slot tag ids into the app's tag names. */
export function deckTagNameIndex(tags: readonly PbDeckTagRecord[]): Map<string, string> {
  const map = new Map<string, string>()
  for (const tag of Array.isArray(tags) ? tags : []) {
    if (!tag || typeof tag.id !== 'string' || !tag.id) continue
    const name = String(tag.name ?? '').trim().toLowerCase()
    if (name) map.set(tag.id, name)
  }
  return map
}

/** `Map<tag name, tag id>` — turns slot tag names into relation ids on write. */
export function deckTagIdIndex(tags: readonly PbDeckTagRecord[]): Map<string, string> {
  const map = new Map<string, string>()
  for (const tag of Array.isArray(tags) ? tags : []) {
    if (!tag || typeof tag.id !== 'string' || !tag.id) continue
    const name = String(tag.name ?? '').trim().toLowerCase()
    if (name && !map.has(name)) map.set(name, tag.id)
  }
  return map
}

/** Epoch ms from a PocketBase date string; 0 when missing/unparseable. */
function timestampOf(value: unknown): number {
  const text = String(value ?? '').trim()
  if (!text) return 0
  // PocketBase dates are `YYYY-MM-DD HH:MM:SS.mmmZ` — parse the space as T.
  const parsed = Date.parse(text.includes('T') ? text : text.replace(' ', 'T'))
  return Number.isFinite(parsed) ? parsed : 0
}

/** The seat snapshot `[{name, colour}]` → the padded player arrays. */
function seatsFromRecord(players: unknown): { names: string[], colours: string[] } {
  const names: string[] = []
  const colours: string[] = []
  const list = Array.isArray(players) ? players : []

  for (let index = 0; index < MAX_PLAYERS; index++) {
    const entry = list[index]
    const seat = (entry && typeof entry === 'object') ? entry as { name?: unknown, colour?: unknown } : {}
    const name = normalisePlayerName(seat.name)
    const colour = isHexColour(seat.colour) ? seat.colour.trim().toUpperCase() : undefined
    names.push(name)
    colours.push(colour ?? defaultPlayerColours(MAX_PLAYERS)[index] ?? defaultPlayerColours(1)[0]!)
  }

  return { names, colours }
}

/** The seats as stored on a deck: `[{ name, colour }]` for the active seats. */
function seatsFromSettings(settings: CardReadingSettings): { name: string, colour: string }[] {
  const seats: { name: string, colour: string }[] = []
  for (let index = 0; index < settings.playerCount; index++) {
    seats.push({
      name: settings.playerNames[index] ?? '',
      colour: settings.playerColours[index] ?? defaultPlayerColours(MAX_PLAYERS)[index] ?? '#F44336'
    })
  }
  return seats
}

/** All deck slots in position order (1-based position). */
function orderedSlots(slots: readonly PbDeckSlotRecord[]): PbDeckSlotRecord[] {
  return [...(Array.isArray(slots) ? slots : [])]
    .sort((a, b) => Number(a?.position ?? 0) - Number(b?.position ?? 0))
}

/**
 * Map one PocketBase deck row (+ its slot rows) to a CardReadingDeck, or null
 * when the row is unusable (no id, empty name — PocketBase requires the name,
 * so null only fires on a hand-edited row).
 *
 * `tagNames` is `deckTagNameIndex(tags)`; a slot tag id missing from it is
 * dropped rather than leaked as a raw id (same rule as question records).
 */
export function deckFromRecords(
  record: PbDeckRecord | null | undefined,
  slots: readonly PbDeckSlotRecord[],
  tagNames: Map<string, string>
): CardReadingDeck | null {
  if (!record || typeof record !== 'object') return null
  const recordId = String(record.id ?? '').trim()
  if (!recordId) return null

  const name = normaliseDeckName(record.name)
  if (!name) return null

  const slug = String(record.slug ?? '').trim()
  const isSystem = record.is_system === true
  const id = isSystem && slug ? slug : recordId

  const ordered = orderedSlots(slots ?? [])
  const colours = defaultSlotColours(MAX_QUESTIONS_PER_CARD)
  const slotTitles = Array.from({ length: MAX_QUESTIONS_PER_CARD }, () => '')
  const slotTags = Array.from({ length: MAX_QUESTIONS_PER_CARD }, () => [] as string[])

  for (const slot of ordered) {
    const position = Math.trunc(Number(slot.position ?? 0))
    if (position < 1 || position > MAX_QUESTIONS_PER_CARD) continue
    const index = position - 1
    const colour = isHexColour(slot.colour) ? slot.colour.trim().toUpperCase() : undefined
    if (colour) colours[index] = colour
    slotTitles[index] = normaliseSlotTitle(slot.title)
    const tags: string[] = []
    for (const rawId of Array.isArray(slot.tags) ? slot.tags : []) {
      const tagName = tagNames.get(String(rawId))
      if (tagName && !tags.includes(tagName)) tags.push(tagName)
    }
    slotTags[index] = tags
  }

  const seats = seatsFromRecord(record.players)

  const settings = normaliseCardReadingSettings({
    gameType: record.game_type,
    playerOrder: record.player_order,
    answersPerCard: record.answers_per_card,
    questionsPerCard: record.questions_per_card,
    turns: record.turns,
    difficulty: record.difficulty,
    playerMode: record.player_mode,
    playerCount: record.player_count,
    playerNames: seats.names,
    playerColours: seats.colours,
    colours,
    slotTags,
    slotTitles
  })

  const createdAt = timestampOf(record.created)
  const updatedAt = timestampOf(record.updated)

  return {
    id,
    name,
    description: normaliseDeckDescription(record.description),
    mode: normaliseDeckMode(record.mode),
    settings,
    isDefault: isSystem,
    ...(record.favourite === true ? { favourite: true } : {}),
    createdAt,
    updatedAt
  }
}

/** Every deck row mapped, when tags are known; unusable rows skipped. */
export function decksFromRecords(
  records: readonly PbDeckRecord[],
  slots: readonly PbDeckSlotRecord[],
  tags: readonly PbDeckTagRecord[]
): CardReadingDeck[] {
  const tagNames = deckTagNameIndex(tags)
  const byDeck = new Map<string, PbDeckSlotRecord[]>()
  for (const slot of Array.isArray(slots) ? slots : []) {
    const deckId = String(slot?.deck ?? '')
    if (!deckId) continue
    const list = byDeck.get(deckId) ?? []
    list.push(slot)
    byDeck.set(deckId, list)
  }

  const out: CardReadingDeck[] = []
  for (const record of Array.isArray(records) ? records : []) {
    const deck = deckFromRecords(record, byDeck.get(String(record?.id ?? '')) ?? [], tagNames)
    if (deck) out.push(deck)
  }
  return out
}

/** Trim a mapped CardReadingDeck down to the stored custom-deck shape. */
export function storedDeckFromDeck(deck: CardReadingDeck): StoredCardReadingDeck {
  return {
    id: deck.id,
    name: deck.name,
    description: deck.description,
    mode: deck.mode,
    settings: deck.settings,
    ...(deck.favourite === true ? { favourite: true } : {}),
    createdAt: deck.createdAt ?? 0,
    updatedAt: deck.updatedAt ?? 0
  }
}

/**
 * Build the PocketBase write payload for a deck: the deck row fields plus one
 * slot row per question on a card (positions 1..questionsPerCard). Slot tags
 * are resolved to tag ids through `tagIdByName`; a tag name with no tag row is
 * left out (a relation cannot point at nothing).
 */
export function deckWritePayload(
  draft: DeckWriteDraft,
  tagIdByName: Map<string, string>
): DeckWritePayload {
  const settings = normaliseCardReadingSettings(draft.settings)
  const perCard = settings.questionsPerCard
  const slots: DeckSlotPayload[] = []

  for (let position = 1; position <= perCard; position++) {
    const index = position - 1
    const colour = settings.colours[index] ?? defaultSlotColours(perCard)[index] ?? '#F44336'
    const tags: string[] = []
    for (const tagName of settings.slotTags[index] ?? []) {
      const id = tagIdByName.get(tagName)
      if (id && !tags.includes(id)) tags.push(id)
    }
    slots.push({
      position,
      colour,
      title: settings.slotTitles[index] ?? '',
      tags
    })
  }

  return {
    record: {
      name: normaliseDeckName(draft.name),
      description: normaliseDeckDescription(draft.description),
      mode: normaliseDeckMode(draft.mode),
      game_type: settings.gameType,
      questions_per_card: perCard,
      turns: settings.turns,
      difficulty: settings.difficulty,
      player_mode: settings.playerMode,
      player_count: settings.playerCount,
      player_order: settings.playerOrder,
      answers_per_card: settings.answersPerCard,
      players: seatsFromSettings(settings),
      favourite: draft.favourite === true
    },
    slots
  }
}
