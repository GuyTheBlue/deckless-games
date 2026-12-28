import { describe, expect, it } from 'vitest'
import {
  CARD_READING_SETTINGS_KEY,
  GAME_TYPES,
  answersPerCardLabel,
  applyDeckToSettings,
  defaultAnswersPerCardFor,
  defaultCardReadingDecks,
  defaultCardReadingSettings,
  gameTypeLabel,
  normaliseCardReadingSettings,
  normaliseGameType,
  parseCardReadingSettings,
  readCardReadingSettings,
  readCustomDecks,
  resolveAnswersPerCard,
  saveCustomDeck,
  serialiseCardReadingSettings,
  writeCardReadingSettings
} from '../../layers/trivia/app/utils/card-reading-settings'
import { normalisePlayerOrder } from '../../layers/trivia/app/utils/free-play'
import type { GameType } from '../../app/types/game'

function memoryStorage(): Storage {
  const data = new Map<string, string>()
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

describe('game type + player order settings', () => {
  it('ships One for One in table order as the defaults', () => {
    const defaults = defaultCardReadingSettings()
    expect(defaults.gameType).toBe('one-for-one')
    expect(defaults.playerOrder).toBe('default')
    expect(GAME_TYPES).toEqual(['one-for-one', 'free-play'])
  })

  it('accepts free-play and the two name orders, and replaces junk with the defaults', () => {
    expect(normaliseGameType('free-play')).toBe('free-play')
    expect(normaliseGameType('one-for-one')).toBe('one-for-one')
    expect(normaliseGameType('solo-rush')).toBe('one-for-one')
    expect(normaliseGameType(undefined)).toBe('one-for-one')
    expect(normaliseGameType(null)).toBe('one-for-one')

    expect(normalisePlayerOrder('ascending')).toBe('ascending')
    expect(normalisePlayerOrder('descending')).toBe('descending')
    expect(normalisePlayerOrder('default')).toBe('default')
    expect(normalisePlayerOrder('clockwise')).toBe('default')

    const settings = normaliseCardReadingSettings({ gameType: 'free-play', playerOrder: 'descending' })
    expect(settings.gameType).toBe('free-play')
    expect(settings.playerOrder).toBe('descending')

    expect(normaliseCardReadingSettings({ gameType: 'wat' }).gameType).toBe('one-for-one')
    expect(normaliseCardReadingSettings({ playerOrder: 'wat' }).playerOrder).toBe('default')
  })

  it('labels the two game types for the UI', () => {
    expect(gameTypeLabel('one-for-one')).toBe('ONE FOR ONE')
    expect(gameTypeLabel('free-play')).toBe('FREE PLAY')
  })

  it('survives a localStorage round trip with the play style + player order intact', () => {
    const storage = memoryStorage()
    const settings = normaliseCardReadingSettings({ gameType: 'free-play', playerOrder: 'ascending', turns: 4 })
    writeCardReadingSettings(storage, settings)

    const raw = storage.getItem(CARD_READING_SETTINGS_KEY)
    expect(raw).toContain('"gameType":"free-play"')
    expect(readCardReadingSettings(storage)).toEqual(settings)
    expect(parseCardReadingSettings(serialiseCardReadingSettings(settings))).toEqual(settings)
  })

  it('omits gameType/playerOrder from old stored blobs without losing them', () => {
    const old = JSON.parse(serialiseCardReadingSettings(defaultCardReadingSettings()))
    delete old.gameType
    delete old.playerOrder

    const parsed = parseCardReadingSettings(JSON.stringify(old))
    expect(parsed.gameType).toBe('one-for-one')
    expect(parsed.playerOrder).toBe('default')
  })

  it('hard default decks ship as One for One', () => {
    for (const deck of defaultCardReadingDecks()) {
      expect(deck.settings.gameType).toBe('one-for-one')
      expect(deck.settings.playerOrder).toBe('default')
    }
  })

  it('a custom Free Play deck saves and loads with its play style and player order', () => {
    const storage = memoryStorage()
    const settings = normaliseCardReadingSettings({
      gameType: 'free-play',
      playerOrder: 'descending',
      questionsPerCard: 5,
      turns: 3
    })

    saveCustomDeck(storage, { name: 'Friday Free Play', description: 'tap-turn night', settings })

    const stored = readCustomDecks(storage)
    expect(stored).toHaveLength(1)
    expect(stored[0]?.settings.gameType).toBe('free-play')
    expect(stored[0]?.settings.playerOrder).toBe('descending')
    // The deck list still reports the deck's own summary line.
    expect(stored[0]?.name).toBe('Friday Free Play')
  })

  it('applying a deck carries the play style over to the table', () => {
    const table = defaultCardReadingSettings()
    const deck = { settings: normaliseCardReadingSettings({ gameType: 'free-play' as GameType, playerOrder: 'ascending' as const }) }
    const next = applyDeckToSettings(table, deck)

    expect(next.gameType).toBe('free-play')
    expect(next.playerOrder).toBe('ascending')
  })
})

describe('answersPerCard — single vs multiple answers per card', () => {
  it('ships one answer per card and defaults by game type when a blob predates the setting', () => {
    expect(defaultCardReadingSettings().answersPerCard).toBe('single')
    expect(defaultAnswersPerCardFor('one-for-one')).toBe('single')
    expect(defaultAnswersPerCardFor('free-play')).toBe('multiple')
    expect(defaultAnswersPerCardFor(undefined)).toBe('single')

    expect(normaliseCardReadingSettings({ gameType: 'free-play' }).answersPerCard).toBe('multiple')
    expect(normaliseCardReadingSettings({ gameType: 'one-for-one' }).answersPerCard).toBe('single')
    expect(normaliseCardReadingSettings({}).answersPerCard).toBe('single')
  })

  it('lets an explicit value win over the game type default, and replaces junk with it', () => {
    const single = normaliseCardReadingSettings({ gameType: 'free-play', answersPerCard: 'single' })
    expect(single.gameType).toBe('free-play')
    expect(single.answersPerCard).toBe('single')

    const multiple = normaliseCardReadingSettings({ gameType: 'one-for-one', answersPerCard: 'multiple' })
    expect(multiple.gameType).toBe('one-for-one')
    expect(multiple.answersPerCard).toBe('multiple')

    expect(resolveAnswersPerCard('multiple', 'one-for-one')).toBe('multiple')
    expect(resolveAnswersPerCard('sideways', 'free-play')).toBe('multiple')
    expect(normaliseCardReadingSettings({ gameType: 'one-for-one', answersPerCard: 'all' }).answersPerCard).toBe('single')
  })

  it('labels the setting for the UI', () => {
    expect(answersPerCardLabel('single')).toBe('ONE ANSWER PER CARD')
    expect(answersPerCardLabel('multiple')).toBe('MULTIPLE ANSWERS PER CARD')
    expect(answersPerCardLabel(undefined)).toBe('ONE ANSWER PER CARD')
  })

  it('survives a localStorage round trip', () => {
    const storage = memoryStorage()
    const settings = normaliseCardReadingSettings({ answersPerCard: 'multiple', turns: 4 })
    writeCardReadingSettings(storage, settings)

    expect(storage.getItem(CARD_READING_SETTINGS_KEY)).toContain('"answersPerCard":"multiple"')
    expect(readCardReadingSettings(storage)).toEqual(settings)
    expect(parseCardReadingSettings(serialiseCardReadingSettings(settings)).answersPerCard).toBe('multiple')
  })

  it('keeps a stored blob without answersPerCard readable (derives from the game type)', () => {
    const old = JSON.parse(serialiseCardReadingSettings(defaultCardReadingSettings()))
    delete old.answersPerCard

    expect(parseCardReadingSettings(JSON.stringify(old)).answersPerCard).toBe('single')
    expect(parseCardReadingSettings(JSON.stringify({ ...old, gameType: 'free-play' })).answersPerCard).toBe('multiple')
  })

  it('a custom deck saves and loads with its answers-per-card setting', () => {
    const storage = memoryStorage()
    const settings = normaliseCardReadingSettings({ gameType: 'one-for-one', answersPerCard: 'multiple', turns: 3 })
    saveCustomDeck(storage, { name: 'Every answer', description: 'mark the whole card', settings })

    const stored = readCustomDecks(storage)
    expect(stored).toHaveLength(1)
    expect(stored[0]?.settings.gameType).toBe('one-for-one')
    expect(stored[0]?.settings.answersPerCard).toBe('multiple')
  })

  it('applying a deck carries its answers-per-card setting to the table', () => {
    const table = defaultCardReadingSettings()
    const deck = { settings: normaliseCardReadingSettings({ gameType: 'one-for-one', answersPerCard: 'multiple' }) }
    expect(applyDeckToSettings(table, deck).answersPerCard).toBe('multiple')

    const singleDeck = { settings: normaliseCardReadingSettings({ gameType: 'one-for-one', answersPerCard: 'single' }) }
    expect(applyDeckToSettings({ ...table, answersPerCard: 'multiple' }, singleDeck).answersPerCard).toBe('single')
  })

  it('hard default decks ship one answer per card (One for One)', () => {
    for (const deck of defaultCardReadingDecks()) {
      expect(deck.settings.answersPerCard).toBe('single')
    }
  })
})
