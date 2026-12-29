<script setup lang="ts">
import {
  MAX_QUESTIONS_PER_CARD,
  MAX_SLOT_TITLE,
  SLOT_PALETTE,
  defaultSlotColour,
  isHexColour
} from '~~/layers/trivia/app/utils/card-reading'
import {
  MIN_QUESTIONS_PER_CARD,
  MIN_TURNS,
  forecastPack,
  forecastPackForSlots,
  forecastPackText,
  forecastUsageText,
  moveSlot,
  normaliseCardReadingSettings,
  setSlotTags
} from '~~/layers/trivia/app/utils/card-reading-settings'
import type {
  CardReadingSettings,
  PackForecast,
  SlotPackForecast
} from '~~/layers/trivia/app/utils/card-reading-settings'
import {
  TAG_CATEGORIES,
  filterTagGroups,
  normaliseTags,
  tagCatalog,
  tagCategory
} from '~~/layers/trivia/app/utils/question-tags'
import type { TagCategory } from '~~/layers/trivia/app/utils/question-tags'
import type { Question } from '~/types/game'
import {
  BTN_GHOST,
  BTN_OUTLINE,
  BTN_PRIMARY,
  INPUT_UI,
  MODAL_UI,
  SWATCH_OFF_UI,
  SWATCH_ON_UI
} from '~/utils/nes-ui'

// QUESTIONS section dialog — the deck's question configuration on a draft:
// questions per card (X), turns (N), difficulty, and one row per question slot
// (colour + optional title + tag filter, reorderable). Closing without SAVE
// throws every edit away; SAVE hands the whole draft up as one patch, so the
// deck card behind the overlay re-renders from the saved settings.
const open = defineModel<boolean>('open', { default: false })

const props = withDefaults(defineProps<{
  /** The table's settings when the dialog opens — seeds the draft. */
  settings: CardReadingSettings
  /** The loaded question bank — enables real tag-aware slot counts. */
  questions?: Question[]
  /** Tag catalogue offered in the slot tag picker (when no bank is loaded). */
  tags?: string[]
  /** Questions matching the difficulty when the bank is not loaded. */
  available?: number
}>(), {
  questions: () => [],
  tags: () => [],
  available: 0
})

const emit = defineEmits<{
  /** SAVE pressed: the whole edited settings object. */
  save: [patch: Partial<CardReadingSettings>]
}>()

const DIFFICULTIES: { value: CardReadingSettings['difficulty'], label: string }[] = [
  { value: 'all', label: 'ALL' },
  { value: 'easy', label: 'EASY' },
  { value: 'medium', label: 'MEDIUM' },
  { value: 'hard', label: 'HARD' }
]

/**
 * One identity colour per filter axis — a selected tag wears it as a chip so
 * the category reads at a glance. The 7 filter axes only; anything else (a
 * legacy tag with no filter category) falls back to the cyan accent.
 */
const TAG_CATEGORY_COLOURS: Partial<Record<TagCategory, string>> = {
  pack: '#F44336',
  season: '#2196F3',
  topic: '#4CAF50',
  genre: '#9C27B0',
  theme: '#FF9800',
  difficulty: '#FFEB3B',
  format: '#E91E63'
}
const TAG_CHIP_FALLBACK_COLOUR = '#35E0FF'

/** Every section starts COLLAPSED — tags are revealed on a click, never dumped. */
const openSections = ref<TagCategory[]>([])
/** Per-section search text (keyed by category — one slot's picker is open at a time). */
const sectionSearch = ref<Partial<Record<TagCategory, string>>>({})

/* -------------------------------------------------------------------------- */
/* Draft — nothing is emitted until SAVE                                       */
/* -------------------------------------------------------------------------- */

const draft = ref<CardReadingSettings>(normaliseCardReadingSettings(props.settings))
/** Which slot's tag picker is open (null = none). */
const openTagSlot = ref<number | null>(null)

watch(open, (isOpen) => {
  if (!isOpen) return
  draft.value = normaliseCardReadingSettings(props.settings)
  openTagSlot.value = null
  resetSectionState()
}, { immediate: true })

/** Patch the draft and normalise — everything but the slot titles. */
function patchDraft(patch: Partial<CardReadingSettings>) {
  draft.value = normaliseCardReadingSettings({ ...draft.value, ...patch })
}

