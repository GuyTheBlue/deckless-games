<script setup lang="ts">
import {
  MAX_QUESTIONS_PER_CARD,
  MAX_TURNS,
  SLOT_PALETTE,
  defaultSlotColour,
  isHexColour
} from '~~/layers/trivia/app/utils/card-reading'
import {
  MIN_QUESTIONS_PER_CARD,
  MIN_TURNS,
  forecastPack,
  forecastPackText,
  forecastUsageText
} from '~~/layers/trivia/app/utils/card-reading-settings'
import type { CardReadingSettings } from '~~/layers/trivia/app/utils/card-reading-settings'

// Game settings panel for the card-reading game type. Game-type-level, stored
// in localStorage by useCardReadingSettings(): questions per card, turns,
// the colour assigned to every question slot (slot 1 = red = Q1, ...), the
// pack forecast and a reset back to the shipped defaults. Presentational only:
// the setup screen owns the state and listens for `change` / `reset`.
const props = defineProps<{
  settings: CardReadingSettings
  /** Questions in the bank matching the active difficulty filter. */
  available: number
}>()

const emit = defineEmits<{
  change: [patch: Partial<CardReadingSettings>]
  reset: []
}>()

const DIFFICULTIES: { value: CardReadingSettings['difficulty'], label: string }[] = [
  { value: 'all', label: 'ALL' },
  { value: 'easy', label: 'EASY' },
  { value: 'medium', label: 'MEDIUM' },
  { value: 'hard', label: 'HARD' }
]

/** One colour row per question slot on a card (Q1..QX). */
const slotColours = computed(() => props.settings.colours.slice(0, props.settings.questionsPerCard))

const forecast = computed(() => forecastPack(props.available, props.settings))
const usageText = computed(() => forecastUsageText(forecast.value))
const packText = computed(() => forecastPackText(forecast.value))

/** Palette colour for a slot — marks the slot's current swatch as selected. */
function paletteColour(slot: number): string {
  return props.settings.colours[slot] ?? defaultSlotColour(slot)
}

function slotSwatchLabel(slot: number): string {
  const current = paletteColour(slot)
  const known = SLOT_PALETTE.find(colour => colour.hex === current.toUpperCase())
  return known ? `${known.name} #${slot + 1}` : `#${slot + 1}`
}

function onCountInput(event: Event) {
  emit('change', { questionsPerCard: Number((event.target as HTMLInputElement).value) })
}

function onTurnsInput(event: Event) {
  emit('change', { turns: Number((event.target as HTMLInputElement).value) })
}

function pickColour(slot: number, hex: string) {
  if (!isHexColour(hex)) return
  const colours = [...props.settings.colours]
  colours[slot] = hex.trim().toUpperCase()
  emit('change', { colours })
}

function onColourInput(slot: number, event: Event) {
  pickColour(slot, (event.target as HTMLInputElement).value)
}
</script>

<template>
  <section class="gg-cset" aria-label="Card-reading game settings">
    <div class="gg-cset__block">
      <label class="gg-cset__label font-pixel" for="gg-cset-per-card">QUESTIONS PER CARD</label>
      <input
        id="gg-cset-per-card"
        class="gg-cset__input font-pixel"
        type="number"
        inputmode="numeric"
        :min="MIN_QUESTIONS_PER_CARD"
        :max="MAX_QUESTIONS_PER_CARD"
        :value="settings.questionsPerCard"
        aria-label="Questions per card"
        @input="onCountInput"
      >
      <p class="gg-cset__hint">
        SLOTS 1-{{ settings.questionsPerCard }} — ONE COLOUR EACH. THE READER PICKS ONE PER TURN.
      </p>
    </div>

    <div class="gg-cset__block">
      <label class="gg-cset__label font-pixel" for="gg-cset-turns">TURNS (CARDS)</label>
      <input
        id="gg-cset-turns"
        class="gg-cset__input font-pixel"
        type="number"
        inputmode="numeric"
        :min="MIN_TURNS"
        :max="MAX_TURNS"
        :value="settings.turns"
        aria-label="Turns"
        @input="onTurnsInput"
      >
      <p class="gg-cset__hint">
        ONE TURN = ONE CARD
      </p>
    </div>

    <div class="gg-cset__block">
      <span class="gg-cset__label font-pixel">DIFFICULTY</span>
      <div class="gg-cset__choices" role="group" aria-label="Difficulty (settings)">
        <button
          v-for="option in DIFFICULTIES"
          :key="option.value"
          type="button"
          class="gg-cset__choice font-pixel"
          :class="{ 'gg-cset__choice--on': settings.difficulty === option.value }"
          :aria-pressed="settings.difficulty === option.value"
          @click="emit('change', { difficulty: option.value })"
        >
          {{ option.label }}
        </button>
      </div>
    </div>

    <div class="gg-cset__block">
      <span class="gg-cset__label font-pixel">COLOUR PER QUESTION SLOT</span>
      <p class="gg-cset__hint">
        SLOT 1 = RED = Q1, SLOT 2 = BLUE = Q2 — THE COLOUR SHOWS AGAINST THE SLOT NUMBER ON THE CARD.
      </p>

      <ul class="gg-cset__slots">
        <li
          v-for="(colour, slot) in slotColours"
          :key="slot"
          class="gg-cset__slot"
          :data-slot="slot + 1"
        >
          <span class="gg-cset__slot-name font-pixel">Q{{ slot + 1 }}</span>
          <span
            class="gg-cset__slot-preview"
            :style="{ background: colour }"
            :aria-label="`Slot ${slot + 1} colour ${slotSwatchLabel(slot)}`"
            aria-hidden="true"
          />
          <span class="gg-cset__palette" role="group" :aria-label="`Slot ${slot + 1} palette`">
            <button
              v-for="swatch in SLOT_PALETTE"
              :key="swatch.hex"
              type="button"
              class="gg-cset__swatch"
              :class="{ 'gg-cset__swatch--on': paletteColour(slot) === swatch.hex }"
              :style="{ background: swatch.hex }"
              :aria-label="`Slot ${slot + 1}: ${swatch.name}`"
              :aria-pressed="paletteColour(slot) === swatch.hex"
              @click="pickColour(slot, swatch.hex)"
            />
          </span>
          <input
            class="gg-cset__colour-input"
            type="color"
            :value="colour"
            :aria-label="`Custom colour for slot ${slot + 1}`"
            @change="onColourInput(slot, $event)"
          >
        </li>
      </ul>
    </div>

    <div class="gg-cset__forecast" role="status" aria-live="polite">
      <span class="gg-cset__label font-pixel">PACK FORECAST</span>
      <p class="gg-cset__stat font-pixel" data-forecast="usage">
        {{ usageText }}
      </p>
      <p class="gg-cset__stat font-pixel" data-forecast="pack">
        {{ packText }}
      </p>
      <p v-if="forecast.deckShort" class="gg-cset__warn font-pixel">
        ONLY {{ forecast.available }} MATCH — DECK WILL BE SHORT.
      </p>
    </div>

    <button type="button" class="gg-cset__reset font-pixel" @click="emit('reset')">
      RESET TO DEFAULTS
    </button>
  </section>
