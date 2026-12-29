/**
 * PocketBase game-session records ↔ the app's live game sessions — pure,
 * dependency-free (docs/pocketbase-schema.md §9).
 *
 * A PocketBase `game_sessions` row holds the CONFIG + THE POINTERS of a game in
 * play (game type, status, X/N/difficulty, the frozen slot strip, the seat
 * snapshot, who is reading/answering, which turn + question is up) — and the
 * `state` JSON column holds the DEAL: the cards that were dealt, the question
 * ids on them and the marks given so far. That pair is what makes a game
 * resumable: the pointers say where the table is, the snapshot says what is on
 * the table. The snapshot is never queried — it is an opaque payload, which is
 * exactly what JSON columns are for (design rule 1).
 *
 *   live session (GameSession / FreePlaySession)
 *     ├─ cardReadingPayload() / freePlayPayload() → POST/PATCH /api/sessions
 *     ├─ cardReadingResult()  / freePlayResult()  → the game_results row
 *     └─ resumeCardReading()  / resumeFreePlay()  ← GET /api/sessions/:id + bank
 *
 * The resume functions resolve the snapshot's question ids against the
 * question bank (Question.id = the DB question `external_id`). A snapshot that
 * no longer resolves — the bank was re-imported and the ids changed — returns
 * null instead of resuming a broken deal.
 *
 * Seat indices in the DB are 1-based (reader_index, answerer_index,
 * current_turn, current_question_index); the app's arrays are 0-based — map
 * `column = index + 1`.
 *
 * Nothing here touches Vue, Nuxt or the network, so it is unit tested directly
 * (tests/unit/session-records.test.ts).
 */
import type {
  AnswersPerCard,
  Card,
  CardQuestion,
  CardReadingPlayer,
  GameSession,
  GameType,
  PlayerOrder,
  Question,
  QuestionDifficulty,
  ReaderMode
} from '../../../../app/types/game'
import {
  DEFAULT_QUESTIONS_PER_CARD,
  MAX_PLAYERS,
  MAX_QUESTIONS_PER_CARD,
  answererFor,
  defaultPlayerColours,
  isHexColour,
  markOfCard,
  marksOfCard,
  normaliseAnswersPerCard,
  normalisePlayerColours,
  normalisePlayerName,
  normaliseSlotColours,
  normaliseSlotTags,
  normaliseSlotTitles,
  pickedQuestionOf,
  readerIndexAt,
  scoreSummary,
  playerTallies
} from './card-reading'
import {
  freePlayMark,
  normalisePlayerOrder,
  playerStats,
  sessionSummary
} from './free-play'
import { categoryForGameType, sessionCategory } from './game-category'
import type { GameCategory } from './game-category'
import { gameDisplayName, normaliseGameName } from './game-name'
import type { FreePlayCard, FreePlayPlayer, FreePlayQuestion, FreePlaySession } from './free-play'

/* -------------------------------------------------------------------------- */
/* Record shapes (the fields we read / write)                                 */
/* -------------------------------------------------------------------------- */

/** `playing` = in progress (resumable), `finished` = a result row exists, `abandoned` = walked away from. */
export type SessionStatus = 'playing' | 'finished' | 'abandoned'

/** One row of PocketBase's `game_sessions` collection. */
export interface PbGameSessionRecord {
  id: string
  owner?: string
  deck?: string
  deck_name?: string
  /** Optional custom game name given at deal time ('' = none; display falls back to deck_name). */
  name?: string
  /** Landing-page shelf the game sits on ('clever-decks'); absent on rows written before the column. */
  category?: string
  game_type?: string
  status?: string
  questions_per_card?: number
  turns_planned?: number
  difficulty?: string
  slot_config?: unknown
  players?: unknown
  player_order?: string
  reader_mode?: string
  reader_index?: number
  answerer_index?: number
  current_turn?: number
  current_question_index?: number
  started_at?: string
  finished_at?: string
  /** Resume snapshot — the dealt cards + marks (opaque, never queried). */
  state?: unknown
  created?: string
  updated?: string
}

/** One row of PocketBase's `game_results` collection. */
export interface PbGameResultRecord {
  id: string
  session?: string
  owner?: string
  deck?: string
  deck_name?: string
  /** Optional custom game name given at deal time ('' = none; display falls back to deck_name). */
  name?: string
  /** Landing-page shelf the game sits on ('clever-decks'); absent on rows written before the column. */
  category?: string
  game_type?: string
  started_at?: string
  finished_at?: string
  duration_seconds?: number
  turns_played?: number
  questions_played?: number
  correct?: number
  wrong?: number
  unanswered?: number
  players?: unknown
  created?: string
  updated?: string
}

/** The frozen slot strip stored in `slot_config` — colours, titles, tag filters (tag NAMES) + answers per card. */
export interface SlotConfig {
  colours: string[]
  slotTitles: string[]
  slotTags: string[][]
  /** How many answers a card took in the deal that was frozen ('single' | 'multiple'). */
  answersPerCard: AnswersPerCard
}

/** The snapshot version this build writes and reads. */
export const SESSION_SNAPSHOT_VERSION = 1

/** One dealt question in the resume snapshot: its bank id + its face/verdict. */
export interface SessionSnapshotQuestion {
  id: string
  revealed: boolean
  answerState: 'unanswered' | 'correct' | 'incorrect'
  /** Free Play only — the player id who answered (absent for One for One). */
  answeredBy?: string
}

/** One dealt card (turn) in the resume snapshot. */
export interface SessionSnapshotCard {
  id: string
  pickedQuestionIndex: number | null
  questions: SessionSnapshotQuestion[]
}

/** `game_sessions.state` — the deal, frozen at the moment it was written. */
export interface SessionSnapshot {
  v: number
  cards: SessionSnapshotCard[]
}

/* -------------------------------------------------------------------------- */
/* Small helpers                                                              */
/* -------------------------------------------------------------------------- */

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const num = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(num)) return Math.min(max, Math.max(min, fallback))
  return Math.min(max, Math.max(min, Math.round(num)))
}

