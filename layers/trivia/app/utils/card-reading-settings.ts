/**
 * Card-reading game settings — pure, dependency-free, storage-agnostic.
 *
 * These are GAME-TYPE-LEVEL settings: one shared set for every card-reading
 * game (questions per card, turns, difficulty, player count, and the colour,
 * TAG FILTER and optional TITLE assigned to each question slot). They live in
 * localStorage under CARD_READING_SETTINGS_KEY and survive a reload.
 *
 * A slot is a colour, a tag filter and an optional title travelling together
 * (index 0 = slot 1 = Q1). Each slot deals only questions carrying ALL its
 * tags (AND logic); a slot with no tags deals from every question. The title
 * is just a LABEL (e.g. "Season 1-2") — it never filters. Reordering slots
 * (drag-and-drop on the setup screen) moves colour, tags and title as one
 * unit — see `moveSlot`.
 *
 * PLAYERS: the seat count, the name on each seat and the colour each seat is
 * painted (playerNames / playerColours, MAX_PLAYERS long, '' = unnamed) live
 * in the same settings object, so they save, copy and travel with a deck the
 * way every other setting does.
 *
 * DECKS: a deck is a named, described configuration of these settings — the
 * one game (Clever Decks) reads its decks to know what to deal.
 * "Friends Trivia 6", "Friends Trivia 10", "Mixed Trivia 6" and "Friends
 * Trivia — Multiple Choice" ship as hard defaults; the player can save their
 * own into localStorage under CARD_READING_DECKS_KEY and delete them again.
 * Hard defaults (isDefault) always exist and can never be altered — only
 * copied. The stored list holds custom decks only. A legacy `presets` key
 * (pre-rename) is migrated on read.
 *
 * There is NO game-type level: the deck list is filtered and searched by its
 * TAGS (see `deckTags`), never by a game type. A deck's `mode` says which play
 * page it opens — 'card-reading' deals the read-aloud cards, 'multiple-choice'
 * hands over to the classic Friends trivia page (/game/friends-trivia).
 *
 * `readCardReadingSettings(storage)` / `writeCardReadingSettings(storage, s)`
 * take any `Storage` (window.localStorage in the app, an in-memory fake in
 * tests) so nothing in here touches Vue, Nuxt or a global.
 *
 * Pack forecasting: total cards in a pack = total available questions ÷
 * questions per card, ROUNDED DOWN, never capped. A 727-question bank at 6 per
 * card is 121 potential cards — the whole pack, not a 10-card slice. That same
 * floor is the ceiling on turns: there is no fixed turn cap, max turns =
 * floor(matching questions ÷ questions per card), so mixing datasets in
 * (Friends + BBT) raises the ceiling with the bank. With slot tag filters the
 * "available" figure is the questions matching ANY slot's filter (the deck's
 * difficulty applied), and per-slot counts ride along so a filtered slot that
 * cannot fill every card shows as short.
 */
import type { AnswersPerCard, GameType, PlayerOrder, Question, QuestionDifficulty } from '../../../../app/types/game'
import { normalisePlayerOrder } from './free-play'
import {
  DEFAULT_QUESTIONS_PER_CARD,
  DEFAULT_TURNS,
  MAX_PLAYERS,
  MAX_QUESTIONS_PER_CARD,
  defaultPlayerColours,
  defaultSlotColours,
  maxTurnsFor,
  normaliseAnswersPerCard,
  normalisePlayerColours,
  normalisePlayerNames,
  normaliseSlotColours,
  normaliseSlotTags,
  normaliseSlotTitles,
  normaliseSlotTitle,
  slotColourAt,
  slotTagsAt,
  slotTitleAt
} from './card-reading'
import { filterQuestionsByTags, questionsMatchingAnySlot, SERIES_TAGS } from './question-tags'

/** localStorage key — one settings object for the whole card-reading game type. */
export const CARD_READING_SETTINGS_KEY = 'deckless-games:card-reading:settings'
/** localStorage key — the player's own saved decks (hard defaults are code). */
export const CARD_READING_DECKS_KEY = 'deckless-games:card-reading:decks'
/** Legacy key from before presets were renamed to decks — read once for migration. */
export const CARD_READING_LEGACY_PRESETS_KEY = 'guy-games:card-reading:presets'
/** Pre-rename (guy-games → deckless-games) settings key — read once and moved across. */
export const CARD_READING_OLD_SETTINGS_KEY = 'guy-games:card-reading:settings'
/** Pre-rename (guy-games → deckless-games) decks key — read once and moved across. */
export const CARD_READING_OLD_DECKS_KEY = 'guy-games:card-reading:decks'

export const MIN_QUESTIONS_PER_CARD = 1
export const MIN_TURNS = 1
/** Never let the stored deck list grow without bound. */
export const MAX_CUSTOM_DECKS = 30
/** Longest deck name the UI accepts. */
export const MAX_DECK_NAME = 40
/** Longest deck description the UI accepts. */
export const MAX_DECK_DESCRIPTION = 120

export type PlayerMode = 'solo' | 'group'

/** The two game types of Clever Decks. */
export const GAME_TYPES: readonly GameType[] = ['one-for-one', 'free-play']

/** Clean a game type: anything unknown is the classic One for One flow. */
export function normaliseGameType(value: unknown): GameType {
  return value === 'free-play' ? 'free-play' : 'one-for-one'
}

/** "ONE FOR ONE" / "FREE PLAY" — the game type as the UI labels it. */
export function gameTypeLabel(gameType: GameType): string {
  return gameType === 'free-play' ? 'FREE PLAY' : 'ONE FOR ONE'
}

/**
 * The answers-per-card a game type ships with, for a deck that predates the
 * setting: One for One answers ONE question per card, Free Play marks every
 * question (its existing behaviour).
 */
