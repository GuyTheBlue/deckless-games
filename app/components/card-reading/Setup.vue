<script setup lang="ts">
import type { QuestionDifficulty, ReaderMode } from '~/types/game'

// Setup screen for a card-reading game: who is at the table, then the deck.
export interface CardReadingSetupPayload {
  players: { name: string }[]
  readerMode: ReaderMode
  difficulty: QuestionDifficulty | 'all'
  /** X — questions per card. */
  questionsPerCard: number
  /** N — turns to deal; one turn is one card. */
  turns: number
}

const props = withDefaults(defineProps<{
  /** How many bank questions match each difficulty. */
  counts?: Record<'all' | 'easy' | 'medium' | 'hard', number>
  maxPlayers?: number
}>(), {
  counts: () => ({ all: 0, easy: 0, medium: 0, hard: 0 }),
  maxPlayers: 6
})

const emit = defineEmits<{ start: [payload: CardReadingSetupPayload] }>()

const MIN_QUESTIONS = 1
const MAX_QUESTIONS = 50
const MIN_TURNS = 1
const MAX_TURNS = 10

const DIFFICULTIES: { value: QuestionDifficulty | 'all', label: string }[] = [
  { value: 'all', label: 'ALL' },
  { value: 'easy', label: 'EASY' },
  { value: 'medium', label: 'MEDIUM' },
  { value: 'hard', label: 'HARD' }
]

const playerMode = ref<'solo' | 'group'>('solo')
const seats = ref<{ id: number, name: string }[]>([{ id: 1, name: '' }, { id: 2, name: '' }])
let nextSeatId = 3

const readerMode = ref<ReaderMode>('rotate')
const difficulty = ref<QuestionDifficulty | 'all'>('all')
const count = ref(10)
const turns = ref(1)

/** One card per turn: turns = cards, and each card holds `count` questions. */
const cardCount = computed(() => turns.value)
const questionCount = computed(() => count.value * turns.value)
const matching = computed(() => props.counts[difficulty.value] ?? 0)
const deckShort = computed(() => questionCount.value > matching.value)

function selectMode(mode: 'solo' | 'group') {
  playerMode.value = mode
}

function addSeat() {
  if (seats.value.length >= props.maxPlayers) return
  seats.value.push({ id: nextSeatId++, name: '' })
}

function removeSeat(id: number) {
  if (seats.value.length <= 2) return
  seats.value = seats.value.filter(seat => seat.id !== id)
}

function nudgeCount(delta: number) {
  count.value = Math.min(MAX_QUESTIONS, Math.max(MIN_QUESTIONS, count.value + delta))
}

function nudgeTurns(delta: number) {
  turns.value = Math.min(MAX_TURNS, Math.max(MIN_TURNS, turns.value + delta))
}

function submit() {
  const players = playerMode.value === 'solo'
    ? [{ name: 'You' }]
    : seats.value.map((seat, index) => ({ name: seat.name.trim() || `Player ${index + 1}` }))

  emit('start', {
    players,
    readerMode: readerMode.value,
    difficulty: difficulty.value,
    questionsPerCard: count.value,
    turns: turns.value
  })
}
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
            :disabled="count <= MIN_QUESTIONS"
            @click="nudgeCount(-1)"
          >
            -
          </button>
          <output class="gg-setup__value font-pixel">{{ count }}</output>
          <button
            type="button"
            class="gg-setup__step font-pixel"
            aria-label="More questions per card"
            :disabled="count >= MAX_QUESTIONS"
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
            :disabled="turns >= MAX_TURNS"
            @click="nudgeTurns(1)"
          >
            +
          </button>
        </div>
        <p class="gg-setup__hint">
          ONE TURN = ONE CARD
        </p>
      </div>

      <p class="gg-setup__hint font-pixel">
        {{ cardCount }} CARD{{ cardCount === 1 ? '' : 'S' }} · {{ questionCount }} QUESTION{{ questionCount === 1 ? '' : 'S' }}
      </p>
      <p v-if="deckShort" class="gg-setup__warn font-pixel">
        ONLY {{ matching }} MATCH - DECK WILL BE SHORT.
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
