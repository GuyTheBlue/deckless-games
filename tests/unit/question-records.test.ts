import { describe, expect, it } from 'vitest'
import {
  indexTagNames,
  questionFromRecord,
  questionsFromRecords,
  questionsOfPack
} from '../../layers/trivia/app/utils/question-records'
import type { PbQuestionRecord, PbTagRecord } from '../../layers/trivia/app/utils/question-records'

const TAGS: PbTagRecord[] = [
  { id: 't-friends', name: 'friends', category: 'pack', label: 'Friends' },
  { id: 't-bbt', name: 'bbt', category: 'pack', label: 'The Big Bang Theory' },
  { id: 't-s1', name: 'friends-s1', category: 'season', label: 'Season 1' },
  { id: 't-e1', name: 'friends-s1e1', category: 'episode', label: 'Season 1 Episode 1' },
  { id: 't-pilot', name: 'the-pilot', category: 'name', label: 'The Pilot' },
  { id: 't-easy', name: 'easy', category: 'difficulty', label: 'Easy' },
  { id: 't-hard', name: 'hard', category: 'difficulty', label: 'Hard' },
  { id: 't-open', name: 'open', category: 'format', label: 'Open' },
  { id: 't-mc', name: 'multiple-choice', category: 'format', label: 'Multiple Choice' },
  { id: 't-wed', name: 'weddings', category: 'topic', label: 'Weddings' }
]

const TAGS_BY_ID = indexTagNames(TAGS)

function record(overrides: Partial<PbQuestionRecord> = {}): PbQuestionRecord {
  return {
    id: 'row1',
    external_id: 'friends-001',
    question: 'Who did Monica date?',
    answer: 'Paul',
    type: 'multiple-choice',
    options: ['Richard', 'Paul', 'Steve', 'Alan'],
    pack: 'p-friends',
    tags: ['t-friends', 't-s1', 't-e1', 't-pilot', 't-hard', 't-mc', 't-wed'],
    season_number: 1,
    episode_number: 1,
    episode_name: 'The Pilot',
    ...overrides
  }
}

describe('indexTagNames', () => {
  it('maps tag ids to normalised tag names', () => {
    const map = indexTagNames([{ id: 'x', name: ' Friends-S1 ' }, { id: 'y', name: '' }, { id: '' as string, name: 'no-id' }])
    expect(map.get('x')).toBe('friends-s1')
    expect(map.has('y')).toBe(false)
    expect(map.size).toBe(1)
  })
})

