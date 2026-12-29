import { describe, expect, it } from 'vitest'
import {
  CARD_READING_DECKS_KEY,
  CARD_READING_LEGACY_PRESETS_KEY,
  CARD_READING_OLD_DECKS_KEY,
  CARD_READING_OLD_SETTINGS_KEY,
  CARD_READING_SETTINGS_KEY,
  MAX_DECK_DESCRIPTION,
  MAX_DECK_NAME,
  MAX_CUSTOM_DECKS,
  activeSlotColours,
  activeSlotTags,
  activeSlotTitles,
  activePlayerColours,
  activePlayerNames,
  allCardReadingDecks,
  applyDeckToSettings,
  defaultDeckNameTaken,
  customDeckNameTaken,
  defaultCardReadingDecks,
  defaultCardReadingSettings,
  deckPlayerCount,
  deleteCustomDeck,
  filterDecks,
  findDeck,
  forecastPack,
  forecastPackForSlots,
  forecastPackText,
  forecastSummaryText,
  forecastUsageText,
  moveSlot,
  normaliseCardReadingSettings,
  normaliseDeckMode,
  normaliseDeckName,
  parseCardReadingSettings,
  playerSettingsOf,
  deckIdForName,
  deckMatchesTag,
  deckSeries,
  rekeyDeckId,
  deckSummary,
  deckTags,
  normaliseDeckDescription,
  readCardReadingSettings,
  readCustomDecks,
  saveCustomDeck,
  serialiseCardReadingSettings,
  setSlotTags,
  setSlotTitle,
  slotAvailabilityText,
  slotAssignmentAt,
  sortDecks,
  updateCustomDeck,
  writeCardReadingSettings,
  writeCustomDecks
} from '../../layers/trivia/app/utils/card-reading-settings'
import { MAX_PLAYER_NAME, MAX_PLAYERS, MAX_SLOT_TITLE, SLOT_PALETTE, playerCountText } from '../../layers/trivia/app/utils/card-reading'
import { filterQuestionsByTags } from '../../layers/trivia/app/utils/question-tags'
import type { Question, QuestionDifficulty, QuestionType } from '../../app/types/game'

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
    // No artificial turn cap in settings — the pack decides the ceiling at forecast/deal time.
    expect(normaliseCardReadingSettings({ turns: 999 }).turns).toBe(999)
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

  it('uses the deckless-games keys', () => {
    expect(CARD_READING_SETTINGS_KEY).toBe('deckless-games:card-reading:settings')
    expect(CARD_READING_DECKS_KEY).toBe('deckless-games:card-reading:decks')
  })

  it('migrates settings from the pre-rename guy-games key on first read', () => {
    const stored = serialiseCardReadingSettings(normaliseCardReadingSettings({ questionsPerCard: 4, turns: 9 }))
    const storage = memoryStorage({ [CARD_READING_OLD_SETTINGS_KEY]: stored })

    const loaded = readCardReadingSettings(storage)

    expect(loaded.questionsPerCard).toBe(4)
    expect(loaded.turns).toBe(9)
    // The migrated settings are copied to the new key, so the next read is on the new key.
    expect(storage.getItem(CARD_READING_SETTINGS_KEY)).toBe(stored)
    expect(readCardReadingSettings(storage)).toEqual(loaded)
  })

  it('prefers the new settings key over the pre-rename one', () => {
    const storage = memoryStorage({
      [CARD_READING_OLD_SETTINGS_KEY]: serialiseCardReadingSettings(normaliseCardReadingSettings({ questionsPerCard: 2 })),
      [CARD_READING_SETTINGS_KEY]: serialiseCardReadingSettings(normaliseCardReadingSettings({ questionsPerCard: 8 }))
    })

    expect(readCardReadingSettings(storage).questionsPerCard).toBe(8)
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

  it('flags a short deck when the turns asked for outrun the bank', () => {
    const forecast = forecastPack(10, { questionsPerCard: 6, turns: 6 })

    // 6 × 6 = 36 asked off a 10-question bank: the ceiling is floor(10 ÷ 6) = 1
    // turn, so turns is pulled down to 1 and the request is flagged short.
    expect(forecast.deckShort).toBe(true)
    expect(forecast.maxTurns).toBe(1)
    expect(forecast.turns).toBe(1)
    expect(forecast.questionsUsed).toBe(6)
    expect(forecast.potentialCards).toBe(1)
    expect(forecast.cardsDealt).toBe(1)
  })

  it('handles an empty bank without negatives', () => {
    const forecast = forecastPack(0, { questionsPerCard: 6, turns: 6 })

    expect(forecast.potentialCards).toBe(0)
    expect(forecast.cardsDealt).toBe(0)
    expect(forecast.deckShort).toBe(true)
    expect(forecastPack(-12, { questionsPerCard: 6, turns: 6 }).available).toBe(0)
    expect(forecastPack(Number.NaN, { questionsPerCard: 6, turns: 6 }).potentialCards).toBe(0)
  })

  it('caps turns at floor(available ÷ per card) — no fixed 50-turn cap', () => {
    const forecast = forecastPack(727, { questionsPerCard: 1, turns: 999 })

    expect(forecast.questionsPerCard).toBe(1)
    expect(forecast.maxTurns).toBe(727)
    expect(forecast.turns).toBe(727)
    // Mixing datasets raises the ceiling: 727 + 300 = 1027 questions → 1027 turns at 1 per card.
    expect(forecastPack(1027, { questionsPerCard: 1, turns: 999 }).maxTurns).toBe(1027)
    // 727 ÷ 6 = 121 max turns at 6 per card, and asking for 500 tops out there.
    const six = forecastPack(727, { questionsPerCard: 6, turns: 500 })
    expect(six.maxTurns).toBe(121)
    expect(six.turns).toBe(121)
    expect(six.deckShort).toBe(true)
  })

  it('writes the two forecast lines the setup screen shows', () => {
    const forecast = forecastPack(727, { questionsPerCard: 6, turns: 6 })

    expect(forecastUsageText(forecast)).toBe('USING 6 × 6 = 36 QUESTIONS OUT OF 727 AVAILABLE')
    expect(forecastPackText(forecast)).toBe('727 ÷ 6 = 121 POTENTIAL CARDS (MAX 121 TURNS)')
  })

  it('writes the one-line deck summary the deck card shows', () => {
    expect(forecastSummaryText(forecastPack(727, { questionsPerCard: 6, turns: 6 })))
      .toBe('6 CARDS · 36 QUESTIONS · MAX 121 TURNS')
    // Singulars read right when the pack can only deal one card and one question.
    expect(forecastSummaryText(forecastPack(10, { questionsPerCard: 6, turns: 6 })))
      .toBe('1 CARD · 6 QUESTIONS · MAX 1 TURN')
    expect(forecastSummaryText(forecastPack(1, { questionsPerCard: 1, turns: 1 })))
      .toBe('1 CARD · 1 QUESTION · MAX 1 TURN')
  })
})

