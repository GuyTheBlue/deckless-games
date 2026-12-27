import { describe, expect, it } from 'vitest'
import { GAMES, MULTIPLE_CHOICE_ROUTE, OFF_MENU_GAMES, availableGames, findGame, gameQuestionType, playableGames } from '../../app/utils/games'

describe('games registry', () => {
  it('lists ONE game on the landing menu — Card Reading Trivia', () => {
    expect(GAMES.map(game => game.id)).toEqual(['card-reading'])
    expect(GAMES[0]?.title).toBe('Card Reading Trivia')
    expect(GAMES[0]?.route).toBe('/game/card-reading')
    expect(GAMES[0]?.feature).toBe('trivia')
  })

  it('keeps the multiple-choice page off the menu — reached through a deck', () => {
    const mc = OFF_MENU_GAMES.find(game => game.id === 'friends-trivia')
    expect(mc?.route).toBe(MULTIPLE_CHOICE_ROUTE)
    expect(mc?.route).toBe('/game/friends-trivia')
    expect(mc?.feature).toBe('trivia')
    expect(availableGames({ trivia: true }).map(game => game.id)).toEqual(['card-reading'])
  })

  it('hides games whose feature layer is disabled', () => {
    expect(availableGames({ trivia: false }).map(g => g.id)).toEqual([])
    expect(availableGames({ trivia: true }).map(g => g.id)).toEqual(['card-reading'])
    expect(availableGames().map(g => g.id)).toEqual(['card-reading'])
    expect(playableGames({ trivia: false })).toEqual([])
    expect(playableGames({ trivia: true }).map(g => g.id)).toEqual(['card-reading', 'friends-trivia'])
  })

  it('finds any playable game only when its feature is on', () => {
    expect(findGame('card-reading', { trivia: true })?.title).toBe('Card Reading Trivia')
    expect(findGame('friends-trivia', { trivia: true })?.title).toBe('Friends Trivia — Multiple Choice')
    expect(findGame('friends-trivia', { trivia: false })).toBeUndefined()
    expect(findGame('card-reading', { trivia: false })).toBeUndefined()
    expect(findGame('no-such-game', { trivia: true })).toBeUndefined()
  })

  it('says which question FORMAT each game deals — the multiple-choice page is MC only', () => {
    expect(gameQuestionType('friends-trivia')).toBe('multiple-choice')
    expect(gameQuestionType('card-reading')).toBe('all')
  })
})
