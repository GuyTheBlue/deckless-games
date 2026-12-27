<script setup lang="ts">
import type { Question, QuestionDifficulty, ReaderMode } from '~/types/game'
import {
  maxTurnsFor
} from '~~/layers/trivia/app/utils/card-reading'
import {
  applyDeckToSettings,
  defaultCardReadingSettings,
  findDeck,
  forecastPack,
  forecastPackForSlots,
  moveSlot,
  normaliseCardReadingSettings
} from '~~/layers/trivia/app/utils/card-reading-settings'
import type { CardReadingDeck, CardReadingSettings, DeckForm, SlotPackForecast } from '~~/layers/trivia/app/utils/card-reading-settings'
import { MULTIPLE_CHOICE_ROUTE } from '~/utils/games'

// Setup screen for a card-reading game: who is at the table, then the deck.
// There is ONE game — decks are just configurations of it, so the flow goes
// straight to the deck cards (no game-type step). Pick a deck card (name,
// description, tags, settings cog, PLAY), filter/sort the list by tag, create
// or copy custom decks. Hard default decks can never be altered, only copied.
// PLAY deals straight away with that deck's settings; the cog opens the deck
// editor. A deck whose mode is 'multiple-choice' hands over to the classic
// Friends trivia page instead of dealing card-reading cards. The page owns
// persistence (localStorage) and mirrors the settings back in as a prop.
export interface CardReadingSetupPayload {
  players: { name: string }[]
  readerMode: ReaderMode
  difficulty: QuestionDifficulty | 'all'
  /** X — questions per card. */
  questionsPerCard: number
  /** N — turns to deal; one turn is one card. */
  turns: number
  /** Colour per question slot, index 0 = slot 1 (Q1). */
  colours: string[]
  /** Tag filter per question slot, index 0 = slot 1 (Q1); [] = any question. */
  slotTags: string[][]
  /** Optional title (label) per question slot, index 0 = slot 1 (Q1); '' = none. */
  slotTitles: string[]
}

const props = withDefaults(defineProps<{
  /** How many bank questions match each difficulty. */
  counts?: Record<'all' | 'easy' | 'medium' | 'hard', number>
  maxPlayers?: number
  /** Game-type settings (persisted by the page). */
  settings?: CardReadingSettings
  /** The loaded question bank — enables tag-filtered slot counts. */
  questions?: Question[]
  /** Tag catalogue offered in the slot tag picker. */
  tags?: string[]
  /** Decks offered in the picker (hard defaults + saved). */
  decks?: CardReadingDeck[]
  /** Id of the deck currently selected (null = custom set-up). */
  activeDeckId?: string | null
}>(), {
  counts: () => ({ all: 0, easy: 0, medium: 0, hard: 0 }),
  maxPlayers: 6,
  settings: () => defaultCardReadingSettings(),
  questions: () => [],
  tags: () => [],
  decks: () => [],
  activeDeckId: null
})

const emit = defineEmits<{
  start: [payload: CardReadingSetupPayload]
  'update:settings': [settings: CardReadingSettings]
  'reset-settings': []
  /** The deck the table is on changed (null = hand-made set-up). */
  'deck-applied': [id: string | null]
  /** Save the current settings as a new custom deck. */
  'save-deck': [form: DeckForm]
  /** New deck from scratch: reset to the game's defaults, then save under this name. */
  'new-deck': [form: DeckForm]
  /** Copy of a hard default: apply the default, then save under this name. */
  'copy-deck': [sourceId: string, form: DeckForm]
  /** Save over one of the player's own decks in place. */
  'update-deck': [id: string, form: DeckForm]
  'delete-deck': [id: string]
  /** A deck that opens another play page (the multiple-choice deck) — the page navigates. */
  'play-route': [route: string]
}>()

/** Local, always-normalised copy of the settings; every change is emitted up. */
const state = reactive<CardReadingSettings>(normaliseCardReadingSettings(props.settings))

const readerMode = ref<ReaderMode>('rotate')

function buildSeats(count: number) {
  return Array.from({ length: count }, (_, index) => ({ id: index + 1, name: '' }))
}

