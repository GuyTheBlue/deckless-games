<script setup lang="ts">
import type { Question, QuestionDifficulty, ReaderMode } from '~/types/game'
import {
  MAX_QUESTIONS_PER_CARD,
  maxTurnsFor
} from '~~/layers/trivia/app/utils/card-reading'
import {
  MIN_QUESTIONS_PER_CARD,
  MIN_TURNS,
  applyPresetToSettings,
  defaultCardReadingSettings,
  findPreset,
  forecastPack,
  forecastPackForSlots,
  moveSlot,
  normaliseCardReadingSettings
} from '~~/layers/trivia/app/utils/card-reading-settings'
import type { CardReadingPreset, CardReadingSettings, SlotPackForecast } from '~~/layers/trivia/app/utils/card-reading-settings'

// Setup screen for a card-reading game: who is at the table, then the deck.
// The deck controls read/write the game-type settings (questions per card,
// turns, difficulty, player count, slot colours, slot tag filters, presets)
// handed in by the page, which persists them in localStorage — so the table is
// set up the same way next time. The settings panel holds the full set:
// preset selector, number inputs, colour + tag filter + optional title per
// question slot (drag to reorder), the pack forecast and a reset to defaults.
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
  /** Presets offered in the selector (built-in + saved). */
  presets?: CardReadingPreset[]
  /** Id of the preset currently applied (null = custom). */
  activePresetId?: string | null
}>(), {
  counts: () => ({ all: 0, easy: 0, medium: 0, hard: 0 }),
  maxPlayers: 6,
  settings: () => defaultCardReadingSettings(),
  questions: () => [],
  tags: () => [],
  presets: () => [],
  activePresetId: null
})

const emit = defineEmits<{
  start: [payload: CardReadingSetupPayload]
  'update:settings': [settings: CardReadingSettings]
  'reset-settings': []
  'preset-applied': [id: string | null]
  'save-preset': [name: string]
  'update-preset': [id: string, name: string]
  'delete-preset': [id: string]
}>()

const DIFFICULTIES: { value: QuestionDifficulty | 'all', label: string }[] = [
  { value: 'all', label: 'ALL' },
  { value: 'easy', label: 'EASY' },
  { value: 'medium', label: 'MEDIUM' },
  { value: 'hard', label: 'HARD' }
]

/** Local, always-normalised copy of the settings; every change is emitted up. */
const state = reactive<CardReadingSettings>(normaliseCardReadingSettings(props.settings))

const settingsOpen = ref(false)
const readerMode = ref<ReaderMode>('rotate')

function buildSeats(count: number) {
  return Array.from({ length: count }, (_, index) => ({ id: index + 1, name: '' }))
}

const seats = ref<{ id: number, name: string }[]>(
  buildSeats(state.playerMode === 'group' ? state.playerCount : 0)
)
let nextSeatId = seats.value.length + 1

const playerMode = computed(() => state.playerMode)
const difficulty = computed({
  get: () => state.difficulty,
  set: (value: QuestionDifficulty | 'all') => apply({ difficulty: value })
})
const count = computed(() => state.questionsPerCard)
const turns = computed(() => state.turns)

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

/** The preset the table is currently on (undefined = hand-made set-up). */
const activePreset = computed(() => props.presets.find(preset => preset.id === props.activePresetId))
/** A custom preset stays SELECTED while it is edited, so SAVE can write over it. */
const editingCustomPreset = computed(() => activePreset.value !== undefined && !activePreset.value.builtIn)

/**
 * A hand-edit keeps a custom preset selected (its SAVE button writes the change
 * back) but detaches from a default preset: a default can never be altered, so
 * editing away from it means the table is on a hand-made set-up.
 */
function settlePreset() {
  emit('preset-applied', editingCustomPreset.value ? activePreset.value!.id : null)
}

/** Apply a settings patch locally and hand the whole set up to be persisted. */
function apply(patch: Partial<CardReadingSettings>) {
  const next = withPackMaxTurns(normaliseCardReadingSettings({ ...state, ...patch }))
  Object.assign(state, next)
  emit('update:settings', {
    ...next,
    colours: [...next.colours],
    slotTags: next.slotTags.map(tags => [...tags]),
    slotTitles: [...next.slotTitles]
  })
  settlePreset()
}

