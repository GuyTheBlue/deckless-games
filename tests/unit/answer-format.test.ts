import { describe, expect, it } from 'vitest'
import {
  answerOptionIndex,
  answerWithLetter,
  optionLabel,
  optionLetter
} from '../../layers/trivia/app/utils/answer-format'

const OPTIONS = ['Richard', 'Paul', 'Steve', 'Alan']

describe('multiple-choice answer formatting', () => {
  it('letters options A, B, C, D from the 0-based index', () => {
    expect(optionLetter(0)).toBe('A')
    expect(optionLetter(1)).toBe('B')
    expect(optionLetter(2)).toBe('C')
    expect(optionLetter(3)).toBe('D')
    expect(optionLetter(-1)).toBe('')
  })

  it('labels every option as letter + text', () => {
    expect(OPTIONS.map((option, index) => optionLabel(option, index))).toEqual([
      'A) Richard',
      'B) Paul',
      'C) Steve',
      'D) Alan'
    ])
  })

  it('formats the answer as letter + text (B) Paul), never the bare text', () => {
    expect(answerWithLetter('Paul', OPTIONS)).toBe('B) Paul')
    expect(answerWithLetter('Richard', OPTIONS)).toBe('A) Richard')
    expect(answerWithLetter('Alan', OPTIONS)).toBe('D) Alan')
  })

  it('finds the answer inside the options, tolerating case and whitespace', () => {
    expect(answerOptionIndex('Paul', OPTIONS)).toBe(1)
    expect(answerOptionIndex('  paul ', OPTIONS)).toBe(1)
  })

  it('falls back to the bare answer when it is not one of the options', () => {
    expect(answerOptionIndex('Gunther', OPTIONS)).toBe(-1)
    expect(answerWithLetter('Gunther', OPTIONS)).toBe('Gunther')
    expect(answerWithLetter('Central Perk', null)).toBe('Central Perk')
    expect(answerWithLetter('Central Perk', [])).toBe('Central Perk')
  })
})
