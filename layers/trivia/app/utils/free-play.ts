/**
 * Free Play engine — pure, dependency-free rules for the user-driven card
 * reading game type.
 *
 * Free Play is the second game type of Clever Decks (the first is "One
 * for One"): the deck is dealt exactly the same way (X questions per card, N
 * cards, slot colours / tag filters / titles), but NOTHING is forced:
 *
 *  - ONE card sits in the middle. The reader reads as many questions off it as
 *    the table likes — `goToQuestion` / `nextQuestion` / `prevQuestion` walk
 *    the card, the reader decides when to stop.
 *  - Any player can be the reader (`setReader`) and the answerer is tracked
 *    separately (`setAnswerer` — tapping a player icon switches the answerer).
 *  - Every QUESTION is marked on its own (`markQuestion`): correct or wrong
 *    stamps the current answerer's id on it (`answeredBy`), so the per-player
 *    stats follow whoever actually answered. Marks stay editable.
 *  - A wrong answer never ends a turn on its own — `endTurn` is a player
 *    action. Ending the turn walks the table in the configured `playerOrder`
 *    (default = seat order, ascending / descending = names A→Z / Z→A) and puts
 *    the answerer on the NEXT person, which is who the UI highlights.
 *  - `freePlayNextCard` / `freePlayPrevCard` / `freePlayGoToCard` move the single card in the middle;
 *    the deck ends when the table finishes (`freePlayFinish`) — then the stats
 *    summary shows and the same deck can be reshuffled (`reshuffle` in the
 *    composable re-deals with the same setup and a fresh shuffle).
 *
 * Stats: per player `asked` (= questions put to them, i.e. marked while they
 * were answering), `correct`, `wrong` and `total` (= asked).
 *
 * Nothing in here touches Vue or Nuxt, so it is unit tested directly
 * (tests/unit/free-play-engine.test.ts). Shared types live in
 * app/types/game.ts and are imported by relative path because `~` inside a
 * layer points at the LAYER's srcDir, not the root app's.
 */
import type {
  CardMark,
  PlayerOrder,
  Question,
  QuestionDifficulty
} from '../../../../app/types/game'
import {
  DEFAULT_QUESTIONS_PER_CARD,
  MAX_PLAYERS,
  createCardReadingSession,
  normalisePlayerColours,
  normalisePlayers,
  normaliseSlotColours,
  normaliseSlotTitles
} from './card-reading'

/** One question sitting on a Free Play card: its own face, verdict and who answered. */
export interface FreePlayQuestion {
  question: Question
  revealed: boolean
  answerState: 'unanswered' | 'correct' | 'incorrect'
  /** Player id who answered this question (null until it is marked). */
  answeredBy: string | null
}

/** A Free Play card: X questions dealt together. Several of them can be played. */
export interface FreePlayCard {
  id: string
  questions: FreePlayQuestion[]
}

/** A seat at the Free Play table — a name and the player's own colour. */
export interface FreePlayPlayer {
  id: string
  name: string
  colour: string
}

/** A Free Play run: one deck, one card in the middle, manual turn switching. */
export interface FreePlaySession {
  id: string
  gameId: string
  /** Optional custom name given at deal time ('' = none; display falls back to the deck name). */
  name?: string
  startedAt: string
  finishedAt: string | null
  /** The deck. One card is in the middle at a time (`currentIndex`). */
  cards: FreePlayCard[]
  /** Index into `cards` of the card in the middle. */
  currentIndex: number
  /** Index into `players` of whoever is reading the card right now. */
  readerIndex: number
  /** Index into `players` of whoever is answering right now (turn switching). */
  answererIndex: number
  /** Order walked when a turn is ended — preselects the next answerer. */
  playerOrder: PlayerOrder
  /** Index into the current card's questions of the question in play. */
  questionIndex: number
  status: 'playing' | 'finished'
  /** Everyone at the table (one entry = solo); colours are the user's choice. */
  players: FreePlayPlayer[]
  /** Colour per question slot, index 0 = slot 1 (Q1). */
  colours: string[]
  /** Optional label per question slot, index 0 = slot 1 (Q1); '' = none. */
  slotTitles: string[]
  /** X — how many questions one card holds. */
  questionsPerCard: number
  /** N — how many cards were dealt. */
  turns: number
}

