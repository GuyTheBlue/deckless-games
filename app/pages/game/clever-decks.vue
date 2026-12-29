<script setup lang="ts">
import type { GameSession, GameType } from '~/types/game'
import type { CardReadingConfig } from '~/composables/useCardReading'
import { activePlayerColours } from '~~/layers/trivia/app/utils/card-reading-settings'
import type { CardReadingSettings } from '~/composables/useCardReadingSettings'
import {
  cardReadingPayload,
  cardReadingResult,
  freePlayPayload,
  freePlayResult,
  resumeCardReading,
  resumeFreePlay
} from '~~/layers/trivia/app/utils/session-records'
import type { ResultWritePayload, SessionMeta, SessionWritePayload } from '~~/layers/trivia/app/utils/session-records'
import type { FreePlaySession } from '~~/layers/trivia/app/utils/free-play'
import { BTN_GHOST, BTN_PRIMARY, MODAL_UI } from '~/utils/nes-ui'

// Card-reading game mode, played one of two ways (the PLAY STYLE setting,
// saved with the deck):
//   ONE FOR ONE — the physical trivia board game model: one card per turn, the
//   reader picks ONE question off it, reads it aloud, reveals the answer, marks
//   it correct/wrong, then moves to the next card. Every mark stays editable.
//   FREE PLAY — user-driven: ONE card sits in the middle, the reader reads as
//   many questions off it as they like, any player answers, marks are per
//   question, turns switch by tapping a player icon, stats per player and a
//   reshuffle at the end of the deck.
// Setup → play → results, with the session held in useState so a trip back to
// the menu does not lose the deck. Game-type settings (play style, player
// order, questions per card, turns, difficulty, player count, colour per
// question slot) are shared across every card-reading game and persisted in
// localStorage.
//
// Every game is persisted to PocketBase as it is played (signed-in players):
// the deal creates one game_sessions row, every change queues a PATCH with the
// pointers + the resume snapshot, and finishing writes the game_results row.
// `/game/clever-decks?session=<id>` (the landing page's RESUME link) rebuilds
// the game from that record.
const config = useRuntimeConfig()

if (config.public.features.trivia === false) {
  throw createError({ statusCode: 404, statusMessage: 'Game not found', fatal: true })
}

// The bank comes from PocketBase; the page paints a loading panel while it is
// on its way and an error panel (with RETRY) if no bank could be loaded at all.
// A `warning` means PocketBase was unreachable and the offline JSON bank is
// playing instead — the game still works, the header says so.
const {
  questions,
  filterQuestions,
  availableTags,
  loading: bankLoading,
  error: bankError,
  warning: bankWarning,
  reload: reloadBank
} = useQuestions()
const {
  settings,
  decks,
  activeDeckId,
  decksWarning,
  decksLoading,
  loadSettings,
  updateSettings,
  resetSettings,
  saveDeck,
  copyDeck,
  deleteDeck,
  updateDeck,
  selectDeck,
  applyDeckById,
  setDeckFavourite
} = useCardReadingSettings()
// The stored settings are read after hydration so SSR paints the defaults.
onMounted(loadSettings)

// "Active deck" is a playing-time state, not a saved preference: the moment
// the player leaves the game page it is dropped, so coming back to the deck
// picker never shows a stale deck preselected. (Client-side navigation keeps
// useState alive across routes, which is exactly why the reset lives here —
// the settings themselves stay, they are the table's saved configuration.)
onBeforeUnmount(() => {
  selectDeck(null)
})
const {
  session,
  card,
  mark,
  marks,
  total,
  summary,
  tallies,
  complete,
  reader,
  answerer,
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
} = useCardReading()
const freePlay = useFreePlay()

/** Which way the table is playing right now (null = no session in flight). */
const playing = useState<GameType | null>('gg-card-reading-playing-type', () => null)

/* -------------------------------------------------------------------------- */
/* PocketBase game sessions — persist every turn, resume, results              */
/* -------------------------------------------------------------------------- */