/** Synthetic mixed bank: two series, two difficulties, two formats. */
function q(
  id: string,
  tags: string[],
  difficulty: QuestionDifficulty = 'easy',
  type: QuestionType = 'open'
): Question {
  return {
    id,
    question: `Question ${id}?`,
    answer: `Answer ${id}`,
    difficulty,
    type,
    options: type === 'multiple-choice' ? ['A', 'B', 'C', `Answer ${id}`] : null,
    tags,
    color: '#4CAF50'
  }
}

const MIXED_BANK: Question[] = [
  q('f1', ['friends', 'season 1'], 'easy', 'open'),
  q('f2', ['friends', 'season 1'], 'hard', 'multiple-choice'),
  q('f3', ['friends', 'season 2'], 'medium', 'open'),
  q('b1', ['bbt', 'season 1'], 'easy', 'multiple-choice'),
  q('b2', ['bbt', 'season 1'], 'hard', 'open'),
  q('b3', ['bbt', 'season 2'], 'medium', 'multiple-choice')
]

describe('slot tag filters on the settings', () => {
  it('ships every slot with no tag filter (any question)', () => {
    const defaults = defaultCardReadingSettings()

    expect(defaults.slotTags).toHaveLength(50)
    expect(defaults.slotTags.every(tags => Array.isArray(tags) && tags.length === 0)).toBe(true)
  })

  it('normalises slot tags: lowercase, deduped, padded to the full slot list', () => {
    const settings = normaliseCardReadingSettings({
      slotTags: [['Friends', ' Season 1 '], 'nope', [null, 'friends', 'FRIENDS'], ['hard']]
    })

    expect(settings.slotTags).toHaveLength(50)
    expect(settings.slotTags[0]).toEqual(['friends', 'season 1'])
    expect(settings.slotTags[1]).toEqual([])
    expect(settings.slotTags[2]).toEqual(['friends'])
    expect(settings.slotTags[3]).toEqual(['hard'])
    expect(settings.slotTags[4]).toEqual([])
  })

  it('activeSlotTags trims the tag list to the slots on the card', () => {
    const settings = normaliseCardReadingSettings({
      questionsPerCard: 3,
      slotTags: [['friends'], ['bbt'], ['friends', 'bbt', 'hard'], ['hard']]
    })

    expect(activeSlotTags(settings)).toEqual([['friends'], ['bbt'], ['friends', 'bbt', 'hard']])
  })

  it('setSlotTags replaces one slot and leaves the others alone', () => {
    const base = normaliseCardReadingSettings({ slotTags: [['friends'], ['bbt']] })
    const next = setSlotTags(base, 1, ['friends', 'HARD', 'hard'])

    expect(next.slotTags[0]).toEqual(['friends'])
    expect(next.slotTags[1]).toEqual(['friends', 'hard'])
    expect(next.slotTags[2]).toEqual([])
  })

  it('keeps slot tags through a storage round trip', () => {
    const storage = memoryStorage()
    const settings = normaliseCardReadingSettings({ slotTags: [['friends', 'season 1'], ['bbt']] })

    writeCardReadingSettings(storage, settings)

    expect(readCardReadingSettings(storage).slotTags[0]).toEqual(['friends', 'season 1'])
    expect(readCardReadingSettings(storage).slotTags[1]).toEqual(['bbt'])
  })
})

describe('moveSlot — draggable question order', () => {
  it('moves a slot and takes its colour AND tag filter (and title) with it', () => {
    const settings = normaliseCardReadingSettings({
      questionsPerCard: 3,
      colours: ['#111111', '#222222', '#333333'],
      slotTags: [['friends', 'season 1'], ['bbt'], ['friends', 'hard']],
      slotTitles: ['Season 1-2', '', 'Hard']
    })

    const moved = moveSlot(settings, 0, 2)

    // Slot 1 (colour + tags + title) lands in position 3; slots 2 and 3 shift up.
    expect(moved.colours.slice(0, 3)).toEqual(['#222222', '#333333', '#111111'])
    expect(moved.slotTags.slice(0, 3)).toEqual([['bbt'], ['friends', 'hard'], ['friends', 'season 1']])
    expect(moved.slotTitles.slice(0, 3)).toEqual(['', 'Hard', 'Season 1-2'])
    expect(slotAssignmentAt(moved, 2)).toEqual({ colour: '#111111', tags: ['friends', 'season 1'], title: 'Season 1-2' })
  })

  it('moves backwards too and clamps out-of-range indexes', () => {
    const settings = normaliseCardReadingSettings({
      questionsPerCard: 3,
      colours: ['#111111', '#222222', '#333333'],
      slotTags: [['friends'], ['bbt'], ['lotr']]
    })

    const moved = moveSlot(settings, 2, 0)
    expect(moved.colours.slice(0, 3)).toEqual(['#333333', '#111111', '#222222'])
    expect(moved.slotTags.slice(0, 3)).toEqual([['lotr'], ['friends'], ['bbt']])

    // Nonsense indexes clamp instead of throwing; same slot = no change.
    expect(moveSlot(settings, 1, 1)).toEqual(settings)
    const clamped = moveSlot(settings, -9, 99)
    expect(clamped.colours).toHaveLength(50)
    expect(clamped.colours[49]).toBe('#111111')
  })
})

describe('forecastPackForSlots — pack forecast with tag filters', () => {
  it('reports per-slot availability and the union as the available count', () => {
    const settings = normaliseCardReadingSettings({
      questionsPerCard: 3,
      turns: 2,
      slotTags: [['friends', 'season 1'], ['bbt', 'season 1'], []]
    })
    const forecast = forecastPackForSlots(MIXED_BANK, settings)

    expect(forecast.slots).toEqual([
      { slot: 1, tags: ['friends', 'season 1'], available: 2 },
      { slot: 2, tags: ['bbt', 'season 1'], available: 2 },
      { slot: 3, tags: [], available: 6 }
    ])
    // Union of the three filters: friends S1 (f2) + bbt S1 (b1, b2) + everything else.
    expect(forecast.available).toBe(6)
    expect(forecast.questionsUsed).toBe(6)
    expect(forecast.deckShort).toBe(false)
    expect(forecast.slotShort).toBe(false)
    expect(forecast.cardsDealt).toBe(2)
  })

  it('flags a slot short when its own filter cannot fill every turn', () => {
    const settings = normaliseCardReadingSettings({
      questionsPerCard: 2,
      turns: 3,
      slotTags: [['friends', 'season 1'], ['bbt', 'hard']]
    })
    const forecast = forecastPackForSlots(MIXED_BANK, settings)

    expect(forecast.slots[0]?.available).toBe(2)
    expect(forecast.slots[1]?.available).toBe(1) // only b2 is bbt + hard
    expect(forecast.slotShort).toBe(true)
    expect(forecast.deckShort).toBe(true)
  })

  it('applies the deck difficulty to every slot', () => {
    const settings = normaliseCardReadingSettings({
      questionsPerCard: 2,
      turns: 1,
      difficulty: 'hard',
      slotTags: [['friends'], ['bbt']]
    })
    const forecast = forecastPackForSlots(MIXED_BANK, settings)

    expect(forecast.slots[0]?.available).toBe(1)
    expect(forecast.slots[1]?.available).toBe(1)
    expect(forecast.available).toBe(2)
  })

  it('writes the per-slot availability line', () => {
    expect(slotAvailabilityText({ slot: 1, tags: ['friends', 'hard'], available: 1 }))
      .toBe('Q1: FRIENDS + HARD · 1 MATCH')
    expect(slotAvailabilityText({ slot: 2, tags: [], available: 632 }))
      .toBe('Q2: ANY QUESTION · 632 MATCHES')
  })
})

