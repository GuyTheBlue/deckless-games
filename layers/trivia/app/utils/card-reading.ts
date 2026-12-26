/**
 * Card-reading engine — pure, dependency-free rules for the read-aloud mode.
 *
 * The model is the physical one: 1 card = X questions, 1 turn = 1 card, so
 * N turns = N cards. A session deals (questions per card) × (turns) questions
 * and groups them into `turns` cards of `questionsPerCard` questions each.
 *
 * The reader reads each question on the card out loud, reveals the answer,
 * then marks it CORRECT or WRONG. Navigation is free: no wizard, no locked
 * answers — any card (turn) and any question on that card can be visited and
 * any mark changed at any time. With 2+ players the reader role rotates one
 * seat along per turn (per card).
 *
 * Nothing in here touches Vue or Nuxt, so it is unit tested directly
 * (tests/unit/card-reading-engine.test.ts). The shared types live in
 * app/types/game.ts and are imported by relative path because `~` inside a
 * layer points at the LAYER's srcDir, not the root app's.
 */
import type {
  Card,
  CardMark,
  CardQuestion,
  CardReadingPlayer,
  GameSession,
  Question,
  QuestionDifficulty,
  ReaderMode
} from '../../../../app/types/game'
import { filterQuestions, pickQuestions } from './trivia-engine'

export const DEFAULT_QUESTIONS_PER_CARD = 10
export const DEFAULT_TURNS = 1
export const MAX_PLAYERS = 6
export const MAX_QUESTIONS_PER_CARD = 50
export const MAX_TURNS = 10

/** Everything the setup screen hands to `createCardReadingSession`. */
export interface CardReadingOptions {
  gameId?: string
  difficulty?: QuestionDifficulty | 'all'
  /** X — questions per card. */
  questionsPerCard?: number
  /** N — turns to deal; one turn is one card. */
  turns?: number
  players?: { name: string }[]
  /** Index of the player who reads first. */
  readerIndex?: number
  readerMode?: ReaderMode
  rng?: () => number
  now?: Date
}

export interface PlayerTally {
  playerId: string
  name: string
  correct: number
  wrong: number
}

export interface ScoreSummary {
  total: number
  correct: number
  wrong: number
  unanswered: number
}

function clampInt(value: number, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return min
  return Math.min(max, Math.max(min, Math.round(value)))
}

/** Clean the player list: trim names, drop blanks, keep at least one seat. */
export function normalisePlayers(input?: readonly { name: string }[]): CardReadingPlayer[] {
  const names = (input ?? [])
    .map(player => String(player.name ?? '').trim())
    .filter(name => name.length > 0)
    .slice(0, MAX_PLAYERS)

  const effective = names.length > 0 ? names : ['Player 1']
  return effective.map((name, index) => ({ id: `player-${index + 1}`, name }))
}

/** A question dealt onto a card starts face-down and unanswered. */
export function createCardQuestion(question: Question): CardQuestion {
  return { question, revealed: false, answerState: 'unanswered' }
}

/** The reader's mark for one question on a card. */
export function markOfQuestion(question: CardQuestion | undefined): CardMark {
  if (!question) return null
  if (question.answerState === 'correct') return 'correct'
  if (question.answerState === 'incorrect') return 'wrong'
  return null
}

/** Deck-wide verdict totals across every question on every card. */
function scoreCards(cards: readonly Card[]): ScoreSummary {
  let correct = 0
  let wrong = 0
  let unanswered = 0

  for (const card of cards) {
    for (const question of card.questions) {
      if (question.answerState === 'correct') correct++
      else if (question.answerState === 'incorrect') wrong++
      else unanswered++
    }
  }

  return { total: correct + wrong + unanswered, correct, wrong, unanswered }
}

/**
 * Deal a fresh card-reading session: filter the bank, pick
 * (questions per card) × (turns) distinct questions, cut them into one card
 * per turn, seat the players.
 */