const route = useRoute()
const router = useRouter()
const {
  activeId: activeSessionId,
  warning: sessionWarning,
  signedIn: sessionsSignedIn,
  begin: beginSession,
  adopt: adoptSession,
  reset: resetSession,
  save: saveSession,
  finish: finishSession,
  abandon: abandonSession,
  flush: flushSessions,
  fetchSession
} = useGameSessions()

/** The deck/difficulty/seat colours the game in play was dealt from (null = nothing tracked). */
const gameMeta = ref<SessionMeta | null>(null)
/** The app-side session id of the deal being persisted (`reading-…` / `freeplay-…` / the record id). */
let trackedSessionId: string | null = null
/** The finished state was already sent (one result row per session). */
let finishedSaved = false
/** A RESUME that could not be rebuilt — shown under the header. */
const resumeNote = ref('')

/**
 * The game open on THIS device: its session record id is mirrored in
 * localStorage (`gg-open-session`) and in the URL (`?session=<id>`) the moment
 * the deal lands, so a refresh mid-game drops straight back into the same game
 * instead of losing the table's progress.
 */
const OPEN_SESSION_KEY = 'gg-open-session'

function rememberOpenSession(id: string) {
  if (!import.meta.client) return
  try {
    window.localStorage.setItem(OPEN_SESSION_KEY, id)
  }
  catch {
    // Private mode / storage disabled — the URL query still carries the id.
  }
}

function forgetOpenSession() {
  if (!import.meta.client) return
  try {
    window.localStorage.removeItem(OPEN_SESSION_KEY)
  }
  catch {
    // nothing to clear
  }
}

function storedOpenSession(): string {
  if (!import.meta.client) return ''
  try {
    return String(window.localStorage.getItem(OPEN_SESSION_KEY) ?? '').trim()
  }
  catch {
    return ''
  }
}

/** The session in play, whichever game type is being played. */
const liveSession = computed<GameSession | FreePlaySession | null>(() => (
  playing.value === 'free-play' ? freePlay.session.value : session.value
))

function sessionPayload(
  active: GameSession | FreePlaySession,
  meta: SessionMeta,
  status?: 'playing' | 'finished' | 'abandoned'
): SessionWritePayload {
  return playing.value === 'free-play'
    ? freePlayPayload(active as FreePlaySession, meta, status)
    : cardReadingPayload(active as GameSession, meta, status)
}

function sessionResult(active: GameSession | FreePlaySession, meta: SessionMeta): ResultWritePayload {
  return playing.value === 'free-play'
    ? freePlayResult(active as FreePlaySession, meta)
    : cardReadingResult(active as GameSession, meta)
}

/**
 * Persist the game on every state change: the deal creates the session row,
 * every later change queues a PATCH carrying the pointers + the resume
 * snapshot, and a finished session goes through finish() ONCE (status +
 * game_results row). A guest (or signed-out player) is a no-op.
 */
function persistLive() {
  if (!sessionsSignedIn.value) return
  const meta = gameMeta.value
  const active = liveSession.value
  if (!meta || !active) return

  if (active.id !== trackedSessionId) {
    // A freshly dealt deck (deal / PLAY AGAIN / RESHUFFLE) is a new game.
    trackedSessionId = active.id
    finishedSaved = false
    beginSession()
  }

  if (active.status === 'finished') {
    if (finishedSaved) return
    finishedSaved = true
    // The game is closed: no open-game pointer survives it (a refresh on the
    // final score still works off ?session=<id> in the URL).
    forgetOpenSession()
    finishSession(sessionPayload(active, meta), sessionResult(active, meta))
    return
  }
  saveSession(sessionPayload(active, meta))
}

watch([() => session.value, () => freePlay.session.value], persistLive)

/**
 * The game open on this device: its record id is written into the URL and
 * localStorage as soon as the deal's POST answers, so a refresh mid-game puts
 * the table straight back into the same game (a signed-in game only).
 */