describe('settings decks', () => {
  it('ships Friends Trivia 6, Friends Trivia 10, Mixed Trivia 6 and the Multiple Choice deck built in', () => {
    const decks = defaultCardReadingDecks()
    const names = decks.map(deck => deck.name)

    expect(names).toEqual(['Friends Trivia 6', 'Friends Trivia 10', 'Mixed Trivia 6', 'Friends Trivia — Multiple Choice'])
    expect(decks.every(deck => deck.isDefault)).toBe(true)
    expect(decks.map(deck => deck.mode)).toEqual(['card-reading', 'card-reading', 'card-reading', 'multiple-choice'])

    const six = findDeck(decks, 'friends-6')
    expect(six?.settings.questionsPerCard).toBe(6)
    expect(six?.settings.turns).toBe(6)
    expect(six?.settings.slotTags.slice(0, 6)).toEqual(Array.from({ length: 6 }, () => ['friends']))

    const ten = findDeck(decks, 'friends-10')
    expect(ten?.settings.questionsPerCard).toBe(10)
    expect(ten?.settings.slotTags.slice(0, 10)).toEqual(Array.from({ length: 10 }, () => ['friends']))

    const mixed = findDeck(decks, 'mixed-6')
    expect(mixed?.settings.questionsPerCard).toBe(6)
    expect(mixed?.settings.slotTags.slice(0, 6)).toEqual(Array.from({ length: 6 }, () => []))
  })

  it('saves a deck to localStorage, reads it back and upserts by name', () => {
    const storage = memoryStorage()
    const settings = normaliseCardReadingSettings({
      questionsPerCard: 4,
      turns: 3,
      slotTags: [['friends', 'hard'], ['bbt']]
    })

    const saved = saveCustomDeck(storage, { name: '  Sunday   Night  ', settings: settings })
    expect(saved).toHaveLength(1)
    expect(saved[0]?.name).toBe('Sunday Night')
    expect(saved[0]?.id).toBe('custom-sunday-night')
    expect(readCustomDecks(storage)[0]?.settings.slotTags[0]).toEqual(['friends', 'hard'])

    // Same name again → overwritten, not duplicated.
    saveCustomDeck(storage, { name: 'Sunday Night', settings: { ...settings, turns: 9 } })
    const after = readCustomDecks(storage)
    expect(after).toHaveLength(1)
    expect(after[0]?.settings.turns).toBe(9)
  })

  it('ignores a blank deck name', () => {
    const storage = memoryStorage()
    expect(saveCustomDeck(storage, { name: '   ', settings: defaultCardReadingSettings() })).toEqual([])
    expect(readCustomDecks(storage)).toEqual([])
  })

  it('deletes a custom deck and never stores built-ins', () => {
    const storage = memoryStorage()
    saveCustomDeck(storage, { name: 'Mine', settings: defaultCardReadingSettings() })
    const remaining = deleteCustomDeck(storage, 'custom-mine')

    expect(remaining).toEqual([])
    expect(readCustomDecks(storage)).toEqual([])
    expect(defaultCardReadingDecks().map(deck => deck.id)).toEqual(['friends-6', 'friends-10', 'mixed-6', 'friends-trivia-mc'])
    expect(storage.getItem(CARD_READING_DECKS_KEY)).toBe('[]')
  })

  it('caps the stored deck list and drops garbage entries', () => {
    const storage = memoryStorage()
    const entries = Array.from({ length: MAX_CUSTOM_DECKS + 5 }, (_, i) => ({
      id: `custom-p${i}`,
      name: `Deck ${i}`,
      settings: defaultCardReadingSettings()
    }))
    storage.setItem(CARD_READING_DECKS_KEY, JSON.stringify([{ name: '' }, null, 'nope', ...entries]))

    const loaded = readCustomDecks(storage)
    expect(loaded).toHaveLength(MAX_CUSTOM_DECKS)
    expect(readCustomDecks(memoryStorage({ [CARD_READING_DECKS_KEY]: '{not json' }))).toEqual([])

    // writeCustomDecks stores the raw list that readCustomDecks parses back.
    writeCustomDecks(storage, [{ id: 'custom-x', name: 'X', settings: defaultCardReadingSettings() }])
    expect(readCustomDecks(storage)).toHaveLength(1)
  })

  it('lists built-ins first, then the custom decks', () => {
    const custom = [{ id: 'custom-mine', name: 'Mine', settings: defaultCardReadingSettings() }]
    const all = allCardReadingDecks(custom)

    expect(all).toHaveLength(5)
    expect(all[4]).toMatchObject({ id: 'custom-mine', name: 'Mine', isDefault: false })
    expect(findDeck(all, 'friends-6')?.name).toBe('Friends Trivia 6')
    expect(findDeck(all, 'nope')).toBeUndefined()
  })

  it('defaults a custom deck saved without a mode to the read-aloud game', () => {
    const storage = memoryStorage()
    const saved = saveCustomDeck(storage, { name: 'No Mode', settings: defaultCardReadingSettings() })
    expect(saved[0]?.mode).toBe('card-reading')
    expect(saved[0]?.mode).toBe(normaliseDeckMode(undefined))
    expect(normaliseDeckMode('MULTIPLE-CHOICE')).toBe('multiple-choice')
    expect(normaliseDeckMode('card-reading')).toBe('card-reading')
    expect(normaliseDeckMode('nonsense')).toBe('card-reading')
  })

  it('applies a hard default deck: its question configuration comes over, the table keeps its seats', () => {
    const current = normaliseCardReadingSettings({
      playerMode: 'group',
      playerCount: 4,
      playerNames: ['Alice', 'Bob', 'Cara', 'Dan'],
      playerColours: ['#111111', '#222222', '#333333', '#444444'],
      questionsPerCard: 2
    })
    const deck = findDeck(defaultCardReadingDecks(), 'friends-10')
    const applied = applyDeckToSettings(current, deck!)

    expect(applied.questionsPerCard).toBe(10)
    expect(applied.turns).toBe(10)
    expect(applied.slotTags.slice(0, 10)).toEqual(Array.from({ length: 10 }, () => ['friends']))
    // A hard default ships a question configuration only — applying it (PLAY,
    // or reopening the players overlay) must not wipe who is at the table.
    expect(applied.playerMode).toBe('group')
    expect(applied.playerCount).toBe(4)
    expect(applied.playerNames.slice(0, 4)).toEqual(['Alice', 'Bob', 'Cara', 'Dan'])
    expect(applied.playerColours.slice(0, 4)).toEqual(['#111111', '#222222', '#333333', '#444444'])
  })

  it('applies a custom deck: it carries its own seats with it', () => {
    const storage = memoryStorage()
    saveCustomDeck(storage, {
      name: 'Crew Night',
      settings: normaliseCardReadingSettings({
        playerMode: 'group',
        playerCount: 2,
        playerNames: ['Zoe', 'Tim'],
        playerColours: ['#010203', '#040506']
      })
    })
    const deck = findDeck(allCardReadingDecks(readCustomDecks(storage)), 'custom-crew-night')

    const applied = applyDeckToSettings(defaultCardReadingSettings(), deck!)

    expect(applied.playerMode).toBe('group')
    expect(applied.playerCount).toBe(2)
    expect(applied.playerNames.slice(0, 2)).toEqual(['Zoe', 'Tim'])
    expect(applied.playerColours.slice(0, 2)).toEqual(['#010203', '#040506'])
  })

  it('survives a storage that throws when saving or reading decks', () => {
    const storage = brokenStorage()
    expect(readCustomDecks(storage)).toEqual([])
    expect(() => saveCustomDeck(storage, { name: 'Mine', settings: defaultCardReadingSettings() })).not.toThrow()
    expect(() => deleteCustomDeck(storage, 'custom-mine')).not.toThrow()
  })

  it('normalises deck names and derives stable ids', () => {
    expect(normaliseDeckName('  Friends   Night  ')).toBe('Friends Night')
    expect(normaliseDeckName('')).toBe('')
    expect(deckIdForName('Friends Night')).toBe('custom-friends-night')
    expect(deckIdForName('!!!')).toBe('custom-deck')
  })
})

