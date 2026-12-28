import { describe, expect, it } from 'vitest'
import {
  DEFAULT_QUESTIONS_PER_CARD,
  DEFAULT_TURNS,
  MAX_SLOT_TITLE,
  answererFor,
  clampCardIndex,
  clampPickIndex,
  createCardReadingSession,
  finishSession,
  goToCard,
  isDeckComplete,
  markOfCard,
  markOfQuestion,
  marksOfCard,
  maxTurnsFor,
  nextCard,
  normaliseAnswersPerCard,
  normalisePlayers,
  pickQuestion,
  pickedQuestionOf,
  playerTallies,
  prevCard,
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
  it('opens a playable session with sensible defaults: 6 questions per card, 6 turns = 6 cards', () => {
    const session = createCardReadingSession(makeQuestions(60), { rng: seeded(1), now: NOW })

    expect(DEFAULT_QUESTIONS_PER_CARD).toBe(6)
    expect(DEFAULT_TURNS).toBe(6)
    expect(session.status).toBe('playing')
    expect(session.questionsPerCard).toBe(6)
    expect(session.turns).toBe(6)
    expect(session.cards).toHaveLength(6)
    expect(session.cards.every(card => card.questions.length === 6)).toBe(true)
    expect(session.currentIndex).toBe(0)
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

  it('paints the question slots with the default palette (slot 1 = red, slot 2 = blue, ...)', () => {
    const session = createCardReadingSession(BANK, { questionsPerCard: 4, turns: 1, rng: seeded(1) })

    expect(session.colours).toEqual(['#F44336', '#2196F3', '#4CAF50', '#FFEB3B'])
    // One colour per slot on the card — never more, never fewer.
    expect(session.colours).toHaveLength(session.questionsPerCard)
  })

  it('freezes the slot colours handed in at deal time', () => {
    const colours = ['#111111', '#222222', '#333333']
    const session = createCardReadingSession(BANK, {
      questionsPerCard: 3,
      turns: 1,
      colours,
      rng: seeded(1)
    })

    expect(session.colours).toEqual(colours)
    // Junk / missing slots fall back to the default palette.
    const mixed = createCardReadingSession(BANK, {
      questionsPerCard: 3,
      turns: 1,
      colours: ['not-a-colour', '#abcdef'],
      rng: seeded(1)
    })
    expect(mixed.colours).toEqual(['#F44336', '#ABCDEF', '#4CAF50'])
  })

  it('leaves every card with no question picked until the reader picks one', () => {
    const session = createCardReadingSession(BANK, { questionsPerCard: 3, turns: 3, rng: seeded(2) })

    expect(session.cards.every(card => card.pickedQuestionIndex === null)).toBe(true)
    expect(session.cards.every(card => pickedQuestionOf(card) === undefined)).toBe(true)
    expect(session.cards.every(card => markOfCard(card) === null)).toBe(true)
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

  it('stops at floor(bank ÷ per card): leftover questions do not make another card', () => {
    const session = createCardReadingSession(BANK, { questionsPerCard: 5, turns: 3, rng: seeded(14) })

    // 12 questions ÷ 5 per card = 2 turns max. No third card off the 2 leftovers.
    expect(session.cards.map(card => card.questions.length)).toEqual([5, 5])
    expect(session.turns).toBe(2)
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

    // -5 clamps to 1 question per card; there is no turn cap any more — 99 is
    // pulled down to floor(12 ÷ 1) = 12 by the 12-question bank itself.
    expect(session.questionsPerCard).toBe(1)
    expect(session.turns).toBe(12)
    expect(session.cards).toHaveLength(12)
    expect(session.cards.every(card => card.questions.length === 1)).toBe(true)
    expect(session.players.map(p => p.name)).toEqual(['Alice', 'Bob'])
    expect(session.readerIndex).toBe(1)
    expect(session.readerMode).toBe('stay')
  })

  it('caps turns at floor(matching questions ÷ per card) — no artificial 50-turn cap', () => {
    // 120 questions ÷ 2 per card = 60 turns: past the old 50 ceiling.
    const solo = createCardReadingSession(makeQuestions(120), { questionsPerCard: 2, turns: 60, rng: seeded(2) })
    expect(solo.turns).toBe(60)
    expect(solo.cards).toHaveLength(60)

    // 120 questions ÷ 2 per card = 60 max turns; asking for 999 tops out there.
    const asked = createCardReadingSession(makeQuestions(120), { questionsPerCard: 2, turns: 999, rng: seeded(3) })
    expect(asked.turns).toBe(60)
    // 12 questions ÷ 5 per card = 2 full cards — the pack sets the ceiling.
    const small = createCardReadingSession(BANK, { questionsPerCard: 5, turns: 40, rng: seeded(4) })
    expect(small.turns).toBe(2)
  })

  it('mix another dataset in and the turn ceiling grows with the bank', () => {
    const friends = makeQuestions(12)
    const bbt = makeQuestions(18).map((q, i) => ({ ...q, id: `bbt-${i + 1}`, tags: ['bbt'] }))
    const mixed = [...friends, ...bbt]

    expect(maxTurnsFor(friends.length, 3)).toBe(4)
    expect(maxTurnsFor(mixed.length, 3)).toBe(10)

    const friendsOnly = createCardReadingSession(friends, { questionsPerCard: 3, turns: 99, rng: seeded(5) })
    const both = createCardReadingSession(mixed, { questionsPerCard: 3, turns: 99, rng: seeded(5) })

    expect(friendsOnly.turns).toBe(4)
    expect(both.turns).toBe(10)
  })
})

describe('card (turn) navigation', () => {
  const session = createCardReadingSession(BANK, { questionsPerCard: 3, turns: 4, rng: seeded(6) })

  it('jumps straight to any card (turn) and clamps out-of-range indexes', () => {
    expect(goToCard(session, 2).currentIndex).toBe(2)
    expect(goToCard(session, 99).currentIndex).toBe(3)
    expect(goToCard(session, -4).currentIndex).toBe(0)
    expect(clampCardIndex(session, 2.9)).toBe(2)
    expect(clampCardIndex(session, Number.NaN)).toBe(0)
    expect(turnOfCard(session, 2)).toBe(3)
  })

  it('steps card to card with prev/next without ever finishing the session', () => {
    const last = goToCard(session, 3)
    expect(nextCard(last).currentIndex).toBe(3)
    expect(nextCard(last).status).toBe('playing')
    expect(prevCard(goToCard(session, 1)).currentIndex).toBe(0)
    expect(prevCard(session).currentIndex).toBe(0)
    expect(nextCard(session).currentIndex).toBe(1)
  })

  it('keeps each card\'s own pick when navigating between cards', () => {
    const picked = pickQuestion(session, 2)
    const moved = nextCard(goToCard(picked, 1))
    expect(picked.cards[0]?.pickedQuestionIndex).toBe(2)
    expect(moved.cards[1]?.pickedQuestionIndex).toBeNull()
    expect(prevCard(nextCard(picked)).cards[0]?.pickedQuestionIndex).toBe(2)
  })

  it('never mutates the session handed in', () => {
    goToCard(session, 2)
    pickQuestion(session, 1)
    revealAnswer(session, true)
    setMark(session, 'correct', 1)
    expect(session.currentIndex).toBe(0)
    expect(session.cards.every(card =>
      card.pickedQuestionIndex === null
      && card.questions.every(q => q.answerState === 'unanswered' && q.revealed === false)
    )).toBe(true)
  })
})

describe('pickQuestion — one question per card', () => {
  const session = createCardReadingSession(BANK, { questionsPerCard: 3, turns: 2, rng: seeded(10) })

  it('picks one question off the card in play and clamps the index', () => {
    const picked = pickQuestion(session, 1)

    expect(picked.cards[0]?.pickedQuestionIndex).toBe(1)
    expect(pickedQuestionOf(picked.cards[0])?.question.id).toBe(session.cards[0]?.questions[1]?.question.id)
    expect(picked.cards[1]?.pickedQuestionIndex).toBeNull()

    expect(pickQuestion(session, 99).cards[0]?.pickedQuestionIndex).toBe(2)
    expect(pickQuestion(session, -5).cards[0]?.pickedQuestionIndex).toBe(0)
    expect(clampPickIndex(session.cards[0], 9)).toBe(2)
    expect(clampPickIndex(session.cards[0], Number.NaN)).toBe(0)
  })

  it('re-picking the same question changes nothing', () => {
    const picked = pickQuestion(session, 1)
    expect(pickQuestion(picked, 1)).toEqual(picked)
  })

  it('picking a different question clears the verdict on the one put back down', () => {
    let s = pickQuestion(session, 0)
    s = setMark(s, 'correct')
    expect(markOfCard(s.cards[0])).toBe('correct')
    expect(s.score).toBe(1)

    const switched = pickQuestion(s, 2)
    expect(switched.cards[0]?.pickedQuestionIndex).toBe(2)
    expect(markOfCard(switched.cards[0])).toBeNull()
    expect(switched.cards[0]?.questions[0]?.answerState).toBe('unanswered')
    expect(switched.cards[0]?.questions[2]?.answerState).toBe('unanswered')
    expect(switched.score).toBe(0)
  })

  it('picking on one card leaves the other cards untouched', () => {
    const second = goToCard(session, 1)
    const picked = pickQuestion(second, 1)

    expect(picked.cards[1]?.pickedQuestionIndex).toBe(1)
    expect(picked.cards[0]?.pickedQuestionIndex).toBeNull()
  })

  it('ignores a pick on an empty deck', () => {
    const empty = createCardReadingSession([], { questionsPerCard: 3, turns: 1 })
    expect(pickQuestion(empty, 1)).toEqual(empty)
  })
})

describe('reveal', () => {
  const session = createCardReadingSession(BANK, { questionsPerCard: 3, turns: 2, rng: seeded(7) })

  it('does nothing until a question has been picked', () => {
    const shown = revealAnswer(session)
    expect(shown.revealed).toBe(false)
    expect(shown.cards[0]?.questions.every(q => q.revealed === false)).toBe(true)
  })

  it('reveals and hides the answer of the picked question only', () => {
    const picked = pickQuestion(session, 0)
    const shown = revealAnswer(picked)
    expect(shown.revealed).toBe(true)
    expect(shown.cards[0]?.questions[0]?.revealed).toBe(true)
    expect(shown.cards[0]?.questions[1]?.revealed).toBe(false)
    expect(shown.cards[1]?.questions[0]?.revealed).toBe(false)

    const hidden = revealAnswer(shown, false)
    expect(hidden.revealed).toBe(false)
    expect(hidden.cards[0]?.questions[0]?.revealed).toBe(false)
  })

  it('remembers reveal state per card while navigating turns', () => {
    const revealedFirst = revealAnswer(pickQuestion(session, 1))
    const movedOn = nextCard(revealedFirst)
    expect(movedOn.revealed).toBe(false)

    const back = prevCard(movedOn)
    expect(back.revealed).toBe(true)

    const secondRevealed = setRevealed(pickQuestion(movedOn, 2), true, 1)
    expect(secondRevealed.cards[0]?.questions[1]?.revealed).toBe(true)
    expect(secondRevealed.cards[1]?.questions[2]?.revealed).toBe(true)
    expect(goToCard(secondRevealed, 0).revealed).toBe(true)
    expect(goToCard(secondRevealed, 1).revealed).toBe(true)
  })
})

describe('marks — one mark per turn (card)', () => {
  const session = createCardReadingSession(BANK, { questionsPerCard: 3, turns: 2, rng: seeded(8) })
  const picked = pickQuestion(session, 0)

  it('marks nothing until a question has been picked', () => {
    const untouched = setMark(session, 'correct')
    expect(untouched).toEqual(session)
    expect(scoreSummary(untouched)).toEqual({ total: 2, correct: 0, wrong: 0, unanswered: 2 })
    expect(markOfCard(untouched.cards[0])).toBeNull()
  })

  it('marks the picked question correct, reveals it and scores the turn', () => {
    const marked = setMark(picked, 'correct')

    expect(marked.cards[0]?.questions[0]?.answerState).toBe('correct')
    expect(marked.cards[0]?.questions[0]?.revealed).toBe(true)
    expect(marked.revealed).toBe(true)
    expect(marked.score).toBe(1)
    expect(markOfQuestion(marked.cards[0]?.questions[0])).toBe('correct')
    expect(markOfCard(marked.cards[0])).toBe('correct')
  })

  it('only ever marks the picked question — the rest of the card stays unanswered', () => {
    const marked = setMark(picked, 'correct')
    expect(marked.cards[0]?.questions.slice(1).every(q => q.answerState === 'unanswered')).toBe(true)
    expect(marked.cards[1]?.questions.every(q => q.answerState === 'unanswered')).toBe(true)
  })

  it('keeps the turn mark editable in both directions and clearable', () => {
    const correct = setMark(picked, 'correct')
    const flipped = setMark(correct, 'wrong')

    expect(flipped.cards[0]?.questions[0]?.answerState).toBe('incorrect')
    expect(flipped.score).toBe(0)
    expect(flipped.revealed).toBe(true)
    expect(markOfCard(flipped.cards[0])).toBe('wrong')

    const cleared = setMark(flipped, null)
    expect(cleared.cards[0]?.questions[0]?.answerState).toBe('unanswered')
    expect(cleared.cards[0]?.questions[0]?.revealed).toBe(true)
    expect(cleared.score).toBe(0)
    expect(markOfCard(cleared.cards[0])).toBeNull()
  })

  it('marks a card other than the one in play, leaving the card in play untouched', () => {
    // Card 2 has nothing picked, so a verdict on it is ignored.
    const otherCard = setMark(pickQuestion(session, 0), 'correct', 1)

    expect(otherCard.cards[1]?.pickedQuestionIndex).toBeNull()
    expect(otherCard.cards[1]?.questions[0]?.answerState).toBe('unanswered')
    expect(otherCard.cards[0]?.questions[0]?.answerState).toBe('unanswered')
    expect(otherCard.score).toBe(0)
    expect(otherCard).toEqual(pickQuestion(session, 0))

    const pickedSecond = setMark(pickQuestion(goToCard(session, 1), 1), 'correct', 1)
    expect(pickedSecond.cards[1]?.questions[1]?.answerState).toBe('correct')
    expect(pickedSecond.cards[0]?.questions[0]?.answerState).toBe('unanswered')
    expect(pickedSecond.currentIndex).toBe(1)
    expect(pickedSecond.score).toBe(1)
  })

  it('scores the deck per turn (card), not per question on the card', () => {
    // 3 questions on each of 2 cards, but only ONE verdict per card.
    let s = setMark(picked, 'correct')
    s = setMark(pickQuestion(goToCard(s, 1), 2), 'wrong', 1)

    expect(scoreSummary(s)).toEqual({ total: 2, correct: 1, wrong: 1, unanswered: 0 })
    expect(s.score).toBe(1)
    expect(isDeckComplete(s)).toBe(true)

    s = setMark(s, null, 1)
    expect(scoreSummary(s)).toEqual({ total: 2, correct: 1, wrong: 0, unanswered: 1 })
    expect(isDeckComplete(s)).toBe(false)
  })

  it('ignores marks on an empty deck', () => {
    const empty = createCardReadingSession([], { questionsPerCard: 3, turns: 1 })
    expect(setMark(empty, 'correct')).toBe(empty)
    expect(isDeckComplete(empty)).toBe(false)
  })
})

describe('answersPerCard — single vs multiple answers per card', () => {
  it('defaults to single, cleans the value, and freezes the deck choice into the session', () => {
    const single = createCardReadingSession(BANK, { questionsPerCard: 3, turns: 2, rng: seeded(21) })
    expect(single.answersPerCard).toBe('single')
    expect(normaliseAnswersPerCard('multiple')).toBe('multiple')
    expect(normaliseAnswersPerCard('single')).toBe('single')
    expect(normaliseAnswersPerCard('nonsense')).toBe('single')
    expect(normaliseAnswersPerCard(undefined)).toBe('single')

    const multiple = createCardReadingSession(BANK, {
      questionsPerCard: 3,
      turns: 2,
      answersPerCard: 'multiple',
      rng: seeded(21)
    })
    expect(multiple.answersPerCard).toBe('multiple')
  })

  it('single: answering a second question on a card replaces the first mark', () => {
    let s = createCardReadingSession(BANK, { questionsPerCard: 3, turns: 1, rng: seeded(22) })
    s = setMark(pickQuestion(s, 0), 'correct')
    s = setMark(pickQuestion(s, 1), 'correct')

    expect(marksOfCard(s.cards[0])).toEqual([null, 'correct', null])
    expect(scoreSummary(s)).toEqual({ total: 1, correct: 1, wrong: 0, unanswered: 0 })
    expect(isDeckComplete(s)).toBe(true)
  })

  it('multiple: every question on the card can be marked and the marks stack', () => {
    let s = createCardReadingSession(BANK, {
      questionsPerCard: 3,
      turns: 1,
      answersPerCard: 'multiple',
      rng: seeded(23)
    })

    s = setMark(pickQuestion(s, 0), 'correct')
    // Moving to the next question keeps the verdict given to the previous one.
    s = pickQuestion(s, 1)
    expect(marksOfCard(s.cards[0])).toEqual(['correct', null, null])
    expect(s.score).toBe(1)

    s = setMark(s, 'wrong')
    s = setMark(pickQuestion(s, 2), 'correct')

    expect(marksOfCard(s.cards[0])).toEqual(['correct', 'wrong', 'correct'])
    expect(s.score).toBe(2)
  })

  it('multiple: re-marking rewrites only the picked question', () => {
    let s = createCardReadingSession(BANK, {
      questionsPerCard: 3,
      turns: 1,
      answersPerCard: 'multiple',
      rng: seeded(24)
    })
    s = setMark(pickQuestion(s, 0), 'correct')
    s = setMark(pickQuestion(s, 1), 'correct')
    s = setMark(pickQuestion(s, 0), 'wrong')

    expect(marksOfCard(s.cards[0])).toEqual(['wrong', 'correct', null])
    expect(s.score).toBe(1)

    s = setMark(s, null)
    expect(marksOfCard(s.cards[0])).toEqual([null, 'correct', null])
  })

  it('multiple: the deck is complete only when every question on every card is marked', () => {
    let s = createCardReadingSession(BANK, {
      questionsPerCard: 2,
      turns: 2,
      answersPerCard: 'multiple',
      rng: seeded(25)
    })

    s = setMark(pickQuestion(s, 0), 'correct')
    s = setMark(pickQuestion(s, 1), 'correct')
    // Both questions on card 1 are done, card 2 is untouched.
    expect(isDeckComplete(s)).toBe(false)

    s = goToCard(s, 1)
    s = setMark(pickQuestion(s, 0), 'correct')
    expect(isDeckComplete(s)).toBe(false)

    s = setMark(pickQuestion(s, 1), 'wrong')
    expect(isDeckComplete(s)).toBe(true)
    expect(scoreSummary(s)).toEqual({ total: 4, correct: 3, wrong: 1, unanswered: 0 })
    expect(s.score).toBe(3)
  })

  it('multiple: per-player tallies count every marked question on the card', () => {
    const players = [{ name: 'Alice' }, { name: 'Bob' }]
    let s = createCardReadingSession(BANK, {
      questionsPerCard: 2,
      turns: 2,
      players,
      answersPerCard: 'multiple',
      rng: seeded(26)
    })

    // Card 1: Alice reads, Bob answers — both questions go to Bob.
    s = setMark(pickQuestion(s, 0), 'correct')
    s = setMark(pickQuestion(s, 1), 'wrong')
    expect(playerTallies(s)).toEqual([
      { playerId: 'player-1', name: 'Alice', correct: 0, wrong: 0 },
      { playerId: 'player-2', name: 'Bob', correct: 1, wrong: 1 }
    ])

    // Card 2: Bob reads, Alice answers.
    s = goToCard(s, 1)
    s = setMark(pickQuestion(s, 0), 'correct')
    expect(playerTallies(s)).toEqual([
      { playerId: 'player-1', name: 'Alice', correct: 1, wrong: 0 },
      { playerId: 'player-2', name: 'Bob', correct: 1, wrong: 1 }
    ])
  })

  it('multiple: the answer of one question is revealed and hidden on its own', () => {
    let s = createCardReadingSession(BANK, {
      questionsPerCard: 2,
      turns: 1,
      answersPerCard: 'multiple',
      rng: seeded(27)
    })

    s = revealAnswer(pickQuestion(s, 0))
    expect(s.cards[0]?.questions[0]?.revealed).toBe(true)
    expect(s.cards[0]?.questions[1]?.revealed).toBe(false)

    s = pickQuestion(s, 1)
    expect(s.revealed).toBe(false)
    expect(s.cards[0]?.questions[0]?.revealed).toBe(true)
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
  it('attributes one verdict per turn (card) to the answering player', () => {
    // Two players, rotating, 4 turns (cards) of 3 questions each:
    // turn 1 reader Alice/answerer Bob, turn 2 reader Bob/answerer Alice,
    // turn 3 reader Alice/answerer Bob, turn 4 reader Bob/answerer Alice.
    let session = createCardReadingSession(BANK, {
      questionsPerCard: 3,
      turns: 4,
      players: [{ name: 'Alice' }, { name: 'Bob' }],
      readerMode: 'rotate',
      rng: seeded(14)
    })

    session = setMark(pickQuestion(session, 0), 'correct') // turn 1: Bob correct
    session = setMark(pickQuestion(goToCard(session, 1), 2), 'wrong', 1) // turn 2: Alice wrong
    session = setMark(pickQuestion(goToCard(session, 2), 1), 'correct', 2) // turn 3: Bob correct
    session = setMark(pickQuestion(goToCard(session, 3), 0), 'correct', 3) // turn 4: Alice correct

    expect(playerTallies(session)).toEqual([
      { playerId: 'player-1', name: 'Alice', correct: 1, wrong: 1 },
      { playerId: 'player-2', name: 'Bob', correct: 2, wrong: 0 }
    ])
    expect(scoreSummary(session)).toEqual({ total: 4, correct: 3, wrong: 1, unanswered: 0 })
  })

  it('credits solo marks to the solo player, one per card', () => {
    let session = createCardReadingSession(BANK, { questionsPerCard: 3, turns: 2, rng: seeded(15) })
    session = setMark(pickQuestion(session, 0), 'correct')
    session = setMark(pickQuestion(goToCard(session, 1), 1), 'wrong', 1)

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

/** A mixed two-series bank: Friends S1/S2 + BBT S1/S2, open + multiple-choice. */
function mixedBank(): Question[] {
  const make = (
    id: string,
    tags: string[],
    difficulty: Question['difficulty'],
    type: Question['type']
  ): Question => ({
    id,
    question: `Question ${id}?`,
    answer: `Answer ${id}`,
    difficulty,
    type,
    options: type === 'multiple-choice' ? ['A', 'B', 'C', `Answer ${id}`] : null,
    tags,
    color: '#4CAF50'
  })

  return [
    ...Array.from({ length: 6 }, (_, i) => make(`f-s1-${i + 1}`, ['friends', 'season 1'], 'easy', 'open')),
    ...Array.from({ length: 4 }, (_, i) => make(`f-s2-${i + 1}`, ['friends', 'season 2'], 'hard', 'multiple-choice')),
    ...Array.from({ length: 6 }, (_, i) => make(`b-s1-${i + 1}`, ['bbt', 'season 1'], 'easy', 'open')),
    ...Array.from({ length: 4 }, (_, i) => make(`b-s2-${i + 1}`, ['bbt', 'season 2'], 'hard', 'multiple-choice'))
  ]
}

describe('createCardReadingSession — slot tag assignment', () => {
  const BANK_MIXED = mixedBank()

  it('deals every slot from its own tag filter (AND logic)', () => {
    const session = createCardReadingSession(BANK_MIXED, {
      questionsPerCard: 3,
      turns: 2,
      slotTags: [['friends', 'season 1'], ['bbt', 'season 1'], ['friends', 'season 2']],
      rng: seeded(21)
    })

    expect(session.cards).toHaveLength(2)
    for (const card of session.cards) {
      expect(card.questions).toHaveLength(3)
      expect(card.questions[0]?.question.tags).toEqual(['friends', 'season 1'])
      expect(card.questions[1]?.question.tags).toEqual(['bbt', 'season 1'])
      expect(card.questions[2]?.question.tags).toEqual(['friends', 'season 2'])
    }
  })

  it('mixes datasets on one card: slot 1 friends, slot 2 bbt, slot 3 either series hard MC', () => {
    const session = createCardReadingSession(BANK_MIXED, {
      questionsPerCard: 3,
      turns: 3,
      slotTags: [
        ['friends'],
        ['bbt'],
        ['friends', 'bbt', 'hard', 'multiple-choice']
      ],
      rng: seeded(22)
    })

    for (const card of session.cards) {
      const [first, second, third] = card.questions.map(q => q.question)
      expect(first?.tags).toContain('friends')
      expect(second?.tags).toContain('bbt')
      expect(['friends', 'bbt']).toContain(third?.tags[0])
      expect(third?.difficulty).toBe('hard')
      expect(third?.type).toBe('multiple-choice')
    }
  })

  it('never repeats a question across cards, even when two slots share tags', () => {
    const session = createCardReadingSession(BANK_MIXED, {
      questionsPerCard: 3,
      turns: 2,
      slotTags: [['friends', 'season 1'], ['friends', 'season 1'], []],
      rng: seeded(23)
    })

    const ids = session.cards.flatMap(card => card.questions.map(q => q.question.id))
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('deals no question that fails a slot filter: an exhausted slot ends the card', () => {
    const session = createCardReadingSession(BANK_MIXED, {
      questionsPerCard: 2,
      turns: 5,
      // Only 4 friends S2 questions, one per card in slot 1 → 4 cards, not 5.
      slotTags: [['friends', 'season 2'], ['bbt']],
      rng: seeded(24)
    })

    expect(session.cards).toHaveLength(4)
    for (const card of session.cards) {
      expect(card.questions).toHaveLength(2)
      expect(card.questions[0]?.question.tags).toEqual(['friends', 'season 2'])
      expect(card.questions[1]?.question.tags[0]).toBe('bbt')
    }
  })

  it('an empty slot filter deals from the whole bank (no filter)', () => {
    const session = createCardReadingSession(BANK_MIXED, {
      questionsPerCard: 2,
      turns: 3,
      slotTags: [[], []],
      rng: seeded(25)
    })

    expect(session.cards).toHaveLength(3)
    expect(session.cards.every(card => card.questions.length === 2)).toBe(true)
  })

  it('freezes the slot tag filters and normalises them onto the session', () => {
    const session = createCardReadingSession(BANK_MIXED, {
      questionsPerCard: 2,
      turns: 1,
      slotTags: [['Friends', 'HARD'], ['bbt', 'bbt']],
      rng: seeded(26)
    })

    expect(session.slotTags).toEqual([['friends', 'hard'], ['bbt']])
    expect(session.cards[0]?.questions[0]?.question.difficulty).toBe('hard')
  })

  it('applies the deck difficulty on top of the slot tags', () => {
    const session = createCardReadingSession(BANK_MIXED, {
      questionsPerCard: 2,
      turns: 2,
      difficulty: 'hard',
      slotTags: [['friends'], ['bbt']],
      rng: seeded(27)
    })

    expect(session.cards).toHaveLength(2)
    for (const card of session.cards) {
      expect(card.questions.every(q => q.question.difficulty === 'hard')).toBe(true)
      expect(card.questions[0]?.question.tags).toContain('friends')
      expect(card.questions[1]?.question.tags).toContain('bbt')
    }
  })
})

describe('slot titles — a label per slot that never filters', () => {
  const BANK_MIXED = mixedBank()

  it('freezes the slot titles onto the session, cleaned and trimmed to the card', () => {
    const session = createCardReadingSession(BANK_MIXED, {
      questionsPerCard: 2,
      turns: 1,
      slotTitles: ['  Season   1-2 ', 'x'.repeat(MAX_SLOT_TITLE + 20), 'Not on this card'],
      rng: seeded(31)
    })

    expect(session.slotTitles).toEqual(['Season 1-2', 'x'.repeat(MAX_SLOT_TITLE)])
  })

  it('deals the exact same deck with or without titles', () => {
    const plain = createCardReadingSession(BANK_MIXED, { questionsPerCard: 2, turns: 2, rng: seeded(32) })
    const titled = createCardReadingSession(BANK_MIXED, {
      questionsPerCard: 2,
      turns: 2,
      slotTitles: ['Season 1-2', 'Hard Questions'],
      rng: seeded(32)
    })

    const ids = (session: typeof plain) => session.cards.map(card => card.questions.map(entry => entry.question.id))
    expect(ids(titled)).toEqual(ids(plain))
    expect(titled.slotTitles).toEqual(['Season 1-2', 'Hard Questions'])
  })
})