watch(activeSessionId, (id) => {
  if (!id || !import.meta.client) return
  const active = liveSession.value
  if (!active || active.status === 'finished') return
  rememberOpenSession(id)
  if (String(route.query.session ?? '') !== id) {
    void router.replace({ path: route.path, query: { ...route.query, session: id } })
  }
})

const RESUME_BANK_WAIT_MS = 15000

/** Wait (briefly) for the question bank the resume snapshot is resolved against. */
async function waitForBank() {
  const startedAt = Date.now()
  while (questions.value.length === 0 && bankLoading.value && Date.now() - startedAt < RESUME_BANK_WAIT_MS) {
    await new Promise(resolve => setTimeout(resolve, 50))
  }
}

/**
 * Resume a game from its PocketBase record:
 *   - `/game/clever-decks?session=<id>` (the landing page's RESUME link), and
 *   - a refresh mid-game: the deal mirrors its id into the URL + localStorage,
 *     so a cold load with no query picks the last open game back up.
 * The record is fetched, the snapshot is resolved against the bank and the
 * rebuilt session is installed into the engine that owns that game type.
 */
async function resumeFromQuery() {
  const queryId = String(route.query.session ?? '').trim()
  const storedId = queryId ? '' : storedOpenSession()
  const id = queryId || storedId
  if (!id) {
    dropFinishedSession()
    return
  }
  if (!sessionsSignedIn.value) return

  await waitForBank()
  const record = await fetchSession(id)
  if (!record) {
    if (queryId) resumeNote.value = 'GAME NOT FOUND — IT MAY HAVE BEEN DELETED'
    else forgetOpenSession()
    return
  }
  // A stored pointer only auto-resumes an OPEN game — a finished or abandoned
  // leftover is dropped quietly.
  if (storedId && record.status !== 'playing') {
    forgetOpenSession()
    return
  }
  if (record.status === 'abandoned') {
    forgetOpenSession()
    resumeNote.value = 'THIS GAME WAS ABANDONED — DEAL A NEW ONE'
    return
  }

  if (record.game_type === 'free-play') {
    const resumed = resumeFreePlay(record, questions.value)
    if (!resumed) {
      if (queryId) resumeNote.value = 'THIS GAME CAN NO LONGER BE RESUMED — THE QUESTIONS CHANGED'
      else forgetOpenSession()
      return
    }
    clear()
    playing.value = 'free-play'
    freePlay.restore(resumed.session, resumed.config)
    gameMeta.value = resumed.meta
    trackedSessionId = resumed.session.id
  }
  else {
    const resumed = resumeCardReading(record, questions.value)
    if (!resumed) {
      if (queryId) resumeNote.value = 'THIS GAME CAN NO LONGER BE RESUMED — THE QUESTIONS CHANGED'
      else forgetOpenSession()
      return
    }
    freePlay.clear()
    playing.value = 'one-for-one'
    restore(resumed.session, resumed.config)
    gameMeta.value = resumed.meta
    trackedSessionId = resumed.session.id
  }

  finishedSaved = record.status === 'finished'
  adoptSession(record.id)
  if (record.status === 'playing') rememberOpenSession(record.id)
  else forgetOpenSession()
  showSetup.value = false
}

// The resume link lands here on client-side navigation: read the record after
// hydration (SSR paints the setup screen, as before).
onMounted(async () => {
  void resumeFromQuery()
  // Quick access (`?deck=<id>`) waits for the bank so the setup screen exists
  // before the deck is selected — selecting it while the LOADING panel is up
  // means the setup screen mounts with the id already set and its watcher
  // never sees the change, so the deck card would never open.
  await waitForBank()
  await nextTick()
  void applyDeckFromQuery()
})

/**
 * Quick access from the landing page: `/game/clever-decks?deck=<id>` opens
 * that deck's card view. Custom decks arrive from PocketBase after hydration,
 * so give the deck list a moment to include it before giving up.
 */
