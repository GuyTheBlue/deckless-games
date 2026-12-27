import { describe, expect, it } from 'vitest'
import {
  advanceSession,
  answerCurrentCard,
  createSession,
  currentCard,
  filterQuestions,
  isCorrectAnswer,
  pickQuestions,
  previousCard,
  revealCurrentCard,
  sessionProgress,
  shuffle
} from '../../layers/trivia/app/utils/trivia-engine'
import type { Question } from '../../app/types/game'

/** Deterministic RNG so the shuffle order is reproducible in tests. */
function seeded(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0
    return state / 0x100000000
  }
}

const QUESTIONS: Question[] = [
  { id: 'q1', question: 'Coffee shop?', answer: 'Central Perk', difficulty: 'easy', type: 'open', options: null, tags: ['friends'], color: '#4CAF50' },
  { id: 'q2', question: 'Phoebe plays?', answer: 'Guitar', difficulty: 'easy', type: 'multiple-choice', options: ['Drums', 'Guitar', 'Violin', 'Piano'], tags: ['friends'], color: '#4CAF50' },
  { id: 'q3', question: 'Ross job?', answer: 'Paleontologist', difficulty: 'medium', type: 'open', options: null, tags: ['friends', 'ross'], color: '#2196F3' },
  { id: 'q4', question: 'Rachel job?', answer: 'Ralph Lauren', difficulty: 'hard', type: 'open', options: null, tags: ['friends', 'rachel'], color: '#F44336' }
]

describe('shuffle', () => {
  it('returns a permutation without mutating the input', () => {
    const original = [1, 2, 3, 4, 5]
    const out = shuffle(original, seeded(42))

    expect(original).toEqual([1, 2, 3, 4, 5])
    expect(out).toHaveLength(5)
    expect([...out].sort()).toEqual([1, 2, 3, 4, 5])
  })

  it('is deterministic for a fixed seed', () => {
    expect(shuffle(QUESTIONS, seeded(7)).map(q => q.id)).toEqual(shuffle(QUESTIONS, seeded(7)).map(q => q.id))
  })
})

describe('filterQuestions', () => {
  it('filters by difficulty', () => {
    expect(filterQuestions(QUESTIONS, { difficulty: 'easy' }).map(q => q.id)).toEqual(['q1', 'q2'])
  })

  it('filters by type', () => {
    expect(filterQuestions(QUESTIONS, { type: 'multiple-choice' }).map(q => q.id)).toEqual(['q2'])
  })

  it('requires every requested tag', () => {
    expect(filterQuestions(QUESTIONS, { tags: ['friends', 'ross'] }).map(q => q.id)).toEqual(['q3'])
  })

  it('treats "all" and no filter as everything', () => {
    expect(filterQuestions(QUESTIONS, { difficulty: 'all', type: 'all' })).toHaveLength(4)
    expect(filterQuestions(QUESTIONS)).toHaveLength(4)
  })
})

describe('pickQuestions', () => {
  it('picks distinct questions and never more than asked for', () => {
    const picked = pickQuestions(QUESTIONS, 3, seeded(1))
    expect(picked).toHaveLength(3)
    expect(new Set(picked.map(q => q.id)).size).toBe(3)
  })

  it('clamps to the bank size and handles count <= 0', () => {
    expect(pickQuestions(QUESTIONS, 99, seeded(1))).toHaveLength(4)
    expect(pickQuestions(QUESTIONS, 0)).toEqual([])
    expect(pickQuestions(QUESTIONS, -3)).toEqual([])
  })
})