/** Epoch-free ISO string for a date-ish value ('' when missing/unparseable). */
export function isoDate(value: unknown): string {
  const text = String(value ?? '').trim()
  if (!text) return ''
  // PocketBase dates are `YYYY-MM-DD HH:MM:SS.mmmZ` — parse the space as T.
  const parsed = Date.parse(text.includes('T') ? text : text.replace(' ', 'T'))
  return Number.isFinite(parsed) ? new Date(parsed).toISOString() : ''
}

/** A select value limited to its vocabulary, falling back to the first entry. */
function oneOf<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return allowed.includes(value as T) ? value as T : fallback
}

/** Difficulty filter: all | easy | medium | hard. */
export function normaliseDifficulty(value: unknown): QuestionDifficulty | 'all' {
  return oneOf(value, ['all', 'easy', 'medium', 'hard'] as const, 'all')
}

/** Game type: one-for-one | free-play. (Named `session*` so it never shadows the deck util.) */
export function sessionGameType(value: unknown): GameType {
  return value === 'free-play' ? 'free-play' : 'one-for-one'
}

/** Status: playing | finished | abandoned. */
export function normaliseSessionStatus(value: unknown): SessionStatus {
  return oneOf(value, ['playing', 'finished', 'abandoned'] as const, 'playing')
}

/** Deck display name for the snapshot columns (capped at the column width). */
export function sessionDeckName(value: unknown): string {
  if (typeof value !== 'string') return ''
  return value.trim().replace(/\s+/g, ' ').slice(0, 60)
}

/** Custom game name for the snapshot columns (capped at the column width; '' = none). */
export function sessionGameName(value: unknown): string {
  return normaliseGameName(value)
}

/** The seat colour for one seat out of a colour list, defaulting to the palette. */
function seatColour(colours: readonly string[] | undefined, index: number): string {
  return seatColourAt(colours?.[index], index)
}

/** One seat's own colour when it is a valid hex value, else the palette colour for that seat. */
function seatColourAt(colour: unknown, index: number): string {
  return isHexColour(colour)
    ? colour.trim().toUpperCase()
    : defaultPlayerColours(MAX_PLAYERS)[index] ?? '#F44336'
}

/* -------------------------------------------------------------------------- */
/* Snapshot — the deal                                                        */
/* -------------------------------------------------------------------------- */

function snapshotQuestion(entry: CardQuestion | FreePlayQuestion): SessionSnapshotQuestion {
  const out: SessionSnapshotQuestion = {
    id: entry.question.id,
    revealed: entry.revealed === true,
    answerState: entry.answerState === 'correct' || entry.answerState === 'incorrect' ? entry.answerState : 'unanswered'
  }
  const answeredBy = (entry as FreePlayQuestion).answeredBy
  if (typeof answeredBy === 'string' && answeredBy) out.answeredBy = answeredBy
  return out
}

/** Freeze a One for One session's deal + marks into the snapshot shape. */
export function snapshotFromGameSession(session: GameSession): SessionSnapshot {
  return {
    v: SESSION_SNAPSHOT_VERSION,
    cards: (session.cards ?? []).map(card => ({
      id: card.id,
      pickedQuestionIndex: card.pickedQuestionIndex ?? null,
      questions: card.questions.map(snapshotQuestion)
    }))
  }
}

/** Freeze a Free Play session's deal + marks (incl. who answered) into the snapshot shape. */
export function snapshotFromFreePlaySession(session: FreePlaySession): SessionSnapshot {
  return {
    v: SESSION_SNAPSHOT_VERSION,
    cards: (session.cards ?? []).map(card => ({
      id: card.id,
      pickedQuestionIndex: null,
      questions: card.questions.map(snapshotQuestion)
    }))
  }
}

/**
 * Read the snapshot back off a record. Accepts the parsed JSON object (what
 * PocketBase hands back) or a JSON string; anything malformed returns null so
 * the caller refuses to resume a snapshot it cannot trust.
 */
export function parseSessionSnapshot(value: unknown): SessionSnapshot | null {
  let source = value
  if (typeof source === 'string') {
    const text = source.trim()
    if (!text) return null
    try {
      source = JSON.parse(text)
    }
    catch {
      return null
    }
  }
  if (!source || typeof source !== 'object' || Array.isArray(source)) return null
  const raw = source as { v?: unknown, cards?: unknown }
  if (Number(raw.v) !== SESSION_SNAPSHOT_VERSION) return null
  if (!Array.isArray(raw.cards)) return null

  const cards: SessionSnapshotCard[] = []
  for (const item of raw.cards) {
    if (!item || typeof item !== 'object') return null
    const card = item as { id?: unknown, pickedQuestionIndex?: unknown, questions?: unknown }
    if (!Array.isArray(card.questions)) return null

    const questions: SessionSnapshotQuestion[] = []
    for (const q of card.questions) {
      if (!q || typeof q !== 'object') return null
      const entry = q as { id?: unknown, revealed?: unknown, answerState?: unknown, answeredBy?: unknown }
      const id = String(entry.id ?? '').trim()
      if (!id) return null
      const answerState = entry.answerState === 'correct' || entry.answerState === 'incorrect'
        ? entry.answerState
        : 'unanswered'
      const out: SessionSnapshotQuestion = { id, revealed: entry.revealed === true, answerState }
      if (typeof entry.answeredBy === 'string' && entry.answeredBy) out.answeredBy = entry.answeredBy
      questions.push(out)
    }

    const picked = card.pickedQuestionIndex
    const pickedQuestionIndex = typeof picked === 'number' && Number.isFinite(picked)
      ? Math.min(questions.length - 1, Math.max(0, Math.trunc(picked)))
      : null

    cards.push({
      id: String(card.id ?? '').trim() || `card-${cards.length + 1}`,
      pickedQuestionIndex: questions.length > 0 ? pickedQuestionIndex : null,
      questions
    })
  }

  return { v: SESSION_SNAPSHOT_VERSION, cards }
}