const seats = ref<{ id: number, name: string }[]>(
  buildSeats(state.playerMode === 'group' ? state.playerCount : 0)
)
let nextSeatId = seats.value.length + 1

const playerMode = computed(() => state.playerMode)

/**
 * The bank's availability for the current deck: when the question bank is
 * handed in, the count respects every slot's tag filter (union of the slot
 * filters at the deck difficulty); without the bank it falls back to the
 * per-difficulty counts the page passes.
 */
const hasBank = computed(() => props.questions.length > 0)
const slotForecast = computed<SlotPackForecast | null>(() => (hasBank.value
  ? forecastPackForSlots(props.questions, state)
  : null))
const matching = computed(() => (slotForecast.value
  ? slotForecast.value.available
  : props.counts[state.difficulty] ?? 0))
/** Pack forecast: X × N used out of Z available; Z ÷ X potential cards (uncapped). */
const forecast = computed(() => slotForecast.value ?? forecastPack(matching.value, state))
/**
 * The turns ceiling is not a constant: max turns = floor(matching questions ÷
 * questions per card). Mix another dataset in and the ceiling rises with it.
 */
const maxTurns = computed(() => forecast.value.maxTurns)
/** One card per turn: turns = cards, and each card holds `count` questions. */
const cardCount = computed(() => forecast.value.cardsDealt)
const questionCount = computed(() => forecast.value.questionsUsed)
const deckShort = computed(() => forecast.value.deckShort)

/** Max turns for a settings snapshot: floor(matching questions ÷ per card). */
function maxTurnsOf(next: CardReadingSettings): number {
  const available = props.questions.length > 0
    ? forecastPackForSlots(props.questions, next).available
    : props.counts[next.difficulty] ?? 0
  return maxTurnsFor(available, next.questionsPerCard)
}

/** Pull turns down to what the pack can build: no artificial cap, just the pack's own ceiling. */
function withPackMaxTurns(next: CardReadingSettings): CardReadingSettings {
  const cap = maxTurnsOf(next)
  return next.turns <= cap ? next : { ...next, turns: cap }
}

/** Keep the seat list long enough for the stored player count. */
function syncSeats() {
  if (state.playerMode !== 'group') return
  while (seats.value.length < state.playerCount) {
    seats.value.push({ id: nextSeatId++, name: '' })
  }
}

/** The deck the table is currently on (undefined = hand-made set-up). */
const activeDeck = computed(() => props.decks.find(deck => deck.id === props.activeDeckId))
/** A custom deck stays SELECTED while it is edited, so SAVE can write over it. */
const editingCustomDeck = computed(() => activeDeck.value !== undefined && !activeDeck.value.isDefault)

/**
 * A hand-edit keeps a custom deck selected (its SAVE button writes the change
 * back) but detaches from a hard default: a default can never be altered, so
 * editing away from it means the table is on a hand-made set-up.
 */
function settleDeck() {
  emit('deck-applied', editingCustomDeck.value ? activeDeck.value!.id : null)
}

function cloneSettings(next: CardReadingSettings): CardReadingSettings {
  return {
    ...next,
    colours: [...next.colours],
    slotTags: next.slotTags.map(tags => [...tags]),
    slotTitles: [...next.slotTitles]
  }
}

function commit(next: CardReadingSettings) {
  Object.assign(state, next)
  emit('update:settings', cloneSettings(next))
}

/** Apply a settings patch locally and hand the whole set up to be persisted. */
function apply(patch: Partial<CardReadingSettings>) {
  commit(withPackMaxTurns(normaliseCardReadingSettings({ ...state, ...patch })))
  settleDeck()
}

/** Drag-and-drop slot reorder: the slot (colour + tag filter + title) moves as one unit. */
function reorderSlots(from: number, to: number) {
  commit(moveSlot(state, from, to))
  settleDeck()
}

/** Select a deck (from the picker's settings cog) and apply it to the table. */
function applyDeckFromList(id: string) {
  const deck = findDeck(props.decks, id)
  if (!deck) return
  // The multiple-choice deck hands over to the trivia page — its settings are
  // not a card-reading deal, so leave the table's settings alone.
  if (deck.mode === 'multiple-choice') {
    emit('deck-applied', deck.id)
    return
  }
  commit(withPackMaxTurns(applyDeckToSettings(state, deck)))
  emit('deck-applied', deck.id)
}

