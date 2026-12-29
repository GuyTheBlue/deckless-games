import type { CardMark, PlayerOrder, QuestionDifficulty } from '~/types/game'
import {
  answererOf,
  answeredQuestions,
  createFreePlaySession,
  freePlayCard,
  currentQuestion,
  endTurn as endTurnIn,
  freePlayFinish,
  freePlayMark,
  freePlayGoToCard,
  goToQuestion,
  freePlayComplete,
  isLastCard,
  markQuestion,
  nextAnswererIndex,
  freePlayNextCard,
  nextQuestion,
  playerStats,
  freePlayPrevCard,
  prevQuestion,
  readerOf,
  freePlayReveal,
  sessionSummary,
  setAnswerer,
  setReader,
  totalQuestions
} from '~~/layers/trivia/app/utils/free-play'
import type { FreePlayPlayer, FreePlaySession } from '~~/layers/trivia/app/utils/free-play'

/** What the setup screen hands over for a Free Play run. */
export interface FreePlayConfig {
  /** Optional custom game name given at deal time ('' = none). */
  name?: string
  difficulty: QuestionDifficulty | 'all'
  /** X — questions per card. */
  questionsPerCard: number
  /** N — cards to deal. */
  turns: number
  /** Colour per question slot, index 0 = slot 1 (Q1). */
  colours?: string[]
  /** Tag filter per question slot, index 0 = slot 1 (Q1); [] = any question. */
  slotTags?: string[][]
  /** Optional title (label) per question slot, index 0 = slot 1 (Q1); '' = none. */
  slotTitles?: string[]
  /** Who is at the table — the colour is each player's own choice. */
  players: { name: string, colour?: string }[]
  /** Index of the player who reads first. */
  readerIndex?: number
  /** Order walked when a turn is ended (preselects the next answerer). */
  playerOrder?: PlayerOrder
}

/**
 * Free Play session state — the user-driven game type: one card in the middle,
 * manual turn switching, per-question marks, per-player stats. Every rule
 * lives in the free-play engine; this only holds the session in useState so a
 * trip back to the menu does not lose the deck, and keeps the config so the
 * same deck can be reshuffled at the end.
 */
export function useFreePlay() {
  const { questions } = useQuestions()

  const session = useState<FreePlaySession | null>('gg-free-play-session', () => null)
  const config = useState<FreePlayConfig | null>('gg-free-play-config', () => null)

  /** The single card in the middle. */
  const card = computed(() => (session.value ? freePlayCard(session.value) : undefined))
  /** The question in play on that card. */
  const question = computed(() => (session.value ? currentQuestion(session.value) : undefined))
  const mark = computed<CardMark>(() => freePlayMark(question.value))
  const revealed = computed(() => question.value?.revealed ?? false)
  /** 0-based indexes of the card and question in play. */
  const cardIndex = computed(() => session.value?.currentIndex ?? 0)
  const questionIndex = computed(() => session.value?.questionIndex ?? 0)
  /** How many questions the card in the middle holds. */
  const questionCount = computed(() => card.value?.questions.length ?? 0)
  const cardsTotal = computed(() => session.value?.cards.length ?? 0)
  const onLastCard = computed(() => (session.value ? isLastCard(session.value) : false))
  const reader = computed(() => (session.value ? readerOf(session.value) : undefined))
  const answerer = computed(() => (session.value ? answererOf(session.value) : undefined))
  /** Who answers next when END TURN is pressed — the tile the UI highlights. */
  const nextAnswerer = computed<FreePlayPlayer | undefined>(() => {
    if (!session.value) return undefined
    return session.value.players[nextAnswererIndex(session.value)]
  })
  const stats = computed(() => (session.value ? playerStats(session.value) : []))
  const summary = computed(() => (session.value
    ? sessionSummary(session.value)
    : { questions: 0, asked: 0, correct: 0, wrong: 0, unanswered: 0 }))
  const complete = computed(() => (session.value ? freePlayComplete(session.value) : false))
  const questionsAsked = computed(() => (session.value ? answeredQuestions(session.value) : 0))
  const questionsTotal = computed(() => (session.value ? totalQuestions(session.value) : 0))
  const finished = computed(() => session.value?.status === 'finished')

  /** Deal a fresh Free Play session from the question bank. */
  function start(options: FreePlayConfig) {
    const normalised: FreePlayConfig = {
      name: options.name ?? '',
      difficulty: options.difficulty ?? 'all',
      questionsPerCard: options.questionsPerCard,
      turns: options.turns,
      colours: options.colours,
      slotTags: options.slotTags,
      slotTitles: options.slotTitles,
      players: options.players.length > 0 ? options.players : [{ name: 'Player 1' }],
      readerIndex: options.readerIndex,
      playerOrder: options.playerOrder ?? 'default'
    }
    config.value = normalised
    session.value = createFreePlaySession(questions.value, normalised)
  }

  /** Same deck, same setup, freshly shuffled (the RESHUFFLE at the end of a deck). */
  function reshuffle() {
    if (config.value) start(config.value)
  }

  /**
   * Pick a game back up: install a session rebuilt from PocketBase (see
   * resumeFreePlay in session-records.ts) plus the config RESHUFFLE re-deals
   * from — same seats, same colours, same order.
   */
  function restore(restored: FreePlaySession, restoredConfig: FreePlayConfig | null) {
    session.value = restored
    config.value = restoredConfig
  }

  /** Tap a player icon → that player becomes the answerer (manual turn switching). */
  function selectAnswerer(index: number) {
    if (session.value) session.value = setAnswerer(session.value, index)
  }

  /** Any player can be the reader — the user selects who reads. */
  function selectReader(index: number) {
    if (session.value) session.value = setReader(session.value, index)
  }

  /** END TURN: the answerer walks on in the player order and the card resets to Q1. */
  function endTurn() {
    if (session.value) session.value = endTurnIn(session.value)
  }

  function goTo(index: number) {
    if (session.value) session.value = freePlayGoToCard(session.value, index)
  }

  function nextCardAction() {
    if (session.value) session.value = freePlayNextCard(session.value)
  }

  function prevCardAction() {
    if (session.value) session.value = freePlayPrevCard(session.value)
  }

  function goToQuestionAt(index: number) {
    if (session.value) session.value = goToQuestion(session.value, index)
  }

  function nextQuestionAction() {
    if (session.value) session.value = nextQuestion(session.value)
  }

  function prevQuestionAction() {
    if (session.value) session.value = prevQuestion(session.value)
  }

  function reveal(value = true) {
    if (session.value) session.value = freePlayReveal(session.value, value)
  }

  function setVerdict(value: CardMark) {
    if (session.value) session.value = markQuestion(session.value, value)
  }

  function finish() {
    if (session.value) session.value = freePlayFinish(session.value)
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
    question,
    mark,
    revealed,
    cardIndex,
    questionIndex,
    questionCount,
    cardsTotal,
    onLastCard,
    reader,
    answerer,
    nextAnswerer,
    stats,
    summary,
    complete,
    questionsAsked,
    questionsTotal,
    finished,
    start,
    reshuffle,
    restore,
    selectAnswerer,
    selectReader,
    endTurn,
    goTo,
    nextCard: nextCardAction,
    prevCard: prevCardAction,
    goToQuestion: goToQuestionAt,
    nextQuestion: nextQuestionAction,
    prevQuestion: prevQuestionAction,
    reveal,
    setVerdict,
    finish,
    clear
  }
}
