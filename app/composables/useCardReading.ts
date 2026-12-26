import type { CardMark, GameSession, QuestionDifficulty, ReaderMode } from '~/types/game'
import {
  answererFor,
  createCardReadingSession,
  finishSession,
  goToCard,
  isDeckComplete,
  nextCard,
  playerTallies,
  prevCard,
  readerFor,
  revealAnswer,
  roundOfCard,
  scoreSummary,
  setMark
} from '~~/layers/trivia/app/utils/card-reading'

/** What the setup screen hands over. */
export interface CardReadingConfig {
  difficulty: QuestionDifficulty | 'all'
  /** Questions per card (one round). */
  count: number
  /** Rounds/cards to deal. */
  rounds: number
  players: { name: string }[]
  readerMode: ReaderMode
}

/**
 * Card-reading session state. Shares the same shape as `useGame()`'s session
 * slot (useState) so a client-side navigation away and back keeps the deck
 * where the table left it; every rule lives in the card-reading engine.
 */
export function useCardReading() {
  const { questions } = useQuestions()

  const session = useState<GameSession | null>('gg-card-reading-session', () => null)
  const config = useState<CardReadingConfig | null>('gg-card-reading-config', () => null)

  const card = computed(() => session.value?.cards[session.value.currentIndex])
  const mark = computed<CardMark>(() => session.value?.marks[session.value.currentIndex] ?? null)
  const revealed = computed(() => session.value?.revealed ?? false)
  const total = computed(() => session.value?.cards.length ?? 0)
  const summary = computed(() => session.value
    ? scoreSummary(session.value)
    : { total: 0, correct: 0, wrong: 0, unanswered: 0 })
  const tallies = computed(() => (session.value ? playerTallies(session.value) : []))
  const complete = computed(() => (session.value ? isDeckComplete(session.value) : false))
  const reader = computed(() => (session.value ? readerFor(session.value) : undefined))
  const answerer = computed(() => (session.value ? answererFor(session.value) : undefined))
  const round = computed(() => session.value && session.value.cards.length
    ? roundOfCard(session.value, session.value.currentIndex)
    : 1)

  /** Deal a fresh session from the question bank. */
  function start(options: CardReadingConfig) {
    const normalised: CardReadingConfig = {
      difficulty: options.difficulty ?? 'all',
      count: options.count ?? 10,
      rounds: options.rounds ?? 1,
      players: options.players.length > 0 ? options.players : [{ name: 'Player 1' }],
      readerMode: options.readerMode ?? 'rotate'
    }
    config.value = normalised
    session.value = createCardReadingSession(questions.value, normalised)
  }

  /** Same players, same settings, freshly shuffled deck. */
  function playAgain() {
    if (config.value) start(config.value)
  }

  function goTo(index: number) {
    if (session.value) session.value = goToCard(session.value, index)
  }

  function next() {
    if (session.value) session.value = nextCard(session.value)
  }

  function prev() {
    if (session.value) session.value = prevCard(session.value)
  }

  function reveal(value = true) {
    if (session.value) session.value = revealAnswer(session.value, value)
  }

  function setVerdict(value: CardMark, index?: number) {
    if (session.value) session.value = setMark(session.value, value, index)
  }

  function finish() {
    if (session.value) session.value = finishSession(session.value)
  }

  /** Drop the session and head back to setup. */
  function clear() {
    session.value = null
    config.value = null
  }

  return {
    session,
    config,
    card,
    mark,
    revealed,
    total,
    summary,
    tallies,
    complete,
    reader,
    answerer,
    round,
    start,
    playAgain,
    goTo,
    next,
    prev,
    reveal,
    setVerdict,
    finish,
    clear
  }
}
