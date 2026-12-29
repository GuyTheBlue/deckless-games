/**
 * Card-reading engine — pure, dependency-free rules for the read-aloud mode.
 *
 * The model is the physical trivia board game: 1 card = X questions, 1 turn =
 * 1 card, so N turns = N cards. A session deals (questions per card) ×
 * (turns) questions and groups them into `turns` cards of `questionsPerCard`
 * questions each.
 *
 * One turn plays ONE question: the reader picks a single question off the
 * card (`pickQuestion`), reads it out loud, reveals the answer and marks that
 * question CORRECT or WRONG — one mark per turn/card. The remaining questions
 * on the card are never played; the table moves on to the next card.
 *
 * Navigation is free: no wizard, no locked answers — any card (turn) can be
 * visited, any question on it can be picked, and the turn's mark changed at
 * any time. Picking a different question on a card clears the verdict that
 * was given to the one put back down (a card carries one mark). With 2+
 * players the reader role rotates one seat along per turn (per card).
 *
 * ANSWERS PER CARD (a deck setting, frozen into the session as
 * `answersPerCard`): 'single' is the classic model above — one question per
 * card is answered, one mark per card. 'multiple' lets the reader work through
 * EVERY question on the card: picking a question never clears another
 * question's verdict, each question is marked on its own, and the totals
 * (score, tallies, completeness) count questions rather than cards.
 *
 * Each question slot (Q1..QX) carries a colour — slot 1 = red, slot 2 = blue
 * and so on out of SLOT_PALETTE — and the card shows that colour against the
 * slot number. The colour list is game-type-level (see card-reading-settings)
 * and is frozen into the session at deal time.
 *
 * Defaults: 6 questions per card, 6 turns (6 cards). Turns are NOT capped by a
 * constant: the pack decides the ceiling — max turns = floor(matching
 * questions ÷ questions per card), see `maxTurnsFor`. Mix in another dataset
 * (Friends + BBT) and the matching pool grows, so the ceiling grows with it.
 *
 * Nothing in here touches Vue or Nuxt, so it is unit tested directly
 * (tests/unit/card-reading-engine.test.ts). The shared types live in
 * app/types/game.ts and are imported by relative path because `~` inside a
 * layer points at the LAYER's srcDir, not the root app's.
 */
import type {
  AnswersPerCard,
  Card,
  CardMark,
  CardQuestion,
  CardReadingPlayer,
  GameSession,
  Question,
  QuestionDifficulty,
  ReaderMode
} from '../../../../app/types/game'
import { normaliseGameName } from './game-name'
import { normaliseTags, slotPool } from './question-tags'
import { shuffle } from './trivia-engine'

export const DEFAULT_QUESTIONS_PER_CARD = 6
export const DEFAULT_TURNS = 6
export const MAX_PLAYERS = 6
export const MAX_QUESTIONS_PER_CARD = 50

/**
 * How many answers a card takes, unless the deck says otherwise: 'single' (one
 * question per card is marked — the classic One for One turn).
 */
export const DEFAULT_ANSWERS_PER_CARD: AnswersPerCard = 'single'

/** Clean an answers-per-card value: only 'multiple' is special, anything else is one per card. */
export function normaliseAnswersPerCard(value: unknown): AnswersPerCard {
  return value === 'multiple' ? 'multiple' : 'single'
}

/**
 * The natural ceiling on turns: floor(available questions ÷ questions per
 * card). There is no artificial turn cap — mix another dataset in (Friends +
 * BBT) and `available` grows, so the ceiling grows with it. Always at least 1
 * so the turns stepper keeps a floor even on an empty bank.
 */
export function maxTurnsFor(available: number, questionsPerCard: number): number {
  const bank = Math.max(0, Math.trunc(Number.isFinite(available) ? available : 0))
  const perCard = Math.max(1, Math.trunc(Number.isFinite(questionsPerCard) ? questionsPerCard : DEFAULT_QUESTIONS_PER_CARD))
  return Math.max(1, Math.floor(bank / perCard))
}

/** A named colour a question slot (Q1..QX) can be painted with. */
export interface SlotColour {
  name: string
  hex: string
}