/* -------------------------------------------------------------------------- */
/* Counts + forecast (off the draft, so the dialog answers as you type)         */
/* -------------------------------------------------------------------------- */

const hasBank = computed(() => props.questions.length > 0)
const slotForecast = computed<SlotPackForecast | null>(() => (hasBank.value
  ? forecastPackForSlots(props.questions, draft.value)
  : null))
const forecast = computed<PackForecast>(() => slotForecast.value ?? forecastPack(props.available, draft.value))
const usageText = computed(() => forecastUsageText(forecast.value))
const packText = computed(() => forecastPackText(forecast.value))
/** Turns ceiling: floor(matching questions ÷ questions per card) — never a fixed cap. */
const maxTurns = computed(() => forecast.value.maxTurns)
const slotShort = computed(() => slotForecast.value?.slotShort ?? false)
const slotAvailability = computed<number[]>(() => slotForecast.value?.slots.map(slot => slot.available) ?? [])

/** One colour/tag filter/title row per question slot on a card (Q1..QX). */
const slotColours = computed(() => draft.value.colours.slice(0, draft.value.questionsPerCard))
const slotTagFilters = computed(() => draft.value.slotTags.slice(0, draft.value.questionsPerCard))
const slotTitles = computed(() => draft.value.slotTitles.slice(0, draft.value.questionsPerCard))

/** The tags offered in the picker, grouped by category — 7 filter axes only. */
const tagGroups = computed<{ category: TagCategory, label: string, tags: string[] }[]>(() => {
  let byCategory: Record<TagCategory, string[]>

  if (hasBank.value) {
    byCategory = tagCatalog(props.questions).byCategory
  }
  else {
    const source = props.tags.length > 0
      ? normaliseTags(props.tags)
      : normaliseTags(draft.value.slotTags.flat())
    byCategory = Object.fromEntries(
      TAG_CATEGORIES.map(category => [category, [] as string[]])
    ) as Record<TagCategory, string[]>
    for (const tag of source) byCategory[tagCategory(tag)].push(tag)
  }

  // Episode and name tags are identification tags (friends-s1e5, the-pilot):
  // they live on the questions and in the tags collection, never as filters.
  // Empty axes are dropped too — no section ever renders with nothing in it.
  return filterTagGroups(byCategory)
})

/**
 * The tag sections on screen: the 7 filter axes that actually carry tags,
 * each narrowed by its own search box. Empty categories never reach the UI.
 */
const visibleTagGroups = computed(() => tagGroups.value.map((group) => {
  const needle = (sectionSearch.value[group.category] ?? '').trim().toLowerCase()
  const visibleTags = needle
    ? group.tags.filter(tag => tag.toLowerCase().includes(needle))
    : group.tags
  return { ...group, visibleTags }
}))

/** Collapse everything and drop the search text — a closed picker starts fresh. */
function resetSectionState() {
  openSections.value = []
  sectionSearch.value = {}
}

function toggleTagPicker(slot: number) {
  if (openTagSlot.value === slot) {
    openTagSlot.value = null
    resetSectionState()
    return
  }
  openTagSlot.value = slot
  resetSectionState()
}

function isSectionOpen(category: TagCategory): boolean {
  return openSections.value.includes(category)
}

/** Click a section header to reveal or hide its tags. */
function toggleSection(category: TagCategory) {
  if (isSectionOpen(category)) {
    openSections.value = openSections.value.filter(open => open !== category)
    // Collapsing throws the section's search away so reopening shows every tag.
    const { [category]: _dropped, ...rest } = sectionSearch.value
    sectionSearch.value = rest
    return
  }
  openSections.value = [...openSections.value, category]
}

function sectionSearchValue(category: TagCategory): string {
  return sectionSearch.value[category] ?? ''
}

function onSectionSearch(category: TagCategory, value: string | number) {
  sectionSearch.value = { ...sectionSearch.value, [category]: String(value) }
}

function sectionId(slot: number, category: TagCategory): string {
  return `gg-qdlg-tags-${slot}-${category}`
}

