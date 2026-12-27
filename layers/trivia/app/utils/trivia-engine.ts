/**
 * Trivia engine — pure, dependency-free game logic for the Friends trivia game.
 *
 * Lives in layers/trivia so the whole game feature (rules + registry entry) can
 * be switched off from nuxt.config (GUY_GAMES_LAYER_TRIVIA=false) without
 * touching the app shell. Nothing in here touches Vue or Nuxt, so it is unit
 * tested directly (tests/unit/trivia-engine.test.ts).
 */
// Relative on purpose: `~` inside a layer resolves to the LAYER's srcDir, not
// the root app's. app/types/game.ts is the single home for the shared types.
import type { Card, CardQuestion, GameSession, Question, QuestionFilter } from '../../../../app/types/game'

/** Fisher-Yates shuffle that never mutates the input array. */
export function shuffle<T>(items: readonly T[], rng: () => number = Math.random): T[] {
  const out = [...items]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    const a = out[i] as T
    const b = out[j] as T
    out[i] = b
    out[j] = a
  }
  return out
}

/** Filter the bank by difficulty, type and tags ('all' / empty means no filter). */
export function filterQuestions(questions: readonly Question[], filter: QuestionFilter = {}): Question[] {
  const wantDifficulty = filter.difficulty && filter.difficulty !== 'all' ? filter.difficulty : null
  const wantType = filter.type && filter.type !== 'all' ? filter.type : null
  const wantTags = filter.tags?.length ? filter.tags : null

  return questions.filter((q) => {
    if (wantDifficulty && q.difficulty !== wantDifficulty) return false
    if (wantType && q.type !== wantType) return false
    if (wantTags && !wantTags.every(tag => q.tags.includes(tag))) return false
    return true
  })
}

/** Pick up to `count` questions at random (shuffled, no repeats). */
export function pickQuestions(
  questions: readonly Question[],
  count: number,
  rng: () => number = Math.random
): Question[] {
  if (count <= 0) return []
  return shuffle(questions, rng).slice(0, count)
}

/** A card starts face-down with its question hidden. Trivia mode deals one question per card. */
export function createCard(question: Question): Card {
  return {
    id: question.id,
    questions: [{ question, revealed: false, answerState: 'unanswered' }],
    // One question per card: the only question on it is the one in play.
    pickedQuestionIndex: 0
  }
}

/** The question in play on a card (trivia mode cards hold exactly one). */
function firstQuestion(card: Card | undefined): CardQuestion | undefined {
  return card?.questions[0]
}

/** Open a fresh session with the dealt questions. One question = one card. */
export function createSession(
  gameId: string,
  questions: readonly Question[],
  now: Date = new Date()
): GameSession {
  const cards = questions.map(createCard)

  return {
    id: `session-${now.getTime()}-${Math.floor(Math.random() * 1e6).toString(36)}`,
    gameId,
    startedAt: now.toISOString(),
    finishedAt: null,
    cards,
    currentIndex: 0,
    score: 0,
    status: cards.length > 0 ? 'playing' : 'finished',
    // Trivia mode is one implicit player; card-reading mode fills these in.
    players: [],
    readerIndex: 0,
    readerMode: 'stay',
    revealed: false,
    questionsPerCard: 1,
    turns: cards.length
  }
}

/** Is this choice the right answer? Case/whitespace tolerant for typed answers. */
export function isCorrectAnswer(question: Question, choice: string): boolean {
  return normalise(question.answer) === normalise(choice)
}

function normalise(value: string): string {
  return value.trim().toLowerCase().replace(/[.!?]+$/, '')
}

/** The card currently in play, or undefined when the session is over. */
export function currentCard(session: GameSession): Card | undefined {
  return session.cards[session.currentIndex]
}

/** Cards the table got right — the session score, recounted from the deck. */
function scoredCards(cards: readonly Card[]): number {
  return cards.filter(card => firstQuestion(card)?.answerState === 'correct').length
}

/**
 * Stamp a verdict on the card in play: `correct` when the choice matches the
 * answer, `incorrect` for every other choice — including `null`, which is how
 * an open (read it out, then call it right or wrong) question reports a miss.
 *
 * The verdict is always editable: answering the same card again overwrites the
 * old verdict (a correct answer called wrong scores 0, and vice versa), so the
 * score is recounted from the deck rather than nudged up or down. Reveals the
 * answer either way. Returns a NEW session (no mutation) so callers can keep
 * the previous state around.
 */
export function answerCurrentCard(session: GameSession, choice: string | null): GameSession {
  const card = currentCard(session)
  const current = firstQuestion(card)
  if (!card || !current) return session

  const answerState: 'correct' | 'incorrect' =
    choice !== null && isCorrectAnswer(current.question, choice) ? 'correct' : 'incorrect'

  const cards = session.cards.map((c, index) =>
    index === session.currentIndex
      ? { ...c, questions: c.questions.map((q, qi) => (qi === 0 ? { ...q, revealed: true, answerState } : q)) }
      : c
  )

  return { ...session, cards, score: scoredCards(cards) }
}

/** Flip the current card face-up without scoring (read-aloud / card game mode). */
export function revealCurrentCard(session: GameSession): GameSession {
  const card = currentCard(session)
  if (!card) return session
  const cards = session.cards.map((c, index) =>
    index === session.currentIndex
      ? { ...c, questions: c.questions.map((q, qi) => (qi === 0 ? { ...q, revealed: true } : q)) }
      : c
  )
  return { ...session, cards }
}

/** Move to the next card; past the last one the session finishes. */
export function advanceSession(session: GameSession, now: Date = new Date()): GameSession {
  const next = session.currentIndex + 1
  if (next >= session.cards.length) {
    return { ...session, currentIndex: session.cards.length, status: 'finished', finishedAt: now.toISOString() }
  }
  return { ...session, currentIndex: next }
}

/**
 * Step back one card — free navigation, so the table can go back and re-read a
 * card. A no-op on the first card. Stepping back off a finished session
 * reopens it on its last card so a verdict can be corrected.
 */
export function previousCard(session: GameSession): GameSession {
  if (session.cards.length === 0) return session
  const at = Math.min(session.currentIndex, session.cards.length) - 1
  if (at < 0) return session
  if (at === session.currentIndex && session.status === 'playing') return session
  return { ...session, currentIndex: at, status: 'playing', finishedAt: null }
}

/** Answered-correctly count vs cards played. */
export function sessionProgress(session: GameSession): { answered: number, total: number, score: number } {
  const answered = session.cards.filter(card => card.questions.some(q => q.answerState !== 'unanswered')).length
  return { answered, total: session.cards.length, score: session.score }
}