export function defaultAnswersPerCardFor(gameType: unknown): AnswersPerCard {
  return normaliseGameType(gameType) === 'free-play' ? 'multiple' : 'single'
}

/**
 * Resolve a stored answers-per-card value: a valid 'single' / 'multiple'
 * wins, anything missing or junk falls back to the game type's default.
 */
export function resolveAnswersPerCard(value: unknown, gameType: unknown = 'one-for-one'): AnswersPerCard {
  if (value === 'single' || value === 'multiple') return value
  return defaultAnswersPerCardFor(gameType)
}

/** "ONE ANSWER PER CARD" / "MULTIPLE ANSWERS PER CARD" — the setting as the UI labels it. */
export function answersPerCardLabel(value: unknown): string {
  return normaliseAnswersPerCard(value) === 'multiple'
    ? 'MULTIPLE ANSWERS PER CARD'
    : 'ONE ANSWER PER CARD'
}

/** Everything the card-reading game remembers between sessions. */
export interface CardReadingSettings {
  /**
   * Which game type the deck is played with:
   *  - 'one-for-one' (default) — one card per turn, one question per card
   *  - 'free-play' — one card in the middle, reader reads as many questions as
   *    they like, manual turn switching, per-player stats
   */
  gameType: GameType
  /**
   * The order Free Play walks when a turn is ended (default = seat order,
   * ascending / descending = names A→Z / Z→A). Preselects the next answerer.
   */
  playerOrder: PlayerOrder
  /**
   * How many answers a card takes — a DECK setting, independent of the game
   * type: 'single' (one question per card is answered) or 'multiple' (every
   * question on the card can be marked). Missing in an old blob resolves to
   * the game type's default (One for One = single, Free Play = multiple).
   */
  answersPerCard: AnswersPerCard
  /** X — how many questions sit on each card. */
  questionsPerCard: number
  /** N — how many turns (cards) to deal. One turn = one card. */
  turns: number
  /** Difficulty filter for the deck. */
  difficulty: QuestionDifficulty | 'all'
  /** Player count: 1 (solo) or 2+ (group/table). */
  playerMode: PlayerMode
  /** How many seats at the table when playerMode is 'group' (2..MAX_PLAYERS). */
  playerCount: number
  /**
   * Player name per seat, index 0 = player 1. Always MAX_PLAYERS long; '' =
   * unnamed (the UI falls back to "Player N"). Saved with the deck.
   */
  playerNames: string[]
  /**
   * Player colour per seat, index 0 = player 1. Always MAX_PLAYERS long, hex.
   * Saved with the deck — the same palette the question slots use.
   */
  playerColours: string[]
  /** Colour per question slot, index 0 = slot 1 (Q1). Always MAX_QUESTIONS_PER_CARD long. */
  colours: string[]
  /**
   * Tag filter per question slot, index 0 = slot 1 (Q1). A slot deals only
   * questions carrying ALL its tags; `[]` = no filter (any question). Always
   * MAX_QUESTIONS_PER_CARD long.
   */
  slotTags: string[][]
  /**
   * Optional title (label) per question slot, index 0 = slot 1 (Q1) — e.g.
   * "Season 1-2", "Hard Questions". '' = no label. Always
   * MAX_QUESTIONS_PER_CARD long. A label ONLY: it never filters the deal; it
   * rides with the slot (colour + tags + title move together on reorder).
   */
  slotTitles: string[]
}

const DIFFICULTIES: readonly (QuestionDifficulty | 'all')[] = ['all', 'easy', 'medium', 'hard']

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const num = typeof value === 'number' ? value : Number.NaN
  if (!Number.isFinite(num)) return fallback
  return Math.min(max, Math.max(min, Math.round(num)))
}

/**
 * Min-only clamp: turns have NO artificial upper cap in settings — the pack
 * decides the ceiling (max turns = floor(matching questions ÷ per card)), so
 * the stored value only has to be a whole number of at least one turn.
 */
function clampMinInt(value: unknown, min: number, fallback: number): number {
  const num = typeof value === 'number' ? value : Number.NaN
  if (!Number.isFinite(num)) return fallback
  return Math.max(min, Math.round(num))
}

/** Factory for a fresh set of defaults (new arrays every call — never shared). */
export function defaultCardReadingSettings(): CardReadingSettings {
  return {
    gameType: 'one-for-one',
    playerOrder: 'default',
    answersPerCard: 'single',
    questionsPerCard: DEFAULT_QUESTIONS_PER_CARD,
    turns: DEFAULT_TURNS,
    difficulty: 'all',
    playerMode: 'solo',
    playerCount: 1,
    playerNames: normalisePlayerNames([], MAX_PLAYERS),
    playerColours: defaultPlayerColours(MAX_PLAYERS),
    colours: defaultSlotColours(MAX_QUESTIONS_PER_CARD),
    slotTags: normaliseSlotTags([], MAX_QUESTIONS_PER_CARD),
    slotTitles: normaliseSlotTitles([], MAX_QUESTIONS_PER_CARD)
  }
}

/**
 * Clean anything (parsed JSON, a partial patch, a half-broken object) into a
 * valid settings object: numbers clamped into range, difficulty/player mode
 * falling back to defaults, colours checked and padded, slot tag filters
 * normalised to a full slot list.
 */