async function applyDeckFromQuery() {
  const id = String(route.query.deck ?? '').trim()
  if (!id) return
  const startedAt = Date.now()
  while (!decks.value.some(deck => deck.id === id) && decksLoading.value && Date.now() - startedAt < RESUME_BANK_WAIT_MS) {
    await new Promise(resolve => setTimeout(resolve, 50))
  }
  if (decks.value.some(deck => deck.id === id)) applyDeckById(id)
}

// Re-entering the page with a live session resumes play; a cold load starts
// at setup (also what SSR renders, so the setup screen is crawlable).
const showSetup = ref(!playing.value)

// Coming back from the landing page after a finished game: the in-memory
// session is closed, so show the deck picker again instead of the old score.
function dropFinishedSession() {
  const active = liveSession.value
  if (active && active.status === 'finished') {
    clear()
    freePlay.clear()
    playing.value = null
    showSetup.value = true
  }
}

const phase = computed<'setup' | 'play' | 'over'>(() => {
  if (showSetup.value || !playing.value) return 'setup'
  if (playing.value === 'free-play') return freePlay.session.value ? 'play' : 'setup'
  if (!session.value) return 'setup'
  if (session.value.status === 'finished') return 'over'
  return 'play'
})

const counts = computed(() => ({
  all: questions.value.length,
  easy: filterQuestions({ difficulty: 'easy' }).length,
  medium: filterQuestions({ difficulty: 'medium' }).length,
  hard: filterQuestions({ difficulty: 'hard' }).length
}))

const answererName = computed(() => {
  if (!session.value || session.value.players.length < 2) return null
  return answerer.value?.name ?? null
})

/**
 * In-game title: the custom game name when the table gave one, otherwise the
 * deck the game was dealt from. Empty on the setup screen (no game in play).
 */
const gameTitle = computed(() => {
  if (phase.value === 'setup') return ''
  const active = liveSession.value
  const custom = active ? String((active as { name?: string }).name ?? '').trim() : ''
  if (custom) return custom
  return String(gameMeta.value?.deckName ?? '').trim()
})

const subtitle = computed(() => {
  if (phase.value === 'setup' || !playing.value) return 'READ IT OUT LOUD · REVEAL · MARK IT'
  if (playing.value === 'free-play') {
    const live = freePlay.session.value
    if (!live) return 'FREE PLAY'
    if (live.status === 'finished') return 'FREE PLAY · DECK COMPLETE'
    const seats = live.players.length === 1 ? 'SOLO' : `${live.players.length} PLAYERS`
    return `${seats} · FREE PLAY · CARD ${live.currentIndex + 1} OF ${live.cards.length}`
  }
  if (!session.value) return 'READ IT OUT LOUD · REVEAL · MARK IT'
  if (phase.value === 'over') return 'FINAL SCORE'
  const seats = session.value.players.length === 1 ? 'SOLO' : `${session.value.players.length} PLAYERS`
  return `${seats} · CARD ${session.value.currentIndex + 1} OF ${session.value.cards.length}`
})

function onStart(payload: CardReadingConfig) {
  const gameType = settings.value.gameType
  playing.value = gameType

  // The session's meta: which deck it came from + the difficulty and seat
  // colours the record's snapshot needs (the dealt session cannot know them).
  const deck = decks.value.find(entry => entry.id === activeDeckId.value)
  gameMeta.value = {
    deckId: activeDeckId.value,
    deckName: deck?.name ?? '',
    difficulty: payload.difficulty,
    slotTags: payload.slotTags,
    playerColours: activePlayerColours(settings.value)
  }
  trackedSessionId = null
  finishedSaved = false
  beginSession()

  if (gameType === 'free-play') {
    // Free Play keeps its own session slot; drop any stale One for One deal.
    clear()
    const colours = activePlayerColours(settings.value)
    freePlay.start({
      name: payload.name ?? '',
      difficulty: payload.difficulty,
      questionsPerCard: payload.questionsPerCard,
      turns: payload.turns,
      colours: payload.colours,
      slotTags: payload.slotTags,
      slotTitles: payload.slotTitles,
      players: payload.players.map((player, index) => ({ name: player.name, colour: colours[index] })),
      playerOrder: settings.value.playerOrder
    })
  }
  else {
    freePlay.clear()
    start({ ...payload, name: payload.name ?? '' })
  }
  showSetup.value = false
}

