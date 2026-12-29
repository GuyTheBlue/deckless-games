/**
 * Game category — the landing-page shelf a game sits on
 * (kanban:t_24394864@deckless-games).
 *
 * Every game in this build is a Clever Decks game: both game types
 * ('one-for-one' and 'free-play') belong to the 'clever-decks' category.
 * Sessions and results store the slug so a resume / history card can show the
 * category icon + name beside the deck (template) and the custom game name.
 *
 * Pure and dependency-free so the record mappers and unit tests import it
 * directly. The label and pixel-icon mapping live with the landing page
 * (app/utils/landing.ts — GAME_CATEGORY_LABELS / GAME_CATEGORY_ICONS).
 */
import type { GameType } from '../../../../app/types/game'

/** Every category a game can belong to (one today). */
export const GAME_CATEGORIES = ['clever-decks'] as const

/** The landing-page shelf a game sits on. */
export type GameCategory = typeof GAME_CATEGORIES[number]

/** Fallback category — every current game is a Clever Decks game. */
export const DEFAULT_GAME_CATEGORY: GameCategory = 'clever-decks'

/** Which category each game TYPE belongs to — one-for-one and free-play are both Clever Decks. */
const GAME_TYPE_CATEGORY: Record<GameType, GameCategory> = {
  'one-for-one': 'clever-decks',
  'free-play': 'clever-decks'
}

/** True when `value` is one of the known category slugs. */
export function isGameCategory(value: unknown): value is GameCategory {
  return typeof value === 'string' && (GAME_CATEGORIES as readonly string[]).includes(value)
}

/** Clean a stored category: anything unknown falls back to the default. */
export function normaliseGameCategory(value: unknown): GameCategory {
  return isGameCategory(value) ? value : DEFAULT_GAME_CATEGORY
}

/** The category a game TYPE belongs to (one-for-one / free-play → clever-decks). */
export function categoryForGameType(gameType: unknown): GameCategory {
  return GAME_TYPE_CATEGORY[gameType as GameType] ?? DEFAULT_GAME_CATEGORY
}

/**
 * The category of a session / result record: the stored `category` column when
 * it is a known slug, otherwise derived from the record's game type (rows
 * written before the column existed carry no category).
 */
export function sessionCategory(value: unknown, gameType: unknown): GameCategory {
  return isGameCategory(value) ? value : categoryForGameType(gameType)
}