/** PLAY on a deck card: apply the deck and deal the cards straight away. */
function playDeck(id: string) {
  const deck = findDeck(props.decks, id)
  if (!deck) return
  if (deck.mode === 'multiple-choice') {
    emit('deck-applied', deck.id)
    emit('play-route', MULTIPLE_CHOICE_ROUTE)
    return
  }
  const next = withPackMaxTurns(applyDeckToSettings(state, deck))
  commit(next)
  emit('deck-applied', deck.id)
  emit('start', buildPayload(next))
}

/** NEW DECK from scratch: back to the game's default settings, then save + edit. */
function newDeck(form: DeckForm) {
  const defaults = withPackMaxTurns(defaultCardReadingSettings())
  commit(defaults)
  emit('reset-settings')
  emit('new-deck', form)
}

/** COPY of a hard default: apply it to the table, then save the copy. */
function copyDeck(sourceId: string, form: DeckForm) {
  applyDeckFromList(sourceId)
  emit('copy-deck', sourceId, form)
}

/** Save the current settings under a new name (the page writes localStorage). */
function saveDeck(form: DeckForm) {
  emit('save-deck', form)
}

/** Save over one of the player's own decks in place (rename + description). */
function updateDeck(id: string, form: DeckForm) {
  emit('update-deck', id, form)
}

/** Remove one of the player's own decks. */
function deleteDeck(id: string) {
  emit('delete-deck', id)
}

function selectMode(mode: 'solo' | 'group') {
  if (mode === 'solo') {
    apply({ playerMode: 'solo', playerCount: 1 })
    return
  }
  const wanted = Math.max(2, Math.min(props.maxPlayers, seats.value.length || state.playerCount || 2))
  if (seats.value.length < wanted) seats.value = buildSeats(wanted)
  apply({ playerMode: 'group', playerCount: seats.value.length })
}

function addSeat() {
  if (seats.value.length >= props.maxPlayers) return
  seats.value.push({ id: nextSeatId++, name: '' })
  apply({ playerCount: seats.value.length })
}

function removeSeat(id: number) {
  if (seats.value.length <= 2) return
  seats.value = seats.value.filter(seat => seat.id !== id)
  apply({ playerCount: seats.value.length })
}

/** Reset to defaults: local state, seats and the persisted copy. */
function resetAll() {
  const defaults = withPackMaxTurns(defaultCardReadingSettings())
  commit(defaults)
  seats.value = []
  nextSeatId = 1
  syncSeats()
  emit('reset-settings')
  emit('deck-applied', null)
}

function buildPayload(snapshot: CardReadingSettings): CardReadingSetupPayload {
  const players = snapshot.playerMode === 'solo'
    ? [{ name: 'You' }]
    : seats.value.map((seat, index) => ({ name: seat.name.trim() || `Player ${index + 1}` }))

  return {
    players,
    readerMode: readerMode.value,
    difficulty: snapshot.difficulty,
    questionsPerCard: snapshot.questionsPerCard,
    turns: snapshot.turns,
    colours: snapshot.colours.slice(0, snapshot.questionsPerCard),
    slotTags: snapshot.slotTags.slice(0, snapshot.questionsPerCard).map(tags => [...tags]),
    slotTitles: snapshot.slotTitles.slice(0, snapshot.questionsPerCard)
  }
}

function submit() {
  emit('start', buildPayload(state))
}

// The page loads the stored settings after hydration — mirror them in, pulled
// down to the pack's own turn ceiling.
watch(() => props.settings, (next) => {
  Object.assign(state, withPackMaxTurns(normaliseCardReadingSettings(next)))
  syncSeats()
})
</script>

