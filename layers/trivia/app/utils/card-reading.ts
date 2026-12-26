/**
 * Card-reading engine — pure, dependency-free rules for the read-aloud mode.
 *
 * One card = one question on the front, answer on the back. The reader reads
 * the question out loud, reveals the answer, then marks it CORRECT or WRONG.
 * Navigation is free: no wizard, no locked answers — any card can be visited
 * and any mark changed at any time.
 *
 * Nothing in here touches Vue or Nuxt, so it is unit tested directly
 * (tests/unit/card-reading-engine.test.ts). The shared types live in
 * app/types/game.ts and are imported by relative path because `~` inside a
 * layer points at the LAYER's srcDir, not the root app's.
 */
import type {
  Card,
  CardMark,
  CardReadingPlayer,
  GameSession,
  Question,
  QuestionDifficulty,
  ReaderMode
} from '../../../../app/types/game'
import { filterQuestions, pickQuestions } from './trivia-engine'

export const DEFAULT_QUESTIONS_PER_CARD = 10
export const DEFAULT_ROUNDS = 1
export const MAX_PLAYERS = 6
export const MAX_QUESTIONS_PER_CARD = 50
export const MAX_ROUNDS = 10

/** Everything the setup screen hands to `createCardReadingSession`. */
export interface CardReadingOptions {
  gameId?: string
  difficulty?: QuestionDifficulty | 'all'
  /** Questions per card (one round). */
  count?: number
  /** How many rounds/cards to deal. */
  rounds?: number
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

function createReadingCard(question: Question): Card {
  return { id: question.id, question, revealed: false, answerState: 'unanswered' }
}

/**
 * Deal a fresh card-reading session: filter the bank, pick count × rounds
 * distinct questions, seat the players.
 */
export function createCardReadingSession(
  bank: readonly Question[],
  options: CardReadingOptions = {}
): GameSession {
  const now = options.now ?? new Date()
  const count = clampInt(options.count ?? DEFAULT_QUESTIONS_PER_CARD, 1, MAX_QUESTIONS_PER_CARD)
  const roundsWanted = clampInt(options.rounds ?? DEFAULT_ROUNDS, 1, MAX_ROUNDS)
  const players = normalisePlayers(options.players)

  const pool = filterQuestions(bank, { difficulty: options.difficulty ?? 'all' })
  const picked = pickQuestions(pool, count * roundsWanted, options.rng)
  const rounds = picked.length > 0 ? Math.ceil(picked.length / count) : 0

  return {
    id: `reading-${now.getTime()}-${Math.floor(Math.random() * 1e6).toString(36)}`,
    gameId: options.gameId ?? 'card-reading',
    startedAt: now.toISOString(),
    finishedAt: null,
    cards: picked.map(createReadingCard),
    currentIndex: 0,
    score: 0,
    status: picked.length > 0 ? 'playing' : 'finished',
    players,
    readerIndex: clampInt(options.readerIndex ?? 0, 0, players.length - 1),
    readerMode: options.readerMode === 'stay' ? 'stay' : 'rotate',
    marks: picked.map(() => null),
    revealed: false,
    questionsPerCard: count,
    rounds
  }
}

/** 1-based round a card belongs to. */
export function roundOfCard(session: GameSession, index: number): number {
  return Math.floor(index / Math.max(1, session.questionsPerCard)) + 1
}

/** Clamp any index into the deck (0 when the deck is empty). */
export function clampCardIndex(session: GameSession, index: number): number {
  if (session.cards.length === 0) return 0
  if (typeof index !== 'number' || !Number.isFinite(index)) return 0
  return Math.min(session.cards.length - 1, Math.max(0, Math.trunc(index)))
}

/** Keep `revealed` mirroring the card in play — one source of truth per card. */
function withCurrent(session: GameSession): GameSession {
  const current = session.cards[session.currentIndex]
  return { ...session, revealed: current?.revealed ?? false }
}

/** Jump straight to any card. Free navigation — never finishes the game. */
export function goToCard(session: GameSession, index: number): GameSession {
  return withCurrent({ ...session, currentIndex: clampCardIndex(session, index) })
}

export function nextCard(session: GameSession): GameSession {
  return goToCard(session, session.currentIndex + 1)
}

export function prevCard(session: GameSession): GameSession {
  return goToCard(session, session.currentIndex - 1)
}

/** Flip the answer of one card face-up or face-down (default: the current one). */
export function setRevealed(
  session: GameSession,
  revealed: boolean,
  index: number = session.currentIndex
): GameSession {
  const at = clampCardIndex(session, index)
  if (!session.cards[at]) return session
  const cards = session.cards.map((card, i) => (i === at ? { ...card, revealed } : card))
  return withCurrent({ ...session, cards })
}

/** Reveal (or hide) the answer of the card in play. */
export function revealAnswer(session: GameSession, revealed = true): GameSession {
  return setRevealed(session, revealed, session.currentIndex)
}

function applyMark(card: Card, mark: CardMark): Card {
  const answerState: Card['answerState'] =
    mark === 'correct' ? 'correct' : mark === 'wrong' ? 'incorrect' : 'unanswered'

  return {
    ...card,
    answerState,
    // Marking implies the reader has seen the answer; clearing a mark never
    // hides a card that was already revealed.
    revealed: mark === null ? card.revealed : true
  }
}

/**
 * Set the verdict on a card (default: the card in play). Passing null clears
 * it back to unanswered. Always editable — the caller can flip a mark as
 * often as they like.
 */
export function setMark(session: GameSession, mark: CardMark, index?: number): GameSession {
  const at = index === undefined ? session.currentIndex : clampCardIndex(session, index)
  const target = session.cards[at]
  if (!target) return session

  const marks = session.marks.slice()
  while (marks.length < session.cards.length) marks.push(null)
  marks[at] = mark

  const cards = session.cards.map((card, i) => (i === at ? applyMark(card, mark) : card))
  const score = marks.filter(m => m === 'correct').length

  return withCurrent({ ...session, cards, marks, score })
}

/**
 * Index into session.players of the reader for a given card.
 * - solo: always 0
 * - rotate: reader moves one seat along per card
 * - stay: one reader for the whole session
 */
export function readerIndexAt(session: GameSession, index: number): number {
  const total = session.players.length
  if (total === 0) return 0

  const base = clampInt(session.readerIndex, 0, total - 1)
  if (session.readerMode === 'stay') return base

  const step = ((Math.trunc(index) % total) + total) % total
  return (base + step) % total
}

/** The player reading this card aloud. */
export function readerFor(session: GameSession, index: number = session.currentIndex): CardReadingPlayer | undefined {
  if (session.players.length === 0) return undefined
  return session.players[readerIndexAt(session, index)]
}

/**
 * The player whose answer is being marked for a card.
 * - solo: the only player
 * - rotate: the seat after the reader
 * - stay: the other seats take turns, in order
 */
export function answererFor(session: GameSession, index: number = session.currentIndex): CardReadingPlayer | undefined {
  const players = session.players
  const total = players.length
  if (total === 0) return undefined
  if (total === 1) return players[0]

  const reader = readerIndexAt(session, index)
  if (session.readerMode === 'rotate') return players[(reader + 1) % total]

  const others = players.filter((_, i) => i !== reader)
  if (others.length === 0) return players[reader]
  return others[((Math.trunc(index) % others.length) + others.length) % others.length]
}

/** Deck-wide verdict totals. */
export function scoreSummary(session: GameSession): ScoreSummary {
  let correct = 0
  let wrong = 0
  let unanswered = 0

  for (let i = 0; i < session.cards.length; i++) {
    const mark = session.marks[i] ?? null
    if (mark === 'correct') correct++
    else if (mark === 'wrong') wrong++
    else unanswered++
  }

  return { total: session.cards.length, correct, wrong, unanswered }
}

/** Correct/wrong per player, attributed through `answererFor`. */
export function playerTallies(session: GameSession): PlayerTally[] {
  const tallies: PlayerTally[] = session.players.map(player => ({
    playerId: player.id,
    name: player.name,
    correct: 0,
    wrong: 0
  }))

  if (tallies.length === 0) return tallies

  for (let i = 0; i < session.cards.length; i++) {
    const mark = session.marks[i] ?? null
    if (mark !== 'correct' && mark !== 'wrong') continue

    const answerer = answererFor(session, i)
    if (!answerer) continue

    const row = tallies.find(tally => tally.playerId === answerer.id)
    if (!row) continue

    if (mark === 'correct') row.correct++
    else row.wrong++
  }

  return tallies
}

/** True when every card has a verdict — the game is ready to be scored out. */
export function isDeckComplete(session: GameSession): boolean {
  if (session.cards.length === 0) return false
  return session.cards.every((_, index) => (session.marks[index] ?? null) !== null)
}

/** Close the session out (free navigation means this is a player action). */
export function finishSession(session: GameSession, now: Date = new Date()): GameSession {
  if (session.status === 'finished') return session
  return { ...session, status: 'finished', finishedAt: now.toISOString() }
}
