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
}

/** A question dealt as a card in a game session. */
export interface Card {
  id: string
  question: Question
  revealed: boolean
  answerState: 'unanswered' | 'correct' | 'incorrect'
}

/** One run through a game's questions. */
export interface GameSession {
  id: string
  gameId: string
  startedAt: string
  finishedAt: string | null
  cards: Card[]
  currentIndex: number
  score: number
  status: 'idle' | 'playing' | 'finished'
}

/** Optional question filter accepted by the trivia engine. */
export interface QuestionFilter {
  difficulty?: QuestionDifficulty | 'all'
  type?: QuestionType | 'all'
  tags?: string[]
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