// Every settings tweak the setup screen reports is written straight through to
// localStorage (game-type-level, so the next card-reading game starts here too).
function onSettingsUpdate(next: CardReadingSettings) {
  updateSettings(next)
}

/** The deck the setup screen is currently on (null = hand-made settings). */
function onDeckApplied(id: string | null) {
  selectDeck(id)
}

function onSaveDeck(form: { name: string, description: string }) {
  saveDeck(form)
}

function onNewDeck(form: { name: string, description: string }) {
  resetSettings()
  saveDeck(form)
}

/**
 * COPY & EDIT (or DUPLICATE): a brand-new, independent deck built from the
 * SOURCE deck's own settings + mode — never from the table's live settings.
 */
function onCopyDeck(sourceId: string, form: { name: string, description: string }) {
  copyDeck(sourceId, form)
}

function onDeleteDeck(id: string) {
  deleteDeck(id)
}

/** SAVE over a custom deck in place (rename + description + current settings). */
function onUpdateDeck(id: string, form: { name: string, description: string }) {
  updateDeck(id, form)
}

/** Star / unstar a custom deck as a golden deck (landing page quick access). */
function onFavouriteDeck(id: string, favourite: boolean) {
  setDeckFavourite(id, favourite)
}

/** A deck that opens another play page (the multiple-choice deck) — go there. */
function onPlayRoute(route: string) {
  navigateTo(route)
}

function onPlayAgain() {
  playAgain()
  showSetup.value = false
}

/** The table asked to leave the game (EXIT or NEW GAME). */
const exitDialog = ref(false)
/** What to do once the save question is answered. */
const pendingLeave = ref<'exit' | 'new-game'>('exit')

/** A signed-in game is still open (not finished) — worth asking about. */
function hasOpenGame(): boolean {
  const active = liveSession.value
  return Boolean(gameMeta.value && active && active.status !== 'finished' && sessionsSignedIn.value)
}

// EXIT — leaving the game in flight asks SAVE GAME?: SAVE keeps it on the
// CONTINUE list (status playing, resumable), DON'T SAVE marks it abandoned.
function requestExit() {
  if (hasOpenGame()) {
    pendingLeave.value = 'exit'
    exitDialog.value = true
    return
  }
  void leaveGame('exit', false)
}

// NEW GAME mid-game leaves the current game too — same save question; a
// finished game goes straight back to the deck picker.
function requestNewGame() {
  if (hasOpenGame()) {
    pendingLeave.value = 'new-game'
    exitDialog.value = true
    return
  }
  void leaveGame('new-game', false)
}

/**
 * Leave the game in flight and wait for the write to land before the screen
 * changes: SAVE writes status `playing` (resumable), DON'T SAVE writes
 * status `abandoned` (off the CONTINUE list). The deck itself is never touched.
 */
async function leaveGame(action: 'exit' | 'new-game', save: boolean) {
  const meta = gameMeta.value
  const active = liveSession.value
  if (meta && active && active.status !== 'finished' && sessionsSignedIn.value) {
    if (save) saveSession(sessionPayload(active, meta, 'playing'))
    else abandonSession(sessionPayload(active, meta, 'abandoned'))
    await flushSessions()
  }
  forgetOpenSession()
  gameMeta.value = null
  trackedSessionId = null
  finishedSaved = false
  resetSession()
  clear()
  freePlay.clear()
  playing.value = null
  showSetup.value = true
  if (action === 'exit') {
    await navigateTo('/')
  }
  else if (route.query.session) {
    await router.replace({ path: route.path, query: {} })
  }
}