/** The chip colour for a tag: its filter axis identity colour. */
function tagChipColour(tag: string): string {
  return TAG_CATEGORY_COLOURS[tagCategory(tag)] ?? TAG_CHIP_FALLBACK_COLOUR
}

/** "TAGS: FRIENDS + HARD" or "TAGS: ANY" on the slot's tag picker summary. */
function slotTagLabel(slot: number): string {
  const tags = slotTagFilters.value[slot] ?? []
  return tags.length > 0 ? `TAGS: ${tags.join(' + ').toUpperCase()}` : 'TAGS: ANY'
}

/** The slot's selected tags as chips — always on show, colour-coded by axis. */
function slotTagChips(slot: number): { tag: string, category: TagCategory, colour: string }[] {
  return (slotTagFilters.value[slot] ?? []).map(tag => ({
    tag,
    category: tagCategory(tag),
    colour: tagChipColour(tag)
  }))
}

function paletteColour(slot: number): string {
  return draft.value.colours[slot] ?? defaultSlotColour(slot)
}

function slotSwatchLabel(slot: number): string {
  const current = paletteColour(slot)
  const known = SLOT_PALETTE.find(colour => colour.hex === current.toUpperCase())
  return known ? `${known.name} #${slot + 1}` : `#${slot + 1}`
}

function slotHasTag(slot: number, tag: string): boolean {
  return (slotTagFilters.value[slot] ?? []).includes(tag)
}

function slotMatchText(slot: number): string | null {
  const count = slotAvailability.value[slot]
  if (count === undefined) return null
  return `${count} MATCH${count === 1 ? '' : 'ES'}`
}

function onCountInput(value: string | number) {
  patchDraft({ questionsPerCard: Number(value) })
}

function onTurnsInput(value: string | number) {
  patchDraft({ turns: Number(value) })
}

function pickColour(slot: number, hex: string) {
  if (!isHexColour(hex)) return
  const colours = [...draft.value.colours]
  colours[slot] = hex.trim().toUpperCase()
  patchDraft({ colours })
}

function onColourInput(slot: number, event: Event) {
  pickColour(slot, (event.target as HTMLInputElement).value)
}

/** Toggle one tag on a slot (multi-select, AND logic). */
function toggleTag(slot: number, tag: string) {
  const current = slotTagFilters.value[slot] ?? []
  const next = current.includes(tag) ? current.filter(item => item !== tag) : [...current, tag]
  draft.value = setSlotTags(draft.value, slot, next)
}

function clearSlotTags(slot: number) {
  draft.value = setSlotTags(draft.value, slot, [])
}

/**
 * Typing a slot title: the draft keeps the RAW text while the field has
 * focus, so a space between words is not eaten mid-type. SAVE normalises it
 * (trim, collapse, cap) through the setup screen's `apply`.
 */
function onSlotTitleInput(slot: number, value: string | number) {
  const slotTitles = [...draft.value.slotTitles]
  slotTitles[slot] = String(value)
  draft.value = { ...draft.value, slotTitles }
}

/* Drag-and-drop slot reorder: the slot (colour + tag filter + title) moves as one unit. */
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
  draft.value = moveSlot(draft.value, from, slot)
}

function onDragEnd() {
  dragFrom.value = null
  dragOver.value = null
}

/** Touch/keyboard fallback for drag-and-drop: move a slot one position. */
function moveSlotBy(from: number, to: number) {
  if (to < 0 || to >= draft.value.questionsPerCard) return
  draft.value = moveSlot(draft.value, from, to)
}

function save() {
  const clean = normaliseCardReadingSettings(draft.value)
  emit('save', { ...clean })
  open.value = false
}

function cancel() {
  open.value = false
}
</script>

