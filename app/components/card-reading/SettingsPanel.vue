<script setup lang="ts">
import { MAX_QUESTIONS_PER_CARD, MAX_SLOT_TITLE, SLOT_PALETTE, defaultSlotColour, isHexColour, normaliseSlotTitle } from '~~/layers/trivia/app/utils/card-reading'
import {
  MIN_QUESTIONS_PER_CARD,
  MIN_TURNS,
  forecastPack,
  forecastPackForSlots,
  forecastPackText,
  forecastUsageText
} from '~~/layers/trivia/app/utils/card-reading-settings'
import type {
  CardReadingPreset,
  CardReadingSettings,
  PackForecast,
  SlotPackForecast
} from '~~/layers/trivia/app/utils/card-reading-settings'
import { TAG_CATEGORY_LABELS, normaliseTags, tagCatalog, tagCategory } from '~~/layers/trivia/app/utils/question-tags'
import type { TagCategory } from '~~/layers/trivia/app/utils/question-tags'
import type { Question } from '~/types/game'

// Game settings panel for the card-reading game type. Game-type-level, stored
// in localStorage by useCardReadingSettings(): preset selector at the top,
// questions per card, turns, difficulty, then one row per question slot —
// drag handle + colour + tag filter (multi-select, AND logic). The pack
// forecast uses the tag filters when the question bank is passed in.
// Presentational only: the setup screen owns the state and listens for the
// emitted events (change / reorder / reset / apply-preset / save-preset /
// delete-preset).
const props = withDefaults(defineProps<{
  settings: CardReadingSettings
  /** Questions in the bank matching the active difficulty filter. */
  available: number
  /** The loaded question bank — enables per-slot tag forecasts. */
  questions?: Question[]
  /** Tag catalogue offered in the slot tag picker (defaults to the bank's). */
  tags?: string[]
  /** Presets offered in the selector (built-in + saved). */
  presets?: CardReadingPreset[]
  /** Id of the preset currently applied ('' or null = custom). */
  activePresetId?: string | null
}>(), {
  questions: () => [],
  tags: () => [],
  presets: () => [],
  activePresetId: null
})

const emit = defineEmits<{
  change: [patch: Partial<CardReadingSettings>]
  reorder: [from: number, to: number]
  reset: []
  'apply-preset': [id: string]
  'save-preset': [name: string]
  'delete-preset': [id: string]
}>()

const DIFFICULTIES: { value: CardReadingSettings['difficulty'], label: string }[] = [
  { value: 'all', label: 'ALL' },
  { value: 'easy', label: 'EASY' },
  { value: 'medium', label: 'MEDIUM' },
  { value: 'hard', label: 'HARD' }
]

/** One colour row per question slot on a card (Q1..QX). */
const slotColours = computed(() => props.settings.colours.slice(0, props.settings.questionsPerCard))
const slotTagFilters = computed(() => props.settings.slotTags.slice(0, props.settings.questionsPerCard))
/** Optional label per question slot ('' = no title). A label only — never a filter. */
const slotTitles = computed(() => props.settings.slotTitles.slice(0, props.settings.questionsPerCard))
/** Uncommitted text of a title input that has focus (raw, not yet trimmed). */
const titleDrafts = ref<Record<number, { raw: string, clean: string } | undefined>>({})

// A draft only describes the title it was typed against. When the slot's
// stored title changes underneath — a reorder, a preset load, a reset — the
// draft is stale and must go, or the field would keep showing the old label.
watch(slotTitles, (next) => {
  let stale = false
  const out = { ...titleDrafts.value }
  for (const [key, draft] of Object.entries(titleDrafts.value)) {
    const slot = Number(key)
    if (draft && draft.clean !== (next[slot] ?? '')) {
      out[slot] = undefined
      stale = true
    }
  }
  if (stale) titleDrafts.value = out
})

const hasBank = computed(() => props.questions.length > 0)

/** Tag-aware forecast when the bank is known, plain availability forecast otherwise. */
const slotForecast = computed<SlotPackForecast | null>(() => (hasBank.value
  ? forecastPackForSlots(props.questions, props.settings)
  : null))