/**
 * Default slot palette: slot 1 = red, slot 2 = blue, ... Slot N takes
 * SLOT_PALETTE[(N - 1) % length], so a card of 9+ slots wraps round the palette.
 */
export const SLOT_PALETTE: readonly SlotColour[] = [
  { name: 'RED', hex: '#F44336' },
  { name: 'BLUE', hex: '#2196F3' },
  { name: 'GREEN', hex: '#4CAF50' },
  { name: 'YELLOW', hex: '#FFEB3B' },
  { name: 'PURPLE', hex: '#9C27B0' },
  { name: 'ORANGE', hex: '#FF9800' },
  { name: 'CYAN', hex: '#00BCD4' },
  { name: 'PINK', hex: '#E91E63' }
]

/** A hex colour is #RRGGBB or #RGB — anything else is not a colour we carry. */
export function isHexColour(value: unknown): value is string {
  return typeof value === 'string' && /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(value.trim())
}

/** The default colour for slot `slotIndex` (0-based): palette order, wrapping. */
export function defaultSlotColour(slotIndex: number): string {
  const at = Math.max(0, Math.trunc(Number.isFinite(slotIndex) ? slotIndex : 0))
  return SLOT_PALETTE[at % SLOT_PALETTE.length]!.hex
}

/** The default colour list for `slots` question slots (index 0 = slot 1). */
export function defaultSlotColours(slots: number = MAX_QUESTIONS_PER_CARD): string[] {
  const count = Math.max(1, Math.trunc(Number.isFinite(slots) ? slots : MAX_QUESTIONS_PER_CARD))
  return Array.from({ length: count }, (_, index) => defaultSlotColour(index))
}

/**
 * Clean a per-slot colour list: invalid entries fall back to the default
 * palette colour for that slot, missing ones are filled in, so the result is
 * always `slots` valid hex colours.
 */
export function normaliseSlotColours(
  input: readonly unknown[] | null | undefined,
  slots: number = MAX_QUESTIONS_PER_CARD
): string[] {
  const count = Math.max(1, Math.trunc(Number.isFinite(slots) ? slots : MAX_QUESTIONS_PER_CARD))
  const source = Array.isArray(input) ? input : []
  return Array.from({ length: count }, (_, index) => {
    const value = source[index]
    return isHexColour(value) ? value.trim().toUpperCase() : defaultSlotColour(index)
  })
}

/**
 * Clean a per-slot tag assignment list: each slot's tags are normalised
 * (lowercase, trimmed, deduped), missing slots become `[]` (no filter = all
 * questions), so the result is always `slots` tag arrays.
 */
export function normaliseSlotTags(
  input: readonly (readonly unknown[])[] | null | undefined,
  slots: number = MAX_QUESTIONS_PER_CARD
): string[][] {
  const count = Math.max(1, Math.trunc(Number.isFinite(slots) ? slots : MAX_QUESTIONS_PER_CARD))
  const source = Array.isArray(input) ? input : []
  return Array.from({ length: count }, (_, index) => normaliseTags(source[index] as readonly unknown[] | undefined))
}

/** The tag filter for one question slot (0-based) off a slot-tag list. */
export function slotTagsAt(slotTags: readonly (readonly string[])[] | undefined, slotIndex: number): string[] {
  return normaliseTags(slotTags?.[slotIndex])
}

/** Longest slot title the UI accepts — a label, not a paragraph. */
export const MAX_SLOT_TITLE = 30

/** Clean one slot title: trimmed, collapsed whitespace, capped; non-strings become ''. */
export function normaliseSlotTitle(value: unknown): string {
  if (typeof value !== 'string') return ''
  return value.trim().replace(/\s+/g, ' ').slice(0, MAX_SLOT_TITLE)
}

/**
 * Clean a per-slot title list: each entry trimmed and capped, missing slots
 * become '' (no label), so the result is always `slots` strings. A title is
 * just a LABEL — it never filters questions.
 */