<template>
  <UModal v-model:open="open" :ui="MODAL_UI">
    <template #header>
      <h2 class="gg-qdlg__title font-pixel">
        QUESTIONS
      </h2>
    </template>

    <template #body>
      <div class="gg-qdlg__body">
        <div class="gg-qdlg__block">
          <label class="gg-qdlg__label font-pixel" for="gg-qdlg-per-card">QUESTIONS PER CARD</label>
          <UInput
            id="gg-qdlg-per-card"
            :ui="INPUT_UI"
            type="number"
            inputmode="numeric"
            :min="MIN_QUESTIONS_PER_CARD"
            :max="MAX_QUESTIONS_PER_CARD"
            :model-value="draft.questionsPerCard"
            aria-label="Questions per card"
            @update:model-value="onCountInput"
          />
          <p class="gg-qdlg__hint font-pixel">
            SLOTS 1-{{ draft.questionsPerCard }} — ONE COLOUR AND TAG FILTER EACH. THE READER PICKS ONE PER TURN.
          </p>
        </div>

        <div class="gg-qdlg__block">
          <label class="gg-qdlg__label font-pixel" for="gg-qdlg-turns">TURNS (CARDS)</label>
          <UInput
            id="gg-qdlg-turns"
            :ui="INPUT_UI"
            type="number"
            inputmode="numeric"
            :min="MIN_TURNS"
            :max="maxTurns"
            :model-value="draft.turns"
            aria-label="Turns"
            @update:model-value="onTurnsInput"
          />
          <p class="gg-qdlg__hint font-pixel" data-max-turns>
            ONE TURN = ONE CARD · MAX {{ maxTurns }} TURNS ({{ forecast.available }} ÷ {{ draft.questionsPerCard }})
          </p>
        </div>

        <div class="gg-qdlg__block">
          <span class="gg-qdlg__label font-pixel">DIFFICULTY</span>
          <div class="gg-qdlg__choices" role="group" aria-label="Difficulty">
            <UButton
              v-for="option in DIFFICULTIES"
              :key="option.value"
              class="gg-qdlg__choice font-pixel"
              :ui="{ base: draft.difficulty === option.value ? BTN_PRIMARY : BTN_OUTLINE }"
              :label="option.label"
              :aria-pressed="draft.difficulty === option.value"
              @click="patchDraft({ difficulty: option.value })"
            />
          </div>
        </div>

        <div class="gg-qdlg__block">
          <span class="gg-qdlg__label font-pixel">COLOUR PER QUESTION SLOT</span>
          <p class="gg-qdlg__hint font-pixel">
            SLOT 1 = RED = Q1, SLOT 2 = BLUE = Q2 — THE COLOUR SHOWS AGAINST THE SLOT NUMBER ON THE CARD.
            DRAG A SLOT BY ITS HANDLE TO REORDER IT: TITLE, COLOUR AND TAG FILTER MOVE TOGETHER.
          </p>

          <ul class="gg-qdlg__slots">
            <li
              v-for="(colour, slot) in slotColours"
              :key="slot"
              class="gg-qdlg__slot"
              :class="{
                'gg-qdlg__slot--dragging': dragFrom === slot,
                'gg-qdlg__slot--over': dragOver === slot && dragFrom !== null && dragFrom !== slot
              }"
              :data-slot="slot + 1"
              draggable="true"
              @dragstart="onDragStart(slot, $event)"
              @dragover.prevent="onDragOver(slot)"
              @drop.prevent="onDrop(slot)"
              @dragend="onDragEnd"
            >
              <span class="gg-qdlg__handle font-pixel" aria-hidden="true" title="Drag to reorder">
                ::
              </span>
              <span class="gg-qdlg__slot-name font-pixel">Q{{ slot + 1 }}</span>
              <span
                class="gg-qdlg__slot-preview"
                :style="{ background: colour }"
                :aria-label="`Slot ${slot + 1} colour ${slotSwatchLabel(slot)}`"
                aria-hidden="true"
              />
              <span class="gg-qdlg__palette" role="group" :aria-label="`Slot ${slot + 1} palette`">
                <UButton
                  v-for="swatch in SLOT_PALETTE"
                  :key="swatch.hex"
                  class="gg-qdlg__swatch"
                  :ui="{ base: paletteColour(slot) === swatch.hex ? SWATCH_ON_UI : SWATCH_OFF_UI }"
                  :style="{ background: swatch.hex }"
                  :aria-label="`Slot ${slot + 1}: ${swatch.name}`"
                  :aria-pressed="paletteColour(slot) === swatch.hex"
                  @click="pickColour(slot, swatch.hex)"
                />
              </span>
              <input
                class="gg-qdlg__colour-input"
                type="color"
                :value="colour"
                :aria-label="`Custom colour for slot ${slot + 1}`"
                @change="onColourInput(slot, $event)"
              >

              <UInput
                class="gg-qdlg__title-input"
                :ui="INPUT_UI"
                type="text"
                :model-value="slotTitles[slot] ?? ''"
                :placeholder="`TITLE FOR Q${slot + 1} (OPTIONAL)`"
                :aria-label="`Slot ${slot + 1} title`"
                :maxlength="MAX_SLOT_TITLE"
                autocomplete="off"
                @update:model-value="onSlotTitleInput(slot, $event)"
              />

              <div class="gg-qdlg__tagpick">
                <UButton
                  class="gg-qdlg__tagpick-toggle font-pixel"
                  :ui="{ base: BTN_OUTLINE }"
                  :label="slotTagLabel(slot)"
                  :aria-label="`Slot ${slot + 1} tag filter`"
                  :aria-expanded="openTagSlot === slot"
                  @click="toggleTagPicker(slot)"
                />
                <ul
                  v-if="slotTagChips(slot).length > 0"
                  class="gg-qdlg__selected"
                  :aria-label="`Slot ${slot + 1} selected tags`"
                >
                  <li v-for="chip in slotTagChips(slot)" :key="chip.tag">
                    <button
                      type="button"
                      class="gg-qdlg__chip font-pixel"
                      :class="`gg-qdlg__chip--${chip.category}`"
                      :data-selected-tag="chip.tag"
                      :data-category="chip.category"
                      :style="{ '--chip-colour': chip.colour }"
                      :aria-label="`Slot ${slot + 1} selected tag ${chip.tag} — remove`"
                      @click="toggleTag(slot, chip.tag)"
                    >
                      <span class="gg-qdlg__chip-swatch" aria-hidden="true" />
                      {{ chip.tag.toUpperCase() }}
                    </button>
                  </li>
                </ul>
                <div v-if="openTagSlot === slot" class="gg-qdlg__tagpick-body">
                  <div
                    v-for="group in visibleTagGroups"
                    :key="group.category"
                    class="gg-qdlg__taggroup"
                    :data-tag-section="group.category"
                  >
                    <UButton
                      class="gg-qdlg__taggroup-toggle font-pixel"
                      :ui="{ base: BTN_OUTLINE }"
                      :label="`${group.label} (${group.tags.length})`"
                      :data-tag-section-toggle="group.category"
                      :aria-label="`Slot ${slot + 1} ${group.label.toLowerCase()} tags`"
                      :aria-expanded="isSectionOpen(group.category)"
                      :aria-controls="sectionId(slot, group.category)"
                      @click="toggleSection(group.category)"
                    />
                    <div
                      v-if="isSectionOpen(group.category)"
                      :id="sectionId(slot, group.category)"
                      class="gg-qdlg__taggroup-body"
                    >
                      <UInput
                        class="gg-qdlg__tagsearch"
                        :ui="INPUT_UI"
                        type="search"
                        :model-value="sectionSearchValue(group.category)"
                        :placeholder="`SEARCH ${group.label}`"
                        :aria-label="`Search ${group.label.toLowerCase()} tags for slot ${slot + 1}`"
                        autocomplete="off"
                        @update:model-value="onSectionSearch(group.category, $event)"
                      />
                      <div
                        class="gg-qdlg__tags"
                        role="group"
                        :aria-label="`Slot ${slot + 1} ${group.label.toLowerCase()} tags`"
                      >
                        <UButton
                          v-for="tag in group.visibleTags"
                          :key="tag"
                          class="gg-qdlg__tag font-pixel"
                          :class="`gg-qdlg__tag--${group.category}`"
                          :ui="{ base: slotHasTag(slot, tag) ? BTN_PRIMARY : BTN_OUTLINE }"
                          :label="tag.toUpperCase()"
                          :aria-label="`Slot ${slot + 1} tag ${tag}`"
                          :aria-pressed="slotHasTag(slot, tag)"
                          @click="toggleTag(slot, tag)"
                        />
                        <p v-if="group.visibleTags.length === 0" class="gg-qdlg__tagempty font-pixel">
                          NO TAGS MATCH
                        </p>
                      </div>
                    </div>
                  </div>
                  <UButton
                    v-if="(slotTagFilters[slot] ?? []).length > 0"
                    class="gg-qdlg__tagclear font-pixel"
                    :ui="{ base: BTN_GHOST }"
                    label="CLEAR TAGS (ANY QUESTION)"
                    :aria-label="`Clear tags for slot ${slot + 1}`"
                    @click="clearSlotTags(slot)"
                  />
                </div>
              </div>

              <span v-if="slotMatchText(slot)" class="gg-qdlg__slot-count font-pixel">
                {{ slotMatchText(slot) }}
              </span>

              <span class="gg-qdlg__moves" role="group" :aria-label="`Slot ${slot + 1} position`">
                <UButton
                  class="gg-qdlg__move font-pixel"
                  :ui="{ base: BTN_OUTLINE }"
                  label="^"
                  :aria-label="`Move slot ${slot + 1} earlier`"
                  :disabled="slot === 0"
                  @click="moveSlotBy(slot, slot - 1)"
                />
                <UButton
                  class="gg-qdlg__move font-pixel"
                  :ui="{ base: BTN_OUTLINE }"
                  label="v"
                  :aria-label="`Move slot ${slot + 1} later`"
                  :disabled="slot >= draft.questionsPerCard - 1"
                  @click="moveSlotBy(slot, slot + 1)"
                />
              </span>
            </li>
          </ul>
        </div>

        <div class="gg-qdlg__forecast" role="status" aria-live="polite">
          <span class="gg-qdlg__label font-pixel">PACK FORECAST</span>
          <p class="gg-qdlg__stat font-pixel" data-forecast="usage">
            {{ usageText }}
          </p>
          <p class="gg-qdlg__stat font-pixel" data-forecast="pack">
            {{ packText }}
          </p>
          <p v-if="forecast.deckShort || slotShort" class="gg-qdlg__warn font-pixel" data-forecast="short">
            ONLY {{ forecast.available }} MATCH — DECK WILL BE SHORT.
          </p>
        </div>
      </div>
    </template>

    <template #footer>
      <div class="gg-qdlg__actions">
        <UButton
          class="gg-qdlg__cancel font-pixel"
          :ui="{ base: BTN_GHOST }"
          label="CANCEL"
          @click="cancel"
        />
        <UButton
          class="gg-qdlg__save font-pixel"
          :ui="{ base: BTN_PRIMARY }"
          label="SAVE"
          @click="save"
        />
      </div>
    </template>
  </UModal>