function saveAndLeave() {
  const action = pendingLeave.value
  exitDialog.value = false
  void leaveGame(action, true)
}

function discardAndLeave() {
  const action = pendingLeave.value
  exitDialog.value = false
  void leaveGame(action, false)
}

function onGoTo(index: number) {
  goTo(index)
}

usePageSeo({
  title: CLEVER_DECKS_PAGE_TITLE,
  description: CLEVER_DECKS_DESCRIPTION
})

// schema.org Game for Clever Decks (kanban:t_9a32987c@deckless-games) — pairs with
// the site-wide WebApplication JSON-LD injected in app.vue.
const origin = useSiteOrigin()
useHead({
  script: [
    {
      key: 'jsonld-game-clever-decks',
      type: 'application/ld+json',
      innerHTML: serializeJsonLd(buildCleverDecksGameJsonLd(origin))
    }
  ]
})
</script>

<template>
  <div class="gg-cr">
    <header class="gg-cr__head">
      <h1 class="gg-cr__title font-pixel">
        CLEVER DECKS
      </h1>
      <p v-if="gameTitle" class="gg-cr__game font-pixel" data-game-name>
        {{ gameTitle }}
      </p>
      <p class="gg-cr__sub font-pixel">
        {{ subtitle }}
      </p>
    </header>

    <p v-if="bankWarning" class="gg-cr__sub font-pixel" :title="bankWarning">
      OFFLINE QUESTION BANK — POCKETBASE UNAVAILABLE
    </p>

    <p v-if="decksWarning" class="gg-cr__sub font-pixel" data-decks-warning :title="decksWarning">
      {{ decksWarning }}
    </p>

    <p v-if="sessionWarning" class="gg-cr__sub font-pixel" data-sessions-warning :title="sessionWarning">
      {{ sessionWarning }}
    </p>

    <p v-if="resumeNote" class="gg-cr__sub font-pixel" data-resume-note>
      {{ resumeNote }}
    </p>

    <UiPixelPanel v-if="bankLoading" accent="cyan" class="gg-cr__over">
      <p class="gg-cr__over-sub font-pixel gg-blink">
        LOADING QUESTIONS...
      </p>
    </UiPixelPanel>

    <UiPixelPanel v-else-if="bankError" accent="yellow" class="gg-cr__over">
      <h2 class="gg-cr__over-title font-pixel">
        QUESTIONS UNAVAILABLE
      </h2>
      <p class="gg-cr__over-sub font-pixel">
        {{ bankError }}
      </p>
      <div class="gg-cr__actions">
        <button type="button" class="gg-cr__btn gg-cr__btn--primary font-pixel" @click="reloadBank()">
          TRY AGAIN
        </button>
      </div>
    </UiPixelPanel>

    <CardReadingSetup
      v-else-if="phase === 'setup'"
      :counts="counts"
      :settings="settings"
      :questions="questions"
      :tags="availableTags"
      :decks="decks"
      :active-deck-id="activeDeckId"
      @start="onStart"
      @update:settings="onSettingsUpdate"
      @reset-settings="resetSettings"
      @deck-applied="onDeckApplied"
      @save-deck="onSaveDeck"
      @new-deck="onNewDeck"
      @copy-deck="onCopyDeck"
      @update-deck="onUpdateDeck"
      @delete-deck="onDeleteDeck"
      @favourite-deck="onFavouriteDeck"
      @play-route="onPlayRoute"
    />

    <FreePlayBoard
      v-else-if="phase === 'play' && playing === 'free-play'"
      @new-game="requestNewGame"
      @exit="requestExit"
    />

    <div v-else-if="phase === 'play' && playing === 'one-for-one' && session && card" class="gg-cr__table">
      <div class="gg-cr__main">
        <CardReadingCard
          :card="card"
          :index="session.currentIndex"
          :total="total"
          :mark="mark"
          :marks="marks"
          :reader-name="reader?.name ?? 'You'"
          :answerer-name="answererName"
          :colours="session.colours"
          :titles="session.slotTitles"
          @reveal="reveal(true)"
          @hide="reveal(false)"
          @mark="setVerdict"
          @pick="pick"
        />

        <CardReadingNavigator
          compact
          :cards="session.cards"
          :current-index="session.currentIndex"
          :colours="session.colours"
          @go="onGoTo"
          @prev="prev"
          @next="next"
        />
      </div>

      <aside class="gg-cr__side">
        <CardReadingScoreboard
          large
          :summary="summary"
          :tallies="tallies"
          :reader-id="reader?.id ?? null"
        />

        <button
          v-if="complete"
          type="button"
          class="gg-cr__btn gg-cr__btn--primary font-pixel"
          @click="finish"
        >
          SEE FINAL SCORE
        </button>

        <button
          type="button"
          class="gg-cr__btn gg-cr__btn--ghost font-pixel"
          data-exit-game
          aria-label="Exit game"
          @click="requestExit"
        >
          EXIT
        </button>

        <button type="button" class="gg-cr__btn gg-cr__btn--ghost font-pixel" @click="requestNewGame">
          NEW GAME
        </button>
      </aside>
    </div>

    <UiPixelPanel v-else-if="phase === 'over'" accent="yellow" class="gg-cr__over">
      <h2 class="gg-cr__over-title font-pixel">
        GAME OVER
      </h2>
      <p class="gg-cr__final font-pixel">
        {{ summary.correct }} / {{ summary.total }} CORRECT
      </p>
      <p class="gg-cr__over-sub font-pixel">
        {{ summary.wrong }} WRONG · {{ summary.unanswered }} UNANSWERED
      </p>

      <ul v-if="tallies.length" class="gg-cr__results">
        <li v-for="tally in tallies" :key="tally.playerId" class="gg-cr__result">
          <span class="gg-cr__result-name font-pixel">{{ tally.name }}</span>
          <span class="gg-cr__result-score font-pixel">
            {{ tally.correct }} CORRECT · {{ tally.wrong }} WRONG
          </span>
        </li>
      </ul>

      <div class="gg-cr__actions">
        <button type="button" class="gg-cr__btn gg-cr__btn--primary font-pixel" @click="onPlayAgain">
          PLAY AGAIN
        </button>
        <button type="button" class="gg-cr__btn gg-cr__btn--ghost font-pixel" @click="requestNewGame">
          NEW SETUP
        </button>
        <NuxtLink to="/" class="gg-cr__btn gg-cr__btn--ghost font-pixel">
          MENU
        </NuxtLink>
      </div>
    </UiPixelPanel>

    <!-- Leaving a game in flight: SAVE GAME? -->
    <UModal v-model:open="exitDialog" :ui="MODAL_UI">
      <template #header>
        <h2 class="gg-cr__over-title font-pixel" data-exit-dialog>
          SAVE GAME?
        </h2>
      </template>
      <template #body>
        <p class="gg-cr__over-sub font-pixel">
          SAVE THIS GAME SO YOU CAN PICK IT UP LATER? DON'T SAVE MARKS IT ABANDONED.
        </p>
      </template>
      <template #footer>
        <div class="gg-cr__actions">
          <UButton
            class="font-pixel"
            data-exit-save
            :ui="{ base: BTN_PRIMARY }"
            label="SAVE"
            @click="saveAndLeave"
          />
          <UButton
            class="font-pixel"
            data-exit-discard
            :ui="{ base: BTN_GHOST }"
            label="DON'T SAVE"
            @click="discardAndLeave"
          />
          <UButton
            class="font-pixel"
            data-exit-cancel
            :ui="{ base: BTN_GHOST }"
            label="CANCEL"
            @click="exitDialog = false"
          />
        </div>
      </template>
    </UModal>
  </div>