export function normaliseCardReadingSettings(input: unknown): CardReadingSettings {
  const defaults = defaultCardReadingSettings()
  const source = (typeof input === 'object' && input !== null ? input : {}) as Partial<CardReadingSettings>

  const difficulty = DIFFICULTIES.includes(source.difficulty as QuestionDifficulty | 'all')
    ? source.difficulty as QuestionDifficulty | 'all'
    : defaults.difficulty

  const playerMode: PlayerMode = source.playerMode === 'group' ? 'group' : 'solo'
  const playerCount = playerMode === 'solo'
    ? 1
    : clampInt(source.playerCount, 2, MAX_PLAYERS, 2)
  const gameType = normaliseGameType(source.gameType)

  return {
    gameType,
    playerOrder: normalisePlayerOrder(source.playerOrder),
    answersPerCard: resolveAnswersPerCard(source.answersPerCard, gameType),
    questionsPerCard: clampInt(source.questionsPerCard, MIN_QUESTIONS_PER_CARD, MAX_QUESTIONS_PER_CARD, defaults.questionsPerCard),
    turns: clampMinInt(source.turns, MIN_TURNS, defaults.turns),
    difficulty,
    playerMode,
    playerCount,
    playerNames: normalisePlayerNames(source.playerNames, MAX_PLAYERS),
    playerColours: normalisePlayerColours(source.playerColours, MAX_PLAYERS),
    colours: normaliseSlotColours(source.colours, MAX_QUESTIONS_PER_CARD),
    slotTags: normaliseSlotTags(source.slotTags, MAX_QUESTIONS_PER_CARD),
    slotTitles: normaliseSlotTitles(source.slotTitles, MAX_QUESTIONS_PER_CARD)
  }
}

/** Parse a stored string (or null) into settings; garbage falls back to defaults. */
export function parseCardReadingSettings(raw: string | null | undefined): CardReadingSettings {
  if (!raw) return defaultCardReadingSettings()
  try {
    return normaliseCardReadingSettings(JSON.parse(raw))
  }
  catch {
    return defaultCardReadingSettings()
  }
}

/** The string shape written to localStorage. */
export function serialiseCardReadingSettings(settings: CardReadingSettings): string {
  return JSON.stringify(normaliseCardReadingSettings(settings))
}

/** Load the stored settings, or the defaults when nothing usable is stored. */
export function readCardReadingSettings(storage: Storage): CardReadingSettings {
  try {
    const current = storage.getItem(CARD_READING_SETTINGS_KEY)
    if (current !== null) return parseCardReadingSettings(current)
    // Pre-rename key (guy-games → deckless-games): read it once and copy it to the new key.
    const old = storage.getItem(CARD_READING_OLD_SETTINGS_KEY)
    if (old === null) return defaultCardReadingSettings()
    const settings = parseCardReadingSettings(old)
    try {
      storage.setItem(CARD_READING_SETTINGS_KEY, serialiseCardReadingSettings(settings))
    }
    catch {
      // A refusing storage still gets the migrated settings for this session.
    }
    return settings
  }
  catch {
    // Storage can throw (private mode, disabled cookies) — settings still work for the session.
    return defaultCardReadingSettings()
  }
}

/** Persist the settings; a storage that refuses the write is swallowed. */
export function writeCardReadingSettings(storage: Storage, settings: CardReadingSettings): void {
  try {
    storage.setItem(CARD_READING_SETTINGS_KEY, serialiseCardReadingSettings(settings))
  }
  catch {
    // Quota / disabled storage — the in-memory settings still hold for this session.
  }
}

/** The colours for the slots actually on a card of `settings.questionsPerCard` questions. */
export function activeSlotColours(settings: CardReadingSettings): string[] {
  return normaliseSlotColours(settings.colours, settings.questionsPerCard)
}

/** The tag filters for the slots actually on a card of `settings.questionsPerCard` questions. */
export function activeSlotTags(settings: CardReadingSettings): string[][] {
  return normaliseSlotTags(settings.slotTags, settings.questionsPerCard)
}

/** The titles (labels) for the slots actually on a card of `settings.questionsPerCard` questions. */
export function activeSlotTitles(settings: CardReadingSettings): string[] {
  return normaliseSlotTitles(settings.slotTitles, settings.questionsPerCard)
}

/** The player names for the seats actually at the table (playerCount long). */
export function activePlayerNames(settings: CardReadingSettings): string[] {
  return normalisePlayerNames(settings.playerNames, settings.playerCount)
}

/** The player colours for the seats actually at the table (playerCount long). */
export function activePlayerColours(settings: CardReadingSettings): string[] {
  return normalisePlayerColours(settings.playerColours, settings.playerCount)
}

/**
 * The player half of a settings object — what the players overlay dialog
 * writes back when its SAVE is pressed. Seat count and mode travel together:
 * one seat is solo, two or more is a group table.
 */
export interface PlayerSettings {
  playerCount: number
  playerMode: PlayerMode
  playerNames: string[]
  playerColours: string[]
}

/** The players currently at the table, ready to hand back to the dialog. */
export function playerSettingsOf(settings: CardReadingSettings): PlayerSettings {
  const clean = normaliseCardReadingSettings(settings)
  return {
    playerCount: clean.playerCount,
    playerMode: clean.playerMode,
    playerNames: [...clean.playerNames],
    playerColours: [...clean.playerColours]
  }
}

/** Replace one slot's title (0-based) and return the new settings; '' clears it. */
export function setSlotTitle(
  settings: CardReadingSettings,
  slotIndex: number,
  title: unknown
): CardReadingSettings {
  const index = clampInt(slotIndex, 0, MAX_QUESTIONS_PER_CARD - 1, 0)
  const slotTitles = normaliseSlotTitles(settings.slotTitles, MAX_QUESTIONS_PER_CARD)
  slotTitles[index] = normaliseSlotTitle(title)
  return normaliseCardReadingSettings({ ...settings, slotTitles })
}

