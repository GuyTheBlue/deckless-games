import { describe, expect, it } from 'vitest'
import {
  answererOf,
  answeredQuestions,
  createFreePlaySession,
  freePlayCard,
  currentQuestion,
  endTurn,
  freePlayFinish,
  freePlayMark,
  freePlayGoToCard,
  goToQuestion,
  freePlayComplete,
  isLastCard,
  markQuestion,
  nextAnswererIndex,
  nextAnswererOf,
  freePlayNextCard,
  nextQuestion,
  normalisePlayerOrder,
  playerStats,
  freePlayPrevCard,
  prevQuestion,
  readerOf,
  freePlayReveal,
  sessionSummary,
  setAnswerer,
  setPlayerOrder,
  setReader,
  totalQuestions,
  turnOrder
} from '../../layers/trivia/app/utils/free-play'
import type { FreePlaySession } from '../../layers/trivia/app/utils/free-play'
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
  return Array.from({ length: count }, (_, i) => ({
    id: `q${i + 1}`,
    question: `Question ${i + 1}?`,
    answer: `Answer ${i + 1}`,
    difficulty: (i % 3 === 0 ? 'easy' : i % 3 === 1 ? 'medium' : 'hard') as Question['difficulty'],
    type: 'open' as const,
    options: null,
    tags: ['friends'],
    color: '#4CAF50'
  }))
}

const BANK = makeQuestions(24)
const NOW = new Date('2026-12-27T18:00:00Z')

/** A fresh Free Play table: Alice, Bob, Cara — 4 questions per card, 2 cards. */
function deal(overrides: Parameters<typeof createFreePlaySession>[1] = {}): FreePlaySession {
  return createFreePlaySession(BANK, {
    questionsPerCard: 4,
    turns: 2,
    players: [{ name: 'Alice', colour: '#F44336' }, { name: 'Bob', colour: '#2196F3' }, { name: 'Cara', colour: '#4CAF50' }],
    rng: seeded(7),
    now: NOW,
    ...overrides
  })
}