</template>

<style scoped>
.gg-cr {
  display: flex;
  flex-direction: column;
  gap: 1.25rem;
  padding: 1.25rem 1rem 2.5rem;
  width: 100%;
  margin: 0 auto;
}

.gg-cr__head {
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
  text-align: center;
}

.gg-cr__title {
  font-size: clamp(1rem, 5vw, 1.6rem);
  letter-spacing: 0.08em;
  color: var(--color-nes-yellow);
  text-shadow: 3px 3px 0 var(--color-nes-black);
}

.gg-cr__sub {
  font-size: 8px;
  letter-spacing: 0.12em;
  color: var(--color-nes-cyan);
}

.gg-cr__game {
  font-size: 10px;
  letter-spacing: 0.1em;
  color: var(--color-nes-white);
  text-transform: uppercase;
}

/* Mobile: one column, card first, scoreboard + controls below. */
.gg-cr__table {
  display: flex;
  flex-direction: column;
  gap: 1.25rem;
  width: 100%;
}

.gg-cr__main,
.gg-cr__side {
  display: flex;
  flex-direction: column;
  gap: 1rem;
  min-width: 0;
}

.gg-cr__over {
  display: flex;
  flex-direction: column;
  gap: 0.9rem;
  padding: 1.75rem 1.25rem;
  text-align: center;
  max-width: 40rem;
  margin: 0 auto;
  width: 100%;
}