export function createCardReadingSession(
  bank: readonly Question[],
  options: CardReadingOptions = {}
): GameSession {
  const now = options.now ?? new Date()
  const perCard = clampInt(options.questionsPerCard ?? DEFAULT_QUESTIONS_PER_CARD, 1, MAX_QUESTIONS_PER_CARD)
  const turnsWanted = clampInt(options.turns ?? DEFAULT_TURNS, 1, MAX_TURNS)
  const players = normalisePlayers(options.players)

  const pool = filterQuestions(bank, { difficulty: options.difficulty ?? 'all' })
  const picked = pickQuestions(pool, perCard * turnsWanted, options.rng)

  // One card per turn: X questions on each card, so N turns = N cards.
  const cards: Card[] = []
  for (let start = 0; start < picked.length; start += perCard) {
    const slice = picked.slice(start, start + perCard)
    cards.push({
      id: `card-${cards.length + 1}`,
      questions: slice.map(createCardQuestion)
    })
  }

  return {
    id: `reading-${now.getTime()}-${Math.floor(Math.random() * 1e6).toString(36)}`,
    gameId: options.gameId ?? 'card-reading',
    startedAt: now.toISOString(),
    finishedAt: null,
    cards,
    currentIndex: 0,
    currentQuestionIndex: 0,
    score: 0,
    status: cards.length > 0 ? 'playing' : 'finished',
    players,
    readerIndex: clampInt(options.readerIndex ?? 0, 0, players.length - 1),
    readerMode: options.readerMode === 'stay' ? 'stay' : 'rotate',
    revealed: false,
    questionsPerCard: perCard,
    turns: cards.length
  }
}

/** 1-based turn a card belongs to — one card is one turn. */
export function turnOfCard(session: GameSession, index: number): number {
  if (session.cards.length === 0) return 0
  return clampCardIndex(session, index) + 1
}

/** The questions on the card played on a given 1-based turn, in card order. */
export function questionsOfTurn(session: GameSession, turn: number): CardQuestion[] {
  const at = clampInt(turn, 1, Math.max(1, session.cards.length)) - 1
  return session.cards[at]?.questions ?? []
}

/** Clamp any card index into the deck (0 when the deck is empty). */
export function clampCardIndex(session: GameSession, index: number): number {
  if (session.cards.length === 0) return 0
  if (typeof index !== 'number' || !Number.isFinite(index)) return 0
  return Math.min(session.cards.length - 1, Math.max(0, Math.trunc(index)))
}

/** Clamp a question index into the card currently in play. */
export function clampQuestionIndex(session: GameSession, index: number): number {
  const size = session.cards[session.currentIndex]?.questions.length ?? 0
  if (size === 0) return 0
  if (typeof index !== 'number' || !Number.isFinite(index)) return 0
  return Math.min(size - 1, Math.max(0, Math.trunc(index)))
}

/** Keep `revealed` mirroring the question in play — one source of truth per question. */
function withCurrent(session: GameSession): GameSession {
  const question = session.cards[session.currentIndex]?.questions[session.currentQuestionIndex]
  return { ...session, revealed: question?.revealed ?? false }
}

/** Jump straight to any card (turn); lands on its first question. Free navigation. */
export function goToCard(session: GameSession, index: number): GameSession {
  return withCurrent({ ...session, currentIndex: clampCardIndex(session, index), currentQuestionIndex: 0 })
}

export function nextCard(session: GameSession): GameSession {
  return goToCard(session, session.currentIndex + 1)
}

export function prevCard(session: GameSession): GameSession {
  return goToCard(session, session.currentIndex - 1)
}

/** Jump to any question on the card in play. Free navigation, never finishes. */
export function goToQuestion(session: GameSession, index: number): GameSession {
  return withCurrent({ ...session, currentQuestionIndex: clampQuestionIndex(session, index) })
}

export function nextQuestion(session: GameSession): GameSession {
  return goToQuestion(session, session.currentQuestionIndex + 1)
}

export function prevQuestion(session: GameSession): GameSession {
  return goToQuestion(session, session.currentQuestionIndex - 1)
}

/** Flip one question's answer face-up or face-down (default: the one in play). */
export function setRevealed(
  session: GameSession,
  revealed: boolean,
  cardIndex: number = session.currentIndex,
  questionIndex: number = session.currentQuestionIndex
): GameSession {
  const at = clampCardIndex(session, cardIndex)
  const card = session.cards[at]
  if (!card) return session

  const qAt = clampInt(questionIndex, 0, Math.max(0, card.questions.length - 1))
  if (!card.questions[qAt]) return session

  const cards = session.cards.map((c, i) => (i === at
    ? { ...c, questions: c.questions.map((q, qi) => (qi === qAt ? { ...q, revealed } : q)) }
    : c))

  return withCurrent({ ...session, cards })
}

/** Reveal (or hide) the answer of the question in play. */
export function revealAnswer(session: GameSession, revealed = true): GameSession {
  return setRevealed(session, revealed, session.currentIndex, session.currentQuestionIndex)
}