export function normaliseSlotTitles(
  input: readonly unknown[] | null | undefined,
  slots: number = MAX_QUESTIONS_PER_CARD
): string[] {
  const count = Math.max(1, Math.trunc(Number.isFinite(slots) ? slots : MAX_QUESTIONS_PER_CARD))
  const source = Array.isArray(input) ? input : []
  return Array.from({ length: count }, (_, index) => normaliseSlotTitle(source[index]))
}

/** The title for one question slot (0-based) off a slot-title list ('' = none). */
export function slotTitleAt(slotTitles: readonly string[] | undefined, slotIndex: number): string {
  return normaliseSlotTitle(slotTitles?.[slotIndex])
}

/** The colour for one question slot (0-based) off a colour list. */
export function slotColourAt(colours: readonly string[] | undefined, slotIndex: number): string {
  const value = colours?.[slotIndex]
  return isHexColour(value) ? value : defaultSlotColour(slotIndex)
}

/* -------------------------------------------------------------------------- */
/* Players — one seat per person at the table: a name and a colour            */
/* -------------------------------------------------------------------------- */

/** Longest player name the UI accepts. */
export const MAX_PLAYER_NAME = 16

/** Clean one player name: trimmed, whitespace collapsed, capped; non-strings become ''. */
export function normalisePlayerName(value: unknown): string {
  if (typeof value !== 'string') return ''
  return value.trim().replace(/\s+/g, ' ').slice(0, MAX_PLAYER_NAME)
}

/**
 * Clean a per-player name list: each seat's name trimmed and capped, missing
 * seats become '' (unnamed — the UI falls back to "Player N"), so the result
 * is always `players` strings.
 */
export function normalisePlayerNames(
  input: readonly unknown[] | null | undefined,
  players: number = MAX_PLAYERS
): string[] {
  const count = Math.max(1, Math.trunc(Number.isFinite(players) ? players : MAX_PLAYERS))
  const source = Array.isArray(input) ? input : []
  return Array.from({ length: count }, (_, index) => normalisePlayerName(source[index]))
}

/** The name for player `index` (0-based): the stored name, or "Player N" when unnamed. */
export function playerNameAt(playerNames: readonly string[] | undefined, playerIndex: number): string {
  const at = Math.max(0, Math.trunc(Number.isFinite(playerIndex) ? playerIndex : 0))
  const stored = normalisePlayerName(playerNames?.[at])
  return stored || `Player ${at + 1}`
}

/** The default colour for player `index` (0-based): palette order, wrapping. */
export function defaultPlayerColour(playerIndex: number): string {
  return defaultSlotColour(playerIndex)
}

/** Default colours for `players` seats (index 0 = player 1). */
export function defaultPlayerColours(players: number = MAX_PLAYERS): string[] {
  return defaultSlotColours(players)
}

/** Clean per-player colours: bad entries fall back to the palette colour, missing ones filled in. */
export function normalisePlayerColours(
  input: readonly unknown[] | null | undefined,
  players: number = MAX_PLAYERS
): string[] {
  return normaliseSlotColours(input, players)
}

/** The colour for player `index` (0-based) off a player-colour list. */
export function playerColourAt(colours: readonly string[] | undefined, playerIndex: number): string {
  return slotColourAt(colours, playerIndex)
}

/** "1 PLAYER" / "4 PLAYERS" — the seat count as the deck card shows it. */
export function playerCountText(count: number): string {
  const seats = Math.max(1, Math.trunc(Number.isFinite(count) ? count : 1))
  return `${seats} PLAYER${seats === 1 ? '' : 'S'}`
}

