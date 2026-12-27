import { describe, expect, it } from 'vitest'
import {
  filterQuestionsByTags,
  normaliseTag,
  normaliseTags,
  questionMatchesTags,
  questionSeries,
  questionTags,
  questionsMatchingAnySlot,
  slotPool,
  tagCatalog,
  tagCategory
} from '../../layers/trivia/app/utils/question-tags'
import type { Question, QuestionDifficulty, QuestionType } from '../../app/types/game'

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

const BANK: Question[] = [
  q('f1', ['friends', 'season 1'], 'easy', 'open'),
  q('f2', ['friends', 'season 1', 'episode 5'], 'hard', 'multiple-choice'),
  q('f3', ['friends', 'season 2'], 'medium', 'open'),
  q('b1', ['bbt', 'season 1'], 'easy', 'multiple-choice'),
  q('b2', ['bbt', 'season 1'], 'hard', 'open'),
  q('b3', ['bbt', 'season 2'], 'medium', 'multiple-choice')
]

describe('normaliseTag / normaliseTags', () => {
  it('lowercases, trims and collapses whitespace', () => {
    expect(normaliseTag('  Season   1 ')).toBe('season 1')
    expect(normaliseTag('FRIENDS')).toBe('friends')
    expect(normaliseTag(42)).toBe('')
    expect(normaliseTag(null)).toBe('')
  })

  it('drops blanks and duplicates, keeping first-seen order', () => {
    expect(normaliseTags(['Friends', ' friends ', '', 'hard', null, 'HARD'])).toEqual(['friends', 'hard'])
    expect(normaliseTags(undefined)).toEqual([])
  })
})

describe('tagCategory', () => {
  it('classifies every tag type the model names', () => {
    expect(tagCategory('friends')).toBe('series')
    expect(tagCategory('bbt')).toBe('series')
    expect(tagCategory('lotr')).toBe('series')
    expect(tagCategory('season 1')).toBe('season')
    expect(tagCategory('Season 12')).toBe('season')
    expect(tagCategory('episode 5')).toBe('episode')
    expect(tagCategory('episode: the one with the ring')).toBe('episode')
    expect(tagCategory('easy')).toBe('difficulty')
    expect(tagCategory('hard')).toBe('difficulty')
    expect(tagCategory('open')).toBe('format')
    expect(tagCategory('multiple-choice')).toBe('format')
    expect(tagCategory('relationships')).toBe('topic')
    expect(tagCategory('apartments')).toBe('topic')
  })
})

describe('questionTags — multi-tag questions', () => {
  it('folds difficulty and format into the tag list alongside explicit tags', () => {
    expect(questionTags(q('x', ['friends', 'season 1', 'episode 5'], 'easy', 'open')))
      .toEqual(['friends', 'season 1', 'episode 5', 'easy', 'open'])
  })

  it('normalises a question whose tags are messy', () => {
    expect(questionTags(q('x', ['FRIENDS', ' Friends ', 'Hard']))).toEqual(['friends', 'hard', 'easy', 'open'])
  })

  it('reports which series a question belongs to', () => {
    expect(questionSeries(q('x', ['friends', 'season 1']))).toEqual(['friends'])
    expect(questionSeries(q('x', ['bbt']))).toEqual(['bbt'])
    expect(questionSeries(q('x', ['apartments']))).toEqual([])
  })
})