const forecast = computed<PackForecast>(() => slotForecast.value ?? forecastPack(props.available, props.settings))
const usageText = computed(() => forecastUsageText(forecast.value))
const packText = computed(() => forecastPackText(forecast.value))
/** Turns ceiling: floor(matching questions ÷ questions per card) — never a fixed cap. */
const maxTurns = computed(() => forecast.value.maxTurns)
const slotShort = computed(() => slotForecast.value?.slotShort ?? false)

/** Per-slot availability off the tag-aware forecast (empty when no bank given). */
const slotAvailability = computed<number[]>(() => slotForecast.value?.slots.map(slot => slot.available) ?? [])

/** The tags offered in the picker, grouped by category. */
const tagGroups = computed<{ category: TagCategory, label: string, tags: string[] }[]>(() => {
  let byCategory: Record<TagCategory, string[]>

  if (hasBank.value) {
    byCategory = tagCatalog(props.questions).byCategory
  }
  else {
    const source = props.tags.length > 0
      ? normaliseTags(props.tags)
      : normaliseTags(props.settings.slotTags.flat())
    byCategory = { series: [], season: [], episode: [], difficulty: [], format: [], topic: [] }
    for (const tag of source) byCategory[tagCategory(tag)].push(tag)
  }

  return (Object.keys(byCategory) as TagCategory[])
    .filter(category => byCategory[category].length > 0)
    .map(category => ({ category, label: TAG_CATEGORY_LABELS[category], tags: byCategory[category] }))
})

const activePreset = computed(() => props.presets.find(preset => preset.id === props.activePresetId) ?? null)
const builtInPresets = computed(() => props.presets.filter(preset => preset.builtIn))
const customPresets = computed(() => props.presets.filter(preset => !preset.builtIn))

const presetName = ref('')

/** Palette colour for a slot — marks the slot's current swatch as selected. */
function paletteColour(slot: number): string {
  return props.settings.colours[slot] ?? defaultSlotColour(slot)
}

function slotSwatchLabel(slot: number): string {
  const current = paletteColour(slot)
  const known = SLOT_PALETTE.find(colour => colour.hex === current.toUpperCase())
  return known ? `${known.name} #${slot + 1}` : `#${slot + 1}`
}

/** "TAGS: FRIENDS + HARD" or "TAGS: ANY" on the slot's tag picker summary. */
function slotTagLabel(slot: number): string {
  const tags = slotTagFilters.value[slot] ?? []
  return tags.length > 0 ? `TAGS: ${tags.join(' + ').toUpperCase()}` : 'TAGS: ANY'
}

function slotHasTag(slot: number, tag: string): boolean {
  return (slotTagFilters.value[slot] ?? []).includes(tag)
}