/** Replace one slot's tag filter (0-based) and return the new settings. */
export function setSlotTags(
  settings: CardReadingSettings,
  slotIndex: number,
  tags: readonly unknown[]
): CardReadingSettings {
  const index = clampInt(slotIndex, 0, MAX_QUESTIONS_PER_CARD - 1, 0)
  const slotTags = normaliseSlotTags(settings.slotTags, MAX_QUESTIONS_PER_CARD)
  slotTags[index] = normaliseSlotTags([tags], 1)[0] ?? []
  return normaliseCardReadingSettings({ ...settings, slotTags })
}

/**
 * Drag-and-drop reorder of the question slots: the slot at `from` moves to
 * `to`, carrying its colour, its tag filter AND its title with it (a slot is
 * one unit, not a position). Out-of-range indexes are clamped; moving onto
 * itself is a no-op.
 */
export function moveSlot(
  settings: CardReadingSettings,
  from: number,
  to: number
): CardReadingSettings {
  const last = MAX_QUESTIONS_PER_CARD - 1
  const source = clampInt(from, 0, last, 0)
  const target = clampInt(to, 0, last, 0)
  if (source === target) return normaliseCardReadingSettings(settings)

  const colours = normaliseSlotColours(settings.colours, MAX_QUESTIONS_PER_CARD)
  const slotTags = normaliseSlotTags(settings.slotTags, MAX_QUESTIONS_PER_CARD)
  const slotTitles = normaliseSlotTitles(settings.slotTitles, MAX_QUESTIONS_PER_CARD)
  const [colour] = colours.splice(source, 1)
  const [tags] = slotTags.splice(source, 1)
  const [title] = slotTitles.splice(source, 1)
  colours.splice(target, 0, colour ?? defaultSlotColours(1)[0] as string)
  slotTags.splice(target, 0, tags ?? [])
  slotTitles.splice(target, 0, title ?? '')

  return normaliseCardReadingSettings({ ...settings, colours, slotTags, slotTitles })
}

export interface PackForecast {
  /** Z — questions in the bank matching the difficulty filter. */
  available: number
  /** X — questions per card. */
  questionsPerCard: number
  /** N — turns actually forecast (one turn = one card), capped by maxTurns. */
  turns: number
  /** floor(Z ÷ X) — the ceiling on turns. No artificial turn cap. */
  maxTurns: number
  /** Y — X × N, the questions a session takes off the bank. */
  questionsUsed: number
  /** floor(Z ÷ X) — how many cards the whole pack could yield. Never capped. */
  potentialCards: number
  /** Cards a session will actually deal: N, limited by what the bank can fill. */
  cardsDealt: number
  /** True when the turns asked for (before the maxTurns clamp) outrun the bank. */
  deckShort: boolean
}

/** One question slot's tag filter and how many bank questions it can draw from. */
export interface SlotAvailability {
  /** 1-based slot number (Q1, Q2, ...). */
  slot: number
  /** The tags assigned to the slot ([] = no filter). */
  tags: string[]
  /** Questions in the bank carrying ALL the slot's tags (difficulty applied). */
  available: number
}

/** Pack forecast plus the per-slot tag-filter breakdown. */
export interface SlotPackForecast extends PackForecast {
  slots: SlotAvailability[]
  /** True when some slot's own filter cannot fill every turn asked for. */
  slotShort: boolean
}

/**
 * Forecast the pack: "using X × N = Y questions out of Z available; Z ÷ X = W
 * potential cards in this pack (max W turns)". Potential cards — and with them
 * the turns ceiling — are NOT capped: 727 ÷ 6 is 121 cards and 121 max turns,
 * mix BBT in and both numbers grow. Turns asked for beyond maxTurns are pulled
 * down to the ceiling, and `deckShort` stays true so the screen can say the
 * request was cut short.
 */
export function forecastPack(available: number, settings: Pick<CardReadingSettings, 'questionsPerCard' | 'turns'>): PackForecast {
  const bank = Math.max(0, Math.trunc(Number.isFinite(available) ? available : 0))
  const perCard = clampInt(settings.questionsPerCard, MIN_QUESTIONS_PER_CARD, MAX_QUESTIONS_PER_CARD, DEFAULT_QUESTIONS_PER_CARD)
  const maxTurns = maxTurnsFor(bank, perCard)
  const askedTurns = clampMinInt(settings.turns, MIN_TURNS, DEFAULT_TURNS)
  const turns = Math.min(askedTurns, maxTurns)

  const questionsUsed = perCard * turns
  const potentialCards = Math.floor(bank / perCard)
  const cardsDealt = Math.min(turns, Math.ceil(bank / perCard))

  return {
    available: bank,
    questionsPerCard: perCard,
    turns,
    maxTurns,
    questionsUsed,
    potentialCards,
    cardsDealt,
    deckShort: perCard * askedTurns > bank
  }
}

/**
 * Tag-aware pack forecast. "Available" is the total questions matching the
 * combined filters — the union of every slot's tag filter (deck difficulty
 * applied; a slot with no tags means the whole bank). Each slot also reports
 * how many questions it alone can draw from; if any slot cannot fill all the
 * turns asked for, the deck is flagged short.
 */
export function forecastPackForSlots(
  questions: readonly Question[],
  settings: Pick<CardReadingSettings, 'questionsPerCard' | 'turns' | 'difficulty'> & { slotTags?: string[][] }
): SlotPackForecast {
  const perCard = clampInt(settings.questionsPerCard, MIN_QUESTIONS_PER_CARD, MAX_QUESTIONS_PER_CARD, DEFAULT_QUESTIONS_PER_CARD)
  const askedTurns = clampMinInt(settings.turns, MIN_TURNS, DEFAULT_TURNS)
  const difficulty = settings.difficulty ?? 'all'
  const slotTags = normaliseSlotTags(settings.slotTags, perCard)

  const slots: SlotAvailability[] = slotTags.map((tags, index) => ({
    slot: index + 1,
    tags,
    available: filterQuestionsByTags(questions, tags, difficulty).length
  }))

  const available = questionsMatchingAnySlot(questions, slotTags, difficulty).length
  const forecast = forecastPack(available, { questionsPerCard: perCard, turns: askedTurns })
  const slotShort = slots.some(slot => slot.available < askedTurns)

  return {
    ...forecast,
    deckShort: forecast.deckShort || slotShort,
    slots,
    slotShort
  }
}