/* -------------------------------------------------------------------------- */
/* Slot strip + seats                                                         */
/* -------------------------------------------------------------------------- */

/** The frozen slot strip of a session — colours/titles from the session, tags from the meta. */
export function slotConfigFromSession(
  session: Pick<GameSession, 'colours' | 'slotTitles' | 'slotTags' | 'questionsPerCard'>
    & { answersPerCard?: AnswersPerCard },
  fallbackTags?: readonly (readonly string[])[]
): SlotConfig {
  const perCard = clampInt(session.questionsPerCard ?? DEFAULT_QUESTIONS_PER_CARD, 1, MAX_QUESTIONS_PER_CARD, DEFAULT_QUESTIONS_PER_CARD)
  return {
    colours: normaliseSlotColours(session.colours, perCard),
    slotTitles: normaliseSlotTitles(session.slotTitles, perCard),
    slotTags: normaliseSlotTags(session.slotTags ?? fallbackTags, perCard),
    answersPerCard: normaliseAnswersPerCard(session.answersPerCard)
  }
}

/** Read `slot_config` back off a record, padded to the session's question count. */
export function slotConfigFromRecord(value: unknown, perCard: number): SlotConfig {
  const slots = clampInt(perCard, 1, MAX_QUESTIONS_PER_CARD, DEFAULT_QUESTIONS_PER_CARD)
  const source = (value && typeof value === 'object' && !Array.isArray(value) ? value : {}) as {
    colours?: unknown
    slotTitles?: unknown
    slotTags?: unknown
    answersPerCard?: unknown
  }
  return {
    colours: normaliseSlotColours(Array.isArray(source.colours) ? source.colours : [], slots),
    slotTitles: normaliseSlotTitles(Array.isArray(source.slotTitles) ? source.slotTitles : [], slots),
    slotTags: normaliseSlotTags(Array.isArray(source.slotTags) ? source.slotTags as unknown[][] : [], slots),
    answersPerCard: normaliseAnswersPerCard(source.answersPerCard)
  }
}

/** Seat snapshot `[{ name, colour }]` for the app's players + a colour list. */
function seatsForPlayers(
  players: readonly { name: string }[],
  colours?: readonly string[]
): { name: string, colour: string }[] {
  return players.slice(0, MAX_PLAYERS).map((player, index) => ({
    name: normalisePlayerName(player.name) || `Player ${index + 1}`,
    colour: seatColour(colours, index)
  }))
}

/** `[{ name, colour }]` off a record → the padded seat lists the engines take. */
function seatsFromRecord(players: unknown): { name: string, colour: string }[] {
  const list = Array.isArray(players) ? players : []
  const seats: { name: string, colour: string }[] = []
  for (let index = 0; index < Math.min(list.length, MAX_PLAYERS); index++) {
    const item = list[index]
    const seat = (item && typeof item === 'object' ? item : {}) as { name?: unknown, colour?: unknown }
    const name = normalisePlayerName(seat.name) || `Player ${seats.length + 1}`
    seats.push({ name, colour: seatColourAt(seat.colour, index) })
  }
  return seats
}

/* -------------------------------------------------------------------------- */
/* Meta — what the session itself does not carry                              */
/* -------------------------------------------------------------------------- */

/**
 * The extra facts a write needs that the dealt session does not carry:
 * which deck it came from, the difficulty filter, the slot tag filters (Free
 * Play sessions do not hold them) and the seat colours (One for One sessions
 * hold no colours — the table does).
 */
export interface SessionMeta {
  /** The deck the table started from: a system deck slug (`friends-6`), a custom deck record id, or null. */
  deckId?: string | null
  deckName?: string
  difficulty?: QuestionDifficulty | 'all'
  slotTags?: string[][]
  playerColours?: string[]
}

/* -------------------------------------------------------------------------- */
/* Write payloads — session state → POST/PATCH body                           */
/* -------------------------------------------------------------------------- */

/** The body POST/PATCH /api/sessions sends (the server adds owner + resolves `deck`). */
export interface SessionWritePayload {
  game_type: GameType
  /** Landing-page shelf the game sits on ('clever-decks' for every current game). */
  category: GameCategory
  status: SessionStatus
  questions_per_card: number
  turns_planned: number
  difficulty: QuestionDifficulty | 'all'
  slot_config: SlotConfig
  players: { name: string, colour: string }[]
  player_order: PlayerOrder
  reader_mode: ReaderMode
  reader_index: number
  answerer_index: number
  current_turn: number
  current_question_index: number
  started_at: string
  finished_at: string
  /** Deck REFERENCE: system deck slug or custom deck record id ('' = none). */
  deck: string
  deck_name: string
  /** Optional custom game name given at deal time ('' = none). */
  name: string
  state: SessionSnapshot
}

function durationSeconds(startedAt: string, finishedAt: string): number {
  const start = Date.parse(startedAt)
  const end = Date.parse(finishedAt)
  if (!Number.isFinite(start) || !Number.isFinite(end)) return 0
  return Math.max(0, Math.round((end - start) / 1000))
}

/**
 * The One for One write payload: pointers off the session
 * (`current_turn` = card index + 1, `reader_index` = the reading seat + 1,
 * `answerer_index` = the answering seat + 1, `current_question_index` = the
 * picked question + 1) + the frozen slot strip + the snapshot of the deal.
 *
 * `statusOverride` lets the caller write 'abandoned' when the table walks away
 * mid-game (the engine's own status only knows playing/finished).
 */