function slotMatchText(slot: number): string | null {
  const count = slotAvailability.value[slot]
  if (count === undefined) return null
  return `${count} MATCH${count === 1 ? '' : 'ES'}`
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

/** Toggle one tag on a slot (multi-select, AND logic). */
function toggleTag(slot: number, tag: string) {
  const current = [...(slotTagFilters.value[slot] ?? [])]
  const next = current.includes(tag) ? current.filter(item => item !== tag) : [...current, tag]
  const all = props.settings.slotTags.map(tags => [...tags])
  while (all.length < MAX_QUESTIONS_PER_CARD) all.push([])
  all[slot] = next
  emit('change', { slotTags: all })
}

function clearSlotTags(slot: number) {
  const all = props.settings.slotTags.map(tags => [...tags])
  while (all.length < MAX_QUESTIONS_PER_CARD) all.push([])
  all[slot] = []
  emit('change', { slotTags: all })
}

/** Set (or clear) the optional label on one question slot. A label only — never a filter. */
function onSlotTitleInput(slot: number, event: Event) {
  const raw = (event.target as HTMLInputElement).value
  // Keep the raw text locally while the input has focus: the stored title is
  // trimmed on every change, which would eat a space the moment it is typed
  // ("Season " → "Season") and glue the next word on. The draft goes on blur.
  titleDrafts.value = { ...titleDrafts.value, [slot]: { raw, clean: normaliseSlotTitle(raw) } }
  const all = props.settings.slotTitles.slice()
  while (all.length < MAX_QUESTIONS_PER_CARD) all.push('')
  all[slot] = raw
  emit('change', { slotTitles: all })
}

/** Drop the draft on blur so the input shows the normalised stored title again. */
function onSlotTitleBlur(slot: number) {
  if (!titleDrafts.value[slot]) return
  titleDrafts.value = { ...titleDrafts.value, [slot]: undefined }
}

/** What the title input displays: the raw draft while typing, else the stored title. */
function slotTitleValue(slot: number): string {
  const stored = slotTitles.value[slot] ?? ''
  const draft = titleDrafts.value[slot]
  return draft && draft.clean === stored ? draft.raw : stored
}

/* Drag-and-drop slot reorder: the slot (colour + tags) moves as one unit. */
const dragFrom = ref<number | null>(null)
const dragOver = ref<number | null>(null)

function onDragStart(slot: number, event: DragEvent) {
  dragFrom.value = slot
  if (event.dataTransfer) {
    event.dataTransfer.effectAllowed = 'move'
    event.dataTransfer.setData('text/plain', String(slot))
  }
}

function onDragOver(slot: number) {
  dragOver.value = slot
}

function onDrop(slot: number) {
  const from = dragFrom.value
  dragFrom.value = null
  dragOver.value = null
  if (from === null || from === slot) return
  emit('reorder', from, slot)
}

function onDragEnd() {
  dragFrom.value = null
  dragOver.value = null
}

/** Touch/keyboard fallback for drag-and-drop: move a slot one position. */
function moveSlot(from: number, to: number) {
  if (to < 0 || to >= props.settings.questionsPerCard) return
  emit('reorder', from, to)
}

function onPresetSelect(event: Event) {
  const id = (event.target as HTMLSelectElement).value
  if (id) emit('apply-preset', id)
}

function savePreset() {
  const name = presetName.value.trim()
  if (!name) return
  emit('save-preset', name)
  presetName.value = ''
}

function deleteActivePreset() {
  if (activePreset.value) emit('delete-preset', activePreset.value.id)
}
</script>

<template>
  <section class="gg-cset" aria-label="Card-reading game settings">
    <div class="gg-cset__block gg-cset__presets">
      <label class="gg-cset__label font-pixel" for="gg-cset-preset">PRESET</label>
      <select
        id="gg-cset-preset"
        class="gg-cset__select font-pixel"
        :value="activePresetId ?? ''"
        aria-label="Preset"
        @change="onPresetSelect"
      >
        <option value="">
          {{ activePreset ? activePreset.name.toUpperCase() : 'CUSTOM' }}
        </option>
        <optgroup v-if="builtInPresets.length" label="BUILT-IN PRESETS">
          <option v-for="preset in builtInPresets" :key="preset.id" :value="preset.id">
            {{ preset.name.toUpperCase() }}
          </option>
        </optgroup>
        <optgroup v-if="customPresets.length" label="MY PRESETS">
          <option v-for="preset in customPresets" :key="preset.id" :value="preset.id">
            {{ preset.name.toUpperCase() }}
          </option>
        </optgroup>
      </select>

      <div class="gg-cset__preset-row">
        <input
          id="gg-cset-preset-name"
          v-model="presetName"
          type="text"
          class="gg-cset__preset-input font-pixel"
          placeholder="PRESET NAME"
          aria-label="Preset name"
          maxlength="40"
          autocomplete="off"
        >
        <button type="button" class="gg-cset__preset-save font-pixel" @click="savePreset">
          SAVE AS PRESET
        </button>
        <button
          v-if="activePreset && !activePreset.builtIn"
          type="button"
          class="gg-cset__preset-delete font-pixel"
          @click="deleteActivePreset"
        >
          DELETE PRESET
        </button>
      </div>
    </div>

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
        SLOTS 1-{{ settings.questionsPerCard }} — ONE COLOUR AND TAG FILTER EACH. THE READER PICKS ONE PER TURN.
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
        :max="maxTurns"
        :value="settings.turns"
        aria-label="Turns"
        @input="onTurnsInput"
      >
      <p class="gg-cset__hint" data-max-turns>
        ONE TURN = ONE CARD · MAX {{ maxTurns }} TURNS ({{ forecast.available }} ÷ {{ settings.questionsPerCard }})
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
        DRAG A SLOT BY ITS HANDLE TO REORDER IT: TITLE, COLOUR AND TAG FILTER MOVE TOGETHER.
      </p>

      <ul class="gg-cset__slots">
        <li
          v-for="(colour, slot) in slotColours"
          :key="slot"
          class="gg-cset__slot"
          :class="{
            'gg-cset__slot--dragging': dragFrom === slot,
            'gg-cset__slot--over': dragOver === slot && dragFrom !== null && dragFrom !== slot
          }"
          :data-slot="slot + 1"
          draggable="true"
          @dragstart="onDragStart(slot, $event)"
          @dragover.prevent="onDragOver(slot)"
          @drop.prevent="onDrop(slot)"
          @dragend="onDragEnd"
        >
          <span class="gg-cset__handle font-pixel" aria-hidden="true" title="Drag to reorder">
            ::
          </span>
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

          <input
            class="gg-cset__title-input font-pixel"
            type="text"
            :value="slotTitleValue(slot)"
            :placeholder="`TITLE FOR Q${slot + 1} (OPTIONAL)`"
            :aria-label="`Slot ${slot + 1} title`"
            :maxlength="MAX_SLOT_TITLE"
            autocomplete="off"
            @input="onSlotTitleInput(slot, $event)"
            @blur="onSlotTitleBlur(slot)"
          >

          <details class="gg-cset__tagpick">
            <summary class="gg-cset__tagpick-summary font-pixel" :aria-label="`Slot ${slot + 1} tag filter`">
              {{ slotTagLabel(slot) }}
            </summary>
            <div class="gg-cset__tagpick-body">
              <div
                v-for="group in tagGroups"
                :key="group.category"
                class="gg-cset__taggroup"
                role="group"
                :aria-label="`Slot ${slot + 1} ${group.label.toLowerCase()} tags`"
              >
                <span class="gg-cset__taggrouplabel font-pixel">{{ group.label }}</span>
                <button
                  v-for="tag in group.tags"
                  :key="tag"
                  type="button"
                  class="gg-cset__tag font-pixel"
                  :class="{ 'gg-cset__tag--on': slotHasTag(slot, tag) }"
                  :aria-label="`Slot ${slot + 1} tag ${tag}`"
                  :aria-pressed="slotHasTag(slot, tag)"
                  @click="toggleTag(slot, tag)"
                >
                  {{ tag.toUpperCase() }}
                </button>
              </div>
              <button
                v-if="(slotTagFilters[slot] ?? []).length > 0"
                type="button"
                class="gg-cset__tagclear font-pixel"
                :aria-label="`Clear tags for slot ${slot + 1}`"
                @click="clearSlotTags(slot)"
              >
                CLEAR TAGS (ANY QUESTION)
              </button>
            </div>
          </details>

          <span v-if="slotMatchText(slot)" class="gg-cset__slot-count font-pixel">
            {{ slotMatchText(slot) }}
          </span>

          <span class="gg-cset__moves" role="group" :aria-label="`Slot ${slot + 1} position`">
            <button
              type="button"
              class="gg-cset__move font-pixel"
              :aria-label="`Move slot ${slot + 1} earlier`"
              :disabled="slot === 0"
              @click="moveSlot(slot, slot - 1)"
            >
              ^
            </button>
            <button
              type="button"
              class="gg-cset__move font-pixel"
              :aria-label="`Move slot ${slot + 1} later`"
              :disabled="slot >= settings.questionsPerCard - 1"
              @click="moveSlot(slot, slot + 1)"
            >
              v
            </button>
          </span>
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
      <p v-if="forecast.deckShort || slotShort" class="gg-cset__warn font-pixel">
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