/** Everything the setup screen hands to `createFreePlaySession`. */
export interface FreePlayOptions {
  gameId?: string
  /** Optional custom name for this game ('' = none; UI falls back to the deck name). */
  name?: string
  difficulty?: QuestionDifficulty | 'all'
  questionsPerCard?: number
  turns?: number
  colours?: string[]
  slotTags?: string[][]
  slotTitles?: string[]
  players?: { name: string, colour?: string }[]
  /** Index of the player who reads first. */
  readerIndex?: number
  playerOrder?: PlayerOrder
  rng?: () => number
  now?: Date
}

/** One player's stats across the deck. */
export interface FreePlayPlayerStats {
  playerId: string
  name: string
  colour: string
  /** Questions put to this player (marked while they were the answerer). */
  asked: number
  correct: number
  wrong: number
  /** correct + wrong — the same as `asked`. */
  total: number
}

/** Deck-wide totals for the stats summary. */
export interface FreePlaySummary {
  /** Every question on every card in the deck. */
  questions: number
  asked: number
  correct: number
  wrong: number
  unanswered: number
}

const ORDERS: readonly PlayerOrder[] = ['default', 'ascending', 'descending']

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const num = typeof value === 'number' ? value : Number.NaN
  if (!Number.isFinite(num)) return fallback
  return Math.min(max, Math.max(min, Math.round(num)))
}

/** Clean a player order: anything unknown falls back to seat order ('default'). */
export function normalisePlayerOrder(value: unknown): PlayerOrder {
  return ORDERS.includes(value as PlayerOrder) ? value as PlayerOrder : 'default'
}

/* -------------------------------------------------------------------------- */
/* Deal                                                                       */
/* -------------------------------------------------------------------------- */

/**
 * Deal a Free Play session from the question bank. The deal itself is the
 * shared card-reading deal (same slot colours, slot tag filters, slot titles
 * and turns ceiling) — every question lands face-down and unanswered, and the
 * card starts on its first question with the first player reading and the
 * second seat (or the only seat solo) answering.
 */
export function createFreePlaySession(
  bank: readonly Question[],
  options: FreePlayOptions = {}
): FreePlaySession {
  const now = options.now ?? new Date()
  const players = normalisePlayers(options.players)
  const playerColours = normalisePlayerColours(
    (options.players ?? []).map(player => player.colour),
    players.length
  )

  // Reuse the shared card-reading deal so Free Play deals exactly like One for
  // One (slot tags, slot colours, slot titles, pack ceiling).
  const deal = createCardReadingSession(bank, {
    gameId: options.gameId ?? 'card-reading',
    name: options.name,
    difficulty: options.difficulty,
    questionsPerCard: options.questionsPerCard ?? DEFAULT_QUESTIONS_PER_CARD,
    turns: options.turns,
    colours: options.colours,
    slotTags: options.slotTags,
    slotTitles: options.slotTitles,
    players: players.map(player => ({ name: player.name })),
    rng: options.rng,
    now
  })

  const cards: FreePlayCard[] = deal.cards.map(card => ({
    id: card.id,
    questions: card.questions.map(entry => ({
      question: entry.question,
      revealed: false,
      answerState: 'unanswered' as const,
      answeredBy: null
    }))
  }))

  const readerIndex = clampInt(options.readerIndex ?? 0, 0, players.length - 1, 0)
  // Answerer starts one seat along from the reader (solo: the same seat).
  const answererIndex = players.length <= 1 ? readerIndex : (readerIndex + 1) % players.length

  return {
    id: `freeplay-${now.getTime()}-${Math.floor(Math.random() * 1e6).toString(36)}`,
    gameId: options.gameId ?? 'card-reading',
    // The table's optional custom name, frozen with the deal ('' = none).
    name: deal.name ?? '',
    startedAt: now.toISOString(),
    finishedAt: null,
    cards,
    currentIndex: 0,
    readerIndex,
    answererIndex,
    playerOrder: normalisePlayerOrder(options.playerOrder),
    questionIndex: 0,
    status: cards.length > 0 ? 'playing' : 'finished',
    players: players.map((player, index) => ({
      id: player.id,
      name: player.name,
      colour: playerColours[index] ?? '#35E0FF'
    })) as FreePlayPlayer[],
    colours: normaliseSlotColours(options.colours, deal.questionsPerCard),
    slotTitles: normaliseSlotTitles(options.slotTitles, deal.questionsPerCard),
    questionsPerCard: deal.questionsPerCard,
    turns: cards.length
  }
}

