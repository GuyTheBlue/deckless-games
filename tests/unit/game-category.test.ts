/**
 * game-category — the landing-page shelf a game sits on
 * (kanban:t_24394864@deckless-games).
 *
 * One category today: every game type (one-for-one / free-play) is a Clever
 * Decks game. The stored column wins when it is a known slug; anything else
 * derives from the game type.
 */
import { describe, expect, it } from 'vitest'
import {
  DEFAULT_GAME_CATEGORY,
  GAME_CATEGORIES,
  categoryForGameType,
  isGameCategory,
  normaliseGameCategory,
  sessionCategory
} from '../../layers/trivia/app/utils/game-category'

describe('game-category', () => {
  it('has one category — clever-decks', () => {
    expect(GAME_CATEGORIES).toEqual(['clever-decks'])
    expect(DEFAULT_GAME_CATEGORY).toBe('clever-decks')
  })

  it('derives clever-decks for every game type', () => {
    expect(categoryForGameType('one-for-one')).toBe('clever-decks')
    expect(categoryForGameType('free-play')).toBe('clever-decks')
    expect(categoryForGameType('unknown')).toBe('clever-decks')
    expect(categoryForGameType(undefined)).toBe('clever-decks')
  })

  it('recognises only known slugs and cleans junk to the default', () => {
    expect(isGameCategory('clever-decks')).toBe(true)
    expect(isGameCategory('not-a-category')).toBe(false)
    expect(isGameCategory('')).toBe(false)
    expect(isGameCategory(null)).toBe(false)
    expect(normaliseGameCategory('clever-decks')).toBe('clever-decks')
    expect(normaliseGameCategory('junk')).toBe('clever-decks')
    expect(normaliseGameCategory(undefined)).toBe('clever-decks')
  })

  it('reads a record category, else derives it from the game type', () => {
    expect(sessionCategory('clever-decks', 'one-for-one')).toBe('clever-decks')
    expect(sessionCategory('clever-decks', 'free-play')).toBe('clever-decks')
    expect(sessionCategory('', 'free-play')).toBe('clever-decks')
    expect(sessionCategory(undefined, 'one-for-one')).toBe('clever-decks')
    expect(sessionCategory('junk', 'free-play')).toBe('clever-decks')
  })
})