describe('slot titles — an optional label per question slot', () => {
  it('ships every slot with no title', () => {
    const defaults = defaultCardReadingSettings()

    expect(defaults.slotTitles).toHaveLength(50)
    expect(defaults.slotTitles.every(title => title === '')).toBe(true)
  })

  it('normalises slot titles: trimmed, collapsed, capped, padded to the full slot list', () => {
    const settings = normaliseCardReadingSettings({
      slotTitles: ['  Season   1-2  ', 42, null, 'x'.repeat(MAX_SLOT_TITLE + 10), 'Mixed']
    })

    expect(settings.slotTitles).toHaveLength(50)
    expect(settings.slotTitles[0]).toBe('Season 1-2')
    // Non-strings are not labels.
    expect(settings.slotTitles[1]).toBe('')
    expect(settings.slotTitles[2]).toBe('')
    // Over-long titles are capped at MAX_SLOT_TITLE.
    expect(settings.slotTitles[3]).toHaveLength(MAX_SLOT_TITLE)
    expect(settings.slotTitles[4]).toBe('Mixed')
    expect(settings.slotTitles[5]).toBe('')
  })

  it('activeSlotTitles trims the title list to the slots on the card', () => {
    const settings = normaliseCardReadingSettings({
      questionsPerCard: 2,
      slotTitles: ['Season 1-2', 'Hard Questions', 'Not on the card']
    })

    expect(activeSlotTitles(settings)).toEqual(['Season 1-2', 'Hard Questions'])
  })

  it('setSlotTitle replaces one slot and leaves the others alone; blank clears it', () => {
    const base = normaliseCardReadingSettings({ questionsPerCard: 2, slotTitles: ['Season 1', 'Season 2'] })
    const next = setSlotTitle(base, 1, '  Mixed   bag ')

    expect(next.slotTitles[0]).toBe('Season 1')
    expect(next.slotTitles[1]).toBe('Mixed bag')
    expect(next.slotTitles[2]).toBe('')

    expect(setSlotTitle(next, 0, '   ').slotTitles[0]).toBe('')
  })

  it('keeps slot titles through a storage round trip', () => {
    const storage = memoryStorage()
    const settings = normaliseCardReadingSettings({ slotTitles: ['Season 1-2', '', 'Hard Questions'] })

    writeCardReadingSettings(storage, settings)

    expect(readCardReadingSettings(storage).slotTitles.slice(0, 3)).toEqual(['Season 1-2', '', 'Hard Questions'])
  })

  it('a title is part of a saved deck and comes back when the deck is applied', () => {
    const storage = memoryStorage()
    const settings = normaliseCardReadingSettings({
      questionsPerCard: 2,
      turns: 2,
      slotTitles: ['Season 1-2', 'Mixed']
    })

    saveCustomDeck(storage, { name: 'Season Mix', settings: settings })
    const deck = findDeck(allCardReadingDecks(readCustomDecks(storage)), 'custom-season-mix')

    expect(deck?.settings.slotTitles.slice(0, 2)).toEqual(['Season 1-2', 'Mixed'])
    const applied = applyDeckToSettings(defaultCardReadingSettings(), deck!)
    expect(applied.slotTitles.slice(0, 2)).toEqual(['Season 1-2', 'Mixed'])
  })

  it('a title never filters the pack: the forecast ignores it', () => {
    const withoutTitles = normaliseCardReadingSettings({
      questionsPerCard: 2,
      turns: 2,
      slotTags: [['friends'], ['friends']]
    })
    const withTitles = normaliseCardReadingSettings({
      questionsPerCard: 2,
      turns: 2,
      slotTags: [['friends'], ['friends']],
      slotTitles: ['Season 1-2', 'Nothing matches this']
    })

    expect(forecastPackForSlots(MIXED_BANK, withTitles))
      .toEqual(forecastPackForSlots(MIXED_BANK, withoutTitles))
  })
})


