import { describe, expect, it } from 'vitest'
import {
  bankSeriesFromFile,
  combineQuestionBanks,
  normaliseBankQuestion
} from '../../layers/trivia/app/utils/question-banks'
import type { Question } from '../../app/types/game'

function q(id: string, tags: string[] = []): Question {
  return {
    id,
    question: `Question ${id}?`,
    answer: `Answer ${id}`,
    difficulty: 'easy',
    type: 'open',
    options: null,
    tags,
    color: '#4CAF50'
  }
}

describe('bankSeriesFromFile', () => {
  it('takes the series tag from the dataset filename', () => {
    expect(bankSeriesFromFile('data/friends-questions.json')).toBe('friends')
    expect(bankSeriesFromFile('/tmp/bbt-questions.json')).toBe('bbt')
    expect(bankSeriesFromFile('lotr-questions.json')).toBe('lotr')
  })
})

describe('normaliseBankQuestion', () => {
  it('adds the series tag when the question does not carry it yet', () => {
    expect(normaliseBankQuestion(q('x', []), 'bbt').tags).toEqual(['bbt'])
    expect(normaliseBankQuestion(q('x', ['season 1']), 'bbt').tags).toEqual(['bbt', 'season 1'])
  })

  it('does not duplicate a series tag the question already has', () => {
    expect(normaliseBankQuestion(q('x', ['friends', 'season 1']), 'friends').tags).toEqual(['friends', 'season 1'])
  })
})

describe('combineQuestionBanks — cross-dataset mixing', () => {
  it('merges datasets in order and tags every question with its series', () => {
    const bank = combineQuestionBanks([
      { series: 'friends', questions: [q('friends-001', ['friends'])] },
      { series: 'bbt', questions: [q('bbt-001', []), q('bbt-002', ['season 1'])] }
    ])

    expect(bank.map(question => question.id)).toEqual(['friends-001', 'bbt-001', 'bbt-002'])
    expect(bank.map(question => question.tags)).toEqual([
      ['friends'],
      ['bbt'],
      ['bbt', 'season 1']
    ])
  })

  it('re-keys duplicate ids so every question in the mixed bank is unique', () => {
    const bank = combineQuestionBanks([
      { series: 'friends', questions: [q('001', ['friends'])] },
      { series: 'bbt', questions: [q('001', ['bbt'])] }
    ])

    const ids = bank.map(question => question.id)
    expect(new Set(ids).size).toBe(2)
    expect(ids[0]).toBe('001')
    expect(ids[1]).toBe('bbt-001-2')
  })

  it('handles an empty dataset list', () => {
    expect(combineQuestionBanks([])).toEqual([])
  })
})