/** "USING 6 × 6 = 36 QUESTIONS OUT OF 727 AVAILABLE" */
export function forecastUsageText(forecast: PackForecast): string {
  return `USING ${forecast.questionsPerCard} × ${forecast.turns} = ${forecast.questionsUsed} QUESTIONS OUT OF ${forecast.available} AVAILABLE`
}

/** "727 ÷ 6 = 121 POTENTIAL CARDS (MAX 121 TURNS)" — potential cards = the turns ceiling. */
export function forecastPackText(forecast: PackForecast): string {
  return `${forecast.available} ÷ ${forecast.questionsPerCard} = ${forecast.potentialCards} POTENTIAL CARDS (MAX ${forecast.maxTurns} TURNS)`
}

/** "6 CARDS · 36 QUESTIONS · MAX 121 TURNS" — what the deck will actually deal. */
export function forecastSummaryText(
  forecast: Pick<PackForecast, 'cardsDealt' | 'questionsUsed' | 'maxTurns'>
): string {
  const cards = forecast.cardsDealt
  const questions = forecast.questionsUsed
  const turns = forecast.maxTurns
  return `${cards} CARD${cards === 1 ? '' : 'S'} · ${questions} QUESTION${questions === 1 ? '' : 'S'} · MAX ${turns} TURN${turns === 1 ? '' : 'S'}`
}

/** "Q1: FRIENDS · 632 MATCH" — the per-slot availability line. */
export function slotAvailabilityText(slot: SlotAvailability): string {
  const filter = slot.tags.length > 0 ? slot.tags.join(' + ').toUpperCase() : 'ANY QUESTION'
  return `Q${slot.slot}: ${filter} · ${slot.available} MATCH${slot.available === 1 ? '' : 'ES'}`
}

/* -------------------------------------------------------------------------- */
/* Decks — a named, described, configured set of cards                        */
/* -------------------------------------------------------------------------- */

/** The tag a deck carries when it deals from every dataset (no series filter). */
export const MIXED_DECK_TAG = 'mixed'

/**
 * Which play page a deck opens:
 *  - 'card-reading'    — the read-aloud game (this game's play page)
 *  - 'multiple-choice' — the classic Friends trivia page (/game/friends-trivia)
 */
export type DeckMode = 'card-reading' | 'multiple-choice'

/** A deck: a named, described configuration the one game plays from. */
export interface CardReadingDeck {
  id: string
  name: string
  /** User-written one-liner (e.g. "Season 1-3, hard questions, 6 per card"). */
  description: string
  /** Which play page this deck opens (see DeckMode). */
  mode: DeckMode
  settings: CardReadingSettings
  /** True for the hard defaults that ship with the game (cannot be altered, only copied). */
  isDefault: boolean
  /** True when the owner starred this custom deck (a "golden deck"). Never set on hard defaults. */
  favourite?: boolean
  /** Epoch ms the deck was first saved (undefined for hard defaults). */
  createdAt?: number
  /** Epoch ms the deck was last saved/updated (undefined for hard defaults). */
  updatedAt?: number
}

/** The stored shape of a custom deck (hard defaults live in code). */
export interface StoredCardReadingDeck {
  id: string
  name: string
  description: string
  mode: DeckMode
  settings: CardReadingSettings
  /** True when the owner starred this deck (the golden-deck quick access list). */
  favourite?: boolean
  /** Epoch ms the deck was first saved. */
  createdAt: number
  /** Epoch ms the deck was last saved/updated. */
  updatedAt: number
}

/** What a caller hands in to save or update a custom deck. */
export interface DeckDraft {
  name?: unknown
  description?: unknown
  mode?: unknown
  favourite?: unknown
  settings: CardReadingSettings
}

/** What the deck editor/name dialogs hand in (name + description only). */
export interface DeckForm {
  name: string
  description: string
}

/* -------------------------------------------------------------------------- */
/* Deck mode                                                                  */
/* -------------------------------------------------------------------------- */

/** Clean a deck mode: only 'multiple-choice' is special, anything else is the read-aloud game. */
export function normaliseDeckMode(mode: unknown): DeckMode {
  return String(mode ?? '').trim().toLowerCase() === 'multiple-choice' ? 'multiple-choice' : 'card-reading'
}

/* -------------------------------------------------------------------------- */
/* Deck fields + matching                                                     */
/* -------------------------------------------------------------------------- */

/** Trim and collapse a deck name; empty means "no name given". */
export function normaliseDeckName(name: unknown): string {
  if (typeof name !== 'string') return ''
  return name.trim().replace(/\s+/g, ' ').slice(0, MAX_DECK_NAME)
}

/** Trim and collapse a deck description; empty means "no description". */
export function normaliseDeckDescription(description: unknown): string {
  if (typeof description !== 'string') return ''
  return description.trim().replace(/\s+/g, ' ').slice(0, MAX_DECK_DESCRIPTION)
}

/** Epoch-ms timestamp from stored JSON; anything unusable becomes the fallback. */
function timestampOf(value: unknown, fallback: number): number {
  const num = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(num) || num < 0) return fallback
  return Math.trunc(num)
}

