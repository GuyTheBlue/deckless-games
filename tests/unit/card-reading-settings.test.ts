import { describe, expect, it } from 'vitest'
import {
  CARD_READING_SETTINGS_KEY,
  activeSlotColours,
  defaultCardReadingSettings,
  forecastPack,
  forecastPackText,
  forecastUsageText,
  normaliseCardReadingSettings,
  parseCardReadingSettings,
  readCardReadingSettings,
  serialiseCardReadingSettings,
  writeCardReadingSettings
} from '../../layers/trivia/app/utils/card-reading-settings'
import { SLOT_PALETTE } from '../../layers/trivia/app/utils/card-reading'

/** In-memory Storage stand-in — the same shape window.localStorage gives. */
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

describe('defaultCardReadingSettings', () => {
  it('ships 6 questions per card, 6 turns, all difficulties, solo, palette slot colours', () => {
    const defaults = defaultCardReadingSettings()

    expect(defaults.questionsPerCard).toBe(6)
    expect(defaults.turns).toBe(6)
    expect(defaults.difficulty).toBe('all')
    expect(defaults.playerMode).toBe('solo')
    expect(defaults.playerCount).toBe(1)
    expect(defaults.colours).toHaveLength(50)
    // Slot 1 = red, slot 2 = blue, slot 3 = green — the palette in order.
    expect(defaults.colours.slice(0, SLOT_PALETTE.length)).toEqual(SLOT_PALETTE.map(colour => colour.hex))
    // Slot 9 wraps round to red again.
    expect(defaults.colours[SLOT_PALETTE.length]).toBe(SLOT_PALETTE[0]?.hex)
  })

  it('hands back a fresh object every call (no shared arrays)', () => {
    const first = defaultCardReadingSettings()
    first.colours[0] = '#000000'
    first.turns = 3

    expect(defaultCardReadingSettings().colours[0]).toBe(SLOT_PALETTE[0]?.hex)
    expect(defaultCardReadingSettings().turns).toBe(6)
  })
})

describe('normaliseCardReadingSettings', () => {
  it('accepts nothing and falls back to the defaults', () => {
    expect(normaliseCardReadingSettings(undefined)).toEqual(defaultCardReadingSettings())
    expect(normaliseCardReadingSettings(null)).toEqual(defaultCardReadingSettings())
    expect(normaliseCardReadingSettings('nonsense')).toEqual(defaultCardReadingSettings())
    expect(normaliseCardReadingSettings([1, 2, 3])).toEqual(defaultCardReadingSettings())
  })

  it('clamps questions per card and turns into range', () => {
    expect(normaliseCardReadingSettings({ questionsPerCard: 0 }).questionsPerCard).toBe(1)
    expect(normaliseCardReadingSettings({ questionsPerCard: -40 }).questionsPerCard).toBe(1)
    expect(normaliseCardReadingSettings({ questionsPerCard: 999 }).questionsPerCard).toBe(50)
    expect(normaliseCardReadingSettings({ questionsPerCard: '9' }).questionsPerCard).toBe(6)
    expect(normaliseCardReadingSettings({ turns: 0 }).turns).toBe(1)
    expect(normaliseCardReadingSettings({ turns: 999 }).turns).toBe(50)
    expect(normaliseCardReadingSettings({ turns: Number.NaN }).turns).toBe(6)
  })

  it('keeps valid difficulty/player mode and replaces junk with defaults', () => {
    expect(normaliseCardReadingSettings({ difficulty: 'hard' }).difficulty).toBe('hard')
    expect(normaliseCardReadingSettings({ difficulty: 'nightmare' }).difficulty).toBe('all')
    expect(normaliseCardReadingSettings({ playerMode: 'group', playerCount: 4 }).playerMode).toBe('group')
    expect(normaliseCardReadingSettings({ playerMode: 'group', playerCount: 4 }).playerCount).toBe(4)
    expect(normaliseCardReadingSettings({ playerMode: 'group', playerCount: 1 }).playerCount).toBe(2)
    expect(normaliseCardReadingSettings({ playerMode: 'group', playerCount: 99 }).playerCount).toBe(6)
    // Solo always means one player.
    expect(normaliseCardReadingSettings({ playerMode: 'solo', playerCount: 4 }).playerCount).toBe(1)
    expect(normaliseCardReadingSettings({ playerMode: 'duo' as never }).playerMode).toBe('solo')
  })

  it('validates every slot colour and pads a short list to the full slot set', () => {
    const settings = normaliseCardReadingSettings({ colours: ['#ff0000', 'nope', '#abc'] })

    expect(settings.colours).toHaveLength(50)
    expect(settings.colours[0]).toBe('#FF0000')
    expect(settings.colours[1]).toBe(SLOT_PALETTE[1]?.hex)
    expect(settings.colours[2]).toBe('#ABC')
    expect(settings.colours[3]).toBe(SLOT_PALETTE[3]?.hex)
    expect(normaliseCardReadingSettings({ colours: 'red' }).colours).toEqual(defaultCardReadingSettings().colours)
  })

  it('activeSlotColours trims the colour list to the slots on the card', () => {
    const settings = normaliseCardReadingSettings({ questionsPerCard: 3, colours: ['#111111', '#222222', '#333333', '#444444'] })

    expect(activeSlotColours(settings)).toEqual(['#111111', '#222222', '#333333'])
  })
})