/* -------------------------------------------------------------------------- */
/* Reading the session                                                        */
/* -------------------------------------------------------------------------- */

/** The card in the middle. */
export function freePlayCard(session: FreePlaySession): FreePlayCard | undefined {
  return session.cards[session.currentIndex]
}

/** The question in play on the card in the middle. */
export function currentQuestion(session: FreePlaySession): FreePlayQuestion | undefined {
  return freePlayCard(session)?.questions[session.questionIndex]
}

/** The mark carried by one Free Play question (null = unanswered). */
export function freePlayMark(entry: FreePlayQuestion | undefined): CardMark {
  if (!entry) return null
  if (entry.answerState === 'correct') return 'correct'
  if (entry.answerState === 'incorrect') return 'wrong'
  return null
}

/** The player reading right now. */
export function readerOf(session: FreePlaySession): FreePlayPlayer | undefined {
  return session.players[session.readerIndex]
}

/** The player answering right now. */
export function answererOf(session: FreePlaySession): FreePlayPlayer | undefined {
  return session.players[session.answererIndex]
}

export function questionCountOfCard(card: FreePlayCard | undefined): number {
  return card?.questions.length ?? 0
}

/* -------------------------------------------------------------------------- */
/* Player order + turn switching                                              */
/* -------------------------------------------------------------------------- */

/**
 * The seat indexes in the order the table walks when a turn ends:
 *  - 'default'    — seat order (0, 1, 2 …) as the players were entered
 *  - 'ascending'  — their names A → Z
 *  - 'descending' — their names Z → A
 * Ties keep seat order so the walk is always stable.
 */
export function turnOrder(playerOrder: PlayerOrder, players: readonly FreePlayPlayer[]): number[] {
  const seats = players.map((_, index) => index)
  if (playerOrder === 'ascending') {
    return seats.sort((a, b) => players[a]!.name.toLowerCase().localeCompare(players[b]!.name.toLowerCase()) || a - b)
  }
  if (playerOrder === 'descending') {
    return seats.sort((a, b) => players[b]!.name.toLowerCase().localeCompare(players[a]!.name.toLowerCase()) || a - b)
  }
  return seats
}

/** Seat index of the player who answers next (wraps; solo answers their own). */
export function nextAnswererIndex(
  session: FreePlaySession,
  from: number = session.answererIndex
): number {
  const total = session.players.length
  if (total === 0) return 0
  const order = turnOrder(session.playerOrder, session.players)
  const at = order.indexOf(clampInt(from, 0, total - 1, 0))
  return order[((at < 0 ? 0 : at) + 1) % order.length] ?? 0
}

/** The player who will answer next — what the UI highlights on END TURN. */
export function nextAnswererOf(session: FreePlaySession): FreePlayPlayer | undefined {
  return session.players[nextAnswererIndex(session)]
}

