import type { AnswersPerCard, CardMark, GameSession, Question, QuestionDifficulty, ReaderMode } from '~/types/game'
import {
  DEFAULT_QUESTIONS_PER_CARD,
  DEFAULT_TURNS,
  answererFor,
  createCardReadingSession,
  finishSession,
  goToCard,
  isDeckComplete,
  markOfCard,
  marksOfCard,
  nextCard,
  pickQuestion,
  pickedQuestionOf,
  playerTallies,
  prevCard,
  readerFor,
  revealAnswer,
  scoreSummary,
  setMark,
  turnOfCard
} from '~~/layers/trivia/app/utils/card-reading'

/** What the setup screen hands over. */
export interface CardReadingConfig {
  /** Optional custom game name given at deal time ('' = none). */
  name?: string
  difficulty: QuestionDifficulty | 'all'
  /** X — questions per card. */
  questionsPerCard: number
  /** N — turns to deal; one turn is one card. */
  turns: number
  /** How many answers a card takes: 'single' (one mark per card) or 'multiple' (every question). */
  answersPerCard?: AnswersPerCard
  /** Colour per question slot, index 0 = slot 1 (Q1). */
  colours?: string[]
  /** Tag filter per question slot, index 0 = slot 1 (Q1); [] = any question. */
  slotTags?: string[][]
  /** Optional title (label) per question slot, index 0 = slot 1 (Q1); '' = none. */
  slotTitles?: string[]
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

  /** The card in play — one card = one turn. */
  const card = computed(() => session.value?.cards[session.value.currentIndex])
  /** Index of the ONE question picked off the card in play (null until picked). */
  const pickedIndex = computed(() => card.value?.pickedQuestionIndex ?? null)
  /** The question the reader picked to read this turn. */
  const question = computed<Question | undefined>(() => pickedQuestionOf(card.value)?.question)
  /** The turn's verdict — one mark per card, stamped on its picked question. */
  const mark = computed<CardMark>(() => markOfCard(card.value))
  /** A verdict per question on the card in play (multiple-answers mode marks more than one). */
  const marks = computed<CardMark[]>(() => marksOfCard(card.value))
  const revealed = computed(() => session.value?.revealed ?? false)
  /** Cards dealt = turns. */
  const total = computed(() => session.value?.cards.length ?? 0)
  const summary = computed(() => session.value
    ? scoreSummary(session.value)
    : { total: 0, correct: 0, wrong: 0, unanswered: 0 })
  const tallies = computed(() => (session.value ? playerTallies(session.value) : []))
  const complete = computed(() => (session.value ? isDeckComplete(session.value) : false))
  const reader = computed(() => (session.value ? readerFor(session.value) : undefined))
  const answerer = computed(() => (session.value ? answererFor(session.value) : undefined))
  /** 1-based turn in play (one card = one turn). */
  const turn = computed(() => (session.value && session.value.cards.length
    ? turnOfCard(session.value, session.value.currentIndex)
    : 1))

  /** Deal a fresh session from the question bank. */
  function start(options: CardReadingConfig) {
    const normalised: CardReadingConfig = {
      name: options.name ?? '',
      difficulty: options.difficulty ?? 'all',
      questionsPerCard: options.questionsPerCard ?? DEFAULT_QUESTIONS_PER_CARD,
      turns: options.turns ?? DEFAULT_TURNS,
      answersPerCard: options.answersPerCard === 'multiple' ? 'multiple' : 'single',
      colours: options.colours,
      slotTags: options.slotTags,
      slotTitles: options.slotTitles,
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

  /**
   * Pick a game back up: install a session rebuilt from PocketBase (the
   * resume mapping in session-records.ts) plus the config PLAY AGAIN re-deals
   * from. The session arrives fully marked, so every rule — reader rotation,
   * navigation, score — reads straight off it.
   */
  function restore(restored: GameSession, restoredConfig: CardReadingConfig | null) {
    session.value = restored
    config.value = restoredConfig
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

  /** Pick the ONE question to read off the card in play. */
  function pick(index: number) {
    if (session.value) session.value = pickQuestion(session.value, index)
  }

  function reveal(value = true) {
    if (session.value) session.value = revealAnswer(session.value, value)
  }

  function setVerdict(value: CardMark, cardIndex?: number) {
    if (session.value) session.value = setMark(session.value, value, cardIndex)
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
    pickedIndex,
    question,
    mark,
    marks,
    revealed,
    total,
    summary,
    tallies,
    complete,
    reader,
    answerer,
    turn,
    start,
    playAgain,
    restore,
    goTo,
    next,
    prev,
    pick,
    reveal,
    setVerdict,
    finish,
    clear
  }
}