export function cardReadingPayload(
  session: GameSession,
  meta: SessionMeta = {},
  statusOverride?: SessionStatus
): SessionWritePayload {
  const cards = Array.isArray(session.cards) ? session.cards : []
  const perCard = clampInt(session.questionsPerCard ?? DEFAULT_QUESTIONS_PER_CARD, 1, MAX_QUESTIONS_PER_CARD, DEFAULT_QUESTIONS_PER_CARD)
  const players = session.players.length > 0 ? session.players : [{ id: 'player-1', name: 'Player 1' }]
  const cardIndex = clampInt(session.currentIndex, 0, Math.max(0, cards.length - 1), 0)
  const card = cards[cardIndex]
  const picked = card?.pickedQuestionIndex
  const readerSeat = clampInt(readerIndexAt(session, cardIndex), 0, players.length - 1, 0)
  const answerer = answererFor(session, cardIndex)
  const answererSeat = Math.max(0, players.findIndex(player => player.id === answerer?.id))
  const startedAt = isoDate(session.startedAt) || new Date().toISOString()
  const finishedAt = isoDate(session.finishedAt)
  const slot = slotConfigFromSession(session, meta.slotTags)

  return {
    game_type: 'one-for-one',
    category: categoryForGameType('one-for-one'),
    status: statusOverride ?? (session.status === 'finished' ? 'finished' : 'playing'),
    questions_per_card: perCard,
    turns_planned: Math.max(1, cards.length || session.turns || 1),
    difficulty: normaliseDifficulty(meta.difficulty),
    slot_config: slot,
    players: seatsForPlayers(players, meta.playerColours),
    player_order: 'default',
    reader_mode: session.readerMode === 'stay' ? 'stay' : 'rotate',
    reader_index: readerSeat + 1,
    answerer_index: (answererSeat >= 0 ? answererSeat : readerSeat) + 1,
    current_turn: cardIndex + 1,
    current_question_index: (typeof picked === 'number' && picked >= 0 ? clampInt(picked, 0, perCard - 1, 0) : 0) + 1,
    started_at: startedAt,
    finished_at: finishedAt,
    deck: String(meta.deckId ?? '').trim(),
    deck_name: sessionDeckName(meta.deckName),
    name: sessionGameName(session.name),
    state: snapshotFromGameSession(session)
  }
}

/**
 * The Free Play write payload: one card in the middle, manual turn switching —
 * `answerer_index` is the seat the player tapped, `current_question_index` the
 * question on that card, `player_order` the order END TURN walks.
 *
 * Free Play has no rotating reader, so `reader_mode` is written as 'stay' (the
 * column is required; the table picks who reads by hand).
 */
export function freePlayPayload(
  session: FreePlaySession,
  meta: SessionMeta = {},
  statusOverride?: SessionStatus
): SessionWritePayload {
  const cards = Array.isArray(session.cards) ? session.cards : []
  const perCard = clampInt(session.questionsPerCard ?? DEFAULT_QUESTIONS_PER_CARD, 1, MAX_QUESTIONS_PER_CARD, DEFAULT_QUESTIONS_PER_CARD)
  const players = session.players.length > 0
    ? session.players
    : [{ id: 'player-1', name: 'Player 1', colour: seatColour(undefined, 0) }]
  const cardIndex = clampInt(session.currentIndex, 0, Math.max(0, cards.length - 1), 0)
  const currentCard = cards[cardIndex]
  const questionIndex = clampInt(session.questionIndex, 0, Math.max(0, (currentCard?.questions.length ?? 1) - 1), 0)
  const colours = normalisePlayerColours(players.map(player => player.colour), players.length)
  const startedAt = isoDate(session.startedAt) || new Date().toISOString()
  const finishedAt = isoDate(session.finishedAt)

  return {
    game_type: 'free-play',
    category: categoryForGameType('free-play'),
    status: statusOverride ?? (session.status === 'finished' ? 'finished' : 'playing'),
    questions_per_card: perCard,
    turns_planned: Math.max(1, cards.length || session.turns || 1),
    difficulty: normaliseDifficulty(meta.difficulty),
    slot_config: slotConfigFromSession({ ...session, answersPerCard: 'multiple' }, meta.slotTags),
    players: players.slice(0, MAX_PLAYERS).map((player, index) => ({
      name: normalisePlayerName(player.name) || `Player ${index + 1}`,
      colour: colours[index] ?? seatColour(undefined, index)
    })),
    player_order: normalisePlayerOrder(session.playerOrder),
    reader_mode: 'stay',
    reader_index: clampInt(session.readerIndex, 0, players.length - 1, 0) + 1,
    answerer_index: clampInt(session.answererIndex, 0, players.length - 1, 0) + 1,
    current_turn: cardIndex + 1,
    current_question_index: questionIndex + 1,
    started_at: startedAt,
    finished_at: finishedAt,
    deck: String(meta.deckId ?? '').trim(),
    deck_name: sessionDeckName(meta.deckName),
    name: sessionGameName(session.name),
    state: snapshotFromFreePlaySession(session)
  }
}

/* -------------------------------------------------------------------------- */
/* Result payloads — the finished game's summary row                          */
/* -------------------------------------------------------------------------- */

/** One seat's tally snapshot in `game_results.players`. */
export interface ResultSeat {
  name: string
  colour: string
  asked: number
  correct: number
  wrong: number
}

/** The body a finish sends as `result` (the server attaches `session` + `owner`). */
export interface ResultWritePayload {
  deck: string
  deck_name: string
  /** Optional custom game name given at deal time ('' = none). */
  name: string
  game_type: GameType
  /** Landing-page shelf the game sits on ('clever-decks' for every current game). */
  category: GameCategory
  started_at: string
  finished_at: string
  duration_seconds: number
  turns_played: number
  questions_played: number
  correct: number
  wrong: number
  unanswered: number
  players: ResultSeat[]
}

/**
 * One for One result — one mark per card (turn) with 'single' answers per
 * card, so `turns_played` counts the cards that carry a verdict,
 * `correct`/`wrong` are the verdict counts and `unanswered` is the turns never
 * marked. With 'multiple' answers per card every marked question counts and
 * `turns_played` counts the cards carrying at least one mark.
 */