describe('deck timestamps + update-in-place (migrating to PocketBase later)', () => {
  it('stamps createdAt/updatedAt on save and keeps createdAt on an upsert', () => {
    const storage = memoryStorage()
    const draft = normaliseCardReadingSettings({ questionsPerCard: 3 })

    saveCustomDeck(storage, { name: 'Friday Night', settings: draft }, 1_000)
    let stored = readCustomDecks(storage)
    expect(stored[0]).toMatchObject({ id: 'custom-friday-night', createdAt: 1_000, updatedAt: 1_000 })

    saveCustomDeck(storage, { name: 'Friday Night', settings: normaliseCardReadingSettings({ questionsPerCard: 4 }) }, 2_000)
    stored = readCustomDecks(storage)
    expect(stored).toHaveLength(1)
    expect(stored[0]?.createdAt).toBe(1_000)
    expect(stored[0]?.updatedAt).toBe(2_000)
    expect(stored[0]?.settings.questionsPerCard).toBe(4)
  })

  it('updateCustomDeck saves over a custom deck in place (rename + settings)', () => {
    const storage = memoryStorage()
    saveCustomDeck(storage, { name: 'Friday Night', settings: normaliseCardReadingSettings({ turns: 2 }) }, 1_000)

    const next = updateCustomDeck(storage, 'custom-friday-night', { name: 'Saturday Night', settings: normaliseCardReadingSettings({ turns: 5 }) }, 3_000)

    expect(next).toHaveLength(1)
    // A rename re-keys the id to the new name's slug.
    expect(next[0]).toMatchObject({
      id: 'custom-saturday-night',
      name: 'Saturday Night',
      createdAt: 1_000,
      updatedAt: 3_000
    })
    expect(next[0]?.settings.turns).toBe(5)
    // The stored copy is the truth, not just the returned list.
    expect(readCustomDecks(storage)[0]?.name).toBe('Saturday Night')
  })

  it('updateCustomDeck keeps the same id when the name does not change', () => {
    const storage = memoryStorage()
    saveCustomDeck(storage, { name: 'Friday Night', settings: normaliseCardReadingSettings({ turns: 2 }) }, 1_000)

    const next = updateCustomDeck(storage, 'custom-friday-night', { name: 'Friday Night', settings: normaliseCardReadingSettings({ turns: 7 }) }, 2_000)

    expect(next[0]).toMatchObject({ id: 'custom-friday-night', name: 'Friday Night' })
    expect(next[0]?.settings.turns).toBe(7)
  })

  it('rekeyDeckId never steals an id another deck already owns', () => {
    const decks = [{ id: 'custom-friday-night' }, { id: 'custom-saturday-night' }]

    expect(rekeyDeckId(decks, 'custom-friday-night', 'Sunday Night')).toBe('custom-sunday-night')
    expect(rekeyDeckId(decks, 'custom-friday-night', 'Saturday Night')).toBe('custom-friday-night')
    expect(rekeyDeckId(decks, 'custom-friday-night', '')).toBe('custom-friday-night')
    // Renaming a deck to its own current name is a no-op.
    expect(rekeyDeckId(decks, 'custom-friday-night', 'Friday Night')).toBe('custom-friday-night')
  })

  it('a rename that would collide keeps its id and leaves the other deck alone', () => {
    const storage = memoryStorage()
    saveCustomDeck(storage, { name: 'Friday Night', settings: normaliseCardReadingSettings({ turns: 2 }) }, 1_000)
    saveCustomDeck(storage, { name: 'Saturday Night', settings: normaliseCardReadingSettings({ turns: 4 }) }, 1_000)

    const next = updateCustomDeck(storage, 'custom-friday-night', { name: 'Saturday Night', settings: normaliseCardReadingSettings({ turns: 9 }) }, 2_000)

    expect(next.map(deck => deck.id).sort()).toEqual(['custom-friday-night', 'custom-saturday-night'])
    expect(next.find(deck => deck.id === 'custom-friday-night')?.settings.turns).toBe(9)
    expect(next.find(deck => deck.id === 'custom-saturday-night')?.settings.turns).toBe(4)
  })

  it('updateCustomDeck cannot touch a default deck — unknown ids are a no-op', () => {
    const storage = memoryStorage()
    saveCustomDeck(storage, { name: 'Friday Night', settings: normaliseCardReadingSettings({ turns: 2 }) }, 1_000)
    const before = storage.getItem(CARD_READING_DECKS_KEY)

    const next = updateCustomDeck(storage, 'friends-6', { name: 'HACKED', settings: normaliseCardReadingSettings({ turns: 99 }) }, 3_000)

    expect(next).toHaveLength(1)
    expect(storage.getItem(CARD_READING_DECKS_KEY)).toBe(before)
    // The built-in deck is untouched in code too.
    const builtIn = defaultCardReadingDecks().find(deck => deck.id === 'friends-6')
    expect(builtIn?.name).toBe('Friends Trivia 6')
    expect(builtIn?.settings.turns).toBe(6)
  })

  it('drops garbage timestamps on parse and keeps good ones', () => {
    const storage = memoryStorage({
      [CARD_READING_DECKS_KEY]: JSON.stringify([
        { id: 'custom-a', name: 'A', settings: {}, createdAt: 'nope', updatedAt: -5 },
        { id: 'custom-b', name: 'B', settings: {}, createdAt: 10, updatedAt: 20 }
      ])
    })

    const stored = readCustomDecks(storage)
    expect(stored[0]).toMatchObject({ createdAt: 0, updatedAt: 0 })
    expect(stored[1]).toMatchObject({ createdAt: 10, updatedAt: 20 })
  })
})

describe('one game, decks are configurations — no game-type level', () => {
  it('has no game-type helpers left: decks are recognised by their tags', () => {
    const decks = defaultCardReadingDecks()
    expect(decks.every(deck => !('gameType' in deck))).toBe(true)
    expect(deckMatchesTag(decks[0]!, null)).toBe(true)
    expect(deckMatchesTag(decks[0]!, 'all')).toBe(true)
    expect(deckMatchesTag(decks[0]!, 'friends')).toBe(true)
    expect(deckMatchesTag(decks[0]!, 'bbt')).toBe(false)
    expect(deckMatchesTag(decks[2]!, 'mixed')).toBe(true)
  })

  it('keeps the multiple-choice page as a deck mode, not a separate game', () => {
    const mc = findDeck(defaultCardReadingDecks(), 'friends-trivia-mc')
    expect(mc?.mode).toBe('multiple-choice')
    expect(mc?.isDefault).toBe(true)
    expect(mc?.description.length).toBeGreaterThan(0)
    expect(deckTags(mc!)).toEqual(['friends'])
  })

  it('the multiple-choice deck\'s slot filter carries the FORMAT tag — open questions never match it', () => {
    const mc = findDeck(defaultCardReadingDecks(), 'friends-trivia-mc')!
    expect(mc.settings.slotTags[0]).toEqual(['friends', 'multiple-choice'])

    const bank: Question[] = [
      { id: 'mc1', question: 'MC?', answer: 'A', difficulty: 'easy', type: 'multiple-choice', options: ['A', 'B'], tags: ['friends'], color: '#fff' },
      { id: 'open1', question: 'Open?', answer: 'B', difficulty: 'easy', type: 'open', options: null, tags: ['friends'], color: '#fff' },
      { id: 'mc2', question: 'MC BBT?', answer: 'A', difficulty: 'easy', type: 'multiple-choice', options: ['A', 'B'], tags: ['bbt'], color: '#fff' }
    ]

    expect(filterQuestionsByTags(bank, mc.settings.slotTags[0], 'all').map(q => q.id)).toEqual(['mc1'])
    expect(forecastPackForSlots(bank, mc.settings).available).toBe(1)
  })
})