/** Apply a preset (built-in or saved) to the setup state. */
function applyPresetFromList(id: string) {
  const preset = findPreset(props.presets, id)
  if (!preset) return
  const next = withPackMaxTurns(applyPresetToSettings(state, preset))
  Object.assign(state, next)
  emit('update:settings', {
    ...next,
    colours: [...next.colours],
    slotTags: next.slotTags.map(tags => [...tags]),
    slotTitles: [...next.slotTitles]
  })
  emit('preset-applied', preset.id)
}

/** Drag-and-drop slot reorder: the slot (colour + tag filter) moves as one unit. */
function reorderSlots(from: number, to: number) {
  const next = moveSlot(state, from, to)
  Object.assign(state, next)
  emit('update:settings', {
    ...next,
    colours: [...next.colours],
    slotTags: next.slotTags.map(tags => [...tags]),
    slotTitles: [...next.slotTitles]
  })
  settlePreset()
}

/** Save the current settings under a name (the page writes localStorage). */
function savePreset(name: string) {
  emit('save-preset', name)
}

/** Save over one of the player's own presets in place (rename + settings). */
function updatePreset(id: string, name: string) {
  emit('update-preset', id, name)
}

/** Remove one of the player's own presets. */
function deletePreset(id: string) {
  emit('delete-preset', id)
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

function nudgeCount(delta: number) {
  apply({ questionsPerCard: state.questionsPerCard + delta })
}

function nudgeTurns(delta: number) {
  apply({ turns: state.turns + delta })
}

/** Reset to defaults: local state, seats and the persisted copy. */
function resetAll() {
  const defaults = withPackMaxTurns(defaultCardReadingSettings())
  Object.assign(state, defaults)
  seats.value = []
  nextSeatId = 1
  syncSeats()
  emit('update:settings', {
    ...defaults,
    colours: [...defaults.colours],
    slotTags: defaults.slotTags.map(tags => [...tags]),
    slotTitles: [...defaults.slotTitles]
  })
  emit('reset-settings')
  emit('preset-applied', null)
}

function submit() {
  const players = state.playerMode === 'solo'
    ? [{ name: 'You' }]
    : seats.value.map((seat, index) => ({ name: seat.name.trim() || `Player ${index + 1}` }))

  emit('start', {
    players,
    readerMode: readerMode.value,
    difficulty: state.difficulty,
    questionsPerCard: state.questionsPerCard,
    turns: state.turns,
    colours: state.colours.slice(0, state.questionsPerCard),
    slotTags: state.slotTags.slice(0, state.questionsPerCard).map(tags => [...tags]),
    slotTitles: state.slotTitles.slice(0, state.questionsPerCard)
  })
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
        THE DECK
      </h2>

      <div class="gg-setup__block">
        <span class="gg-setup__label font-pixel">DIFFICULTY</span>
        <div class="gg-setup__choices gg-setup__choices--wrap" role="group" aria-label="Difficulty">
          <button
            v-for="option in DIFFICULTIES"
            :key="option.value"
            type="button"
            class="gg-setup__choice font-pixel"
            :class="{ 'gg-setup__choice--on': difficulty === option.value }"
            :aria-pressed="difficulty === option.value"
            @click="difficulty = option.value"
          >
            {{ option.label }}
          </button>
        </div>
        <p class="gg-setup__hint">
          {{ matching }} QUESTION{{ matching === 1 ? '' : 'S' }} MATCH
        </p>
      </div>

      <div class="gg-setup__block">
        <span class="gg-setup__label font-pixel">QUESTIONS PER CARD</span>
        <div class="gg-setup__stepper">
          <button
            type="button"
            class="gg-setup__step font-pixel"
            aria-label="Fewer questions per card"
            :disabled="count <= MIN_QUESTIONS_PER_CARD"
            @click="nudgeCount(-1)"
          >
            -
          </button>
          <output class="gg-setup__value font-pixel">{{ count }}</output>
          <button
            type="button"
            class="gg-setup__step font-pixel"
            aria-label="More questions per card"
            :disabled="count >= MAX_QUESTIONS_PER_CARD"
            @click="nudgeCount(1)"
          >
            +
          </button>
        </div>
        <p class="gg-setup__hint">
          THE READER PICKS ONE OF THEM PER TURN
        </p>
      </div>

      <div class="gg-setup__block">
        <span class="gg-setup__label font-pixel">TURNS</span>
        <div class="gg-setup__stepper">
          <button
            type="button"
            class="gg-setup__step font-pixel"
            aria-label="Fewer turns"
            :disabled="turns <= MIN_TURNS"
            @click="nudgeTurns(-1)"
          >
            -
          </button>
          <output class="gg-setup__value font-pixel">{{ turns }}</output>
          <button
            type="button"
            class="gg-setup__step font-pixel"
            aria-label="More turns"
            :disabled="turns >= maxTurns"
            @click="nudgeTurns(1)"
          >
            +
          </button>
        </div>
        <p class="gg-setup__hint">
          ONE TURN = ONE CARD · MAX {{ maxTurns }} TURNS ({{ matching }} ÷ {{ count }})
        </p>
      </div>

      <p class="gg-setup__hint font-pixel">
        {{ cardCount }} CARD{{ cardCount === 1 ? '' : 'S' }} · {{ questionCount }} QUESTION{{ questionCount === 1 ? '' : 'S' }}
      </p>
      <p v-if="deckShort" class="gg-setup__warn font-pixel">
        ONLY {{ matching }} MATCH - DECK WILL BE SHORT.
      </p>

      <button
        type="button"
        class="gg-setup__settings-toggle font-pixel"
        :aria-expanded="settingsOpen"
        aria-controls="gg-cr-settings-panel"
        @click="settingsOpen = !settingsOpen"
      >
        {{ settingsOpen ? 'CLOSE SETTINGS' : 'SETTINGS' }}
      </button>

      <CardReadingSettingsPanel
        v-if="settingsOpen"
        id="gg-cr-settings-panel"
        :settings="state"
        :available="matching"
        :questions="questions"
        :tags="tags"
        :presets="presets"
        :active-preset-id="activePresetId"
        @change="apply"
        @reorder="reorderSlots"
        @apply-preset="applyPresetFromList"
        @save-preset="savePreset"
        @update-preset="updatePreset"
        @delete-preset="deletePreset"
        @reset="resetAll"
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

.gg-setup__choices--wrap {
  flex-wrap: wrap;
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

.gg-setup__settings-toggle {
  align-self: flex-start;
  min-height: 48px;
  font-size: 9px;
  letter-spacing: 0.1em;
  padding: 0.6rem 0.85rem;
  color: var(--color-nes-yellow);
  background: transparent;
  border: 3px solid var(--color-nes-yellow);
  cursor: pointer;
}

.gg-setup__settings-toggle:hover,
.gg-setup__settings-toggle:focus-visible,
.gg-setup__settings-toggle[aria-expanded='true'] {
  color: var(--color-nes-black);
  background: var(--color-nes-yellow);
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

.gg-setup__stepper {
  display: flex;
  align-items: stretch;
  gap: 0.5rem;
}

.gg-setup__step {
  min-width: 52px;
  min-height: 48px;
  font-size: 1rem;
  color: var(--color-nes-black);
  background: var(--color-nes-cyan);
  border: 3px solid var(--color-nes-black);
  cursor: pointer;
}

.gg-setup__step:disabled {
  opacity: 0.35;
  cursor: default;
}

.gg-setup__value {
  flex: 1 1 auto;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 1.1rem;
  color: var(--color-nes-yellow);
  background: var(--color-nes-black);
  border: 3px solid var(--color-nes-cyan);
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
    max-width: 44rem;
  }

  .gg-setup__panel {
    padding: 1.75rem 1.5rem;
  }
}
</style>