export function cardReadingResult(session: GameSession, meta: SessionMeta = {}): ResultWritePayload {
  const summary = scoreSummary(session)
  const cards = Array.isArray(session.cards) ? session.cards : []
  const players = session.players.length > 0 ? session.players : [{ id: 'player-1', name: 'Player 1' }]
  const startedAt = isoDate(session.startedAt) || new Date().toISOString()
  const finishedAt = isoDate(session.finishedAt) || new Date().toISOString()

  const seats: ResultSeat[] = playerTallies(session).map((tally, index) => ({
    name: tally.name,
    colour: seatColour(meta.playerColours, index),
    asked: tally.correct + tally.wrong,
    correct: tally.correct,
    wrong: tally.wrong
  }))

  return {
    deck: String(meta.deckId ?? '').trim(),
    deck_name: sessionDeckName(meta.deckName),
    name: sessionGameName(session.name),
    game_type: 'one-for-one',
    category: categoryForGameType('one-for-one'),
    started_at: startedAt,
    finished_at: finishedAt,
    duration_seconds: durationSeconds(startedAt, finishedAt),
    turns_played: cards.filter(card => (session.answersPerCard === 'multiple'
      ? marksOfCard(card).some(mark => mark !== null)
      : markOfCard(card) !== null)).length,
    questions_played: summary.correct + summary.wrong,
    correct: summary.correct,
    wrong: summary.wrong,
    unanswered: summary.unanswered,
    players: seats.length > 0 ? seats : seatsForPlayers(players, meta.playerColours).map(seat => ({ ...seat, asked: 0, correct: 0, wrong: 0 }))
  }
}
export function freePlayResult(session: FreePlaySession, meta: SessionMeta = {}): ResultWritePayload {
  const summary = sessionSummary(session)
  const cards = Array.isArray(session.cards) ? session.cards : []
  const startedAt = isoDate(session.startedAt) || new Date().toISOString()
  const finishedAt = isoDate(session.finishedAt) || new Date().toISOString()

  const seats: ResultSeat[] = playerStats(session).map((stat, index) => ({
    name: stat.name,
    colour: seatColourAt(stat.colour, index),
    asked: stat.asked,
    correct: stat.correct,
    wrong: stat.wrong
  }))

  return {
    deck: String(meta.deckId ?? '').trim(),
    deck_name: sessionDeckName(meta.deckName),
    name: sessionGameName(session.name),
    game_type: 'free-play',
    category: categoryForGameType('free-play'),
    started_at: startedAt,
    finished_at: finishedAt,
    duration_seconds: durationSeconds(startedAt, finishedAt),
    turns_played: cards.filter(card => card.questions.some(question => freePlayMark(question) !== null)).length,
    questions_played: summary.asked,
    correct: summary.correct,
    wrong: summary.wrong,
    unanswered: summary.unanswered,
    players: seats
  }
}

/* -------------------------------------------------------------------------- */
/* List rows — what the landing page reads                                     */
/* -------------------------------------------------------------------------- */

/** One unfinished game on the landing page's CONTINUE list. */
export interface SessionSummary {
  id: string
  /** Display name: the custom game name, or the deck name when none was given. */
  name: string
  deckName: string
  gameType: GameType
  /** Landing-page shelf the game sits on ('clever-decks'); derived from gameType for older rows. */
  category: GameCategory
  status: SessionStatus
  /** Seat names, in table order. */
  players: string[]
  /** 1-based turn in play. */
  currentTurn: number
  turnsPlanned: number
  questionsPerCard: number
  startedAt: string
  updatedAt: string
}

/** One finished game on the landing page's GAME HISTORY list. */
export interface ResultSummary {
  id: string
  sessionId: string
  /** Display name: the custom game name, or the deck name when none was given. */
  name: string
  deckName: string
  gameType: GameType
  /** Landing-page shelf the game sits on ('clever-decks'); derived from gameType for older rows. */
  category: GameCategory
  startedAt: string
  finishedAt: string
  durationSeconds: number
  turnsPlayed: number
  questionsPlayed: number
  correct: number
  wrong: number
  unanswered: number
  players: ResultSeat[]
}

/** A `game_sessions` row → the resume-list row, or null when unusable. */
export function sessionSummaryFromRecord(record: PbGameSessionRecord | null | undefined): SessionSummary | null {
  if (!record || typeof record !== 'object') return null
  const id = String(record.id ?? '').trim()
  if (!id) return null
  const seats = seatsFromRecord(record.players)
  const deckName = sessionDeckName(record.deck_name) || 'Custom deck'
  return {
    id,
    name: gameDisplayName(record.name, deckName),
    deckName,
    gameType: sessionGameType(record.game_type),
    category: sessionCategory(record.category, record.game_type),
    status: normaliseSessionStatus(record.status),
    players: seats.map(seat => seat.name),
    currentTurn: clampInt(record.current_turn, 1, Number.MAX_SAFE_INTEGER, 1),
    turnsPlanned: clampInt(record.turns_planned, 1, Number.MAX_SAFE_INTEGER, 1),
    questionsPerCard: clampInt(record.questions_per_card, 1, MAX_QUESTIONS_PER_CARD, DEFAULT_QUESTIONS_PER_CARD),
    startedAt: isoDate(record.started_at),
    updatedAt: isoDate(record.updated) || isoDate(record.created)
  }
}

