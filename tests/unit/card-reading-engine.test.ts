import { describe, expect, it } from 'vitest'
import {
  answererFor,
  clampCardIndex,
  createCardReadingSession,
  finishSession,
  goToCard,
  isDeckComplete,
  nextCard,
  normalisePlayers,
  playerTallies,
  prevCard,
  readerFor,
  readerIndexAt,
  revealAnswer,
  roundOfCard,
  scoreSummary,
  setMark,
  setRevealed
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
  it('opens a playable session with sensible defaults', () => {
    const session = createCardReadingSession(BANK, { rng: seeded(1), now: NOW })

    expect(session.status).toBe('playing')
    expect(session.cards).toHaveLength(10)
    expect(session.questionsPerCard).toBe(10)
    expect(session.rounds).toBe(1)
    expect(session.currentIndex).toBe(0)
    expect(session.revealed).toBe(false)
    expect(session.score).toBe(0)
    expect(session.marks).toHaveLength(10)
    expect(session.marks.every(m => m === null)).toBe(true)
    expect(session.cards.every(c => c.revealed === false && c.answerState === 'unanswered')).toBe(true)
    expect(session.players).toEqual([{ id: 'player-1', name: 'Player 1' }])
    expect(session.readerMode).toBe('rotate')
    expect(session.startedAt).toBe('2026-12-26T10:00:00.000Z')
    expect(session.finishedAt).toBeNull()
  })

  it('filters by difficulty before dealing', () => {
    const session = createCardReadingSession(BANK, { difficulty: 'easy', count: 4, rng: seeded(2) })
    expect(session.cards).toHaveLength(4)
    expect(session.cards.every(card => card.question.difficulty === 'easy')).toBe(true)
  })

  it('deals count × rounds distinct cards and tracks the rounds', () => {
    const session = createCardReadingSession(BANK, { count: 3, rounds: 2, rng: seeded(3) })

    expect(session.cards).toHaveLength(6)
    expect(session.rounds).toBe(2)
    expect(session.questionsPerCard).toBe(3)
    expect(new Set(session.cards.map(c => c.id)).size).toBe(6)
    expect(session.marks).toHaveLength(6)
    expect(roundOfCard(session, 0)).toBe(1)
    expect(roundOfCard(session, 2)).toBe(1)
    expect(roundOfCard(session, 3)).toBe(2)
    expect(roundOfCard(session, 5)).toBe(2)
  })

  it('deals a short deck when the filtered bank cannot cover count × rounds', () => {
    const session = createCardReadingSession(makeQuestions(4), { count: 10, rounds: 3, rng: seeded(4) })

    expect(session.cards).toHaveLength(4)
    expect(session.rounds).toBe(1)
    expect(session.status).toBe('playing')
  })

  it('finishes straight away on an empty bank', () => {
    const session = createCardReadingSession([], { count: 10 })
    expect(session.status).toBe('finished')
    expect(session.cards).toEqual([])
    expect(session.rounds).toBe(0)
  })

  it('clamps nonsense counts and seats the requested players', () => {
    const session = createCardReadingSession(BANK, {
      count: -5,
      rounds: 99,
      players: [{ name: 'Alice' }, { name: 'Bob' }],
      readerIndex: 9,
      readerMode: 'stay',
      rng: seeded(5)
    })

    expect(session.questionsPerCard).toBe(1)
    expect(session.rounds).toBe(10)
    expect(session.cards).toHaveLength(10)
    expect(session.players.map(p => p.name)).toEqual(['Alice', 'Bob'])
    expect(session.readerIndex).toBe(1)
    expect(session.readerMode).toBe('stay')
  })
})

describe('free navigation', () => {
  const session = createCardReadingSession(BANK, { count: 4, rng: seeded(6) })

  it('jumps straight to any card and clamps out-of-range indexes', () => {
    expect(goToCard(session, 2).currentIndex).toBe(2)
    expect(goToCard(session, 99).currentIndex).toBe(3)
    expect(goToCard(session, -4).currentIndex).toBe(0)
    expect(clampCardIndex(session, 2.9)).toBe(2)
    expect(clampCardIndex(session, Number.NaN)).toBe(0)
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
    setMark(session, 'correct', 1)
    revealAnswer(session, true)
    expect(session.currentIndex).toBe(0)
    expect(session.marks.every(m => m === null)).toBe(true)
    expect(session.cards.every(c => c.revealed === false)).toBe(true)
  })
})

