import { describe, expect, it } from 'vitest'
import {
  answererFor,
  clampCardIndex,
  clampQuestionIndex,
  createCardReadingSession,
  finishSession,
  goToCard,
  goToQuestion,
  isDeckComplete,
  markOfQuestion,
  nextCard,
  nextQuestion,
  normalisePlayers,
  playerTallies,
  prevCard,
  prevQuestion,
  questionsOfTurn,
  readerFor,
  readerIndexAt,
  revealAnswer,
  scoreSummary,
  setMark,
  setRevealed,
  turnOfCard
} from '../../layers/trivia/app/utils/card-reading'
import type { Question } from '../../app/types/game'

/** Deterministic RNG so the shuffle order is reproducible in tests. */
function seeded(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0
    return state / 0x100000000
  }
}

function makeQuestions(count: number): Question[] {
  return Array.from({ length: count }, (_, i) => {
    const difficulty = i % 3 === 0 ? 'easy' as const : i % 3 === 1 ? 'medium' as const : 'hard' as const
    const colour = difficulty === 'easy' ? '#4CAF50' : difficulty === 'medium' ? '#FF9800' : '#F44336'
    return {
      id: `q${i + 1}`,
      question: `Question ${i + 1}?`,
      answer: `Answer ${i + 1}`,
      difficulty,
      type: 'open' as const,
      options: null,
      tags: ['friends'],
      color: colour
    }
  })
}

const BANK = makeQuestions(12)
const NOW = new Date('2026-12-26T10:00:00Z')

describe('normalisePlayers', () => {
  it('defaults to a single Player 1 when nobody is given', () => {
    expect(normalisePlayers()).toEqual([{ id: 'player-1', name: 'Player 1' }])
    expect(normalisePlayers([])).toEqual([{ id: 'player-1', name: 'Player 1' }])
  })

  it('trims names, drops blanks and keeps seat ids stable', () => {
    expect(normalisePlayers([{ name: '  Alice ' }, { name: '   ' }, { name: 'Bob' }])).toEqual([
      { id: 'player-1', name: 'Alice' },
      { id: 'player-2', name: 'Bob' }
    ])
  })

  it('caps the table at six players', () => {
    const eight = Array.from({ length: 8 }, (_, i) => ({ name: `P${i + 1}` }))
    expect(normalisePlayers(eight)).toHaveLength(6)
  })
})

