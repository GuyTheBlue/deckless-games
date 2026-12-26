import { describe, expect, it } from 'vitest'
import { GAMES, availableGames, findGame } from '../../app/utils/games'

describe('games registry', () => {
  it('lists Friends Trivia as the first game', () => {
    expect(GAMES.length).toBeGreaterThan(0)
    expect(GAMES[0]?.id).toBe('friends-trivia')
    expect(GAMES[0]?.route).toBe('/game/friends-trivia')
  })

  it('lists the card-reading mode', () => {
    const cardReading = GAMES.find(game => game.id === 'card-reading')
    expect(cardReading?.route).toBe('/game/card-reading')
    expect(cardReading?.feature).toBe('trivia')
  })

  it('hides games whose feature layer is disabled', () => {
    expect(availableGames({ trivia: false }).map(g => g.id)).toEqual([])
    expect(availableGames({ trivia: true }).map(g => g.id)).toEqual(['friends-trivia', 'card-reading'])
    expect(availableGames().map(g => g.id)).toEqual(['friends-trivia', 'card-reading'])
  })

  it('finds a game only when its feature is on', () => {
    expect(findGame('friends-trivia', { trivia: true })?.title).toBe('Friends Trivia')
    expect(findGame('card-reading', { trivia: true })?.title).toBe('Friends Card Reading')
    expect(findGame('friends-trivia', { trivia: false })).toBeUndefined()
    expect(findGame('card-reading', { trivia: false })).toBeUndefined()
    expect(findGame('no-such-game', { trivia: true })).toBeUndefined()
  })
})