describe('questionMatchesTags — AND logic', () => {
  it('matches only when the question carries EVERY assigned tag', () => {
    expect(questionMatchesTags(BANK[0] as Question, ['friends'])).toBe(true)
    expect(questionMatchesTags(BANK[0] as Question, ['friends', 'season 1'])).toBe(true)
    expect(questionMatchesTags(BANK[0] as Question, ['friends', 'season 2'])).toBe(false)
    expect(questionMatchesTags(BANK[0] as Question, ['bbt'])).toBe(false)
  })

  it('matches difficulty and format tags as if they were written on the question', () => {
    expect(questionMatchesTags(BANK[1] as Question, ['hard', 'multiple-choice'])).toBe(true)
    // AND across categories, OR within one: friends OR bbt, AND hard, AND multiple-choice.
    expect(questionMatchesTags(BANK[1] as Question, ['friends', 'bbt', 'hard', 'multiple-choice'])).toBe(true)
    expect(questionMatchesTags(BANK[0] as Question, ['hard'])).toBe(false)
    // b2 is bbt + hard + open → the multiple-choice tag rules it out.
    expect(questionMatchesTags(BANK[4] as Question, ['friends', 'bbt', 'hard', 'multiple-choice'])).toBe(false)
  })

  it('treats an empty tag list as no filter', () => {
    expect(questionMatchesTags(BANK[0] as Question, [])).toBe(true)
    expect(questionMatchesTags(BANK[0] as Question, undefined)).toBe(true)
  })

  it('is case and whitespace tolerant', () => {
    expect(questionMatchesTags(BANK[0] as Question, [' FRIENDS ', 'Season   1'])).toBe(true)
  })
})

describe('slotPool / filterQuestionsByTags', () => {
  it('narrows the bank by slot tags and difficulty', () => {
    expect(slotPool(BANK, ['friends', 'season 1']).map(question => question.id)).toEqual(['f1', 'f2'])
    expect(slotPool(BANK, ['friends', 'hard']).map(question => question.id)).toEqual(['f2'])
    expect(slotPool(BANK, ['friends', 'season 1'], 'hard').map(question => question.id)).toEqual(['f2'])
    expect(filterQuestionsByTags(BANK, [], 'easy').map(question => question.id)).toEqual(['f1', 'b1'])
  })

  it('mixes series: a hard multiple-choice filter spans Friends and BBT', () => {
    const hardMc = slotPool(BANK, ['friends', 'bbt', 'hard', 'multiple-choice'])
    // b2 is hard + open → excluded by the format tag; f2 is friends hard MC.
    expect(hardMc.map(question => question.id)).toEqual(['f2'])
    const hardAnyFormat = slotPool(BANK, ['friends', 'bbt', 'hard'])
    expect(hardAnyFormat.map(question => question.id).sort()).toEqual(['b2', 'f2'])
  })
})

describe('questionsMatchingAnySlot — combined filters', () => {
  it('is the union of every slot filter', () => {
    const union = questionsMatchingAnySlot(BANK, [['friends', 'season 1'], ['bbt', 'season 2']])
    expect(union.map(question => question.id).sort()).toEqual(['b3', 'f1', 'f2'])
  })

  it('falls back to the whole bank when no slot filters anything', () => {
    expect(questionsMatchingAnySlot(BANK, [[], []])).toHaveLength(BANK.length)
    expect(questionsMatchingAnySlot(BANK, undefined)).toHaveLength(BANK.length)
  })

  it('applies the deck difficulty to the union', () => {
    const union = questionsMatchingAnySlot(BANK, [['friends'], ['bbt']], 'hard')
    expect(union.map(question => question.id).sort()).toEqual(['b2', 'f2'])
  })
})

describe('tagCatalog', () => {
  it('lists every tag in play grouped by category', () => {
    const catalog = tagCatalog(BANK)

    expect(catalog.all).toContain('friends')
    expect(catalog.all).toContain('bbt')
    expect(catalog.all).toContain('season 1')
    expect(catalog.all).toContain('episode 5')
    expect(catalog.all).toContain('hard')
    expect(catalog.all).toContain('multiple-choice')

    expect(catalog.byCategory.series).toEqual(['bbt', 'friends'])
    expect(catalog.byCategory.season).toEqual(['season 1', 'season 2'])
    expect(catalog.byCategory.episode).toEqual(['episode 5'])
    expect(catalog.byCategory.difficulty).toEqual(['easy', 'hard', 'medium'])
    expect(catalog.byCategory.format).toEqual(['multiple-choice', 'open'])
    expect(catalog.byCategory.topic).toEqual([])
  })
})