/** A `game_results` row → a history row, or null when unusable. */
export function resultSummaryFromRecord(record: PbGameResultRecord | null | undefined): ResultSummary | null {
  if (!record || typeof record !== 'object') return null
  const id = String(record.id ?? '').trim()
  if (!id) return null
  const startedAt = isoDate(record.started_at)
  const finishedAt = isoDate(record.finished_at)
  const deckName = sessionDeckName(record.deck_name) || 'Custom deck'
  const list = Array.isArray(record.players) ? record.players : []
  const players: ResultSeat[] = []
  for (let index = 0; index < Math.min(list.length, MAX_PLAYERS); index++) {
    const item = list[index]
    const seat = (item && typeof item === 'object' ? item : {}) as {
      name?: unknown
      colour?: unknown
      asked?: unknown
      correct?: unknown
      wrong?: unknown
    }
    players.push({
      name: normalisePlayerName(seat.name) || `Player ${players.length + 1}`,
      colour: seatColourAt(seat.colour, index),
      asked: clampInt(seat.asked, 0, Number.MAX_SAFE_INTEGER, 0),
      correct: clampInt(seat.correct, 0, Number.MAX_SAFE_INTEGER, 0),
      wrong: clampInt(seat.wrong, 0, Number.MAX_SAFE_INTEGER, 0)
    })
  }
  return {
    id,
    sessionId: String(record.session ?? '').trim(),
    name: gameDisplayName(record.name, deckName),
    deckName,
    gameType: sessionGameType(record.game_type),
    category: sessionCategory(record.category, record.game_type),
    startedAt,
    finishedAt,
    durationSeconds: clampInt(record.duration_seconds, 0, Number.MAX_SAFE_INTEGER, 0),
    turnsPlayed: clampInt(record.turns_played, 0, Number.MAX_SAFE_INTEGER, 0),
    questionsPlayed: clampInt(record.questions_played, 0, Number.MAX_SAFE_INTEGER, 0),
    correct: clampInt(record.correct, 0, Number.MAX_SAFE_INTEGER, 0),
    wrong: clampInt(record.wrong, 0, Number.MAX_SAFE_INTEGER, 0),
    unanswered: clampInt(record.unanswered, 0, Number.MAX_SAFE_INTEGER, 0),
    players
  }
}

/* -------------------------------------------------------------------------- */
/* Resume — record (+ bank) → a live session again                             */
/* -------------------------------------------------------------------------- */

/** Everything the card-reading page needs to pick a One for One game back up. */
export interface CardReadingResume {
  session: GameSession
  config: {
    name?: string
    difficulty: QuestionDifficulty | 'all'
    questionsPerCard: number
    turns: number
    answersPerCard: AnswersPerCard
    colours: string[]
    slotTags: string[][]
    slotTitles: string[]
    players: { name: string }[]
    readerMode: ReaderMode
  }
  meta: SessionMeta
}

/** Everything the card-reading page needs to pick a Free Play game back up. */
export interface FreePlayResume {
  session: FreePlaySession
  config: {
    name?: string
    difficulty: QuestionDifficulty | 'all'
    questionsPerCard: number
    turns: number
    colours: string[]
    slotTags: string[][]
    slotTitles: string[]
    players: { name: string, colour: string }[]
    readerIndex: number
    playerOrder: PlayerOrder
  }
  meta: SessionMeta
}

/** `Map<question id, Question>` — the bank lookup the snapshot is resolved against. */
function bankIndex(bank: readonly Question[]): Map<string, Question> {
  const map = new Map<string, Question>()
  for (const question of bank ?? []) {
    if (question && typeof question.id === 'string' && !map.has(question.id)) map.set(question.id, question)
  }
  return map
}

/** The meta a resumed record writes back with (deck record id, name, difficulty, seat colours). */
function metaFromRecord(record: PbGameSessionRecord, slotTags: string[][]): SessionMeta {
  return {
    deckId: String(record.deck ?? '').trim(),
    deckName: sessionDeckName(record.deck_name),
    difficulty: normaliseDifficulty(record.difficulty),
    slotTags,
    playerColours: seatsFromRecord(record.players).map(seat => seat.colour)
  }
}

/** The seat a resumed session treats as its base reader (index 0 is the reader of card 0). */
function readerBaseFor(total: number, currentReader: number, cardIndex: number, mode: ReaderMode): number {
  if (total <= 0) return 0
  const seat = clampInt(currentReader, 0, total - 1, 0)
  if (mode === 'stay') return seat
  // Rotate: the reader of card `cardIndex` is (base + cardIndex) % total, so the base inverts it.
  const offset = ((Math.trunc(cardIndex) % total) + total) % total
  return ((seat - offset) % total + total) % total
}

/**
 * Rebuild a One for One session from its record + the question bank.
 * Returns null when the record is not resumable: unusable id, abandoned, no
 * snapshot, an empty deal, or a snapshot whose question ids no longer exist in
 * the bank (the bank was replaced under the game).
 */
export function resumeCardReading(
  record: PbGameSessionRecord | null | undefined,
  bank: readonly Question[]
): CardReadingResume | null {
  if (!record || typeof record !== 'object') return null
  const id = String(record.id ?? '').trim()
  if (!id) return null
  const status = normaliseSessionStatus(record.status)
  if (status === 'abandoned') return null

  const snapshot = parseSessionSnapshot(record.state)
  if (!snapshot || snapshot.cards.length === 0) return null

  const byId = bankIndex(bank)
  const cards: Card[] = []
  for (const card of snapshot.cards) {
    const questions: CardQuestion[] = []
    for (const entry of card.questions) {
      const question = byId.get(entry.id)
      if (!question) return null
      questions.push({ question, revealed: entry.revealed, answerState: entry.answerState })
    }
    if (questions.length === 0) return null
    cards.push({ id: card.id, questions, pickedQuestionIndex: card.pickedQuestionIndex })
  }

  const perCard = clampInt(record.questions_per_card ?? cards[0]!.questions.length, 1, MAX_QUESTIONS_PER_CARD, DEFAULT_QUESTIONS_PER_CARD)
  const slot = slotConfigFromRecord(record.slot_config, perCard)
  const seats = seatsFromRecord(record.players)
  const players: CardReadingPlayer[] = (seats.length > 0 ? seats : [{ name: 'Player 1', colour: '' }])
    .map((seat, index) => ({ id: `player-${index + 1}`, name: seat.name }))

  const currentIndex = clampInt((record.current_turn ?? 1) - 1, 0, cards.length - 1, 0)
  const readerMode: ReaderMode = record.reader_mode === 'stay' ? 'stay' : 'rotate'
  // `reader_index` is the seat reading the CURRENT card; the engine rotates from a base seat (card 0).
  const readerIndex = readerBaseFor(players.length, (record.reader_index ?? 1) - 1, currentIndex, readerMode)
  const difficulty = normaliseDifficulty(record.difficulty)

  const session: GameSession = {
    id,
    gameId: 'card-reading',
    name: sessionGameName(record.name),
    startedAt: isoDate(record.started_at) || new Date().toISOString(),
    finishedAt: isoDate(record.finished_at) || null,
    cards,
    currentIndex,
    score: cards.filter(card => markOfCard(card) === 'correct').length,
    status: status === 'finished' ? 'finished' : 'playing',
    players,
    readerIndex,
    readerMode,
    revealed: pickedQuestionOf(cards[currentIndex])?.revealed ?? false,
    questionsPerCard: perCard,
    turns: cards.length,
    colours: slot.colours,
    slotTags: slot.slotTags,
    slotTitles: slot.slotTitles,
    answersPerCard: slot.answersPerCard
  }

  return {
    session,
    config: {
      name: session.name ?? '',
      difficulty,
      questionsPerCard: perCard,
      turns: cards.length,
      answersPerCard: slot.answersPerCard,
      colours: slot.colours,
      slotTags: slot.slotTags,
      slotTitles: slot.slotTitles,
      players: players.map(player => ({ name: player.name })),
      readerMode
    },
    meta: metaFromRecord(record, slot.slotTags)
  }
}