/** Stable id for a custom deck name — same name, same id (upsert). */
export function deckIdForName(name: unknown): string {
  const slug = normaliseDeckName(name)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
  return `custom-${slug || 'deck'}`
}

/** The series a deck deals from — the series tags on its active slots ([] = mixed). */
export function deckSeries(deck: Pick<CardReadingDeck, 'settings'>): string[] {
  const settings = normaliseCardReadingSettings(deck.settings)
  const out = new Set<string>()
  for (const tags of normaliseSlotTags(settings.slotTags, settings.questionsPerCard)) {
    for (const tag of tags) if (SERIES_TAGS.includes(tag)) out.add(tag)
  }
  return [...out]
}

/** The tags shown on a deck card — its data set(s) plus difficulty when filtered. */
export function deckTags(deck: Pick<CardReadingDeck, 'settings'>): string[] {
  const settings = normaliseCardReadingSettings(deck.settings)
  const series = deckSeries({ settings })
  const tags = series.length > 0 ? series : [MIXED_DECK_TAG]
  if (settings.difficulty !== 'all' && !tags.includes(settings.difficulty)) tags.push(settings.difficulty)
  return tags
}

/**
 * Does this deck carry a tag? No tag (null / '' / 'all') keeps every deck — the
 * deck list is narrowed by TAGS (see deckTags), never by a game type.
 */
export function deckMatchesTag(
  deck: Pick<CardReadingDeck, 'settings'>,
  tag: string | null | undefined
): boolean {
  const want = String(tag ?? '').trim().toLowerCase()
  if (!want || want === 'all') return true
  return deckTags(deck).includes(want)
}

/** "6 PER CARD · 6 TURNS · ALL" — one line describing a deck's settings. */
export function deckSummary(deck: Pick<CardReadingDeck, 'settings'>): string {
  const settings = normaliseCardReadingSettings(deck.settings)
  return `${settings.questionsPerCard} PER CARD · ${settings.turns} TURN${settings.turns === 1 ? '' : 'S'} · ${settings.difficulty.toUpperCase()}`
}

/** Free-text search over a deck: name, description, summary and tags. Empty query matches all. */
export function deckMatchesSearch(
  deck: Pick<CardReadingDeck, 'name' | 'description' | 'settings'>,
  query: string | null | undefined
): boolean {
  const needle = String(query ?? '').trim().toLowerCase()
  if (!needle) return true
  const haystack = [
    deck.name,
    deck.description ?? '',
    deckSummary(deck),
    deckTags(deck).join(' ')
  ].join(' ').toLowerCase()
  return haystack.includes(needle)
}


/* -------------------------------------------------------------------------- */
/* Hard defaults + stored custom decks                                        */
/* -------------------------------------------------------------------------- */

function deckSettings(overrides: Partial<CardReadingSettings>): CardReadingSettings {
  return normaliseCardReadingSettings({ ...defaultCardReadingSettings(), ...overrides })
}

/** Slot tag list of `slots` slots, each carrying the same tags. */
function repeatedSlotTags(slots: number, tags: string[]): string[][] {
  return Array.from({ length: slots }, () => [...tags])
}

/**
 * The hard defaults that ship with the game (isDefault: true — they can be
 * played as-is or copied, never altered):
 *  - "Friends Trivia 6"  — 6 questions per card, 6 turns, every slot FRIENDS
 *  - "Friends Trivia 10" — 10 questions per card, 10 turns, every slot FRIENDS
 *  - "Mixed Trivia 6"    — 6 questions per card, 6 turns, no tag filter: every
 *    loaded dataset (Friends, BBT, ...) mixed together
 *  - "Friends Trivia — Multiple Choice" — the classic Friends trivia page
 *    (/game/friends-trivia), reached as a DECK rather than a separate game
 */
export function defaultCardReadingDecks(): CardReadingDeck[] {
  return [
    {
      id: 'friends-6',
      name: 'Friends Trivia 6',
      description: 'Six cards, six questions each — all Friends.',
      mode: 'card-reading',
      isDefault: true,
      settings: deckSettings({
        questionsPerCard: 6,
        turns: 6,
        slotTags: repeatedSlotTags(6, ['friends'])
      })
    },
    {
      id: 'friends-10',
      name: 'Friends Trivia 10',
      description: 'Ten cards, ten questions each — the long Friends night.',
      mode: 'card-reading',
      isDefault: true,
      settings: deckSettings({
        questionsPerCard: 10,
        turns: 10,
        slotTags: repeatedSlotTags(10, ['friends'])
      })
    },
    {
      id: 'mixed-6',
      name: 'Mixed Trivia 6',
      description: 'Six cards, six questions each — every dataset mixed in.',
      mode: 'card-reading',
      isDefault: true,
      settings: deckSettings({
        questionsPerCard: 6,
        turns: 6,
        slotTags: repeatedSlotTags(6, [])
      })
    },
    {
      id: 'friends-trivia-mc',
      name: 'Friends Trivia — Multiple Choice',
      description: 'The classic multiple-choice Friends quiz — pick the right answer from four options.',
      mode: 'multiple-choice',
      isDefault: true,
      settings: deckSettings({
        questionsPerCard: 1,
        turns: 10,
        // The FORMAT tag is a slot tag like any other: the multiple-choice
        // deck deals ONLY multiple-choice questions — open questions never
        // leak into it.
        slotTags: repeatedSlotTags(1, ['friends', 'multiple-choice'])
      })
    }
  ]
}