describe('createCardReadingSession', () => {
  it('opens a playable session with sensible defaults: 1 card of 10 questions = 1 turn', () => {
    const session = createCardReadingSession(BANK, { rng: seeded(1), now: NOW })

    expect(session.status).toBe('playing')
    expect(session.questionsPerCard).toBe(10)
    expect(session.turns).toBe(1)
    expect(session.cards).toHaveLength(1)
    expect(session.cards[0]?.questions).toHaveLength(10)
    expect(session.currentIndex).toBe(0)
    expect(session.currentQuestionIndex).toBe(0)
    expect(session.revealed).toBe(false)
    expect(session.score).toBe(0)
    expect(session.cards.every(card =>
      card.questions.every(q => q.revealed === false && q.answerState === 'unanswered')
    )).toBe(true)
    expect(session.players).toEqual([{ id: 'player-1', name: 'Player 1' }])
    expect(session.readerMode).toBe('rotate')
    expect(session.startedAt).toBe('2026-12-26T10:00:00.000Z')
    expect(session.finishedAt).toBeNull()
  })

  it('filters by difficulty before dealing', () => {
    const session = createCardReadingSession(BANK, {
      difficulty: 'easy',
      questionsPerCard: 2,
      turns: 2,
      rng: seeded(2)
    })

    expect(session.cards).toHaveLength(2)
    expect(session.cards.flatMap(card => card.questions)).toHaveLength(4)
    expect(session.cards.every(card => card.questions.every(q => q.question.difficulty === 'easy'))).toBe(true)
  })

  it('deals questionsPerCard × turns questions into one card per turn', () => {
    const session = createCardReadingSession(BANK, { questionsPerCard: 3, turns: 2, rng: seeded(3) })

    // 2 turns = 2 cards, 3 questions on each = 6 distinct questions.
    expect(session.turns).toBe(2)
    expect(session.cards).toHaveLength(2)
    expect(session.cards.every(card => card.questions.length === 3)).toBe(true)
    expect(session.questionsPerCard).toBe(3)

    const ids = session.cards.flatMap(card => card.questions.map(q => q.question.id))
    expect(ids).toHaveLength(6)
    expect(new Set(ids).size).toBe(6)

    expect(turnOfCard(session, 0)).toBe(1)
    expect(turnOfCard(session, 1)).toBe(2)
    expect(questionsOfTurn(session, 1)).toHaveLength(3)
    expect(questionsOfTurn(session, 2)).toHaveLength(3)
    expect(questionsOfTurn(session, 2).map(q => q.question.id))
      .toEqual(session.cards[1]?.questions.map(q => q.question.id))
  })

  it('deals a short deck when the filtered bank cannot cover questionsPerCard × turns', () => {
    const session = createCardReadingSession(makeQuestions(4), {
      questionsPerCard: 10,
      turns: 3,
      rng: seeded(4)
    })

    // 4 questions cannot fill 3 cards of 10 — one short card, one turn.
    expect(session.cards).toHaveLength(1)
    expect(session.cards[0]?.questions).toHaveLength(4)
    expect(session.turns).toBe(1)
    expect(session.status).toBe('playing')
  })

  it('cuts the last card short when the bank runs out mid-deal', () => {
    const session = createCardReadingSession(BANK, { questionsPerCard: 5, turns: 3, rng: seeded(14) })

    // 12 questions: 5 + 5 + 2 — three turns, three cards, last one short.
    expect(session.cards.map(card => card.questions.length)).toEqual([5, 5, 2])
    expect(session.turns).toBe(3)
  })

  it('finishes straight away on an empty bank', () => {
    const session = createCardReadingSession([], { questionsPerCard: 10, turns: 2 })
    expect(session.status).toBe('finished')
    expect(session.cards).toEqual([])
    expect(session.turns).toBe(0)
  })

  it('clamps nonsense settings and seats the requested players', () => {
    const session = createCardReadingSession(BANK, {
      questionsPerCard: -5,
      turns: 99,
      players: [{ name: 'Alice' }, { name: 'Bob' }],
      readerIndex: 9,
      readerMode: 'stay',
      rng: seeded(5)
    })

    // -5 clamps to 1 question per card, 99 clamps to 10 turns = 10 cards.
    expect(session.questionsPerCard).toBe(1)
    expect(session.turns).toBe(10)
    expect(session.cards).toHaveLength(10)
    expect(session.cards.every(card => card.questions.length === 1)).toBe(true)
    expect(session.players.map(p => p.name)).toEqual(['Alice', 'Bob'])
    expect(session.readerIndex).toBe(1)
    expect(session.readerMode).toBe('stay')
  })
})

describe('free navigation', () => {
  const session = createCardReadingSession(BANK, { questionsPerCard: 2, turns: 4, rng: seeded(6) })

  it('jumps straight to any card (turn) and clamps out-of-range indexes', () => {
    expect(goToCard(session, 2).currentIndex).toBe(2)
    expect(goToCard(session, 99).currentIndex).toBe(3)
    expect(goToCard(session, -4).currentIndex).toBe(0)
    expect(clampCardIndex(session, 2.9)).toBe(2)
    expect(clampCardIndex(session, Number.NaN)).toBe(0)
    expect(turnOfCard(session, 2)).toBe(3)
  })

  it('lands on the first question of a card and steps through its questions', () => {
    expect(goToCard(session, 1).currentQuestionIndex).toBe(0)

    const second = nextQuestion(session)
    expect(second.currentQuestionIndex).toBe(1)
    expect(second.currentIndex).toBe(0)
    expect(nextQuestion(second).currentQuestionIndex).toBe(1)
    expect(prevQuestion(session).currentQuestionIndex).toBe(0)

    expect(goToQuestion(session, 1).currentQuestionIndex).toBe(1)
    expect(goToQuestion(session, 9).currentQuestionIndex).toBe(1)
    expect(clampQuestionIndex(session, -1)).toBe(0)
    expect(goToCard(second, 2).currentQuestionIndex).toBe(0)
  })

  it('steps with prev/next without ever finishing the session', () => {
    const last = goToCard(session, 3)
    expect(nextCard(last).currentIndex).toBe(3)
    expect(nextCard(last).status).toBe('playing')
    expect(prevCard(goToCard(session, 1)).currentIndex).toBe(0)
    expect(prevCard(session).currentIndex).toBe(0)
  })

  it('never mutates the session handed in', () => {
    goToCard(session, 2)
    goToQuestion(session, 1)
    setMark(session, 'correct', 1, 0)
    revealAnswer(session, true)
    expect(session.currentIndex).toBe(0)
    expect(session.currentQuestionIndex).toBe(0)
    expect(session.cards.every(card =>
      card.questions.every(q => q.answerState === 'unanswered' && q.revealed === false)
    )).toBe(true)
  })
})