describe('deck picker — tag match, search, sort, summary', () => {
  const friends = defaultCardReadingDecks()[0]!
  const mixed = defaultCardReadingDecks()[2]!
  const custom = {
    id: 'custom-friday-night',
    name: 'Friday Night',
    isDefault: false,
    settings: normaliseCardReadingSettings({ questionsPerCard: 4, turns: 3, difficulty: 'hard', slotTags: [['bbt'], ['bbt']] }),
    createdAt: 1,
    updatedAt: 1
  }

  it('reads the series off the active slots of a deck', () => {
    expect(deckSeries(friends)).toEqual(['friends'])
    expect(deckSeries(mixed)).toEqual([])
    expect(deckSeries(custom)).toEqual(['bbt'])
  })

  it('matches a deck to a tag — untagged slots are tagged mixed', () => {
    expect(deckMatchesTag(friends, 'all')).toBe(true)
    expect(deckMatchesTag(friends, 'friends')).toBe(true)
    expect(deckMatchesTag(friends, 'bbt')).toBe(false)
    expect(deckMatchesTag(mixed, 'mixed')).toBe(true)
    expect(deckMatchesTag(mixed, 'friends')).toBe(false)
    expect(deckMatchesTag(custom, 'bbt')).toBe(true)
    // The custom deck is hard-difficulty, so it also answers to the 'hard' tag.
    expect(deckMatchesTag(custom, 'hard')).toBe(true)
    expect(deckMatchesTag(custom, 'friends')).toBe(false)
  })

  it('summarises a deck in one line', () => {
    expect(deckSummary(friends)).toBe('6 PER CARD · 6 TURNS · ALL')
    expect(deckSummary(custom)).toBe('4 PER CARD · 3 TURNS · HARD')
  })

  it('filters by search text (name, summary, tags) and by tag', () => {
    const all = [...defaultCardReadingDecks(), custom]

    expect(filterDecks(all, { search: 'friday' }).map(deck => deck.id)).toEqual(['custom-friday-night'])
    expect(filterDecks(all, { search: '10 per card' }).map(deck => deck.id)).toEqual(['friends-10'])
    expect(filterDecks(all, { search: 'bbt' }).map(deck => deck.id)).toEqual(['custom-friday-night'])
    // No tag filter = every deck, defaults first.
    expect(filterDecks(all).map(deck => deck.id))
      .toEqual(['friends-6', 'friends-10', 'mixed-6', 'friends-trivia-mc', 'custom-friday-night'])
    // A tag narrows the list by what the deck carries.
    expect(filterDecks(all, { tag: 'bbt' }).map(deck => deck.id)).toEqual(['custom-friday-night'])
    expect(filterDecks(all, { tag: 'friends' }).map(deck => deck.id))
      .toEqual(['friends-6', 'friends-10', 'friends-trivia-mc'])
    expect(filterDecks(all, { tag: 'mixed' }).map(deck => deck.id)).toEqual(['mixed-6'])
    expect(filterDecks(all, { tag: 'hard' }).map(deck => deck.id)).toEqual(['custom-friday-night'])
    // Searching the description text works too.
    expect(filterDecks(all, { search: 'the long friends night' }).map(deck => deck.id))
      .toEqual(['friends-10'])
    expect(filterDecks(all, { search: 'zzz' })).toEqual([])
  })

  it('sorts defaults first, by name, or by recently saved', () => {
    const newer = { ...custom, id: 'custom-newer', name: 'Alpha Night', updatedAt: 9 }
    const all = [...defaultCardReadingDecks(), custom, newer]

    expect(sortDecks(all, 'default-first').map(deck => deck.id))
      .toEqual(['friends-6', 'friends-10', 'mixed-6', 'friends-trivia-mc', 'custom-newer', 'custom-friday-night'])
    expect(sortDecks(all, 'name').map(deck => deck.name))
      .toEqual(['Alpha Night', 'Friday Night', 'Friends Trivia — Multiple Choice', 'Friends Trivia 10', 'Friends Trivia 6', 'Mixed Trivia 6'])
    // Built-ins carry no timestamp → they land after the saved decks.
    expect(sortDecks(all, 'recent').map(deck => deck.id).slice(0, 2))
      .toEqual(['custom-newer', 'custom-friday-night'])
  })

  it('flags a name that would replace a custom deck or shadow a default', () => {
    const all = [...defaultCardReadingDecks(), custom]

    expect(customDeckNameTaken(all, 'Friday Night')).toBe(true)
    expect(customDeckNameTaken(all, 'Fresh Name')).toBe(false)
    expect(customDeckNameTaken(all, '')).toBe(false)
    expect(defaultDeckNameTaken(all, 'Mixed Trivia 6')).toBe(true)
    expect(defaultDeckNameTaken(all, '  mixed trivia 6 ')).toBe(true)
    expect(defaultDeckNameTaken(all, 'Friday Night')).toBe(false)
  })
})