<template>
  <form class="gg-setup" @submit.prevent="submit">
    <UiPixelPanel accent="yellow" class="gg-setup__panel">
      <h2 class="gg-setup__heading font-pixel">
        WHO'S PLAYING?
      </h2>

      <div class="gg-setup__choices" role="group" aria-label="Number of players">
        <button
          type="button"
          class="gg-setup__choice font-pixel"
          :class="{ 'gg-setup__choice--on': playerMode === 'solo' }"
          :aria-pressed="playerMode === 'solo'"
          @click="selectMode('solo')"
        >
          1 PLAYER
        </button>
        <button
          type="button"
          class="gg-setup__choice font-pixel"
          :class="{ 'gg-setup__choice--on': playerMode === 'group' }"
          :aria-pressed="playerMode === 'group'"
          @click="selectMode('group')"
        >
          2+ PLAYERS
        </button>
      </div>

      <p v-if="playerMode === 'solo'" class="gg-setup__hint">
        SOLO RUN: READ IT OUT LOUD, REVEAL, MARK YOURSELF RIGHT OR WRONG.
      </p>

      <div v-else class="gg-setup__group">
        <div
          v-for="(seat, index) in seats"
          :key="seat.id"
          class="gg-setup__seat"
        >
          <label class="gg-setup__label font-pixel" :for="`gg-seat-${seat.id}`">
            PLAYER {{ index + 1 }}
          </label>
          <div class="gg-setup__seat-row">
            <input
              :id="`gg-seat-${seat.id}`"
              v-model="seat.name"
              type="text"
              class="gg-setup__input font-pixel"
              :placeholder="`Player ${index + 1}`"
              maxlength="16"
              autocomplete="off"
            >
            <button
              v-if="seats.length > 2"
              type="button"
              class="gg-setup__remove font-pixel"
              :aria-label="`Remove player ${index + 1}`"
              @click="removeSeat(seat.id)"
            >
              X
            </button>
          </div>
        </div>

        <button
          v-if="seats.length < maxPlayers"
          type="button"
          class="gg-setup__add font-pixel"
          @click="addSeat"
        >
          + ADD PLAYER
        </button>

        <div class="gg-setup__block">
          <span class="gg-setup__label font-pixel">READER</span>
          <div class="gg-setup__choices" role="group" aria-label="Reader rotation">
            <button
              type="button"
              class="gg-setup__choice font-pixel"
              :class="{ 'gg-setup__choice--on': readerMode === 'rotate' }"
              :aria-pressed="readerMode === 'rotate'"
              @click="readerMode = 'rotate'"
            >
              ROTATES
            </button>
            <button
              type="button"
              class="gg-setup__choice font-pixel"
              :class="{ 'gg-setup__choice--on': readerMode === 'stay' }"
              :aria-pressed="readerMode === 'stay'"
              @click="readerMode = 'stay'"
            >
              STAYS
            </button>
          </div>
        </div>
      </div>
    </UiPixelPanel>

    <UiPixelPanel accent="cyan" class="gg-setup__panel">
      <h2 class="gg-setup__heading font-pixel">
        PICK A DECK
      </h2>

      <p class="gg-setup__hint font-pixel" data-active-deck>
        {{ activeDeck ? `ACTIVE: ${activeDeck.name.toUpperCase()}` : 'ACTIVE: CUSTOM SET-UP' }}
        · {{ cardCount }} CARD{{ cardCount === 1 ? '' : 'S' }} · {{ questionCount }} QUESTION{{ questionCount === 1 ? '' : 'S' }}
        · MAX {{ maxTurns }} TURN{{ maxTurns === 1 ? '' : 'S' }}
      </p>
      <p v-if="deckShort" class="gg-setup__warn font-pixel">
        ONLY {{ matching }} MATCH - DECK WILL BE SHORT.
      </p>

      <CardReadingSettingsPanel
        id="gg-cr-deck-panel"
        :settings="state"
        :available="matching"
        :questions="questions"
        :tags="tags"
        :decks="decks"
        :active-deck-id="activeDeckId"
        @change="apply"
        @reorder="reorderSlots"
        @reset="resetAll"
        @apply-deck="applyDeckFromList"
        @play-deck="playDeck"
        @new-deck="newDeck"
        @copy-deck="copyDeck"
        @save-deck="saveDeck"
        @update-deck="updateDeck"
        @delete-deck="deleteDeck"
      />

      <p class="gg-setup__hint">
        SETTINGS ARE SAVED ON THIS DEVICE AND SHARED ACROSS EVERY CARD-READING GAME.
      </p>
    </UiPixelPanel>

    <button type="submit" class="gg-setup__start font-pixel">
      DEAL THE CARDS
    </button>
  </form>
