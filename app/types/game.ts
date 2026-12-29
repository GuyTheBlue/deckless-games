/**
 * Core game types. Shared by the app shell and every feature layer.
 * Kept dependency-free so both unit tests and layers can import them directly.
 */

export type QuestionDifficulty = 'easy' | 'medium' | 'hard'

export type QuestionType = 'open' | 'multiple-choice'

/** One trivia question, as stored in data/<bank>.json. */
export interface Question {
  id: string
  question: string
  answer: string
  difficulty: QuestionDifficulty
  type: QuestionType
  options: string[] | null
  tags: string[]
  color: string
  /** Display-only season number from the source bank (never a filter tag). */
  season_number?: number | null
  /** Display-only episode number from the source bank (never a filter tag). */
  episode_number?: number | null
  /** Display-only episode title from the source bank (never a filter tag). */
  episode_name?: string | null
}

/**
 * One question sitting on a card: its own face state (revealed or not) and its
 * verdict. A card holds several of these in card-reading mode, but only the
 * card's picked question is ever read, revealed and marked — one mark per
 * turn. Trivia mode deals one question per card and answers it directly.
 */
export interface CardQuestion {
  question: Question
  revealed: boolean
  answerState: 'unanswered' | 'correct' | 'incorrect'
}

/**
 * A card: X questions dealt together (trivia mode deals one question per
 * card; card-reading mode deals `questionsPerCard` questions per card).
 */
export interface Card {
  id: string
  questions: CardQuestion[]
  /**
   * Index of the ONE question the reader picked to play off this card, or
   * null until they pick. One card = one turn, so only the picked question is
   * ever read, revealed and marked. Trivia mode (one question per card) pins
   * this to 0.
   */
  pickedQuestionIndex: number | null
}

/** A player at the table. A single entry is solo mode. */
export interface CardReadingPlayer {
  id: string
  name: string
}

/** The reader's verdict on a question. Editable at any time; null = unanswered. */
export type CardMark = 'correct' | 'wrong' | null

/** Does the reader role rotate every turn (card), or stay with one reader? */
export type ReaderMode = 'rotate' | 'stay'

/**
 * Which way the card-reading game is played:
 *  - 'one-for-one' — the classic flow: one card per turn, the reader picks ONE
 *    question off it, marks it and the table moves to the next card.
 *  - 'free-play'   — user-driven: a single card sits in the middle, the reader
 *    reads as many questions off it as they like, any player answers, marks are
 *    per question, turns switch manually by tapping a player icon.
 */
export type GameType = 'one-for-one' | 'free-play'

/**
 * How many answers a card takes, a DECK setting independent of the game type:
 *  - 'single'   — one question on the card is answered (one mark per card)
 *  - 'multiple' — every question on the card can be answered (a mark per question)
 * Free Play always marks every question, whatever is stored here.
 */
export type AnswersPerCard = 'single' | 'multiple'

/**
 * The order the table walks when a Free Play turn is ended:
 *  - 'default'    — seat order (the order players were entered at the table)
 *  - 'ascending'  — names A → Z
 *  - 'descending' — names Z → A
 */
export type PlayerOrder = 'default' | 'ascending' | 'descending'

/** One run through a game's cards: N turns = N cards. */
export interface GameSession {
  id: string
  gameId: string
  /** Optional custom name given at deal time ('' = none; display falls back to the deck name). */
  name?: string
  startedAt: string
  finishedAt: string | null
  /** The deck. In card-reading mode one card = one turn. */
  cards: Card[]
  /** Index into `cards` of the card (turn) in play. */
  currentIndex: number
  score: number
  status: 'idle' | 'playing' | 'finished'
  /** Everyone at the table; one entry = solo mode. */
  players: CardReadingPlayer[]
  /** Index into players of the first reader. */
  readerIndex: number
  /** 'rotate' passes the reader role on each turn (card); 'stay' keeps one reader. */
  readerMode: ReaderMode
  /** Whether the answer of the question in play is showing. */
  revealed: boolean
  /** X — how many questions one card holds. */
  questionsPerCard: number
  /** N — how many turns (= cards) this session was dealt. */
  turns: number
  /**
   * Colour per question slot, index 0 = slot 1 (Q1) — eg. slot 1 red, slot 2
   * blue. Card-reading sessions always carry one; trivia mode deals one
   * question per card and leaves it out.
   */
  colours?: string[]
  /**
   * Tag filter per question slot, index 0 = slot 1 (Q1), frozen into the
   * session at deal time. A slot only deals questions carrying ALL its tags
   * (empty list = no filter). Card-reading only; trivia mode leaves it out.
   */
  slotTags?: string[][]
  /**
   * Optional label per question slot, index 0 = slot 1 (Q1) — e.g. "Season
   * 1-2". Frozen into the session at deal time. A label only: it never
   * filters the deal. Empty string = no title. Card-reading only.
   */
  slotTitles?: string[]
  /**
   * How many answers a card takes in One for One: 'single' (one mark per
   * card — the picked question) or 'multiple' (every question on a card can
   * be marked). Frozen into the session at deal time so a settings change
   * mid-game does not change the marking rules in play. Absent = 'single'.
   */
  answersPerCard?: AnswersPerCard
}

/** Optional question filter accepted by the trivia engine. */
export interface QuestionFilter {
  difficulty?: QuestionDifficulty | 'all'
  type?: QuestionType | 'all'
  tags?: string[]
  /** Pack slug (e.g. 'friends') — matches the pack tag every question of that pack carries. */
  pack?: string
}

/** Registry entry for a game shown on the landing menu. */
export interface GameSummary {
  id: string
  /** Layer / feature flag this game belongs to (see runtimeConfig.public.features). */
  feature: string
  title: string
  tagline: string
  players: string
  accent: string
  route: string
}