describe('reveal', () => {
  const session = createCardReadingSession(BANK, { count: 4, rng: seeded(7) })

  it('reveals and hides the current answer', () => {
    const shown = revealAnswer(session)
    expect(shown.revealed).toBe(true)
    expect(shown.cards[0]?.revealed).toBe(true)
    expect(shown.cards[1]?.revealed).toBe(false)

    const hidden = revealAnswer(shown, false)
    expect(hidden.revealed).toBe(false)
    expect(hidden.cards[0]?.revealed).toBe(false)
  })

  it('remembers per-card reveal state while navigating', () => {
    const revealedFirst = revealAnswer(session)
    const movedOn = nextCard(revealedFirst)
    expect(movedOn.revealed).toBe(false)

    const back = prevCard(movedOn)
    expect(back.revealed).toBe(true)

    const secondRevealed = setRevealed(back, true, 2)
    expect(secondRevealed.cards[0]?.revealed).toBe(true)
    expect(secondRevealed.cards[2]?.revealed).toBe(true)
    expect(goToCard(secondRevealed, 2).revealed).toBe(true)
  })
})

describe('marks', () => {
  const session = createCardReadingSession(BANK, { count: 4, rng: seeded(8) })

  it('marks the current card correct, reveals it and scores it', () => {
    const marked = setMark(session, 'correct')

    expect(marked.marks[0]).toBe('correct')
    expect(marked.cards[0]?.answerState).toBe('correct')
    expect(marked.cards[0]?.revealed).toBe(true)
    expect(marked.revealed).toBe(true)
    expect(marked.score).toBe(1)
  })

  it('keeps marks editable in both directions and clearable', () => {
    const correct = setMark(session, 'correct')
    const flipped = setMark(correct, 'wrong')

    expect(flipped.marks[0]).toBe('wrong')
    expect(flipped.cards[0]?.answerState).toBe('incorrect')
    expect(flipped.score).toBe(0)
    expect(flipped.revealed).toBe(true)

    const cleared = setMark(flipped, null)
    expect(cleared.marks[0]).toBeNull()
    expect(cleared.cards[0]?.answerState).toBe('unanswered')
    expect(cleared.revealed).toBe(true)
    expect(cleared.score).toBe(0)
  })

  it('marks a card other than the one in play', () => {
    const marked = setMark(session, 'correct', 2)
    expect(marked.marks[2]).toBe('correct')
    expect(marked.marks[0]).toBeNull()
    expect(marked.cards[2]?.revealed).toBe(true)
    expect(marked.currentIndex).toBe(0)
    expect(marked.score).toBe(1)
  })

  it('scores the whole deck and reports what is left', () => {
    let s = setMark(session, 'correct', 0)
    s = setMark(s, 'correct', 1)
    s = setMark(s, 'wrong', 2)

    expect(scoreSummary(s)).toEqual({ total: 4, correct: 2, wrong: 1, unanswered: 1 })
    expect(s.score).toBe(2)
    expect(isDeckComplete(s)).toBe(false)

    const done = setMark(s, 'wrong', 3)
    expect(isDeckComplete(done)).toBe(true)
    expect(scoreSummary(done)).toEqual({ total: 4, correct: 2, wrong: 2, unanswered: 0 })
  })

  it('ignores marks on an empty deck', () => {
    const empty = createCardReadingSession([], { count: 3 })
    expect(setMark(empty, 'correct')).toBe(empty)
    expect(isDeckComplete(empty)).toBe(false)
  })
})