describe('reveal', () => {
  const session = createCardReadingSession(BANK, { questionsPerCard: 3, turns: 2, rng: seeded(7) })

  it('reveals and hides the answer of the question in play only', () => {
    const shown = revealAnswer(session)
    expect(shown.revealed).toBe(true)
    expect(shown.cards[0]?.questions[0]?.revealed).toBe(true)
    expect(shown.cards[0]?.questions[1]?.revealed).toBe(false)
    expect(shown.cards[1]?.questions[0]?.revealed).toBe(false)

    const hidden = revealAnswer(shown, false)
    expect(hidden.revealed).toBe(false)
    expect(hidden.cards[0]?.questions[0]?.revealed).toBe(false)
  })

  it('remembers reveal state per question while navigating the card', () => {
    const revealedFirst = revealAnswer(session)
    const movedOn = nextQuestion(revealedFirst)
    expect(movedOn.revealed).toBe(false)

    const back = prevQuestion(movedOn)
    expect(back.revealed).toBe(true)

    const secondRevealed = setRevealed(back, true, 0, 2)
    expect(secondRevealed.cards[0]?.questions[0]?.revealed).toBe(true)
    expect(secondRevealed.cards[0]?.questions[2]?.revealed).toBe(true)
    expect(goToQuestion(secondRevealed, 2).revealed).toBe(true)
    expect(goToQuestion(secondRevealed, 1).revealed).toBe(false)
  })
})

describe('marks', () => {
  const session = createCardReadingSession(BANK, { questionsPerCard: 2, turns: 2, rng: seeded(8) })

  it('marks the question in play correct, reveals it and scores it', () => {
    const marked = setMark(session, 'correct')

    expect(marked.cards[0]?.questions[0]?.answerState).toBe('correct')
    expect(marked.cards[0]?.questions[0]?.revealed).toBe(true)
    expect(marked.revealed).toBe(true)
    expect(marked.score).toBe(1)
    expect(markOfQuestion(marked.cards[0]?.questions[0])).toBe('correct')
  })

  it('keeps marks editable in both directions and clearable', () => {
    const correct = setMark(session, 'correct')
    const flipped = setMark(correct, 'wrong')

    expect(flipped.cards[0]?.questions[0]?.answerState).toBe('incorrect')
    expect(flipped.score).toBe(0)
    expect(flipped.revealed).toBe(true)

    const cleared = setMark(flipped, null)
    expect(cleared.cards[0]?.questions[0]?.answerState).toBe('unanswered')
    expect(cleared.cards[0]?.questions[0]?.revealed).toBe(true)
    expect(cleared.score).toBe(0)
    expect(markOfQuestion(cleared.cards[0]?.questions[0])).toBeNull()
  })

  it('marks a question other than the one in play, on any card', () => {
    const sameCard = setMark(session, 'correct', 0, 1)
    expect(sameCard.cards[0]?.questions[1]?.answerState).toBe('correct')
    expect(sameCard.cards[0]?.questions[0]?.answerState).toBe('unanswered')
    expect(sameCard.currentQuestionIndex).toBe(0)
    expect(sameCard.score).toBe(1)

    const otherCard = setMark(session, 'correct', 1, 1)
    expect(otherCard.cards[1]?.questions[1]?.answerState).toBe('correct')
    expect(otherCard.cards[0]?.questions[0]?.answerState).toBe('unanswered')
    expect(otherCard.currentIndex).toBe(0)
    expect(otherCard.score).toBe(1)
  })

  it('scores the whole deck (every question) and reports what is left', () => {
    let s = setMark(session, 'correct', 0, 0)
    s = setMark(s, 'correct', 0, 1)
    s = setMark(s, 'wrong', 1, 0)

    expect(scoreSummary(s)).toEqual({ total: 4, correct: 2, wrong: 1, unanswered: 1 })
    expect(s.score).toBe(2)
    expect(isDeckComplete(s)).toBe(false)

    const done = setMark(s, 'wrong', 1, 1)
    expect(isDeckComplete(done)).toBe(true)
    expect(scoreSummary(done)).toEqual({ total: 4, correct: 2, wrong: 2, unanswered: 0 })
  })

  it('ignores marks on an empty deck', () => {
    const empty = createCardReadingSession([], { questionsPerCard: 3, turns: 1 })
    expect(setMark(empty, 'correct')).toBe(empty)
    expect(isDeckComplete(empty)).toBe(false)
  })
})