.gg-cset__input,
.gg-cset__select,
.gg-cset__preset-input {
  min-height: 48px;
  width: 100%;
  padding: 0.5rem 0.65rem;
  font-size: 0.9rem;
  color: var(--color-nes-yellow);
  background: var(--color-nes-black);
  border: 3px solid var(--color-nes-cyan);
}

.gg-cset__input:focus-visible,
.gg-cset__select:focus-visible,
.gg-cset__preset-input:focus-visible {
  outline: 2px solid var(--color-nes-yellow);
  outline-offset: 2px;
}

.gg-cset__preset-row {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}

.gg-cset__preset-input {
  flex: 1 1 10rem;
  min-width: 0;
  font-size: 9px;
}

.gg-cset__preset-save,
.gg-cset__preset-delete {
  min-height: 48px;
  font-size: 9px;
  letter-spacing: 0.08em;
  padding: 0.55rem 0.7rem;
  color: var(--color-nes-black);
  background: var(--color-nes-yellow);
  border: 3px solid var(--color-nes-black);
  cursor: pointer;
}

.gg-cset__preset-delete {
  color: var(--color-nes-white);
  background: transparent;
  border-color: var(--color-nes-white);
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
  max-height: 26rem;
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

.gg-cset__slot--dragging {
  opacity: 0.5;
}

.gg-cset__slot--over {
  border-color: var(--color-nes-yellow);
}

.gg-cset__handle {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 34px;
  min-height: 40px;
  font-size: 10px;
  letter-spacing: 0.05em;
  color: var(--color-nes-cyan);
  border: 2px dashed color-mix(in srgb, var(--color-nes-cyan) 55%, transparent);
  cursor: grab;
  touch-action: none;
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

/* Optional label for the slot (e.g. "Season 1-2") — a label, never a filter. */
.gg-cset__title-input {
  flex: 1 1 100%;
  min-width: 0;
  min-height: 44px;
  padding: 0.4rem 0.5rem;
  font-size: 9px;
  letter-spacing: 0.06em;
  color: var(--color-nes-yellow);
  background: var(--color-nes-black);
  border: 2px solid color-mix(in srgb, var(--color-nes-cyan) 45%, transparent);
}

.gg-cset__title-input::placeholder {
  color: color-mix(in srgb, var(--color-nes-white) 45%, transparent);
}

.gg-cset__title-input:focus-visible {
  outline: 2px solid var(--color-nes-yellow);
  outline-offset: 2px;
}

.gg-cset__tagpick {
  flex: 1 1 100%;
  border: 2px solid color-mix(in srgb, var(--color-nes-cyan) 30%, transparent);
}

.gg-cset__tagpick-summary {
  min-height: 40px;
  display: flex;
  align-items: center;
  padding: 0.4rem 0.5rem;
  font-size: 8px;
  letter-spacing: 0.06em;
  color: var(--color-nes-yellow);
  cursor: pointer;
}

.gg-cset__tagpick-body {
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
  padding: 0.45rem 0.5rem 0.6rem;
}

.gg-cset__taggroup {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.35rem;
}

.gg-cset__taggrouplabel {
  width: 100%;
  font-size: 8px;
  letter-spacing: 0.1em;
  color: var(--color-nes-cyan);
}

.gg-cset__tag {
  min-height: 40px;
  font-size: 8px;
  letter-spacing: 0.06em;
  padding: 0.35rem 0.55rem;
  color: var(--color-nes-white);
  background: transparent;
  border: 2px solid color-mix(in srgb, var(--color-nes-cyan) 55%, transparent);
  cursor: pointer;
}

.gg-cset__tag--on,
.gg-cset__tag--on:hover {
  color: var(--color-nes-black);
  background: var(--color-nes-cyan);
  border-color: var(--color-nes-cyan);
}

.gg-cset__tagclear {
  align-self: flex-start;
  min-height: 40px;
  font-size: 8px;
  letter-spacing: 0.06em;
  padding: 0.35rem 0.55rem;
  color: var(--color-nes-white);
  background: transparent;
  border: 2px dashed var(--color-nes-white);
  cursor: pointer;
}

.gg-cset__slot-count {
  font-size: 8px;
  letter-spacing: 0.06em;
  color: var(--color-nes-yellow);
}

.gg-cset__moves {
  display: flex;
  gap: 0.3rem;
  margin-left: auto;
}

.gg-cset__move {
  min-width: 40px;
  min-height: 40px;
  font-size: 10px;
  color: var(--color-nes-white);
  background: transparent;
  border: 2px solid var(--color-nes-cyan);
  cursor: pointer;
}

.gg-cset__move:disabled {
  opacity: 0.35;
  cursor: default;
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