/** Parse the stored custom-deck list; garbage entries are dropped. */
export function parseCustomDecks(raw: string | null | undefined): StoredCardReadingDeck[] {
  if (!raw) return []
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  }
  catch {
    return []
  }
  if (!Array.isArray(parsed)) return []

  const out: StoredCardReadingDeck[] = []
  const seen = new Set<string>()

  for (const entry of parsed) {
    if (typeof entry !== 'object' || entry === null) continue
    const source = entry as Partial<StoredCardReadingDeck>
    const name = normaliseDeckName(source.name)
    if (!name) continue
    const id = typeof source.id === 'string' && source.id.trim()
      ? source.id.trim()
      : deckIdForName(name)
    if (seen.has(id)) continue
    seen.add(id)
    const updatedAt = timestampOf(source.updatedAt, 0)
    const settings = normaliseCardReadingSettings(source.settings)
    out.push({
      id,
      name,
      description: normaliseDeckDescription(source.description),
      mode: normaliseDeckMode(source.mode),
      settings,
      // Only a starred deck carries the key, so an unstarred stored deck keeps its old shape.
      ...(source.favourite === true ? { favourite: true } : {}),
      createdAt: timestampOf(source.createdAt, updatedAt),
      updatedAt
    })
    if (out.length >= MAX_CUSTOM_DECKS) break
  }

  return out
}

/**
 * Load the player's saved decks from storage. A legacy `presets` blob (from
 * before the rename) is migrated across on first read. Any failure = none saved.
 */
export function readCustomDecks(storage: Storage): StoredCardReadingDeck[] {
  try {
    const current = storage.getItem(CARD_READING_DECKS_KEY)
    if (current !== null) return parseCustomDecks(current)
    // Pre-rename (guy-games) decks key first, then the older presets key.
    const legacy = storage.getItem(CARD_READING_OLD_DECKS_KEY)
      ?? storage.getItem(CARD_READING_LEGACY_PRESETS_KEY)
    if (legacy === null) return []
    const migrated = parseCustomDecks(legacy)
    writeCustomDecks(storage, migrated)
    return migrated
  }
  catch {
    return []
  }
}

/** Persist the player's saved decks; a refusing storage is swallowed. */
export function writeCustomDecks(storage: Storage, decks: readonly StoredCardReadingDeck[]): void {
  try {
    storage.setItem(CARD_READING_DECKS_KEY, JSON.stringify(decks))
  }
  catch {
    // Quota / disabled storage — decks still hold in memory for this session.
  }
}

/** Hard defaults first, then the player's own saved decks. */
export function allCardReadingDecks(custom: readonly StoredCardReadingDeck[] = []): CardReadingDeck[] {
  return [
    ...defaultCardReadingDecks(),
    ...custom.map(deck => ({ ...deck, isDefault: false }))
  ]
}

/** Find a deck by id in a deck list. */
export function findDeck(
  decks: readonly CardReadingDeck[],
  id: string | null | undefined
): CardReadingDeck | undefined {
  if (!id) return undefined
  return decks.find(deck => deck.id === id)
}

/**
 * Save the current settings as a named custom deck. Same name overwrites the
 * earlier deck (upsert by id). `now` (epoch ms) stamps createdAt/updatedAt and
 * is injectable for tests.
 */
export function saveCustomDeck(
  storage: Storage,
  draft: DeckDraft,
  now: number = Date.now()
): StoredCardReadingDeck[] {
  const clean = normaliseDeckName(draft.name)
  if (!clean) return readCustomDecks(storage)

  const id = deckIdForName(clean)
  const snapshot = normaliseCardReadingSettings(draft.settings)
  const existing = readCustomDecks(storage)
  const at = existing.findIndex(deck => deck.id === id)
  const stamp = timestampOf(now, 0)
  const favourite = draft.favourite === undefined ? existing[at]?.favourite === true : draft.favourite === true
  const next: StoredCardReadingDeck = {
    id,
    name: clean,
    description: normaliseDeckDescription(draft.description),
    mode: normaliseDeckMode(draft.mode),
    settings: snapshot,
    ...(favourite ? { favourite: true } : {}),
    createdAt: at >= 0 ? existing[at]!.createdAt || stamp : stamp,
    updatedAt: stamp
  }

  if (at >= 0) existing.splice(at, 1, next)
  else existing.push(next)

  const trimmed = existing.slice(0, MAX_CUSTOM_DECKS)
  writeCustomDecks(storage, trimmed)
  return trimmed
}

/**
 * The id a custom deck answers to after a rename: custom ids are the name's
 * slug, so renaming re-keys the deck — unless another deck already owns that
 * id, in which case it keeps its current one (nothing is clobbered).
 */
export function rekeyDeckId(
  decks: readonly { id: string }[],
  currentId: string,
  name: unknown
): string {
  const clean = normaliseDeckName(name)
  if (!clean) return currentId
  const wanted = deckIdForName(clean)
  if (wanted === currentId) return currentId
  return decks.some(deck => deck.id === wanted) ? currentId : wanted
}

/**
 * Save over a custom deck IN PLACE (the "SAVE" action): same deck, new name,
 * description, deck mode and settings, updatedAt bumped, createdAt kept.
 * Renaming re-keys the id to the new name's slug (see rekeyDeckId).
 * Hard defaults are never stored, so an unknown id is a no-op — a default deck
 * can never be altered, only copied. Returns the new custom list.
 */