/**
 * Rebuild a Free Play session from its record + the question bank. Same
 * refusal rules as `resumeCardReading`; `answeredBy` ids that no longer match
 * a seat are dropped (the mark stays, the attribution goes).
 */
export function resumeFreePlay(
  record: PbGameSessionRecord | null | undefined,
  bank: readonly Question[]
): FreePlayResume | null {
  if (!record || typeof record !== 'object') return null
  const id = String(record.id ?? '').trim()
  if (!id) return null
  const status = normaliseSessionStatus(record.status)
  if (status === 'abandoned') return null

  const snapshot = parseSessionSnapshot(record.state)
  if (!snapshot || snapshot.cards.length === 0) return null

  const byId = bankIndex(bank)
  const seats = seatsFromRecord(record.players)
  const seatList = seats.length > 0 ? seats : [{ name: 'Player 1', colour: seatColour(undefined, 0) }]
  const players: FreePlayPlayer[] = seatList.map((seat, index) => ({
    id: `player-${index + 1}`,
    name: seat.name,
    colour: seat.colour
  }))
  const playerIds = new Set(players.map(player => player.id))

  const cards: FreePlayCard[] = []
  for (const card of snapshot.cards) {
    const questions: FreePlayQuestion[] = []
    for (const entry of card.questions) {
      const question = byId.get(entry.id)
      if (!question) return null
      questions.push({
        question,
        revealed: entry.revealed,
        answerState: entry.answerState,
        answeredBy: entry.answeredBy && playerIds.has(entry.answeredBy) ? entry.answeredBy : null
      })
    }
    if (questions.length === 0) return null
    cards.push({ id: card.id, questions })
  }

  const perCard = clampInt(record.questions_per_card ?? cards[0]!.questions.length, 1, MAX_QUESTIONS_PER_CARD, DEFAULT_QUESTIONS_PER_CARD)
  const slot = slotConfigFromRecord(record.slot_config, perCard)
  const currentIndex = clampInt((record.current_turn ?? 1) - 1, 0, cards.length - 1, 0)
  const currentCard = cards[currentIndex]!
  const questionIndex = clampInt((record.current_question_index ?? 1) - 1, 0, Math.max(0, currentCard.questions.length - 1), 0)
  const readerIndex = clampInt((record.reader_index ?? 1) - 1, 0, players.length - 1, 0)
  const answererIndex = clampInt((record.answerer_index ?? 1) - 1, 0, players.length - 1, 0)
  const playerOrder = normalisePlayerOrder(record.player_order)
  const difficulty = normaliseDifficulty(record.difficulty)

  const session: FreePlaySession = {
    id,
    gameId: 'card-reading',
    name: sessionGameName(record.name),
    startedAt: isoDate(record.started_at) || new Date().toISOString(),
    finishedAt: isoDate(record.finished_at) || null,
    cards,
    currentIndex,
    readerIndex,
    answererIndex,
    playerOrder,
    questionIndex,
    status: status === 'finished' ? 'finished' : 'playing',
    players,
    colours: slot.colours,
    slotTitles: slot.slotTitles,
    questionsPerCard: perCard,
    turns: cards.length
  }

  return {
    session,
    config: {
      name: session.name ?? '',
      difficulty,
      questionsPerCard: perCard,
      turns: cards.length,
      colours: slot.colours,
      slotTags: slot.slotTags,
      slotTitles: slot.slotTitles,
      players: players.map(player => ({ name: player.name, colour: player.colour })),
      readerIndex,
      playerOrder
    },
    meta: metaFromRecord(record, slot.slotTags)
  }
}

/* -------------------------------------------------------------------------- */
/* Server-side write validation — a request body → record fields                */
/* -------------------------------------------------------------------------- */

/** The fields a `game_sessions` create/update writes (owner + deck added by the store). */
export interface SessionRecordFields {
  game_type: GameType
  /** Landing-page shelf the game sits on ('clever-decks'). */
  category: GameCategory
  status: SessionStatus
  questions_per_card: number
  turns_planned: number
  difficulty: QuestionDifficulty | 'all'
  slot_config: SlotConfig
  players: { name: string, colour: string }[]
  player_order: PlayerOrder
  reader_mode: ReaderMode
  reader_index: number
  answerer_index: number
  current_turn: number
  current_question_index: number
  started_at: string
  finished_at: string
  deck_name: string
  /** Optional custom game name ('' = none). */
  name: string
  state: SessionSnapshot | null
}

/**
 * Validate + clean a session write body into the exact record fields
 * PocketBase writes. Selects are coerced to their vocabulary, numbers clamped
 * to the column ranges (1-based seats, 1..50 question index, ≥1 turn) and an
 * unusable snapshot is dropped rather than stored. Returns null when the body
 * carries no usable `started_at` (the one field a session cannot invent).
 *
 * The `deck` relation is NOT set here: the store resolves the client's deck
 * reference (slug or record id) to the decks record id and writes that field
 * itself, so an unknown deck never becomes a dangling relation.
 */