describe('decks — name, description, mode, hard defaults', () => {
  it('ships hard defaults with name, description, mode and isDefault', () => {
    const decks = defaultCardReadingDecks()

    expect(decks.map(deck => deck.name)).toEqual(['Friends Trivia 6', 'Friends Trivia 10', 'Mixed Trivia 6', 'Friends Trivia — Multiple Choice'])
    expect(decks.every(deck => deck.isDefault)).toBe(true)
    expect(decks.every(deck => deck.description.length > 0)).toBe(true)
    expect(decks.map(deck => deck.mode)).toEqual(['card-reading', 'card-reading', 'card-reading', 'multiple-choice'])
    expect(findDeck(decks, 'friends-6')?.description).toContain('Friends')
  })

  it('normalises description text: trimmed, collapsed, capped', () => {
    expect(normaliseDeckDescription('  Season 1-3,   hard  questions ')).toBe('Season 1-3, hard questions')
    expect(normaliseDeckDescription(42)).toBe('')
    expect(normaliseDeckDescription('x'.repeat(MAX_DECK_DESCRIPTION + 20))).toHaveLength(MAX_DECK_DESCRIPTION)
  })

  it('saves a deck with its description and mode', () => {
    const storage = memoryStorage()
    const settings = normaliseCardReadingSettings({ questionsPerCard: 2, turns: 2, difficulty: 'hard', slotTags: [['bbt'], ['bbt']] })

    const saved = saveCustomDeck(storage, { name: 'BBT Hard', description: '  hard questions,  2 per card ', mode: 'card-reading', settings })
    expect(saved[0]).toMatchObject({
      id: 'custom-bbt-hard',
      name: 'BBT Hard',
      description: 'hard questions, 2 per card',
      mode: 'card-reading'
    })
    // A deck saved for the multiple-choice page keeps that mode.
    const mixed = normaliseCardReadingSettings({ questionsPerCard: 2, slotTags: [['friends'], ['bbt']] })
    const mixedSaved = saveCustomDeck(storage, { name: 'Mixed Bag', mode: 'multiple-choice', settings: mixed })
    expect(mixedSaved.find(deck => deck.id === 'custom-mixed-bag')?.mode).toBe('multiple-choice')
    // No mode given → the read-aloud game.
    expect(saveCustomDeck(storage, { name: 'Plain Deck', settings: mixed }).find(deck => deck.id === 'custom-plain-deck')?.mode).toBe('card-reading')
  })

  it('tags a deck from its data set and difficulty', () => {
    const [friends, , mixed] = defaultCardReadingDecks()
    expect(deckTags(friends!)).toEqual(['friends'])
    expect(deckTags(mixed!)).toEqual(['mixed'])

    const hardFriends = { ...friends!, settings: normaliseCardReadingSettings({ ...friends!.settings, difficulty: 'hard' }) }
    expect(deckTags(hardFriends)).toEqual(['friends', 'hard'])
  })

  it('keeps the stored mode across parse, and defaults an old blob to the read-aloud game', () => {
    const storage = memoryStorage()
    const settings = defaultCardReadingSettings()
    writeCustomDecks(storage, [{ id: 'custom-mc', name: 'MC', description: '', mode: 'multiple-choice', settings, createdAt: 1, updatedAt: 2 }])
    expect(readCustomDecks(storage)[0]?.mode).toBe('multiple-choice')

    // A legacy blob with no mode (it may even carry a dead gameType field) reads as card-reading.
    storage.setItem(CARD_READING_DECKS_KEY, JSON.stringify([
      { id: 'custom-old', name: 'Old', description: '', gameType: 'friends', settings, createdAt: 1, updatedAt: 2 }
    ]))
    expect(readCustomDecks(storage)[0]?.mode).toBe('card-reading')
  })

  it('updateCustomDeck keeps the description when not given and replaces it when given', () => {
    const storage = memoryStorage()
    saveCustomDeck(storage, { name: 'Friday Night', description: 'first', settings: defaultCardReadingSettings() }, 1_000)

    let next = updateCustomDeck(storage, 'custom-friday-night', { settings: defaultCardReadingSettings() }, 2_000)
    expect(next[0]?.description).toBe('first')

    next = updateCustomDeck(storage, 'custom-friday-night', { name: 'Friday Night', description: '  season 2 only ', settings: defaultCardReadingSettings() }, 3_000)
    expect(next[0]?.description).toBe('season 2 only')
  })

  it('migrates a legacy presets blob into the new decks key on first read', () => {
    const storage = memoryStorage({
      [CARD_READING_LEGACY_PRESETS_KEY]: JSON.stringify([
        { id: 'custom-old-favourite', name: 'Old Favourite', settings: { questionsPerCard: 2, turns: 3, slotTags: [['friends'], ['friends']] }, createdAt: 5, updatedAt: 9 }
      ])
    })

    const loaded = readCustomDecks(storage)
    expect(loaded).toHaveLength(1)
    expect(loaded[0]).toMatchObject({
      id: 'custom-old-favourite',
      name: 'Old Favourite',
      description: '',
      mode: 'card-reading',
      createdAt: 5,
      updatedAt: 9
    })
    // The migrated list is written to the new key, so the next read is on the new key.
    expect(JSON.parse(storage.getItem(CARD_READING_DECKS_KEY) ?? '[]')).toHaveLength(1)
    expect(readCustomDecks(storage)).toEqual(loaded)
  })

  it('migrates custom decks from the pre-rename guy-games decks key on first read', () => {
    const settings = defaultCardReadingSettings()
    const storage = memoryStorage({
      [CARD_READING_OLD_DECKS_KEY]: JSON.stringify([
        { id: 'custom-old-deck', name: 'Old Deck', description: 'kept', mode: 'card-reading', settings, createdAt: 1, updatedAt: 2 }
      ])
    })

    const loaded = readCustomDecks(storage)
    expect(loaded).toHaveLength(1)
    expect(loaded[0]).toMatchObject({ id: 'custom-old-deck', name: 'Old Deck', description: 'kept' })
    expect(JSON.parse(storage.getItem(CARD_READING_DECKS_KEY) ?? '[]')).toHaveLength(1)
    expect(readCustomDecks(storage)).toEqual(loaded)
  })

  it('prefers the guy-games decks key over the older presets key', () => {
    const settings = defaultCardReadingSettings()
    const storage = memoryStorage({
      [CARD_READING_OLD_DECKS_KEY]: JSON.stringify([
        { id: 'custom-newer', name: 'Newer', settings, createdAt: 1, updatedAt: 2 }
      ]),
      [CARD_READING_LEGACY_PRESETS_KEY]: JSON.stringify([
        { id: 'custom-older', name: 'Older', settings, createdAt: 1, updatedAt: 2 }
      ])
    })

    expect(readCustomDecks(storage).map(deck => deck.id)).toEqual(['custom-newer'])
  })

  it('stores descriptions through writeCustomDecks/readCustomDecks', () => {
    const storage = memoryStorage()
    const settings = defaultCardReadingSettings()
    writeCustomDecks(storage, [{ id: 'custom-x', name: 'X', description: 'ten cards of fun', mode: 'card-reading', settings, createdAt: 1, updatedAt: 2 }])
    const loaded = readCustomDecks(storage)
    expect(loaded[0]?.description).toBe('ten cards of fun')
    expect(loaded[0]?.mode).toBe('card-reading')
  })

  it('caps the deck name at MAX_DECK_NAME', () => {
    expect(normaliseDeckName('x'.repeat(MAX_DECK_NAME + 10))).toHaveLength(MAX_DECK_NAME)
  })
})