/** Everything the setup screen hands to `createCardReadingSession`. */
export interface CardReadingOptions {
  gameId?: string
  /** Optional custom name for this game ('' = none; UI falls back to the deck name). */
  name?: string
  difficulty?: QuestionDifficulty | 'all'
  /** X — questions per card. */
  questionsPerCard?: number
  /** N — turns to deal; one turn is one card. */
  turns?: number
  /** Colour per question slot, index 0 = slot 1 (Q1). Defaults to SLOT_PALETTE. */
  colours?: string[]
  /**
   * Tag filter per question slot, index 0 = slot 1 (Q1). A slot only deals
   * questions carrying ALL its tags (empty list = no filter, any question).
   * Colours and tags travel together as the slot definition.
   */
  slotTags?: string[][]
  /**
   * Optional label per question slot, index 0 = slot 1 (Q1) — e.g. "Season
   * 1-2". A label only: it never filters the deal, it just rides with the
   * slot (and moves with it on reorder).
   */
  slotTitles?: string[]
  /**
   * How many answers a card takes: 'single' (default — one question per card
   * is marked) or 'multiple' (every question on the card can be marked).
   */
  answersPerCard?: AnswersPerCard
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
  /** Cards (turns) dealt — one mark per card. */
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

/** The verdict carried by one question (null = unanswered). */
export function markOfQuestion(question: CardQuestion | undefined): CardMark {
  if (!question) return null
  if (question.answerState === 'correct') return 'correct'
  if (question.answerState === 'incorrect') return 'wrong'
  return null
}

/** The one question the reader picked off a card, or undefined until they pick. */
export function pickedQuestionOf(card: Card | undefined): CardQuestion | undefined {
  if (!card || card.pickedQuestionIndex === null) return undefined
  return card.questions[card.pickedQuestionIndex]
}

/** The single verdict for a turn: the mark on the card's picked question. */
export function markOfCard(card: Card | undefined): CardMark {
  return markOfQuestion(pickedQuestionOf(card))
}

/** Every verdict on a card, in card order (one per question — the multiple-answers view). */
export function marksOfCard(card: Card | undefined): CardMark[] {
  return (card?.questions ?? []).map(markOfQuestion)
}

/**
 * Turn-wide totals. 'single' answers per card counts ONE verdict per card (per
 * turn), never per question; 'multiple' counts a verdict per QUESTION in the
 * deck, because every question on a card can be answered.
 */
function scoreCards(cards: readonly Card[], answersPerCard: AnswersPerCard = DEFAULT_ANSWERS_PER_CARD): ScoreSummary {
  let correct = 0
  let wrong = 0
  let unanswered = 0

  if (answersPerCard === 'multiple') {
    for (const card of cards) {
      for (const question of card.questions) {
        if (question.answerState === 'correct') correct++
        else if (question.answerState === 'incorrect') wrong++
        else unanswered++
      }
    }
    return { total: correct + wrong + unanswered, correct, wrong, unanswered }
  }

  for (const card of cards) {
    const mark = markOfCard(card)
    if (mark === 'correct') correct++
    else if (mark === 'wrong') wrong++
    else unanswered++
  }

  return { total: correct + wrong + unanswered, correct, wrong, unanswered }
}

/**
 * Deal a fresh card-reading session: one card per turn, `questionsPerCard`
 * questions on each card. Every slot draws from its own tag-filtered pool
 * (AND logic across the slot's tags, plus the deck difficulty) so a slot
 * assigned ["friends","season 1"] only ever deals Friends S1 questions and a
 * slot with no tags deals from the whole (mixed) bank. No question is dealt
 * twice. When a slot's pool runs dry the card stops there and the deal stops —
 * a filtered slot never gets a question that does not match its tags.
 */
export function createCardReadingSession(
  bank: readonly Question[],
  options: CardReadingOptions = {}
): GameSession {
  const now = options.now ?? new Date()
  const perCard = clampInt(options.questionsPerCard ?? DEFAULT_QUESTIONS_PER_CARD, 1, MAX_QUESTIONS_PER_CARD)
  const players = normalisePlayers(options.players)
  const difficulty = options.difficulty ?? 'all'
  const slotTags = normaliseSlotTags(options.slotTags, perCard)

  // One shuffled pool per question slot (slot N only hears from its own tags).
  const pools = slotTags.map(tags => shuffle(slotPool(bank, tags, difficulty), options.rng))

  // Max turns is not a constant: floor(matching questions ÷ per card). The
  // matching pool is the union of every slot's pool, so mixing datasets in
  // (Friends + BBT) pushes the ceiling up with the bank.
  const matching = new Set<string>()
  for (const pool of pools) {
    for (const question of pool) matching.add(question.id)
  }
  const turnsWanted = clampInt(options.turns ?? DEFAULT_TURNS, 1, maxTurnsFor(matching.size, perCard))
  const used = new Set<string>()

  // One card per turn: X questions on each card, so N turns = N cards.
  const cards: Card[] = []
  for (let turn = 0; turn < turnsWanted; turn++) {
    const questions: CardQuestion[] = []
    for (let slot = 0; slot < perCard; slot++) {
      const pool = pools[slot] ?? []
      let picked: Question | undefined
      while (pool.length > 0 && !picked) {
        const candidate = pool.shift() as Question
        if (!used.has(candidate.id)) picked = candidate
      }
      // A slot with nothing left to deal ends the card — slot positions stay
      // aligned with their colour and tag filter.
      if (!picked) break
      used.add(picked.id)
      questions.push(createCardQuestion(picked))
    }
    if (questions.length === 0) break
    cards.push({
      id: `card-${cards.length + 1}`,
      questions,
      pickedQuestionIndex: null
    })
  }

  return {
    id: `reading-${now.getTime()}-${Math.floor(Math.random() * 1e6).toString(36)}`,
    gameId: options.gameId ?? 'card-reading',
    // The table's optional custom name, frozen with the deal ('' = none).
    name: normaliseGameName(options.name),
    startedAt: now.toISOString(),
    finishedAt: null,
    cards,
    // Colour per question slot (index 0 = Q1): frozen into the session so a
    // settings change mid-game does not repaint the deck in play.
    colours: normaliseSlotColours(options.colours, perCard),
    // Tag filter per question slot — the slot identity frozen with the deal.
    slotTags,
    // Optional label per question slot — frozen with the deal so the card in
    // play reads the same label the setup screen showed. A label only.
    slotTitles: normaliseSlotTitles(options.slotTitles, perCard),
    // How many answers a card takes — frozen with the deal (single = one mark
    // per card on the picked question; multiple = every question can be marked).
    answersPerCard: normaliseAnswersPerCard(options.answersPerCard),
    currentIndex: 0,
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

/** Clamp a question index onto a card (0 when the card holds no questions). */
export function clampPickIndex(card: Card | undefined, index: number): number {
  const size = card?.questions.length ?? 0
  if (size === 0) return 0
  if (typeof index !== 'number' || !Number.isFinite(index)) return 0
  return Math.min(size - 1, Math.max(0, Math.trunc(index)))
}

/** Keep `revealed` mirroring the picked question on the card in play. */
function withCurrent(session: GameSession): GameSession {
  return { ...session, revealed: pickedQuestionOf(session.cards[session.currentIndex])?.revealed ?? false }
}

/** Jump straight to any card (turn). Each card keeps its own pick. Free navigation. */
export function goToCard(session: GameSession, index: number): GameSession {
  return withCurrent({ ...session, currentIndex: clampCardIndex(session, index) })
}

export function nextCard(session: GameSession): GameSession {
  return goToCard(session, session.currentIndex + 1)
}

export function prevCard(session: GameSession): GameSession {
  return goToCard(session, session.currentIndex - 1)
}

/**
 * Pick the ONE question to play off the card in play. Clamps out-of-range
 * indexes. Picking the question that is already picked changes nothing.
 *
 * With 'single' answers per card, picking a different question clears the
 * verdict given to the question put back down, because a card carries exactly
 * one mark per turn. With 'multiple' answers per card every question keeps its
 * own verdict — picking just moves the question being read.
 */
export function pickQuestion(session: GameSession, index: number): GameSession {
  const card = session.cards[session.currentIndex]
  if (!card || card.questions.length === 0) return session

  const at = clampPickIndex(card, index)
  if (!card.questions[at]) return session
  if (card.pickedQuestionIndex === at) return session

  const multiple = session.answersPerCard === 'multiple'
  const questions = card.questions.map((q, qi) => {
    if (qi === at || multiple || q.answerState === 'unanswered') return q
    return { ...q, answerState: 'unanswered' as const }
  })

  const cards = session.cards.map((c, i) => (i === session.currentIndex
    ? { ...c, pickedQuestionIndex: at, questions }
    : c))

  return withCurrent({ ...session, cards, score: scoreCards(cards, session.answersPerCard).correct })
}

/**
 * Flip the picked question's answer face-up or face-down (default: the card
 * in play). No pick yet = nothing to flip.
 */
export function setRevealed(
  session: GameSession,
  revealed: boolean,
  cardIndex?: number
): GameSession {
  const at = cardIndex === undefined ? session.currentIndex : clampCardIndex(session, cardIndex)
  const card = session.cards[at]
  const pickedIndex = card?.pickedQuestionIndex
  if (!card || pickedIndex === null || pickedIndex === undefined) return session
  if (!card.questions[pickedIndex]) return session

  const cards = session.cards.map((c, i) => (i === at
    ? { ...c, questions: c.questions.map((q, qi) => (qi === pickedIndex ? { ...q, revealed } : q)) }
    : c))

  return withCurrent({ ...session, cards })
}

/** Reveal (or hide) the picked question's answer on the card in play. */
export function revealAnswer(session: GameSession, revealed = true): GameSession {
  return setRevealed(session, revealed, session.currentIndex)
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
 * Set the turn's verdict: the mark is stamped on the picked question (default:
 * the card in play). Passing null clears it back to unanswered. A card with no
 * question picked has nothing to mark, so it is left alone. Always editable.
 *
 * With 'single' answers per card the card carries ONE mark, so any stray
 * verdict on another question is wiped. With 'multiple' every question keeps
 * its own verdict — only the picked question changes.
 */
export function setMark(
  session: GameSession,
  mark: CardMark,
  cardIndex?: number
): GameSession {
  const at = cardIndex === undefined ? session.currentIndex : clampCardIndex(session, cardIndex)
  const card = session.cards[at]
  const pickedIndex = card?.pickedQuestionIndex
  if (!card || pickedIndex === null || pickedIndex === undefined) return session
  if (!card.questions[pickedIndex]) return session

  const multiple = session.answersPerCard === 'multiple'
  const cards = session.cards.map((c, i) => (i === at
    ? {
        ...c,
        questions: c.questions.map((q, qi) => {
          if (qi === pickedIndex) return applyMark(q, mark)
          if (multiple) return q
          // One mark per card: any stray verdict on another question is wiped.
          return q.answerState === 'unanswered' ? q : { ...q, answerState: 'unanswered' as const }
        })
      }
    : c))

  return withCurrent({ ...session, cards, score: scoreCards(cards, session.answersPerCard).correct })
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
 * The player whose answer is being marked on a card (turn).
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

/** Verdict totals: one per card ('single') or one per question ('multiple'). */
export function scoreSummary(session: GameSession): ScoreSummary {
  return scoreCards(session.cards, session.answersPerCard)
}

/**
 * Correct/wrong per player across all turns — at most one mark per turn with
 * 'single' answers per card; a mark per question with 'multiple' (all of them
 * credited to the seat answering that card).
 */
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

    if (session.answersPerCard === 'multiple') {
      for (const question of card.questions) {
        if (question.answerState === 'correct') row.correct++
        else if (question.answerState === 'incorrect') row.wrong++
      }
      return
    }

    const mark = markOfCard(card)
    if (mark === 'correct') row.correct++
    else if (mark === 'wrong') row.wrong++
  })

  return tallies
}

/**
 * True when the deck is fully answered: every card carries its one verdict
 * ('single'), or every QUESTION in the deck is marked ('multiple').
 */
export function isDeckComplete(session: GameSession): boolean {
  if (session.cards.length === 0) return false
  if (session.answersPerCard === 'multiple') {
    return session.cards.every(card => card.questions.every(question => question.answerState !== 'unanswered'))
  }
  return session.cards.every(card => markOfCard(card) !== null)
}

/** Close the session out (free navigation means this is a player action). */
export function finishSession(session: GameSession, now: Date = new Date()): GameSession {
  if (session.status === 'finished') return session
  return { ...session, status: 'finished', finishedAt: now.toISOString() }
}