export function updateCustomDeck(
  storage: Storage,
  id: string,
  draft: DeckDraft,
  now: number = Date.now()
): StoredCardReadingDeck[] {
  const existing = readCustomDecks(storage)
  const at = existing.findIndex(deck => deck.id === id)
  if (at < 0) return existing

  const current = existing[at]!
  const stamp = timestampOf(now, 0)
  const nextName = normaliseDeckName(draft.name) || current.name
  const settings = normaliseCardReadingSettings(draft.settings)
  const favourite = draft.favourite === undefined ? current.favourite === true : draft.favourite === true
  const next: StoredCardReadingDeck = {
    id: rekeyDeckId(existing, current.id, nextName),
    name: nextName,
    description: draft.description === undefined ? current.description : normaliseDeckDescription(draft.description),
    mode: draft.mode === undefined ? current.mode : normaliseDeckMode(draft.mode),
    settings,
    ...(favourite ? { favourite: true } : {}),
    createdAt: current.createdAt || stamp,
    updatedAt: stamp
  }
  existing.splice(at, 1, next)
  writeCustomDecks(storage, existing)
  return existing
}

/** Delete a custom deck by id. Returns the new custom list. */
export function deleteCustomDeck(storage: Storage, id: string): StoredCardReadingDeck[] {
  const next = readCustomDecks(storage).filter(deck => deck.id !== id)
  writeCustomDecks(storage, next)
  return next
}

/**
 * Apply a deck to the table: the deck's questions per card, turns, difficulty,
 * slot colours, slot tag filters, slot titles — and, for a CUSTOM deck, the
 * players it was saved with (count, names, colours) — become the table's
 * settings.
 *
 * A HARD DEFAULT deck only supplies the game's question configuration. The
 * seats belong to whoever is sitting at the table (the players overlay / the
 * WHO'S PLAYING panel, persisted on the device): a default deck's shipped
 * player snapshot (one solo "You" seat) never overwrites them. Without this,
 * saving a player's colour and then pressing PLAY on a default deck reset the
 * table back to one unnamed player — the colour edit looked like it had done
 * nothing.
 */
export function applyDeckToSettings(
  current: CardReadingSettings,
  deck: Pick<CardReadingDeck, 'settings'> & { isDefault?: boolean }
): CardReadingSettings {
  const table = normaliseCardReadingSettings(current)
  const next = normaliseCardReadingSettings(deck.settings)
  // Custom decks are whole configurations (players included); a hard default
  // leaves the table's seats alone.
  if (!deck.isDefault) return next
  return {
    ...next,
    playerMode: table.playerMode,
    playerCount: table.playerCount,
    playerNames: [...table.playerNames],
    playerColours: [...table.playerColours]
  }
}

/** The seat count a deck plays with — what the deck card's player chip shows. */
export function deckPlayerCount(deck: Pick<CardReadingDeck, 'settings'>): number {
  return normaliseCardReadingSettings(deck.settings).playerCount
}

/** The slot definition (colour + tag filter + title label) for one slot, all from the same index. */
export function slotAssignmentAt(
  settings: CardReadingSettings,
  slotIndex: number
): { colour: string, tags: string[], title: string } {
  return {
    colour: slotColourAt(settings.colours, slotIndex),
    tags: slotTagsAt(settings.slotTags, slotIndex),
    title: slotTitleAt(settings.slotTitles, slotIndex)
  }
}

/* -------------------------------------------------------------------------- */
/* Deck picker: search, sort, name clashes                                    */
/* -------------------------------------------------------------------------- */

/** How the deck list is ordered. */
export type DeckSort = 'default-first' | 'name' | 'recent'

/** The sort options offered in the picker. */
export const DECK_SORTS: { value: DeckSort, label: string }[] = [
  { value: 'default-first', label: 'DEFAULTS FIRST' },
  { value: 'name', label: 'NAME (A-Z)' },
  { value: 'recent', label: 'RECENTLY SAVED' }
]

/**
 * Order a deck list. Hard defaults have no timestamps, so "recently saved"
 * puts them last and "defaults first" keeps them on top in shipped order.
 */
export function sortDecks(
  decks: readonly CardReadingDeck[],
  sort: DeckSort = 'default-first'
): CardReadingDeck[] {
  const byName = (a: CardReadingDeck, b: CardReadingDeck) => a.name.toLowerCase().localeCompare(b.name.toLowerCase())
  const list = [...decks]
  if (sort === 'name') return list.sort(byName)
  if (sort === 'recent') {
    return list.sort((a, b) =>
      (b.updatedAt ?? 0) - (a.updatedAt ?? 0)
      || Number(b.isDefault) - Number(a.isDefault)
      || byName(a, b))
  }
  return list.sort((a, b) =>
    Number(b.isDefault) - Number(a.isDefault)
    || (a.isDefault ? 0 : byName(a, b)))
}

/** Search + tag + sort in one pass — what the deck picker shows. */
export function filterDecks(
  decks: readonly CardReadingDeck[],
  options: { search?: string, tag?: string | null, sort?: DeckSort } = {}
): CardReadingDeck[] {
  const matched = decks.filter(deck =>
    deckMatchesTag(deck, options.tag)
    && deckMatchesSearch(deck, options.search))
  return sortDecks(matched, options.sort ?? 'default-first')
}

/**
 * Does a name collide with an existing custom deck? Used to warn before a
 * "save as new" would replace one. Matched on the deck NAME (trimmed,
 * case-insensitive) — custom deck ids are PocketBase record ids now, not
 * name-derived slugs.
 */
export function customDeckNameTaken(
  decks: readonly CardReadingDeck[],
  name: unknown
): boolean {
  const want = normaliseDeckName(name).toLowerCase()
  if (!want) return false
  return decks.some(deck => !deck.isDefault && normaliseDeckName(deck.name).toLowerCase() === want)
}

/** Same but for a hard default's name — a custom deck may not shadow one. */
export function defaultDeckNameTaken(
  decks: readonly CardReadingDeck[],
  name: unknown
): boolean {
  const want = normaliseDeckName(name).toLowerCase()
  if (!want) return false
  return decks.some(deck => deck.isDefault && deck.name.toLowerCase() === want)
}