function applyMark(question: CardQuestion, mark: CardMark): CardQuestion {
  const answerState: CardQuestion['answerState'] =
    mark === 'correct' ? 'correct' : mark === 'wrong' ? 'incorrect' : 'unanswered'

  return {
    ...question,
    answerState,
    // Marking implies the reader has seen the answer; clearing a mark never
    // hides a question that was already revealed.
    revealed: mark === null ? question.revealed : true
  }
}

/**
 * Set the verdict on one question (default: the question in play). Passing
 * null clears it back to unanswered. Always editable.
 */
export function setMark(
  session: GameSession,
  mark: CardMark,
  cardIndex?: number,
  questionIndex?: number
): GameSession {
  const at = cardIndex === undefined ? session.currentIndex : clampCardIndex(session, cardIndex)
  const card = session.cards[at]
  if (!card) return session

  const qWanted = questionIndex === undefined
    ? (at === session.currentIndex ? session.currentQuestionIndex : 0)
    : questionIndex
  const qAt = clampInt(qWanted, 0, Math.max(0, card.questions.length - 1))
  if (!card.questions[qAt]) return session

  const cards = session.cards.map((c, i) => (i === at
    ? { ...c, questions: c.questions.map((q, qi) => (qi === qAt ? applyMark(q, mark) : q)) }
    : c))

  const score = scoreCards(cards).correct
  return withCurrent({ ...session, cards, score })
}

/**
 * Index into session.players of the reader for a given card (turn).
 * - solo: always 0
 * - rotate: reader moves one seat along per turn (one card = one turn)
 * - stay: one reader for the whole session
 */
export function readerIndexAt(session: GameSession, cardIndex: number): number {
  const total = session.players.length
  if (total === 0) return 0

  const base = clampInt(session.readerIndex, 0, total - 1)
  if (session.readerMode === 'stay') return base

  const step = ((Math.trunc(cardIndex) % total) + total) % total
  return (base + step) % total
}

/** The player reading this card (turn) aloud. */
export function readerFor(session: GameSession, cardIndex: number = session.currentIndex): CardReadingPlayer | undefined {
  if (session.players.length === 0) return undefined
  return session.players[readerIndexAt(session, cardIndex)]
}

/**
 * The player whose answers are being marked on a card (turn).
 * - solo: the only player
 * - rotate: the seat after the reader
 * - stay: the other seats take turns, in order
 */
export function answererFor(session: GameSession, cardIndex: number = session.currentIndex): CardReadingPlayer | undefined {
  const players = session.players
  const total = players.length
  if (total === 0) return undefined
  if (total === 1) return players[0]

  const reader = readerIndexAt(session, cardIndex)
  if (session.readerMode === 'rotate') return players[(reader + 1) % total]

  const others = players.filter((_, i) => i !== reader)
  if (others.length === 0) return players[reader]
  return others[((Math.trunc(cardIndex) % others.length) + others.length) % others.length]
}

/** Deck-wide verdict totals over every question on every card. */
export function scoreSummary(session: GameSession): ScoreSummary {
  return scoreCards(session.cards)
}

/** Correct/wrong per player across all turns, attributed through `answererFor`. */
export function playerTallies(session: GameSession): PlayerTally[] {
  const tallies: PlayerTally[] = session.players.map(player => ({
    playerId: player.id,
    name: player.name,
    correct: 0,
    wrong: 0
  }))

  if (tallies.length === 0) return tallies

  session.cards.forEach((card, cardIndex) => {
    const answerer = answererFor(session, cardIndex)
    if (!answerer) return

    const row = tallies.find(tally => tally.playerId === answerer.id)
    if (!row) return

    for (const question of card.questions) {
      if (question.answerState === 'correct') row.correct++
      else if (question.answerState === 'incorrect') row.wrong++
    }
  })

  return tallies
}

/** True when every question on every card has a verdict. */
export function isDeckComplete(session: GameSession): boolean {
  const questions = session.cards.flatMap(card => card.questions)
  if (questions.length === 0) return false
  return questions.every(question => question.answerState !== 'unanswered')
}

/** Close the session out (free navigation means this is a player action). */
export function finishSession(session: GameSession, now: Date = new Date()): GameSession {
  if (session.status === 'finished') return session
  return { ...session, status: 'finished', finishedAt: now.toISOString() }
}