export function sessionRecordFromBody(body: unknown): SessionRecordFields | null {
  const source = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>
  const startedAt = isoDate(source.started_at)
  if (!startedAt) return null

  const perCard = clampInt(source.questions_per_card, 1, MAX_QUESTIONS_PER_CARD, DEFAULT_QUESTIONS_PER_CARD)
  const slotSource = (source.slot_config && typeof source.slot_config === 'object' && !Array.isArray(source.slot_config)
    ? source.slot_config
    : {}) as { colours?: unknown, slotTitles?: unknown, slotTags?: unknown, answersPerCard?: unknown }
  const slot: SlotConfig = {
    colours: normaliseSlotColours(Array.isArray(slotSource.colours) ? slotSource.colours : [], perCard),
    slotTitles: normaliseSlotTitles(Array.isArray(slotSource.slotTitles) ? slotSource.slotTitles : [], perCard),
    slotTags: normaliseSlotTags(Array.isArray(slotSource.slotTags) ? slotSource.slotTags as unknown[][] : [], perCard),
    answersPerCard: normaliseAnswersPerCard(slotSource.answersPerCard)
  }

  const seatList = Array.isArray(source.players) ? source.players : []
  const players: { name: string, colour: string }[] = []
  for (let index = 0; index < Math.min(seatList.length, MAX_PLAYERS); index++) {
    const item = seatList[index]
    const seat = (item && typeof item === 'object' ? item : {}) as { name?: unknown, colour?: unknown }
    players.push({
      name: normalisePlayerName(seat.name) || `Player ${players.length + 1}`,
      colour: seatColourAt(seat.colour, index)
    })
  }

  return {
    game_type: sessionGameType(source.game_type),
    category: sessionCategory(source.category, source.game_type),
    status: normaliseSessionStatus(source.status),
    questions_per_card: perCard,
    turns_planned: clampInt(source.turns_planned, 1, Number.MAX_SAFE_INTEGER, 1),
    difficulty: normaliseDifficulty(source.difficulty),
    slot_config: slot,
    players: players.length > 0 ? players : [{ name: 'Player 1', colour: seatColour(undefined, 0) }],
    player_order: normalisePlayerOrder(source.player_order),
    reader_mode: source.reader_mode === 'stay' ? 'stay' : 'rotate',
    reader_index: clampInt(source.reader_index, 1, MAX_PLAYERS, 1),
    answerer_index: clampInt(source.answerer_index, 1, MAX_PLAYERS, 1),
    current_turn: clampInt(source.current_turn, 1, Number.MAX_SAFE_INTEGER, 1),
    current_question_index: clampInt(source.current_question_index, 1, MAX_QUESTIONS_PER_CARD, 1),
    started_at: startedAt,
    finished_at: isoDate(source.finished_at),
    deck_name: sessionDeckName(source.deck_name),
    name: sessionGameName(source.name),
    state: parseSessionSnapshot(source.state)
  }
}

/** The fields a `game_results` write sets (session + owner added by the store). */
export interface ResultRecordFields {
  deck_name: string
  /** Optional custom game name ('' = none). */
  name: string
  game_type: GameType
  /** Landing-page shelf the game sits on ('clever-decks'). */
  category: GameCategory
  started_at: string
  finished_at: string
  duration_seconds: number
  turns_played: number
  questions_played: number
  correct: number
  wrong: number
  unanswered: number
  players: ResultSeat[]
}

/**
 * Validate + clean the `result` half of a finish body into the record fields
 * PocketBase writes. Counts are clamped to ≥ 0, seats capped at 6. Returns
 * null when either timestamp is missing/unparseable (a result without a span
 * is not a result).
 */
export function resultRecordFromBody(body: unknown): ResultRecordFields | null {
  const source = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>
  const startedAt = isoDate(source.started_at)
  const finishedAt = isoDate(source.finished_at)
  if (!startedAt || !finishedAt) return null

  const list = Array.isArray(source.players) ? source.players : []
  const players: ResultSeat[] = []
  for (let index = 0; index < Math.min(list.length, MAX_PLAYERS); index++) {
    const item = list[index]
    const seat = (item && typeof item === 'object' ? item : {}) as {
      name?: unknown
      colour?: unknown
      asked?: unknown
      correct?: unknown
      wrong?: unknown
    }
    players.push({
      name: normalisePlayerName(seat.name) || `Player ${players.length + 1}`,
      colour: seatColourAt(seat.colour, index),
      asked: clampInt(seat.asked, 0, Number.MAX_SAFE_INTEGER, 0),
      correct: clampInt(seat.correct, 0, Number.MAX_SAFE_INTEGER, 0),
      wrong: clampInt(seat.wrong, 0, Number.MAX_SAFE_INTEGER, 0)
    })
  }

  return {
    deck_name: sessionDeckName(source.deck_name),
    name: sessionGameName(source.name),
    game_type: sessionGameType(source.game_type),
    category: sessionCategory(source.category, source.game_type),
    started_at: startedAt,
    finished_at: finishedAt,
    duration_seconds: clampInt(
      source.duration_seconds ?? durationSeconds(startedAt, finishedAt),
      0,
      Number.MAX_SAFE_INTEGER,
      0
    ),
    turns_played: clampInt(source.turns_played, 0, Number.MAX_SAFE_INTEGER, 0),
    questions_played: clampInt(source.questions_played, 0, Number.MAX_SAFE_INTEGER, 0),
    correct: clampInt(source.correct, 0, Number.MAX_SAFE_INTEGER, 0),
    wrong: clampInt(source.wrong, 0, Number.MAX_SAFE_INTEGER, 0),
    unanswered: clampInt(source.unanswered, 0, Number.MAX_SAFE_INTEGER, 0),
    players
  }
}