describe('session lifecycle', () => {
  const started = createSession('friends-trivia', QUESTIONS, new Date('2026-12-26T10:00:00Z'))

  it('opens a session with face-down cards and zero score', () => {
    expect(started.status).toBe('playing')
    expect(started.cards).toHaveLength(4)
    expect(started.score).toBe(0)
    expect(started.currentIndex).toBe(0)
    expect(started.finishedAt).toBeNull()
    // One question per card, one card per turn.
    expect(started.questionsPerCard).toBe(1)
    expect(started.turns).toBe(4)
    expect(started.cards.every(card =>
      card.questions.every(q => q.revealed === false && q.answerState === 'unanswered')
    )).toBe(true)
  })

  it('finishes immediately when given no questions', () => {
    const empty = createSession('friends-trivia', [])
    expect(empty.status).toBe('finished')
    expect(empty.cards).toEqual([])
  })

  it('scores a correct answer once and reveals the card', () => {
    const answered = answerCurrentCard(started, 'central perk')

    expect(answered.score).toBe(1)
    expect(answered.cards[0]?.questions[0]?.revealed).toBe(true)
    expect(answered.cards[0]?.questions[0]?.answerState).toBe('correct')
    // original session untouched
    expect(started.score).toBe(0)
    expect(started.cards[0]?.questions[0]?.answerState).toBe('unanswered')

    // answering the same card again does not double score
    expect(answerCurrentCard(answered, 'Central Perk').score).toBe(1)
  })

  it('marks a wrong answer as incorrect without scoring', () => {
    const wrong = answerCurrentCard(started, 'Central Park')
    expect(wrong.score).toBe(0)
    expect(wrong.cards[0]?.questions[0]?.answerState).toBe('incorrect')
    expect(wrong.cards[0]?.questions[0]?.revealed).toBe(true)
  })

  it('a null answer reveals without scoring', () => {
    const skipped = answerCurrentCard(started, null)
    expect(skipped.score).toBe(0)
    expect(skipped.cards[0]?.questions[0]?.revealed).toBe(true)
    expect(skipped.cards[0]?.questions[0]?.answerState).toBe('incorrect')
  })

  it('lets an open question be called wrong — then flipped back to correct', () => {
    // Open question: the reader reveals the answer and calls it right or wrong.
    const right = answerCurrentCard(started, 'Central Perk')
    expect(right.cards[0]?.questions[0]?.answerState).toBe('correct')

    const corrected = answerCurrentCard(right, null)
    expect(corrected.cards[0]?.questions[0]?.answerState).toBe('incorrect')
    // The score is recounted from the deck, so calling it wrong takes the point back.
    expect(corrected.score).toBe(0)
    // The other cards are untouched.
    expect(corrected.cards[1]?.questions[0]?.answerState).toBe('unanswered')

    expect(answerCurrentCard(corrected, 'Central Perk').score).toBe(1)
  })

  it('revealCurrentCard flips the card without scoring', () => {
    const flipped = revealCurrentCard(started)
    expect(flipped.cards[0]?.questions[0]?.revealed).toBe(true)
    expect(flipped.score).toBe(0)
    expect(flipped.cards[0]?.questions[0]?.answerState).toBe('unanswered')
  })

  it('advances through the deck and finishes after the last card', () => {
    let session = started
    for (let i = 0; i < QUESTIONS.length; i++) {
      session = advanceSession(session, new Date('2026-12-26T10:05:00Z'))
    }
    expect(session.status).toBe('finished')
    expect(session.currentIndex).toBe(QUESTIONS.length)
    expect(session.finishedAt).toBe('2026-12-26T10:05:00.000Z')
    expect(currentCard(session)).toBeUndefined()
  })

  it('reports progress', () => {
    const one = answerCurrentCard(started, 'Central Perk')
    expect(sessionProgress(one)).toEqual({ answered: 1, total: 4, score: 1 })
  })
})

describe('free navigation', () => {
  const started = createSession('friends-trivia', QUESTIONS, new Date('2026-12-26T10:00:00Z'))

  it('steps back to the previous card without touching its verdict', () => {
    const answered = answerCurrentCard(started, 'Central Perk')
    const second = advanceSession(answered)
    expect(second.currentIndex).toBe(1)

    const back = previousCard(second)
    expect(back.currentIndex).toBe(0)
    expect(back.status).toBe('playing')
    expect(back.score).toBe(1)
    expect(back.cards[0]?.questions[0]?.answerState).toBe('correct')
    expect(back.cards[0]?.questions[0]?.revealed).toBe(true)
  })

  it('is a no-op on the first card', () => {
    expect(previousCard(started)).toBe(started)
    expect(previousCard(started).currentIndex).toBe(0)
  })

  it('reopens a finished session on its last card', () => {
    let session = started
    for (let i = 0; i < QUESTIONS.length; i++) session = advanceSession(session)
    expect(session.status).toBe('finished')

    const back = previousCard(session)
    expect(back.status).toBe('playing')
    expect(back.finishedAt).toBeNull()
    expect(back.currentIndex).toBe(QUESTIONS.length - 1)
    expect(currentCard(back)?.id).toBe('q4')
  })

  it('leaves an empty deck alone', () => {
    const empty = createSession('friends-trivia', [])
    expect(previousCard(empty)).toBe(empty)
  })
})

describe('isCorrectAnswer', () => {
  it('ignores case, surrounding whitespace and trailing punctuation', () => {
    const q = QUESTIONS[0] as Question
    expect(isCorrectAnswer(q, '  central perk. ')).toBe(true)
    expect(isCorrectAnswer(q, 'Central Perk')).toBe(true)
    expect(isCorrectAnswer(q, 'Monk\'s')).toBe(false)
  })
})