</template>

<style scoped>
.gg-qdlg__body {
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

.gg-qdlg__title {
  font-size: 11px;
  letter-spacing: 0.1em;
  color: var(--color-nes-yellow);
}

.gg-qdlg__block,
.gg-qdlg__forecast {
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
}

.gg-qdlg__label {
  font-size: 8px;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  color: var(--color-nes-cyan);
}

.gg-qdlg__hint {
  font-size: 8px;
  line-height: 1.8;
  letter-spacing: 0.06em;
  color: color-mix(in srgb, var(--color-nes-white) 70%, transparent);
}

.gg-qdlg__choices {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}

/* One scroll area: the modal body scrolls, the slot rows never become a
   second scroll container of their own. */
.gg-qdlg__slots {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.gg-qdlg__slot {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.4rem;
  padding: 0.4rem;
  border: 2px solid color-mix(in srgb, var(--color-nes-cyan) 30%, transparent);
}

.gg-qdlg__slot--dragging {
  opacity: 0.5;
}

.gg-qdlg__slot--over {
  border-color: var(--color-nes-yellow);
}

.gg-qdlg__handle {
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

.gg-qdlg__slot-name {
  min-width: 2.2rem;
  font-size: 9px;
  color: var(--color-nes-white);
}

.gg-qdlg__slot-preview {
  width: 26px;
  height: 26px;
  border: 2px solid var(--color-nes-white);
}

.gg-qdlg__palette {
  display: flex;
  flex-wrap: wrap;
  gap: 0.3rem;
}

.gg-qdlg__swatch {
  min-width: 30px;
}

.gg-swatch--on {
  border-color: var(--color-nes-white);
  box-shadow: 0 0 0 2px var(--color-nes-yellow);
}

.gg-qdlg__colour-input {
  width: 38px;
  height: 32px;
  padding: 0;
  background: transparent;
  border: 2px solid var(--color-nes-cyan);
  cursor: pointer;
}

.gg-qdlg__title-input {
  flex: 1 1 100%;
  min-width: 0;
}

/* min-width: 0 + max-width: 100%: a flex item defaults to min-width: auto, so
   the long TAGS summary label forced this whole block wider than the slot
   (measured 985px inside a 456px row) and everything spilled out of the modal.
   The widths are pinned to the slot instead, and the label wraps below. */
.gg-qdlg__tagpick {
  flex: 1 1 100%;
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
  min-width: 0;
  max-width: 100%;
  border: 2px solid color-mix(in srgb, var(--color-nes-cyan) 30%, transparent);
  padding: 0.35rem;
}

/* Nuxt UI's default label span is `truncate` (nowrap + ellipsis) — with many
   tags selected that single line is wider than the dialog. Let the summary wrap. */
.gg-qdlg__tagpick-toggle {
  min-width: 0;
  max-width: 100%;
  text-align: left;
  justify-content: flex-start;
}

.gg-qdlg__tagpick-toggle :deep(span) {
  white-space: normal;
  overflow: visible;
  text-overflow: clip;
  overflow-wrap: anywhere;
  text-align: left;
}

.gg-qdlg__tagpick-body {
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
  min-width: 0;
  max-width: 100%;
  padding: 0.45rem 0.5rem 0.6rem;
}

.gg-qdlg__taggroup {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  min-width: 0;
  max-width: 100%;
  border: 2px solid color-mix(in srgb, var(--color-nes-cyan) 22%, transparent);
  padding: 0.3rem;
}

.gg-qdlg__taggroup-toggle {
  width: 100%;
  min-width: 0;
  max-width: 100%;
  text-align: left;
}

.gg-qdlg__taggroup-body {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
  min-width: 0;
  max-width: 100%;
  padding: 0.15rem 0.1rem 0.25rem;
}

.gg-qdlg__tagsearch {
  width: 100%;
}

.gg-qdlg__tags {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.35rem;
}

.gg-qdlg__tagempty {
  font-size: 8px;
  letter-spacing: 0.08em;
  color: color-mix(in srgb, var(--color-nes-white) 55%, transparent);
}

/* Selected tags: a chip per tag, worn in its category's identity colour.
   flex-wrap keeps them stacking into rows however many are selected; the
   width caps keep a long chip inside the slot instead of pushing the row out. */
.gg-qdlg__selected {
  display: flex;
  flex-wrap: wrap;
  gap: 0.3rem;
  min-width: 0;
  max-width: 100%;
  margin: 0;
  padding: 0;
  list-style: none;
}

.gg-qdlg__selected > li {
  min-width: 0;
  max-width: 100%;
}

.gg-qdlg__chip {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  max-width: 100%;
  padding: 0.2rem 0.4rem;
  font-size: 8px;
  letter-spacing: 0.06em;
  text-align: left;
  white-space: normal;
  overflow-wrap: anywhere;
  color: var(--color-nes-white);
  border: 2px solid var(--chip-colour, var(--color-nes-cyan));
  background: color-mix(in srgb, var(--chip-colour, var(--color-nes-cyan)) 30%, var(--color-nes-black));
  cursor: pointer;
}

.gg-qdlg__chip:hover,
.gg-qdlg__chip:focus-visible {
  background: color-mix(in srgb, var(--chip-colour, var(--color-nes-cyan)) 55%, var(--color-nes-black));
}

.gg-qdlg__chip-swatch {
  width: 8px;
  height: 8px;
  background: var(--chip-colour, var(--color-nes-cyan));
}

.gg-qdlg__slot-count {
  font-size: 8px;
  letter-spacing: 0.06em;
  color: var(--color-nes-yellow);
}

.gg-qdlg__moves {
  display: flex;
  gap: 0.3rem;
  margin-left: auto;
}

.gg-qdlg__stat {
  font-size: 8px;
  line-height: 1.9;
  letter-spacing: 0.06em;
  color: var(--color-nes-yellow);
}

.gg-qdlg__warn {
  font-size: 8px;
  line-height: 1.8;
  letter-spacing: 0.08em;
  color: var(--color-nes-yellow);
}

.gg-qdlg__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  justify-content: flex-end;
}
</style>