describe('players — count, names and colours saved with the deck', () => {
  it('ships six unnamed seats and six palette colours', () => {
    const defaults = defaultCardReadingSettings()

    expect(defaults.playerNames).toHaveLength(MAX_PLAYERS)
    expect(defaults.playerNames.every(name => name === '')).toBe(true)
    expect(defaults.playerColours).toHaveLength(MAX_PLAYERS)
    expect(defaults.playerColours).toEqual(SLOT_PALETTE.slice(0, MAX_PLAYERS).map(colour => colour.hex))
  })

  it('hands back fresh player arrays every call (no shared state)', () => {
    const first = defaultCardReadingSettings()
    first.playerNames[0] = 'HACKED'
    first.playerColours[0] = '#000000'

    expect(defaultCardReadingSettings().playerNames[0]).toBe('')
    expect(defaultCardReadingSettings().playerColours[0]).toBe(SLOT_PALETTE[0]?.hex)
  })

  it('normalises player names: trimmed, collapsed, capped, padded out to six seats', () => {
    const settings = normaliseCardReadingSettings({
      playerMode: 'group',
      playerCount: 3,
      playerNames: ['  Alice   B ', 42, null, 'x'.repeat(MAX_PLAYER_NAME + 5)]
    })

    expect(settings.playerNames).toHaveLength(MAX_PLAYERS)
    expect(settings.playerNames[0]).toBe('Alice B')
    // Non-strings are not names.
    expect(settings.playerNames[1]).toBe('')
    expect(settings.playerNames[2]).toBe('')
    expect(settings.playerNames[3]).toHaveLength(MAX_PLAYER_NAME)
    expect(settings.playerNames[4]).toBe('')
  })

  it('normalises player colours: bad entries fall back to the palette, short lists are padded', () => {
    const settings = normaliseCardReadingSettings({ playerColours: ['#ff0000', 'nope', '#abc'] })

    expect(settings.playerColours).toHaveLength(MAX_PLAYERS)
    expect(settings.playerColours[0]).toBe('#FF0000')
    expect(settings.playerColours[1]).toBe(SLOT_PALETTE[1]?.hex)
    expect(settings.playerColours[2]).toBe('#ABC')
    expect(settings.playerColours[3]).toBe(SLOT_PALETTE[3]?.hex)
    expect(normaliseCardReadingSettings({ playerColours: 'red' }).playerColours)
      .toEqual(defaultCardReadingSettings().playerColours)
  })

  it('activePlayerNames / activePlayerColours trim the seats to playerCount', () => {
    const settings = normaliseCardReadingSettings({
      playerMode: 'group',
      playerCount: 2,
      playerNames: ['Alice', 'Bob', 'Cara'],
      playerColours: ['#111111', '#222222', '#333333']
    })

    expect(activePlayerNames(settings)).toEqual(['Alice', 'Bob'])
    expect(activePlayerColours(settings)).toEqual(['#111111', '#222222'])
  })

  it('playerSettingsOf hands the seat half of the settings back', () => {
    const patch = playerSettingsOf(normaliseCardReadingSettings({
      playerMode: 'group',
      playerCount: 3,
      playerNames: ['Alice', ' Bob '],
      playerColours: ['#abcdef']
    }))

    expect(patch.playerMode).toBe('group')
    expect(patch.playerCount).toBe(3)
    expect(patch.playerNames.slice(0, 3)).toEqual(['Alice', 'Bob', ''])
    expect(patch.playerNames).toHaveLength(MAX_PLAYERS)
    expect(patch.playerColours[0]).toBe('#ABCDEF')
    expect(patch.playerColours).toHaveLength(MAX_PLAYERS)
    // A solo table is one seat.
    expect(playerSettingsOf(defaultCardReadingSettings())).toMatchObject({ playerCount: 1, playerMode: 'solo' })
  })

  it('playerCountText says PLAYER for one seat and PLAYERS for a group', () => {
    expect(playerCountText(1)).toBe('1 PLAYER')
    expect(playerCountText(4)).toBe('4 PLAYERS')
    expect(playerCountText(0)).toBe('1 PLAYER')
    expect(playerCountText(Number.NaN)).toBe('1 PLAYER')
  })

  it('deckPlayerCount reports the seats a deck plays with', () => {
    const groupDeck = {
      id: 'custom-x',
      name: 'X',
      description: '',
      gameType: 'friends',
      isDefault: false,
      settings: normaliseCardReadingSettings({ playerMode: 'group', playerCount: 4 })
    }

    expect(deckPlayerCount(groupDeck)).toBe(4)
    expect(deckPlayerCount(defaultCardReadingDecks()[0]!)).toBe(1)
  })

  it('saves players with a custom deck and brings them back when the deck is applied', () => {
    const storage = memoryStorage()
    const settings = normaliseCardReadingSettings({
      playerMode: 'group',
      playerCount: 3,
      playerNames: ['Alice', 'Bob', 'Cara'],
      playerColours: ['#111111', '#222222', '#333333']
    })

    saveCustomDeck(storage, { name: 'Friday Night', settings })
    const deck = findDeck(allCardReadingDecks(readCustomDecks(storage)), 'custom-friday-night')!

    expect(deck.settings.playerCount).toBe(3)
    expect(deck.settings.playerNames.slice(0, 3)).toEqual(['Alice', 'Bob', 'Cara'])
    expect(deck.settings.playerColours.slice(0, 3)).toEqual(['#111111', '#222222', '#333333'])

    const applied = applyDeckToSettings(defaultCardReadingSettings(), deck)
    expect(applied.playerMode).toBe('group')
    expect(applied.playerCount).toBe(3)
    expect(applied.playerNames.slice(0, 3)).toEqual(['Alice', 'Bob', 'Cara'])
    expect(applied.playerColours.slice(0, 3)).toEqual(['#111111', '#222222', '#333333'])
  })

  it('keeps players through a settings storage round trip', () => {
    const storage = memoryStorage()
    const settings = normaliseCardReadingSettings({
      playerMode: 'group',
      playerCount: 2,
      playerNames: ['Alice', 'Bob'],
      playerColours: ['#010203', '#040506']
    })

    writeCardReadingSettings(storage, settings)
    const loaded = readCardReadingSettings(storage)

    expect(loaded.playerMode).toBe('group')
    expect(loaded.playerCount).toBe(2)
    expect(loaded.playerNames.slice(0, 2)).toEqual(['Alice', 'Bob'])
    expect(loaded.playerColours.slice(0, 2)).toEqual(['#010203', '#040506'])
  })

  it('a blob stored before players existed still loads with default seats', () => {
    const legacy = JSON.stringify({ questionsPerCard: 4, turns: 2, difficulty: 'all', playerMode: 'group', playerCount: 3 })
    const loaded = parseCardReadingSettings(legacy)

    expect(loaded.playerCount).toBe(3)
    expect(loaded.playerNames).toHaveLength(MAX_PLAYERS)
    expect(loaded.playerNames.every(name => name === '')).toBe(true)
    expect(loaded.playerColours).toEqual(defaultCardReadingSettings().playerColours)
  })
})
