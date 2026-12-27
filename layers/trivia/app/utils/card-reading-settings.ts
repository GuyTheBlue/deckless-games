/**
 * Card-reading game settings — pure, dependency-free, storage-agnostic.
 *
 * These are GAME-TYPE-LEVEL settings: one shared set for every card-reading
 * game (questions per card, turns, difficulty, player count and the colour
 * assigned to each question slot). They live in localStorage under
 * CARD_READING_SETTINGS_KEY and survive a reload.
 *
 * `readCardReadingSettings(storage)` / `writeCardReadingSettings(storage, s)`
 * take any `Storage` (window.localStorage in the app, an in-memory fake in
 * tests) so nothing in here touches Vue, Nuxt or a global.
 *
 * Pack forecasting: total cards in a pack = total available questions ÷
 * questions per card, ROUNDED DOWN, never capped. A 727-question bank at 6 per
 * card is 121 potential cards — the whole pack, not a 10-card slice.
 */
import type { QuestionDifficulty } from '../../../../app/types/game'
import {
  DEFAULT_QUESTIONS_PER_CARD,
  DEFAULT_TURNS,
  MAX_PLAYERS,
  MAX_QUESTIONS_PER_CARD,
  MAX_TURNS,
  defaultSlotColours,
  normaliseSlotColours
} from './card-reading'

/** localStorage key — one settings object for the whole card-reading game type. */
export const CARD_READING_SETTINGS_KEY = 'guy-games:card-reading:settings'

export const MIN_QUESTIONS_PER_CARD = 1
export const MIN_TURNS = 1

export type PlayerMode = 'solo' | 'group'

/** Everything the card-reading game remembers between sessions. */
export interface CardReadingSettings {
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
  /** Colour per question slot, index 0 = slot 1 (Q1). Always MAX_QUESTIONS_PER_CARD long. */
  colours: string[]
}

const DIFFICULTIES: readonly (QuestionDifficulty | 'all')[] = ['all', 'easy', 'medium', 'hard']

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const num = typeof value === 'number' ? value : Number.NaN
  if (!Number.isFinite(num)) return fallback
  return Math.min(max, Math.max(min, Math.round(num)))
}

/** Factory for a fresh set of defaults (new arrays every call — never shared). */
export function defaultCardReadingSettings(): CardReadingSettings {
  return {
    questionsPerCard: DEFAULT_QUESTIONS_PER_CARD,
    turns: DEFAULT_TURNS,
    difficulty: 'all',
    playerMode: 'solo',
    playerCount: 1,
    colours: defaultSlotColours(MAX_QUESTIONS_PER_CARD)
  }
}

/**
 * Clean anything (parsed JSON, a partial patch, a half-broken object) into a
 * valid settings object: numbers clamped into range, difficulty/player mode
 * falling back to defaults, colours checked and padded to a full slot list.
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

  return {
    questionsPerCard: clampInt(source.questionsPerCard, MIN_QUESTIONS_PER_CARD, MAX_QUESTIONS_PER_CARD, defaults.questionsPerCard),
    turns: clampInt(source.turns, MIN_TURNS, MAX_TURNS, defaults.turns),
    difficulty,
    playerMode,
    playerCount,
    colours: normaliseSlotColours(source.colours, MAX_QUESTIONS_PER_CARD)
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
    return parseCardReadingSettings(storage.getItem(CARD_READING_SETTINGS_KEY))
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

export interface PackForecast {
  /** Z — questions in the bank matching the difficulty filter. */
  available: number
  /** X — questions per card. */
  questionsPerCard: number
  /** N — turns asked for (one turn = one card). */
  turns: number
  /** Y — X × N, the questions a session takes off the bank. */
  questionsUsed: number
  /** floor(Z ÷ X) — how many cards the whole pack could yield. Never capped. */
  potentialCards: number
  /** Cards a session will actually deal: N, limited by what the bank can fill. */
  cardsDealt: number
  /** True when X × N asks for more questions than the bank holds. */
  deckShort: boolean
}

/**
 * Forecast the pack: "using X × N = Y questions out of Z available; Z ÷ X = W
 * potential cards in this pack". Potential cards are NOT capped — 727 ÷ 6 is
 * 121 cards, and that is what gets shown.
 */
export function forecastPack(available: number, settings: Pick<CardReadingSettings, 'questionsPerCard' | 'turns'>): PackForecast {
  const bank = Math.max(0, Math.trunc(Number.isFinite(available) ? available : 0))
  const perCard = clampInt(settings.questionsPerCard, MIN_QUESTIONS_PER_CARD, MAX_QUESTIONS_PER_CARD, DEFAULT_QUESTIONS_PER_CARD)
  const turns = clampInt(settings.turns, MIN_TURNS, MAX_TURNS, DEFAULT_TURNS)

  const questionsUsed = perCard * turns
  const potentialCards = Math.floor(bank / perCard)
  const cardsDealt = Math.min(turns, Math.ceil(bank / perCard))

  return {
    available: bank,
    questionsPerCard: perCard,
    turns,
    questionsUsed,
    potentialCards,
    cardsDealt,
    deckShort: questionsUsed > bank
  }
}

/** "USING 6 × 6 = 36 QUESTIONS OUT OF 727 AVAILABLE" */
export function forecastUsageText(forecast: PackForecast): string {
  return `USING ${forecast.questionsPerCard} × ${forecast.turns} = ${forecast.questionsUsed} QUESTIONS OUT OF ${forecast.available} AVAILABLE`
}

/** "727 ÷ 6 = 121 POTENTIAL CARDS IN THIS PACK" */
export function forecastPackText(forecast: PackForecast): string {
  return `${forecast.available} ÷ ${forecast.questionsPerCard} = ${forecast.potentialCards} POTENTIAL CARDS IN THIS PACK`
}
