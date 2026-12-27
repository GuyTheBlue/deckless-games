import { describe, expect, it } from 'vitest'
import bank from '../../data/friends-questions.json'
import type { Question } from '../../app/types/game'

const questions = bank as unknown as Question[]

describe('Friends question bank', () => {
  it('holds the full researched set', () => {
    // 727 researched, minus the 95 behind-the-scenes/meta questions cut by the
    // Friends trivia cleanup card.
    expect(questions.length).toBe(1404)
  })

  it('gives every question a unique id', () => {
    const ids = questions.map(q => q.id)
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('only uses known difficulties and types', () => {
    const difficulties = new Set(['easy', 'medium', 'hard'])
    const types = new Set(['open', 'multiple-choice'])

    for (const q of questions) {
      expect(difficulties.has(q.difficulty), `${q.id} difficulty=${q.difficulty}`).toBe(true)
      expect(types.has(q.type), `${q.id} type=${q.type}`).toBe(true)
    }
  })

  it('gives every question a prompt, an answer and at least one tag', () => {
    for (const q of questions) {
      expect(q.question.trim().length, `${q.id} prompt`).toBeGreaterThan(0)
      expect(q.answer.trim().length, `${q.id} answer`).toBeGreaterThan(0)
      expect(q.tags.length, `${q.id} tags`).toBeGreaterThan(0)
    }
  })

  it('multiple-choice questions carry 4 options including the answer', () => {
    const multipleChoice = questions.filter(q => q.type === 'multiple-choice')
    expect(multipleChoice.length).toBeGreaterThan(0)

    for (const q of multipleChoice) {
      expect(q.options, `${q.id} options`).not.toBeNull()
      expect(q.options?.length, `${q.id} option count`).toBe(4)
      expect(q.options, `${q.id} answer present`).toContain(q.answer)
    }
  })

  it('open questions carry no options', () => {
    for (const q of questions.filter(q => q.type === 'open')) {
      expect(q.options, `${q.id} options`).toBeNull()
    }
  })
})