describe('reader rotation', () => {
  const players = [{ name: 'Alice' }, { name: 'Bob' }, { name: 'Cara' }]
  const deal = { questionsPerCard: 2, turns: 5, players, rng: seeded(9) }

  it('rotates the reader one seat per turn (one card per turn)', () => {
    const session = createCardReadingSession(BANK, { ...deal, readerMode: 'rotate' })

    expect(session.cards).toHaveLength(5)
    expect(readerIndexAt(session, 0)).toBe(0)
    expect(readerIndexAt(session, 1)).toBe(1)
    expect(readerIndexAt(session, 2)).toBe(2)
    expect(readerIndexAt(session, 3)).toBe(0)
    expect(readerFor(session, 4)?.name).toBe('Bob')
    expect(readerFor(session)?.name).toBe('Alice')
  })

  it('keeps the same reader all turns when readerMode is stay', () => {
    const session = createCardReadingSession(BANK, {
      ...deal, readerIndex: 1, readerMode: 'stay'
    })

    expect(readerIndexAt(session, 0)).toBe(1)
    expect(readerIndexAt(session, 4)).toBe(1)
    expect(readerFor(session)?.name).toBe('Bob')
  })

  it('rotates the answerer to the seat after the reader each turn', () => {
    const rotation = createCardReadingSession(BANK, { ...deal, questionsPerCard: 1, readerMode: 'rotate' })
    expect(answererFor(rotation, 0)?.name).toBe('Bob')
    expect(answererFor(rotation, 1)?.name).toBe('Cara')
    expect(answererFor(rotation, 2)?.name).toBe('Alice')
  })

  it('gives the other seats turns answering when the reader stays', () => {
    const staying = createCardReadingSession(BANK, { ...deal, questionsPerCard: 1, readerMode: 'stay' })
    expect(answererFor(staying, 0)?.name).toBe('Bob')
    expect(answererFor(staying, 1)?.name).toBe('Cara')
    expect(answererFor(staying, 2)?.name).toBe('Bob')
  })

  it('solo mode: the one player reads and answers', () => {
    const solo = createCardReadingSession(BANK, { questionsPerCard: 1, turns: 3, rng: seeded(13) })
    expect(readerFor(solo, 0)?.name).toBe('Player 1')
    expect(answererFor(solo, 0)?.name).toBe('Player 1')
  })
})

describe('playerTallies', () => {
  it('attributes every question verdict across all turns to the answering player', () => {
    // Two players, rotating, 4 turns (cards) of 2 questions each:
    // turn 1 reader Alice/answerer Bob, turn 2 reader Bob/answerer Alice,
    // turn 3 reader Alice/answerer Bob, turn 4 reader Bob/answerer Alice.
    let session = createCardReadingSession(BANK, {
      questionsPerCard: 2,
      turns: 4,
      players: [{ name: 'Alice' }, { name: 'Bob' }],
      readerMode: 'rotate',
      rng: seeded(14)
    })

    session = setMark(session, 'correct', 0, 0) // Bob correct
    session = setMark(session, 'correct', 0, 1) // Bob correct
    session = setMark(session, 'wrong', 1, 0) // Alice wrong
    session = setMark(session, 'correct', 1, 1) // Alice correct
    session = setMark(session, 'correct', 2, 0) // Bob correct
    session = setMark(session, 'correct', 2, 1) // Bob correct
    session = setMark(session, 'correct', 3, 0) // Alice correct
    session = setMark(session, 'correct', 3, 1) // Alice correct

    expect(playerTallies(session)).toEqual([
      { playerId: 'player-1', name: 'Alice', correct: 3, wrong: 1 },
      { playerId: 'player-2', name: 'Bob', correct: 4, wrong: 0 }
    ])
    expect(scoreSummary(session)).toEqual({ total: 8, correct: 7, wrong: 1, unanswered: 0 })
  })

  it('credits solo marks to the solo player', () => {
    let session = createCardReadingSession(BANK, { questionsPerCard: 2, turns: 1, rng: seeded(15) })
    session = setMark(session, 'correct', 0, 0)
    session = setMark(session, 'wrong', 0, 1)

    expect(playerTallies(session)).toEqual([
      { playerId: 'player-1', name: 'Player 1', correct: 1, wrong: 1 }
    ])
  })
})

describe('finishSession', () => {
  it('closes the session once and stamps finishedAt', () => {
    const session = createCardReadingSession(BANK, { questionsPerCard: 2, turns: 1, rng: seeded(16) })
    const finished = finishSession(session, NOW)

    expect(finished.status).toBe('finished')
    expect(finished.finishedAt).toBe('2026-12-26T10:00:00.000Z')
    expect(finished.cards).toEqual(session.cards)
    expect(finishSession(finished, new Date('2027-01-01T00:00:00Z')).finishedAt).toBe('2026-12-26T10:00:00.000Z')
  })
})
