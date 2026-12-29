import { describe, expect, it } from 'vitest'
import {
  deckFromRecords,
  deckTagIdIndex,
  deckTagNameIndex,
  deckWritePayload,
  decksFromRecords,
  isPendingDeckId,
  storedDeckFromDeck
} from '../../layers/trivia/app/utils/deck-records'
import type {
  PbDeckRecord,
  PbDeckSlotRecord,
  PbDeckTagRecord
} from '../../layers/trivia/app/utils/deck-records'
import { defaultCardReadingSettings, normaliseCardReadingSettings } from '../../layers/trivia/app/utils/card-reading-settings'

const TAGS: PbDeckTagRecord[] = [
  { id: 'tagFriends', name: 'friends' },
  { id: 'tagMc', name: 'multiple-choice' },
  { id: 'tagHard', name: 'hard' }
]

const SYSTEM_DECK: PbDeckRecord = {
  id: 'abc123def456ghi',
  owner: '',
  slug: 'friends-6',
  name: 'Friends Trivia 6',
  description: 'Six cards, six questions each — all Friends.',
  mode: 'card-reading',
  game_type: 'one-for-one',
  questions_per_card: 2,
  turns: 6,
  difficulty: 'all',
  player_mode: 'solo',
  player_count: 1,
  player_order: 'default',
  players: [{ name: 'You', colour: '#F44336' }],
  is_system: true,
  created: '2026-12-28 14:19:32.612Z',
  updated: '2026-12-28 14:19:32.612Z'
}

// Deliberately out of position order — the mapper must sort by position.
const SYSTEM_SLOTS: PbDeckSlotRecord[] = [
  { id: 's1', deck: SYSTEM_DECK.id, position: 2, colour: '#2196f3', title: 'Q TWO', tags: ['tagFriends', 'tagHard', 'gone-missing'] },
  { id: 's2', deck: SYSTEM_DECK.id, position: 1, colour: '#F44336', title: '', tags: ['tagFriends'] }
]

const CUSTOM_DECK: PbDeckRecord = {
  id: 'zzz999yyy888xxx',
  owner: 'user0000000001',
  slug: '',
  name: 'Friday Night',
  description: 'Two players, hard.',
  mode: 'multiple-choice',
  game_type: 'free-play',
  questions_per_card: 1,
  turns: 4,
  difficulty: 'hard',
  player_mode: 'group',
  player_count: 2,
  player_order: 'descending',
  players: [{ name: 'Ann', colour: '#4CAF50' }, { name: 'Bob', colour: '#ffeb3b' }],
  is_system: false,
  created: '2026-12-28 15:00:00.000Z',
  updated: '2026-12-28 15:30:00.000Z'
}

const CUSTOM_SLOTS: PbDeckSlotRecord[] = [
  { id: 'c1', deck: CUSTOM_DECK.id, position: 1, colour: '#9C27B0', title: 'Round One', tags: ['tagFriends', 'tagMc'] }
]

describe('deck-records — PocketBase → app decks', () => {
  it('maps a system deck with its slug as the id, slots sorted by position, tag ids resolved to names', () => {
    const deck = deckFromRecords(SYSTEM_DECK, SYSTEM_SLOTS, deckTagNameIndex(TAGS))!

    expect(deck.id).toBe('friends-6')
    expect(deck.isDefault).toBe(true)
    expect(deck.name).toBe('Friends Trivia 6')
    expect(deck.mode).toBe('card-reading')
    expect(deck.settings.questionsPerCard).toBe(2)
    expect(deck.settings.turns).toBe(6)
    expect(deck.settings.colours[0]).toBe('#F44336')
    expect(deck.settings.colours[1]).toBe('#2196F3')
    expect(deck.settings.slotTitles[0]).toBe('')
    expect(deck.settings.slotTitles[1]).toBe('Q TWO')
    // Slot 1 = friends, slot 2 = friends + hard — the dangling tag id is dropped.
    expect(deck.settings.slotTags[0]).toEqual(['friends'])
    expect(deck.settings.slotTags[1]).toEqual(['friends', 'hard'])
    expect(deck.settings.playerNames[0]).toBe('You')
    expect(deck.settings.playerColours[0]).toBe('#F44336')
    // No answers_per_card column in an old row: the game type's default (one per card).
    expect(deck.settings.answersPerCard).toBe('single')
    expect(deck.createdAt).toBe(Date.parse('2026-12-28T14:19:32.612Z'))
    expect(deck.updatedAt).toBe(Date.parse('2026-12-28T14:19:32.612Z'))
  })

  it('maps a custom deck with its PocketBase record id, group seats and settings intact', () => {
    const deck = deckFromRecords(CUSTOM_DECK, CUSTOM_SLOTS, deckTagNameIndex(TAGS))!

    expect(deck.id).toBe('zzz999yyy888xxx')
    expect(deck.isDefault).toBe(false)
    expect(deck.mode).toBe('multiple-choice')
    expect(deck.settings.gameType).toBe('free-play')
    expect(deck.settings.playerOrder).toBe('descending')
    expect(deck.settings.difficulty).toBe('hard')
    expect(deck.settings.playerMode).toBe('group')
    expect(deck.settings.playerCount).toBe(2)
    expect(deck.settings.playerNames.slice(0, 2)).toEqual(['Ann', 'Bob'])
    expect(deck.settings.playerColours.slice(0, 2)).toEqual(['#4CAF50', '#FFEB3B'])
    expect(deck.settings.slotTags[0]).toEqual(['friends', 'multiple-choice'])
    expect(deck.settings.slotTitles[0]).toBe('Round One')
    // Free Play row with no answers_per_card column → the game type's default (multiple).
    expect(deck.settings.answersPerCard).toBe('multiple')
  })

  it('reads an explicit answers_per_card off the row, whatever the game type', () => {
    const singleOnFreePlay = deckFromRecords({ ...CUSTOM_DECK, answers_per_card: 'single' }, CUSTOM_SLOTS, deckTagNameIndex(TAGS))!
    expect(singleOnFreePlay.settings.gameType).toBe('free-play')
    expect(singleOnFreePlay.settings.answersPerCard).toBe('single')

    const multipleOnOneForOne = deckFromRecords({ ...SYSTEM_DECK, answers_per_card: 'multiple' }, SYSTEM_SLOTS, deckTagNameIndex(TAGS))!
    expect(multipleOnOneForOne.settings.gameType).toBe('one-for-one')
    expect(multipleOnOneForOne.settings.answersPerCard).toBe('multiple')
  })

  it('skips unusable rows and groups slots by deck', () => {
    const broken = { ...CUSTOM_DECK, id: 'broken000000000', name: '   ' }
    const decks = decksFromRecords([SYSTEM_DECK, CUSTOM_DECK, broken], [...SYSTEM_SLOTS, ...CUSTOM_SLOTS], TAGS)

    expect(decks.map(deck => deck.id)).toEqual(['friends-6', 'zzz999yyy888xxx'])
    expect(decks[1]!.settings.slotTags[0]).toEqual(['friends', 'multiple-choice'])
  })

  it('strips isDefault when narrowing to the stored custom shape', () => {
    const deck = deckFromRecords(CUSTOM_DECK, CUSTOM_SLOTS, deckTagNameIndex(TAGS))!
    const stored = storedDeckFromDeck(deck)

    expect(stored).toEqual({
      id: 'zzz999yyy888xxx',
      name: 'Friday Night',
      description: 'Two players, hard.',
      mode: 'multiple-choice',
      settings: deck.settings,
      createdAt: Date.parse('2026-12-28T15:00:00.000Z'),
      updatedAt: Date.parse('2026-12-28T15:30:00.000Z')
    })
    expect('isDefault' in stored).toBe(false)
  })
})