/** Make another player the answerer (turn switching by tapping an icon). */
export function setAnswerer(session: FreePlaySession, index: number): FreePlaySession {
  if (session.players.length === 0) return session
  const at = clampInt(index, 0, session.players.length - 1, session.answererIndex)
  if (at === session.answererIndex) return session
  return { ...session, answererIndex: at }
}

/** Change the reader (any player can read). */
export function setReader(session: FreePlaySession, index: number): FreePlaySession {
  if (session.players.length === 0) return session
  const at = clampInt(index, 0, session.players.length - 1, session.readerIndex)
  if (at === session.readerIndex) return session
  return { ...session, readerIndex: at }
}

/** Change the player order used to preselect the next answerer. */
export function setPlayerOrder(session: FreePlaySession, order: PlayerOrder): FreePlaySession {
  const next = normalisePlayerOrder(order)
  if (next === session.playerOrder) return session
  return { ...session, playerOrder: next }
}

/**
 * End the turn: the answerer moves on to the next person in the configured
 * player order and the card goes back to its first question. The reader stays
 * put (who reads is the user's call). Never forced — a wrong answer does not
 * call this.
 */
export function endTurn(session: FreePlaySession): FreePlaySession {
  return {
    ...session,
    answererIndex: nextAnswererIndex(session),
    questionIndex: 0
  }
}

/* -------------------------------------------------------------------------- */
/* Card + question navigation                                                 */
/* -------------------------------------------------------------------------- */

/** Jump to another card in the deck; the card opens on its first question. */
export function freePlayGoToCard(session: FreePlaySession, index: number): FreePlaySession {
  if (session.cards.length === 0) return session
  const at = clampInt(index, 0, session.cards.length - 1, session.currentIndex)
  const card = session.cards[at]
  const maxQuestion = Math.max(0, (card?.questions.length ?? 1) - 1)
  return {
    ...session,
    currentIndex: at,
    questionIndex: clampInt(session.questionIndex, 0, maxQuestion, 0)
  }
}

export function freePlayNextCard(session: FreePlaySession): FreePlaySession {
  if (!session.cards.length) return session
  return { ...freePlayGoToCard(session, session.currentIndex + 1), questionIndex: 0 }
}

export function freePlayPrevCard(session: FreePlaySession): FreePlaySession {
  if (!session.cards.length) return session
  return { ...freePlayGoToCard(session, session.currentIndex - 1), questionIndex: 0 }
}

/** Jump to a question on the card in the middle (clamped). */
export function goToQuestion(session: FreePlaySession, index: number): FreePlaySession {
  const card = freePlayCard(session)
  if (!card || card.questions.length === 0) return session
  const at = clampInt(index, 0, card.questions.length - 1, session.questionIndex)
  if (at === session.questionIndex) return session
  return { ...session, questionIndex: at }
}

/** The next question on this card (clamped — the reader can stop any time). */
export function nextQuestion(session: FreePlaySession): FreePlaySession {
  return goToQuestion(session, session.questionIndex + 1)
}

/** The previous question on this card (clamped). */
export function prevQuestion(session: FreePlaySession): FreePlaySession {
  return goToQuestion(session, session.questionIndex - 1)
}

/* -------------------------------------------------------------------------- */
/* Reveal + mark                                                              */
/* -------------------------------------------------------------------------- */

function mapCurrentQuestion(
  session: FreePlaySession,
  change: (entry: FreePlayQuestion) => FreePlayQuestion
): FreePlaySession {
  const card = session.cards[session.currentIndex]
  if (!card || !card.questions[session.questionIndex]) return session
  const cards = session.cards.map((entry, cardIndex) => (cardIndex !== session.currentIndex
    ? entry
    : {
        ...entry,
        questions: entry.questions.map((question, questionIndex) => (questionIndex === session.questionIndex
          ? change(question)
          : question))
      }))
  return { ...session, cards }
}

