<script setup lang="ts">
import type { GameType } from '~/types/game'
import type { CardReadingConfig } from '~/composables/useCardReading'
import { activePlayerColours } from '~~/layers/trivia/app/utils/card-reading-settings'
import type { CardReadingSettings } from '~/composables/useCardReadingSettings'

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
  loadSettings,
  updateSettings,
  resetSettings,
  saveDeck,
  copyDeck,
  deleteDeck,
  updateDeck,
  selectDeck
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
  total,
  summary,
  tallies,
  complete,
  reader,
  answerer,
  start,
  playAgain,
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

// Re-entering the page with a live session resumes play; a cold load starts
// at setup (also what SSR renders, so the setup screen is crawlable).
const showSetup = ref(!playing.value)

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
  if (gameType === 'free-play') {
    // Free Play keeps its own session slot; drop any stale One for One deal.
    clear()
    const colours = activePlayerColours(settings.value)
    freePlay.start({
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
    start(payload)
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

/** A deck that opens another play page (the multiple-choice deck) — go there. */
function onPlayRoute(route: string) {
  navigateTo(route)
}

function onPlayAgain() {
  playAgain()
  showSetup.value = false
}

function onNewGame() {
  clear()
  freePlay.clear()
  playing.value = null
  showSetup.value = true
}

// EXIT — cancel the game in flight and go back to the landing page. The deck
// itself is untouched: it is saved in localStorage and nothing here deletes it.
function onExit() {
  clear()
  freePlay.clear()
  playing.value = null
  showSetup.value = true
  navigateTo('/')
}

function onGoTo(index: number) {
  goTo(index)
}

useSeoMeta({
  title: "Card Reading Trivia — Guy's Games",
  description: 'Friends trivia, read out loud: reveal the answer, mark it right or wrong, jump between cards freely.'
})
</script>

<template>
  <div class="gg-cr">
    <header class="gg-cr__head">
      <h1 class="gg-cr__title font-pixel">
        CARD READING TRIVIA
      </h1>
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
      @play-route="onPlayRoute"
    />

    <FreePlayBoard
      v-else-if="phase === 'play' && playing === 'free-play'"
      @new-game="onNewGame"
      @exit="onExit"
    />

    <div v-else-if="phase === 'play' && playing === 'one-for-one' && session && card" class="gg-cr__table">
      <div class="gg-cr__main">
        <CardReadingCard
          :card="card"
          :index="session.currentIndex"
          :total="total"
          :mark="mark"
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
          @click="onExit"
        >
          EXIT
        </button>

        <button type="button" class="gg-cr__btn gg-cr__btn--ghost font-pixel" @click="onNewGame">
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
        <button type="button" class="gg-cr__btn gg-cr__btn--ghost font-pixel" @click="onNewGame">
          NEW SETUP
        </button>
        <NuxtLink to="/" class="gg-cr__btn gg-cr__btn--ghost font-pixel">
          MENU
        </NuxtLink>
      </div>
    </UiPixelPanel>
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