describe('questionFromRecord', () => {
  it('maps a PocketBase row to the Question the app expects', () => {
    const question = questionFromRecord(record(), TAGS_BY_ID)
    expect(question).toEqual({
      id: 'friends-001',
      question: 'Who did Monica date?',
      answer: 'Paul',
      difficulty: 'hard',
      type: 'multiple-choice',
      options: ['Richard', 'Paul', 'Steve', 'Alan'],
      tags: ['friends', 'friends-s1', 'friends-s1e1', 'the-pilot', 'hard', 'multiple-choice', 'weddings'],
      color: '',
      season_number: 1,
      episode_number: 1,
      episode_name: 'The Pilot'
    })
  })

  it('keeps the episode and episode-name identification tags on the question', () => {
    // friends-s1e1 (category episode) and the-pilot (category name) are
    // IDENTIFICATION tags — they ride along in `tags` for display/grouping.
    const question = questionFromRecord(record(), TAGS_BY_ID)
    expect(question?.tags).toContain('friends-s1e1')
    expect(question?.tags).toContain('the-pilot')
    // …and they never decide the difficulty.
    expect(question?.difficulty).toBe('hard')
    expect(questionFromRecord(record({ tags: ['t-friends', 't-e1', 't-pilot'] }), TAGS_BY_ID)?.difficulty).toBe('medium')
  })

  it('maps the display-only season_number, episode_number and episode_name fields', () => {
    const question = questionFromRecord(record({ season_number: 3, episode_number: 7, episode_name: '  The One with the Football ' }), TAGS_BY_ID)
    expect(question?.season_number).toBe(3)
    expect(question?.episode_number).toBe(7)
    expect(question?.episode_name).toBe('The One with the Football')
  })

  it('turns unset display fields (0 / blank / missing) into null', () => {
    const question = questionFromRecord(record({ season_number: 0, episode_number: null, episode_name: '   ' }), TAGS_BY_ID)
    expect(question?.season_number).toBeNull()
    expect(question?.episode_number).toBeNull()
    expect(question?.episode_name).toBeNull()

    const bare = questionFromRecord({ id: 'row2', question: 'Q?', answer: 'A', tags: ['t-friends'] }, TAGS_BY_ID)
    expect(bare?.season_number).toBeNull()
    expect(bare?.episode_number).toBeNull()
    expect(bare?.episode_name).toBeNull()
  })

  it('uses the row id when external_id is empty', () => {
    const question = questionFromRecord(record({ external_id: '' }), TAGS_BY_ID)
    expect(question?.id).toBe('row1')
  })

  it('reads difficulty from the difficulty tag and defaults to medium', () => {
    expect(questionFromRecord(record({ tags: ['t-friends', 't-easy'] }), TAGS_BY_ID)?.difficulty).toBe('easy')
    expect(questionFromRecord(record({ tags: ['t-friends', 't-s1'] }), TAGS_BY_ID)?.difficulty).toBe('medium')
  })

  it('drops tag ids that are missing from the tags collection', () => {
    const question = questionFromRecord(record({ tags: ['t-friends', 'gone', 't-wed', 't-wed'] }), TAGS_BY_ID)
    expect(question?.tags).toEqual(['friends', 'weddings'])
  })

  it('keeps open questions option-less even when a stray options payload is stored', () => {
    const question = questionFromRecord(record({ type: 'open', options: ['a', 'b', 'c', 'd'] }), TAGS_BY_ID)
    expect(question?.type).toBe('open')
    expect(question?.options).toBeNull()
  })

  it('cleans multiple-choice options; an empty option array becomes null', () => {
    expect(questionFromRecord(record({ options: [' a ', 'b', '', null, 'c'] }), TAGS_BY_ID)?.options).toEqual(['a', 'b', 'c'])
    expect(questionFromRecord(record({ options: [] }), TAGS_BY_ID)?.options).toBeNull()
    expect(questionFromRecord(record({ options: null }), TAGS_BY_ID)?.options).toBeNull()
  })

  it('skips rows with no prompt or no answer', () => {
    expect(questionFromRecord(record({ question: '   ' }), TAGS_BY_ID)).toBeNull()
    expect(questionFromRecord(record({ answer: '' }), TAGS_BY_ID)).toBeNull()
    expect(questionFromRecord(null, TAGS_BY_ID)).toBeNull()
  })
})

describe('questionsFromRecords', () => {
  it('maps every usable row, sorted by id, skipping blanks and duplicate ids', () => {
    const rows: PbQuestionRecord[] = [
      record({ id: 'row3', external_id: 'friends-003', question: 'Q3' }),
      record({ id: 'row1', external_id: 'friends-001', question: 'Q1' }),
      record({ id: 'row2', external_id: 'friends-002', question: 'Q2' }),
      record({ id: 'row9', external_id: 'friends-001', question: 'duplicate id' }),
      record({ id: 'row4', external_id: 'friends-004', question: '' })
    ]
    const questions = questionsFromRecords(rows, TAGS)
    expect(questions.map(q => q.id)).toEqual(['friends-001', 'friends-002', 'friends-003'])
    expect(questions.map(q => q.question)).toEqual(['Q1', 'Q2', 'Q3'])
  })

  it('tolerates an empty record list', () => {
    expect(questionsFromRecords([], TAGS)).toEqual([])
  })
})

describe('questionsOfPack', () => {
  const bank = questionsFromRecords([
    record({ id: 'row1', external_id: 'friends-001', question: 'Q1' }),
    record({ id: 'row2', external_id: 'bbt-001', question: 'Q2', tags: ['t-bbt', 't-easy', 't-open'] })
  ], TAGS)

  it('matches the pack tag every question of that pack carries', () => {
    expect(questionsOfPack(bank, 'friends').map(q => q.id)).toEqual(['friends-001'])
    expect(questionsOfPack(bank, 'bbt').map(q => q.id)).toEqual(['bbt-001'])
  })

  it('returns the whole bank when no pack is given', () => {
    expect(questionsOfPack(bank, null)).toHaveLength(2)
    expect(questionsOfPack(bank, '')).toHaveLength(2)
  })
})