describe('localStorage persistence', () => {
  it('writes under the game-type key and reads the same settings back', () => {
    const storage = memoryStorage()
    const settings = normaliseCardReadingSettings({
      questionsPerCard: 4,
      turns: 9,
      difficulty: 'medium',
      playerMode: 'group',
      playerCount: 3,
      colours: ['#010203', '#040506']
    })

    writeCardReadingSettings(storage, settings)

    expect(storage.getItem(CARD_READING_SETTINGS_KEY)).toBe(serialiseCardReadingSettings(settings))
    expect(readCardReadingSettings(storage)).toEqual(settings)
  })

  it('returns defaults when the key is absent or the stored blob is garbage', () => {
    expect(readCardReadingSettings(memoryStorage())).toEqual(defaultCardReadingSettings())
    expect(readCardReadingSettings(memoryStorage({ [CARD_READING_SETTINGS_KEY]: '{not json' }))).toEqual(defaultCardReadingSettings())
    expect(readCardReadingSettings(memoryStorage({ [CARD_READING_SETTINGS_KEY]: 'null' }))).toEqual(defaultCardReadingSettings())
    expect(parseCardReadingSettings('42')).toEqual(defaultCardReadingSettings())
  })

  it('repairs a stored blob that is missing or mangling fields', () => {
    const stored = JSON.stringify({ questionsPerCard: 12, turns: 'oops', colours: ['#123456'] })
    const loaded = readCardReadingSettings(memoryStorage({ [CARD_READING_SETTINGS_KEY]: stored }))

    expect(loaded.questionsPerCard).toBe(12)
    expect(loaded.turns).toBe(6)
    expect(loaded.colours[0]).toBe('#123456')
    expect(loaded.colours).toHaveLength(50)
    expect(loaded.difficulty).toBe('all')
  })

  it('survives a storage that throws (private mode / disabled cookies)', () => {
    const storage = brokenStorage()

    expect(readCardReadingSettings(storage)).toEqual(defaultCardReadingSettings())
    expect(() => writeCardReadingSettings(storage, defaultCardReadingSettings())).not.toThrow()
  })
})

describe('forecastPack — pack forecasting', () => {
  it('727 questions at 6 per card = 121 potential cards, not capped at 10', () => {
    const forecast = forecastPack(727, { questionsPerCard: 6, turns: 6 })

    expect(forecast.available).toBe(727)
    expect(forecast.questionsUsed).toBe(36)
    expect(forecast.potentialCards).toBe(121)
    expect(forecast.potentialCards).toBeGreaterThan(10)
    expect(forecast.cardsDealt).toBe(6)
    expect(forecast.deckShort).toBe(false)
  })

  it('rounds the potential cards down: 727 ÷ 7 = 103 cards', () => {
    expect(forecastPack(727, { questionsPerCard: 7, turns: 3 }).potentialCards).toBe(103)
    expect(forecastPack(10, { questionsPerCard: 6, turns: 1 }).potentialCards).toBe(1)
    expect(forecastPack(5, { questionsPerCard: 6, turns: 1 }).potentialCards).toBe(0)
  })

  it('flags a short deck and reports how many cards the bank can actually fill', () => {
    const forecast = forecastPack(10, { questionsPerCard: 6, turns: 6 })

    // 6 × 6 = 36 asked off a 10-question bank: 1 card of 6, 1 short card of 4.
    expect(forecast.questionsUsed).toBe(36)
    expect(forecast.deckShort).toBe(true)
    expect(forecast.potentialCards).toBe(1)
    expect(forecast.cardsDealt).toBe(2)
  })

  it('handles an empty bank without negatives', () => {
    const forecast = forecastPack(0, { questionsPerCard: 6, turns: 6 })

    expect(forecast.potentialCards).toBe(0)
    expect(forecast.cardsDealt).toBe(0)
    expect(forecast.deckShort).toBe(true)
    expect(forecastPack(-12, { questionsPerCard: 6, turns: 6 }).available).toBe(0)
    expect(forecastPack(Number.NaN, { questionsPerCard: 6, turns: 6 }).potentialCards).toBe(0)
  })

  it('clamps the settings it forecasts with', () => {
    const forecast = forecastPack(727, { questionsPerCard: 0, turns: 999 })

    expect(forecast.questionsPerCard).toBe(1)
    expect(forecast.turns).toBe(50)
  })

  it('writes the two forecast lines the setup screen shows', () => {
    const forecast = forecastPack(727, { questionsPerCard: 6, turns: 6 })

    expect(forecastUsageText(forecast)).toBe('USING 6 × 6 = 36 QUESTIONS OUT OF 727 AVAILABLE')
    expect(forecastPackText(forecast)).toBe('727 ÷ 6 = 121 POTENTIAL CARDS IN THIS PACK')
  })
})