/** Flip the current question's answer face-up or face-down. */
export function freePlayReveal(session: FreePlaySession, revealed = true): FreePlaySession {
  return mapCurrentQuestion(session, entry => (entry.revealed === revealed ? entry : { ...entry, revealed }))
}

/**
 * Mark the current question CORRECT or WRONG (null clears it). The mark is
 * stamped with the answerer who is selected right now (`answeredBy`), so a
 * turn switch later keeps the history — and re-marking re-attributes the
 * question to whoever is answering at that moment. Marking reveals the answer;
 * clearing a mark never hides a question that was already revealed.
 */
export function markQuestion(session: FreePlaySession, mark: CardMark): FreePlaySession {
  const answerer = session.players[session.answererIndex]
  const answerState: FreePlayQuestion['answerState'] =
    mark === 'correct' ? 'correct' : mark === 'wrong' ? 'incorrect' : 'unanswered'
  const answeredBy = mark === null ? null : (answerer?.id ?? null)

  return mapCurrentQuestion(session, entry => ({
    ...entry,
    answerState,
    answeredBy,
    revealed: mark === null ? entry.revealed : true
  }))
}

/* -------------------------------------------------------------------------- */
/* Deck progress + stats                                                      */
/* -------------------------------------------------------------------------- */

/** Every question on every card in the deck. */
export function totalQuestions(session: FreePlaySession): number {
  return session.cards.reduce((sum, card) => sum + card.questions.length, 0)
}

/** Questions that carry a verdict (correct or wrong). */
export function answeredQuestions(session: FreePlaySession): number {
  let count = 0
  for (const card of session.cards) {
    for (const entry of card.questions) {
      if (entry.answerState !== 'unanswered') count++
    }
  }
  return count
}

/** True when every question on every card of the deck is marked. */
export function freePlayComplete(session: FreePlaySession): boolean {
  const total = totalQuestions(session)
  if (total === 0) return false
  return answeredQuestions(session) === total
}

/** True when the card in the middle is the last one in the deck. */
export function isLastCard(session: FreePlaySession): boolean {
  return session.cards.length === 0 || session.currentIndex >= session.cards.length - 1
}

/**
 * Per-player stats: questions asked (= marked while they were the answerer),
 * correct, wrong and total. Attribution comes off each question's `answeredBy`,
 * so switching turns never rewrites who answered what.
 */
export function playerStats(session: FreePlaySession): FreePlayPlayerStats[] {
  const rows: FreePlayPlayerStats[] = session.players.map(player => ({
    playerId: player.id,
    name: player.name,
    colour: player.colour,
    asked: 0,
    correct: 0,
    wrong: 0,
    total: 0
  }))

  for (const card of session.cards) {
    for (const entry of card.questions) {
      if (entry.answerState === 'unanswered' || !entry.answeredBy) continue
      const row = rows.find(stat => stat.playerId === entry.answeredBy)
      if (!row) continue
      row.asked++
      if (entry.answerState === 'correct') row.correct++
      else row.wrong++
    }
  }

  for (const row of rows) row.total = row.correct + row.wrong
  return rows
}

/** Deck-wide totals for the stats summary. */
export function sessionSummary(session: FreePlaySession): FreePlaySummary {
  const questions = totalQuestions(session)
  const stats = playerStats(session)
  const correct = stats.reduce((sum, row) => sum + row.correct, 0)
  const wrong = stats.reduce((sum, row) => sum + row.wrong, 0)
  const asked = correct + wrong
  return { questions, asked, correct, wrong, unanswered: Math.max(0, questions - asked) }
}

/** Close the Free Play session out (the table decides the deck is done). */
export function freePlayFinish(session: FreePlaySession, now: Date = new Date()): FreePlaySession {
  if (session.status === 'finished') return session
  return { ...session, status: 'finished', finishedAt: now.toISOString() }
}

/** The most seats Free Play takes — the same table as One for One. */
export const FREE_PLAY_MAX_PLAYERS = MAX_PLAYERS
