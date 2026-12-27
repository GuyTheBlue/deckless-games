import type { GameSession, QuestionDifficulty, QuestionType } from '~/types/game'
import { gameQuestionType } from '~/utils/games'

export interface StartGameOptions {
  count?: number
  difficulty?: QuestionDifficulty | 'all'
  /** Question format to deal; defaults to what the game deals (see gameQuestionType). */
  type?: QuestionType | 'all'
}

/**
 * One game session, state held in Nuxt's shared useState so the play page can
 * survive client-side navigation and react to answers.
 *
 * All the rules live in the trivia layer (layers/trivia/app/utils/trivia-engine.ts)
 * and are auto-imported; this composable is the reactive wrapper around them.
 */
export function useGame(gameId: string) {
  const session = useState<GameSession | null>(`gg-session-${gameId}`, () => null)
  const { filterQuestions } = useQuestions()

  const card = computed(() => (session.value ? currentCard(session.value) : undefined))
  const progress = computed(() => (session.value ? sessionProgress(session.value) : { answered: 0, total: 0, score: 0 }))
  const isPlaying = computed(() => session.value?.status === 'playing')
  const isFinished = computed(() => session.value?.status === 'finished')

  /** Deal a fresh session from the question bank (only this game's format). */
  function start(options: StartGameOptions = {}): GameSession {
    const pool = filterQuestions({
      difficulty: options.difficulty ?? 'all',
      type: options.type ?? gameQuestionType(gameId)
    })
    const picked = pickQuestions(pool, options.count ?? 10)
    session.value = createSession(gameId, picked)
    return session.value
  }

  /** Score the card in play (null = no answer given). */
  function answer(choice: string | null) {
    if (!session.value || session.value.status !== 'playing') return
    session.value = answerCurrentCard(session.value, choice)
  }

  /** Flip the current card face-up without scoring. */
  function reveal() {
    if (!session.value || session.value.status !== 'playing') return
    session.value = revealCurrentCard(session.value)
  }

  /** Deal the next card; finishes the session after the last one. */
  function next() {
    if (!session.value || session.value.status !== 'playing') return
    session.value = advanceSession(session.value)
  }

  /**
   * Step back to the previous card (free navigation). Works on a finished
   * session too: it reopens on the last card so a verdict can be corrected.
   */
  function back() {
    if (!session.value) return
    session.value = previousCard(session.value)
  }

  function end() {
    if (!session.value) return
    session.value = { ...session.value, status: 'finished', finishedAt: new Date().toISOString() }
  }

  return { session, card, progress, isPlaying, isFinished, start, answer, reveal, next, back, end }
}
