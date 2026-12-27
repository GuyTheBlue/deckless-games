import { describe, expect, it } from 'vitest'
import { LAST_GAME_KEY, isGameRoute, readLastGame, writeLastGame } from '../../app/utils/last-game'
import { playableGames } from '../../app/utils/games'

function memoryStorage(seed: Record<string, string> = {}): Storage {
  const data = new Map<string, string>(Object.entries(seed))
  return {
    get length() {
      return data.size
    },
    clear: () => data.clear(),
    getItem: (key: string) => data.get(key) ?? null,
    key: (index: number) => [...data.keys()][index] ?? null,
    removeItem: (key: string) => void data.delete(key),
    setItem: (key: string, value: string) => void data.set(key, value)
  }
}

function brokenStorage(): Storage {
  const fail = () => {
    throw new Error('storage disabled')
  }
  return { length: 0, clear: fail, getItem: fail, key: fail, removeItem: fail, setItem: fail }
}

describe('last-game memory (nav CONTINUE)', () => {
  it('recognises real game routes only', () => {
    const games = playableGames({ trivia: true })
    expect(isGameRoute('/game/card-reading', games)).toBe(true)
    // The multiple-choice page is still a playable route (reached through a deck).
    expect(isGameRoute('/game/friends-trivia', games)).toBe(true)
    expect(isGameRoute('/', games)).toBe(false)
    expect(isGameRoute('/game/nope', games)).toBe(false)
  })

  it('reads null when nothing has been played yet', () => {
    expect(readLastGame(memoryStorage())).toBeNull()
  })

  it('round-trips a played game route', () => {
    const storage = memoryStorage()
    writeLastGame(storage, '/game/card-reading')
    expect(storage.getItem(LAST_GAME_KEY)).toBe('/game/card-reading')
    expect(readLastGame(storage)).toBe('/game/card-reading')
  })

  it('ignores non-game routes on write', () => {
    const storage = memoryStorage()
    writeLastGame(storage, '/')
    expect(storage.getItem(LAST_GAME_KEY)).toBeNull()
    writeLastGame(storage, '/game/does-not-exist')
    expect(storage.getItem(LAST_GAME_KEY)).toBeNull()
  })

  it('drops a stored route whose layer is disabled', () => {
    const storage = memoryStorage({ [LAST_GAME_KEY]: '/game/card-reading' })
    expect(readLastGame(storage, { trivia: true })).toBe('/game/card-reading')
    expect(readLastGame(storage, { trivia: false })).toBeNull()
  })

  it('drops a stored route for an unknown game', () => {
    const storage = memoryStorage({ [LAST_GAME_KEY]: '/game/retired-game' })
    expect(readLastGame(storage, { trivia: true })).toBeNull()
  })

  it('fails quietly when storage throws', () => {
    expect(readLastGame(brokenStorage())).toBeNull()
    expect(() => writeLastGame(brokenStorage(), '/game/card-reading')).not.toThrow()
  })
})