describe('reader rotation', () => {
  const players = [{ name: 'Alice' }, { name: 'Bob' }, { name: 'Cara' }]

  it('rotates the reader one seat per card', () => {
    const session = createCardReadingSession(BANK, { count: 5, players, readerMode: 'rotate', rng: seeded(9) })

    expect(readerIndexAt(session, 0)).toBe(0)
    expect(readerIndexAt(session, 1)).toBe(1)
    expect(readerIndexAt(session, 2)).toBe(2)
    expect(readerIndexAt(session, 3)).toBe(0)
    expect(readerFor(session, 4)?.name).toBe('Bob')
  })

  it('keeps the same reader when readerMode is stay', () => {
    const session = createCardReadingSession(BANK, {
      count: 5, players, readerIndex: 1, readerMode: 'stay', rng: seeded(10)
    })

    expect(readerIndexAt(session, 0)).toBe(1)
    expect(readerIndexAt(session, 4)).toBe(1)
    expect(readerFor(session)?.name).toBe('Bob')
  })

  it('rotates the answerer to the seat after the reader', () => {
    const rotation = createCardReadingSession(BANK, { count: 4, players, readerMode: 'rotate', rng: seeded(11) })
    expect(answererFor(rotation, 0)?.name).toBe('Bob')
    expect(answererFor(rotation, 1)?.name).toBe('Cara')
    expect(answererFor(rotation, 2)?.name).toBe('Alice')
  })

  it('gives the other seats turns answering when the reader stays', () => {
    const staying = createCardReadingSession(BANK, { count: 4, players, readerMode: 'stay', rng: seeded(12) })
    expect(answererFor(staying, 0)?.name).toBe('Bob')
    expect(answererFor(staying, 1)?.name).toBe('Cara')
    expect(answererFor(staying, 2)?.name).toBe('Bob')
  })

  it('solo mode: the one player reads and answers', () => {
    const solo = createCardReadingSession(BANK, { count: 3, rng: seeded(13) })
    expect(readerFor(solo, 0)?.name).toBe('Player 1')
    expect(answererFor(solo, 0)?.name).toBe('Player 1')
  })
})

describe('playerTallies', () => {
  it('attributes every verdict to the answering player', () => {
    // Two players, rotating: card 0 reader Alice/answerer Bob, card 1 reader
    // Bob/answerer Alice, card 2 reader Alice/answerer Bob, card 3 reader Bob/answerer Alice.
    let session = createCardReadingSession(BANK, {
      count: 4,
      players: [{ name: 'Alice' }, { name: 'Bob' }],
      readerMode: 'rotate',
      rng: seeded(14)
    })

    session = setMark(session, 'correct', 0) // Bob correct
    session = setMark(session, 'wrong', 1) // Alice wrong
    session = setMark(session, 'correct', 2) // Bob correct
    session = setMark(session, 'correct', 3) // Alice correct

    expect(playerTallies(session)).toEqual([
      { playerId: 'player-1', name: 'Alice', correct: 1, wrong: 1 },
      { playerId: 'player-2', name: 'Bob', correct: 2, wrong: 0 }
    ])
    expect(scoreSummary(session)).toEqual({ total: 4, correct: 3, wrong: 1, unanswered: 0 })
  })

  it('credits solo marks to the solo player', () => {
    let session = createCardReadingSession(BANK, { count: 2, rng: seeded(15) })
    session = setMark(session, 'correct', 0)
    session = setMark(session, 'wrong', 1)

    expect(playerTallies(session)).toEqual([
      { playerId: 'player-1', name: 'Player 1', correct: 1, wrong: 1 }
    ])
  })
})

describe('finishSession', () => {
  it('closes the session once and stamps finishedAt', () => {
    const session = createCardReadingSession(BANK, { count: 2, rng: seeded(16) })
    const finished = finishSession(session, NOW)

    expect(finished.status).toBe('finished')
    expect(finished.finishedAt).toBe('2026-12-26T10:00:00.000Z')
    expect(finished.marks).toEqual(session.marks)
    expect(finishSession(finished, new Date('2027-01-01T00:00:00Z')).finishedAt).toBe('2026-12-26T10:00:00.000Z')
  })
})