</template>

<style scoped>
.gg-setup {
  display: flex;
  flex-direction: column;
  gap: 1.25rem;
  width: 100%;
  max-width: 40rem;
  margin: 0 auto;
}

.gg-setup__panel {
  display: flex;
  flex-direction: column;
  gap: 1rem;
  padding: 1.5rem 1.25rem;
}

.gg-setup__heading {
  font-size: clamp(0.7rem, 3.4vw, 0.9rem);
  letter-spacing: 0.12em;
  text-transform: uppercase;
  color: var(--color-nes-yellow);
}

.gg-setup__block,
.gg-setup__group {
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
}

.gg-setup__group {
  gap: 1rem;
}

.gg-setup__label {
  font-size: 8px;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  color: var(--color-nes-cyan);
}

.gg-setup__choices {
  display: flex;
  gap: 0.5rem;
}

.gg-setup__choice {
  flex: 1 1 auto;
  font-size: 9px;
  letter-spacing: 0.08em;
  min-height: 44px;
  padding: 0.6rem 0.7rem;
  color: var(--color-nes-white);
  background: transparent;
  border: 3px solid var(--color-nes-cyan);
  cursor: pointer;
}

.gg-setup__choice:hover,
.gg-setup__choice:focus-visible {
  background: color-mix(in srgb, var(--color-nes-cyan) 25%, transparent);
  outline: none;
}

.gg-setup__choice--on,
.gg-setup__choice--on:hover {
  color: var(--color-nes-black);
  background: var(--color-nes-yellow);
  border-color: var(--color-nes-yellow);
}

.gg-setup__seat {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
}

.gg-setup__seat-row {
  display: flex;
  gap: 0.5rem;
}

.gg-setup__input {
  flex: 1 1 auto;
  min-width: 0;
  min-height: 44px;
  padding: 0.5rem 0.65rem;
  font-size: 10px;
  color: var(--color-nes-white);
  background: var(--color-nes-black);
  border: 3px solid var(--color-nes-cyan);
}

.gg-setup__input::placeholder {
  color: color-mix(in srgb, var(--color-nes-white) 45%, transparent);
}

.gg-setup__input:focus-visible {
  outline: 2px solid var(--color-nes-yellow);
  outline-offset: 2px;
}

.gg-setup__remove {
  min-width: 44px;
  min-height: 44px;
  font-size: 10px;
  color: var(--color-nes-white);
  background: transparent;
  border: 3px solid var(--color-nes-white);
  cursor: pointer;
}

.gg-setup__add {
  align-self: flex-start;
  min-height: 44px;
  font-size: 9px;
  letter-spacing: 0.08em;
  padding: 0.6rem 0.75rem;
  color: var(--color-nes-cyan);
  background: transparent;
  border: 3px dashed var(--color-nes-cyan);
  cursor: pointer;
}

.gg-setup__add:hover,
.gg-setup__add:focus-visible {
  background: color-mix(in srgb, var(--color-nes-cyan) 20%, transparent);
  outline: none;
}

.gg-setup__hint {
  font-size: 8px;
  line-height: 1.8;
  letter-spacing: 0.08em;
  color: color-mix(in srgb, var(--color-nes-white) 75%, transparent);
}

.gg-setup__warn {
  font-size: 8px;
  line-height: 1.8;
  letter-spacing: 0.08em;
  color: var(--color-nes-yellow);
}

.gg-setup__start {
  min-height: 56px;
  font-size: 12px;
  letter-spacing: 0.12em;
  padding: 1rem 1.25rem;
  color: var(--color-nes-black);
  background: var(--color-nes-yellow);
  border: 4px solid var(--color-nes-black);
  box-shadow: 5px 5px 0 0 var(--color-nes-cyan);
  cursor: pointer;
}

.gg-setup__start:hover,
.gg-setup__start:focus-visible {
  transform: translate(-2px, -2px);
  box-shadow: 7px 7px 0 0 var(--color-nes-cyan);
  outline: none;
}

@media (min-width: 768px) {
  .gg-setup {
    max-width: 48rem;
  }

  .gg-setup__panel {
    padding: 1.75rem 1.5rem;
  }
}
</style>