describe('deck-records — app deck → PocketBase write payload', () => {
  it('flattens the settings into the deck row and one slot row per question on a card', () => {
    const settings = normaliseCardReadingSettings({
      ...defaultCardReadingSettings(),
      gameType: 'free-play',
      playerOrder: 'ascending',
      answersPerCard: 'multiple',
      questionsPerCard: 2,
      turns: 3,
      difficulty: 'hard',
      playerMode: 'group',
      playerCount: 2,
      playerNames: ['Ann', 'Bob'],
      playerColours: ['#4caf50', '#ffeb3b'],
      colours: ['#111111', '#222222'],
      slotTags: [['friends', 'hard', 'not-a-real-tag'], []],
      slotTitles: ['Round One', '']
    })

    const payload = deckWritePayload(
      { name: '  Friday   Night ', description: ' Two   players ', mode: 'multiple-choice', settings },
      deckTagIdIndex(TAGS)
    )

    expect(payload.record.name).toBe('Friday Night')
    expect(payload.record.description).toBe('Two players')
    expect(payload.record.mode).toBe('multiple-choice')
    expect(payload.record.game_type).toBe('free-play')
    expect(payload.record.player_order).toBe('ascending')
    expect(payload.record.answers_per_card).toBe('multiple')
    expect(payload.record.questions_per_card).toBe(2)
    expect(payload.record.turns).toBe(3)
    expect(payload.record.difficulty).toBe('hard')
    expect(payload.record.player_mode).toBe('group')
    expect(payload.record.player_count).toBe(2)
    expect(payload.record.players).toEqual([
      { name: 'Ann', colour: '#4CAF50' },
      { name: 'Bob', colour: '#FFEB3B' }
    ])
    expect(payload.slots).toEqual([
      { position: 1, colour: '#111111', title: 'Round One', tags: ['tagFriends', 'tagHard'] },
      { position: 2, colour: '#222222', title: '', tags: [] }
    ])
  })

  it('is a no-op slot list for a deck without questions per card beyond the default', () => {
    const settings = normaliseCardReadingSettings({ questionsPerCard: 1 })
    const payload = deckWritePayload({ name: 'Solo', description: '', mode: 'card-reading', settings }, deckTagIdIndex(TAGS))

    expect(payload.slots).toHaveLength(1)
    expect(payload.slots[0]!.position).toBe(1)
  })
})

describe('deck-records — deck ids', () => {
  it('treats PocketBase record ids as live and local / legacy ids as pending', () => {
    // A real PocketBase id: 15 lowercase alphanumerics.
    expect(isPendingDeckId('abc123def456ghi')).toBe(false)
    expect(isPendingDeckId('zzz999yyy888xxx')).toBe(false)
    // local-… (saved offline / signed out) and legacy custom-… ids are pending.
    expect(isPendingDeckId('local-abc123')).toBe(true)
    expect(isPendingDeckId('custom-friday-night')).toBe(true)
    // System deck ids are slugs — never pending in the sense of unsaved.
    expect(isPendingDeckId('friends-6')).toBe(true)
    expect(isPendingDeckId('')).toBe(false)
    expect(isPendingDeckId(null)).toBe(false)
  })
})