describe('createFreePlaySession', () => {
  it('deals the same deck shape as One for One — X questions per card, N cards', () => {
    const session = deal()

    expect(session.status).toBe('playing')
    expect(session.questionsPerCard).toBe(4)
    expect(session.turns).toBe(2)
    expect(session.cards).toHaveLength(2)
    expect(session.cards.every(card => card.questions.length === 4)).toBe(true)
    expect(session.currentIndex).toBe(0)
    expect(session.questionIndex).toBe(0)
    // Every question starts face-down and unanswered, with nobody's name on it.
    expect(session.cards.every(card => card.questions.every(entry =>
      entry.revealed === false && entry.answerState === 'unanswered' && entry.answeredBy === null))).toBe(true)
    expect(session.startedAt).toBe('2026-12-27T18:00:00.000Z')
    expect(session.finishedAt).toBeNull()
    // No question is dealt twice.
    const ids = session.cards.flatMap(card => card.questions.map(entry => entry.question.id))
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('keeps each player\'s own colour (the user\'s choice) and falls back to the palette', () => {
    const session = deal()

    expect(session.players.map(player => player.colour)).toEqual(['#F44336', '#2196F3', '#4CAF50'])
    // No colour given for a seat → the palette colour for that seat.
    const palette = deal({ players: [{ name: 'Solo' }] })
    expect(palette.players[0]?.colour).toBe('#F44336')
  })

  it('puts the first player reading and the next seat answering (solo answers themselves)', () => {
    const group = deal()
    expect(group.readerIndex).toBe(0)
    expect(group.answererIndex).toBe(1)
    expect(readerOf(group)?.name).toBe('Alice')
    expect(answererOf(group)?.name).toBe('Bob')

    const solo = deal({ players: [{ name: 'Solo' }] })
    expect(solo.readerIndex).toBe(0)
    expect(solo.answererIndex).toBe(0)
  })

  it('defaults the player order to seat order and freezes slot colours + titles', () => {
    const session = deal({ colours: ['#111111', '#222222', '#333333', '#444444'], slotTitles: ['S1', '', '', ''] })

    expect(session.playerOrder).toBe('default')
    expect(session.colours).toEqual(['#111111', '#222222', '#333333', '#444444'])
    expect(session.slotTitles).toEqual(['S1', '', '', ''])
  })
})

describe('reader + answerer (manual selection)', () => {
  it('lets any player read and any player answer', () => {
    let session = deal()

    session = setReader(session, 2)
    session = setAnswerer(session, 0)
    expect(readerOf(session)?.name).toBe('Cara')
    expect(answererOf(session)?.name).toBe('Alice')

    // Out-of-range indexes clamp onto the table.
    session = setReader(session, 99)
    session = setAnswerer(session, -5)
    expect(session.readerIndex).toBe(2)
    expect(session.answererIndex).toBe(0)
  })

  it('is a no-op when the seat already holds the role', () => {
    const session = deal()
    expect(setReader(session, 0)).toBe(session)
    expect(setAnswerer(session, 1)).toBe(session)
  })
})

describe('the card in the middle + question navigation', () => {
  it('reads each question on the card independently — the reader decides how many', () => {
    let session = deal()
    expect(currentQuestion(session)?.question.id).toBe(freePlayCard(session)?.questions[0]?.question.id)

    session = nextQuestion(session)
    expect(session.questionIndex).toBe(1)
    session = nextQuestion(session)
    expect(session.questionIndex).toBe(2)
    session = prevQuestion(session)
    expect(session.questionIndex).toBe(1)
    session = goToQuestion(session, 3)
    expect(session.questionIndex).toBe(3)

    // Clamped at both ends of the card — no wrap, the reader stops when they stop.
    expect(nextQuestion(session).questionIndex).toBe(3)
    expect(prevQuestion(goToQuestion(session, 0)).questionIndex).toBe(0)
    expect(goToQuestion(session, 99).questionIndex).toBe(3)
  })

  it('steps between cards and opens each one on its first question', () => {
    let session = deal()
    session = goToQuestion(session, 2)

    session = freePlayNextCard(session)
    expect(session.currentIndex).toBe(1)
    expect(session.questionIndex).toBe(0)
    expect(isLastCard(session)).toBe(true)
    // Clamped on the last card.
    expect(freePlayNextCard(session).currentIndex).toBe(1)

    session = goToQuestion(session, 3)
    session = freePlayPrevCard(session)
    expect(session.currentIndex).toBe(0)
    expect(session.questionIndex).toBe(0)
    expect(freePlayPrevCard(session).currentIndex).toBe(0)

    expect(freePlayGoToCard(session, 99).currentIndex).toBe(1)
    expect(freePlayGoToCard(session, -3).currentIndex).toBe(0)
  })
})

describe('reveal + per-question marks', () => {
  it('reveals and hides the current question only', () => {
    let session = deal()
    session = freePlayReveal(session, true)
    expect(currentQuestion(session)?.revealed).toBe(true)
    expect(freePlayCard(session)?.questions[1]?.revealed).toBe(false)

    session = goToQuestion(session, 1)
    expect(currentQuestion(session)?.revealed).toBe(false)

    session = goToQuestion(session, 0)
    session = freePlayReveal(session, false)
    expect(currentQuestion(session)?.revealed).toBe(false)
  })

  it('stamps the current answerer on the question and marks it correct/wrong', () => {
    let session = deal()
    session = answererOf(session)!.name === 'Bob' ? session : setAnswerer(session, 1)
    session = markQuestion(session, 'correct')

    const first = freePlayCard(session)?.questions[0]
    expect(first?.answerState).toBe('correct')
    expect(first?.answeredBy).toBe('player-2')
    expect(first?.revealed).toBe(true)
    expect(freePlayMark(first)).toBe('correct')

    // The next question on the same card is untouched — marks are per question.
    const second = freePlayCard(session)?.questions[1]
    expect(second?.answerState).toBe('unanswered')
    expect(second?.answeredBy).toBeNull()
  })

  it('lets the same card carry several verdicts from different players', () => {
    let session = deal()
    // Bob answers Q1 → wrong.
    session = setAnswerer(session, 1)
    session = markQuestion(session, 'wrong')
    // Cara takes the turn (icon tap) and answers Q2 → correct.
    session = setAnswerer(session, 2)
    session = goToQuestion(session, 1)
    session = markQuestion(session, 'correct')

    const questions = freePlayCard(session)!.questions
    expect(questions[0]?.answerState).toBe('incorrect')
    expect(questions[0]?.answeredBy).toBe('player-2')
    expect(questions[1]?.answerState).toBe('correct')
    expect(questions[1]?.answeredBy).toBe('player-3')
    expect(freePlayMark(questions[1])).toBe('correct')
  })

  it('clears a mark back to unanswered (nobody credited) and never hides a revealed answer', () => {
    let session = deal()
    session = markQuestion(session, 'correct')
    session = markQuestion(session, null)

    const first = freePlayCard(session)?.questions[0]
    expect(first?.answerState).toBe('unanswered')
    expect(first?.answeredBy).toBeNull()
    expect(first?.revealed).toBe(true)
    expect(freePlayMark(first)).toBeNull()
  })

  it('re-marking re-attributes the question to whoever is answering now', () => {
    let session = deal()
    session = setAnswerer(session, 1)
    session = markQuestion(session, 'wrong')
    // "Actually Cara got it" — switch the answerer and re-mark.
    session = setAnswerer(session, 2)
    session = markQuestion(session, 'correct')

    const first = freePlayCard(session)?.questions[0]
    expect(first?.answeredBy).toBe('player-3')
    expect(playerStats(session).find(stat => stat.playerId === 'player-2')).toMatchObject({ asked: 0, correct: 0, wrong: 0 })
    expect(playerStats(session).find(stat => stat.playerId === 'player-3')).toMatchObject({ asked: 1, correct: 1, wrong: 0 })
  })
})

describe('endTurn — the answerer walks on in the player order', () => {
  it('walks seat order by default (Bob → Cara → Alice → Bob)', () => {
    let session = deal()
    expect(nextAnswererOf(session)?.name).toBe('Cara')
    session = endTurn(session)
    expect(answererOf(session)?.name).toBe('Cara')
    session = endTurn(session)
    expect(answererOf(session)?.name).toBe('Alice')
    session = endTurn(session)
    expect(answererOf(session)?.name).toBe('Bob')
  })

  it('walks names A→Z on ascending and Z→A on descending', () => {
    const base = deal()
    const ascending = setPlayerOrder(base, 'ascending')
    expect(turnOrder('ascending', ascending.players)).toEqual([0, 1, 2])
    expect(nextAnswererOf(ascending)?.name).toBe('Cara')

    const descending = setPlayerOrder(base, 'descending')
    expect(turnOrder('descending', descending.players)).toEqual([2, 1, 0])
    // Seated on Bob (seat 1), descending walks to Alice.
    expect(nextAnswererOf(descending)?.name).toBe('Alice')
    expect(nextAnswererOf(endTurn(descending))?.name).toBe('Cara')
  })

  it('sorts alphabetically regardless of seat order', () => {
    const session = deal({
      players: [{ name: 'Zoe' }, { name: 'adam' }, { name: 'Mia' }]
    })
    expect(turnOrder('ascending', session.players)).toEqual([1, 2, 0])
    expect(turnOrder('descending', session.players)).toEqual([0, 2, 1])
    expect(turnOrder('default', session.players)).toEqual([0, 1, 2])
  })

  it('resets the card to its first question and leaves the reader alone', () => {
    let session = setReader(deal(), 2)
    session = goToQuestion(session, 3)
    session = endTurn(session)

    expect(session.questionIndex).toBe(0)
    expect(session.readerIndex).toBe(2)
    expect(session.currentIndex).toBe(0)
  })

  it('is never forced by a wrong answer — only endTurn moves the turn on', () => {
    let session = deal()
    session = markQuestion(session, 'wrong')
    expect(session.answererIndex).toBe(1)
    expect(session.questionIndex).toBe(0)
    expect(session.currentIndex).toBe(0)
  })

  it('keeps the same seat solo and ignores junk player orders', () => {
    const solo = deal({ players: [{ name: 'Solo' }] })
    expect(nextAnswererIndex(solo)).toBe(0)
    expect(endTurn(solo).answererIndex).toBe(0)

    expect(normalisePlayerOrder('ascending')).toBe('ascending')
    expect(normalisePlayerOrder('sideways')).toBe('default')
    expect(normalisePlayerOrder(null)).toBe('default')
  })
})

describe('stats per player', () => {
  it('counts questions asked, correct and wrong per player across the deck', () => {
    let session = deal()
    // Card 1: Bob wrong on Q1, Cara correct on Q2.
    session = setAnswerer(session, 1)
    session = markQuestion(session, 'wrong')
    session = setAnswerer(session, 2)
    session = nextQuestion(session)
    session = markQuestion(session, 'correct')
    // Card 2: Alice correct on Q1, Alice wrong on Q2.
    session = freePlayNextCard(session)
    session = setAnswerer(session, 0)
    session = markQuestion(session, 'correct')
    session = nextQuestion(session)
    session = markQuestion(session, 'wrong')

    const stats = playerStats(session)
    expect(stats.map(stat => [stat.name, stat.asked, stat.correct, stat.wrong, stat.total])).toEqual([
      ['Alice', 2, 1, 1, 2],
      ['Bob', 1, 0, 1, 1],
      ['Cara', 1, 1, 0, 1]
    ])
    // The player's own colour travels with their stats.
    expect(stats[0]?.colour).toBe('#F44336')
  })

  it('keeps a question credited to the player who answered it after the turn switches', () => {
    let session = deal()
    session = setAnswerer(session, 1)
    session = markQuestion(session, 'correct')
    // Tap Cara's icon — Bob's question stays Bob's.
    session = setAnswerer(session, 2)
    expect(playerStats(session).find(stat => stat.playerId === 'player-2')?.correct).toBe(1)
    expect(playerStats(session).find(stat => stat.playerId === 'player-3')?.asked).toBe(0)
  })

  it('sums the deck into a summary: questions, asked, correct, wrong, unanswered', () => {
    let session = deal()
    expect(totalQuestions(session)).toBe(8)
    expect(sessionSummary(session)).toEqual({ questions: 8, asked: 0, correct: 0, wrong: 0, unanswered: 8 })

    session = markQuestion(session, 'correct')
    session = goToQuestion(session, 1)
    session = markQuestion(session, 'wrong')
    expect(answeredQuestions(session)).toBe(2)
    expect(freePlayComplete(session)).toBe(false)
    expect(sessionSummary(session)).toEqual({ questions: 8, asked: 2, correct: 1, wrong: 1, unanswered: 6 })
  })

  it('says the deck is complete only when every question on every card is marked', () => {
    let session = deal()
    for (let cardIndex = 0; cardIndex < session.cards.length; cardIndex++) {
      for (let questionIndex = 0; questionIndex < 4; questionIndex++) {
        session = markQuestion(session, 'correct')
        if (questionIndex < 3) session = nextQuestion(session)
      }
      if (cardIndex < session.cards.length - 1) session = freePlayNextCard(session)
    }

    expect(freePlayComplete(session)).toBe(true)
    expect(sessionSummary(session)).toMatchObject({ asked: 8, correct: 8, wrong: 0, unanswered: 0 })
  })
})

describe('freePlayFinish', () => {
  it('closes the deck out once and stamps finishedAt', () => {
    const done = freePlayFinish(deal(), new Date('2026-12-27T19:00:00Z'))
    expect(done.status).toBe('finished')
    expect(done.finishedAt).toBe('2026-12-27T19:00:00.000Z')
    // Already finished → same object, timestamp kept.
    expect(freePlayFinish(done)).toBe(done)
  })

  it('closes an empty bank as finished straight away', () => {
    const empty = createFreePlaySession([], { rng: seeded(1), now: NOW })
    expect(empty.cards).toHaveLength(0)
    expect(empty.status).toBe('finished')
  })
})