</template>

<style scoped>
.gg-cset {
  display: flex;
  flex-direction: column;
  gap: 1.1rem;
  padding: 1rem 0.85rem;
  border: 3px dashed color-mix(in srgb, var(--color-nes-cyan) 55%, transparent);
  background: color-mix(in srgb, var(--color-nes-black) 70%, transparent);
}

.gg-cset__block,
.gg-cset__forecast {
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
}

.gg-cset__label {
  font-size: 8px;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  color: var(--color-nes-cyan);
}

.gg-cset__input {
  min-height: 48px;
  width: 100%;
  padding: 0.5rem 0.65rem;
  font-size: 1rem;
  color: var(--color-nes-yellow);
  background: var(--color-nes-black);
  border: 3px solid var(--color-nes-cyan);
}

.gg-cset__input:focus-visible {
  outline: 2px solid var(--color-nes-yellow);
  outline-offset: 2px;
}

.gg-cset__choices {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}

.gg-cset__choice {
  flex: 1 1 auto;
  min-height: 44px;
  font-size: 9px;
  letter-spacing: 0.08em;
  padding: 0.5rem 0.6rem;
  color: var(--color-nes-white);
  background: transparent;
  border: 3px solid var(--color-nes-cyan);
  cursor: pointer;
}

.gg-cset__choice--on,
.gg-cset__choice--on:hover {
  color: var(--color-nes-black);
  background: var(--color-nes-yellow);
  border-color: var(--color-nes-yellow);
}

.gg-cset__hint {
  font-size: 8px;
  line-height: 1.8;
  letter-spacing: 0.06em;
  color: color-mix(in srgb, var(--color-nes-white) 70%, transparent);
}

.gg-cset__slots {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  margin: 0;
  padding: 0;
  list-style: none;
  max-height: 22rem;
  overflow-y: auto;
}

.gg-cset__slot {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.4rem;
  padding: 0.4rem;
  border: 2px solid color-mix(in srgb, var(--color-nes-cyan) 30%, transparent);
}

.gg-cset__slot-name {
  min-width: 2.2rem;
  font-size: 9px;
  color: var(--color-nes-white);
}

.gg-cset__slot-preview {
  width: 26px;
  height: 26px;
  border: 2px solid var(--color-nes-white);
}

.gg-cset__palette {
  display: flex;
  flex-wrap: wrap;
  gap: 0.3rem;
}

.gg-cset__swatch {
  width: 30px;
  height: 30px;
  padding: 0;
  border: 2px solid var(--color-nes-black);
  cursor: pointer;
}

.gg-cset__swatch--on {
  border-color: var(--color-nes-white);
  box-shadow: 0 0 0 2px var(--color-nes-yellow);
}

.gg-cset__colour-input {
  width: 38px;
  height: 32px;
  padding: 0;
  background: transparent;
  border: 2px solid var(--color-nes-cyan);
  cursor: pointer;
}

.gg-cset__stat {
  font-size: 8px;
  line-height: 1.9;
  letter-spacing: 0.06em;
  color: var(--color-nes-yellow);
}

.gg-cset__warn {
  font-size: 8px;
  line-height: 1.8;
  letter-spacing: 0.08em;
  color: var(--color-nes-yellow);
}

.gg-cset__reset {
  align-self: flex-start;
  min-height: 48px;
  font-size: 9px;
  letter-spacing: 0.1em;
  padding: 0.65rem 0.85rem;
  color: var(--color-nes-white);
  background: transparent;
  border: 3px solid var(--color-nes-white);
  cursor: pointer;
}

.gg-cset__reset:hover,
.gg-cset__reset:focus-visible {
  color: var(--color-nes-black);
  background: var(--color-nes-white);
  outline: none;
}

@media (min-width: 768px) {
  .gg-cset {
    padding: 1.25rem 1.1rem;
  }
}
</style>