.gg-cr__over-title {
  font-size: 1rem;
  letter-spacing: 0.14em;
  color: var(--color-nes-yellow);
}

.gg-cr__final {
  font-size: clamp(1rem, 5vw, 1.4rem);
  color: var(--color-nes-cyan);
}

.gg-cr__over-sub {
  font-size: 8px;
  letter-spacing: 0.1em;
  color: var(--color-nes-white);
}

.gg-cr__results {
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
  margin: 0.5rem 0 0;
  padding: 0.9rem 0 0;
  list-style: none;
  border-top: 3px solid color-mix(in srgb, var(--color-nes-cyan) 35%, transparent);
}

.gg-cr__result {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 0.5rem;
  text-align: left;
}

.gg-cr__result-name {
  font-size: 9px;
  color: var(--color-nes-white);
}

.gg-cr__result-score {
  font-size: 8px;
  color: var(--color-nes-cyan);
}

.gg-cr__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.75rem;
  justify-content: center;
  margin-top: 0.75rem;
}

.gg-cr__btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 52px;
  font-size: 10px;
  letter-spacing: 0.1em;
  text-decoration: none;
  padding: 0.75rem 1rem;
  border: 3px solid var(--color-nes-black);
  cursor: pointer;
}

.gg-cr__btn--primary {
  color: var(--color-nes-black);
  background: var(--color-nes-yellow);
  box-shadow: 4px 4px 0 0 var(--color-nes-cyan);
}

.gg-cr__btn--ghost {
  color: var(--color-nes-white);
  background: transparent;
  border-color: var(--color-nes-cyan);
  box-shadow: 4px 4px 0 0 color-mix(in srgb, var(--color-nes-cyan) 30%, transparent);
}

.gg-cr__btn:hover,
.gg-cr__btn:focus-visible {
  transform: translate(-2px, -2px);
  outline: none;
  box-shadow: 6px 6px 0 0 var(--color-nes-cyan);
}

/* Desktop: board-game layout — card + navigator on the table, scoreboard docked. */
@media (min-width: 900px) {
  .gg-cr {
    padding: 2rem 1.5rem 3rem;
    max-width: 68rem;
  }

  .gg-cr__table {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 20rem;
    align-items: start;
    gap: 1.5rem;
  }

  .gg-cr__side {
    position: sticky;
    top: 1.25rem;
  }
}
</style>
