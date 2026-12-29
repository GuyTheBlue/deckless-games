<script setup lang="ts">
import { playerCountText } from '~~/layers/trivia/app/utils/card-reading'
import {
  MAX_DECK_DESCRIPTION,
  MAX_DECK_NAME,
  activePlayerColours,
  activePlayerNames,
  activeSlotColours,
  activeSlotTags,
  answersPerCardLabel,
  customDeckNameTaken,
  deckIdForName,
  deckSummary,
  deckTags,
  defaultDeckNameTaken,
  forecastPack,
  forecastPackForSlots,
  forecastSummaryText,
  gameTypeLabel,
  normaliseDeckDescription,
  normaliseDeckName
} from '~~/layers/trivia/app/utils/card-reading-settings'
import type {
  CardReadingDeck,
  CardReadingSettings,
  DeckForm,
  PackForecast,
  PlayerSettings,
  SlotPackForecast
} from '~~/layers/trivia/app/utils/card-reading-settings'
import type { Question, ReaderMode } from '~/types/game'
import {
  BADGE_TAG_UI,
  BTN_GHOST,
  BTN_OUTLINE,
  BTN_PRIMARY,
  MODAL_UI
} from '~/utils/nes-ui'

// DECK CARD VIEW — one deck shown as a proper playing card.
//
// No labels, no eyebrow, no settings cog, no MY DECK badge — just the content
// printed down the card:
//
//   TITLE (title font) · DESCRIPTION · QUESTIONS (skeleton lines with the
//   slot colour dots) · PLAYERS (seat icons + count) · GAME STYLE ·
//   DEVICE COUNT (read only) · TAGS (read only)
//
// Hover any editable block → it lights up → click → its overlay dialog opens →
// save → the card behind it prints the new value. Hover is a nicety; the whole
// block is the tap target so touch works the same.
//
// A HARD DEFAULT (template) is read-only: its blocks do not light up and do not
// open a dialog — the card offers COPY & EDIT instead. PLAYERS is the exception:
// the seats belong to the table, not to a template, so they are always editable.
const props = withDefaults(defineProps<{
  /** The deck this card is showing. */
  deck: CardReadingDeck
  /** The live table settings — what the deck will actually deal. */
  settings: CardReadingSettings
  /** The deck list: rename clash checks + copy naming. */
  decks?: CardReadingDeck[]
  /** The loaded question bank — enables tag-aware forecasts + the tag picker. */
  questions?: Question[]
  /** Tag catalogue when no bank is loaded. */
  tags?: string[]
  /** Questions matching the difficulty when the bank is not loaded. */
  available?: number
  /** Who reads next (table state, not a deck setting). */
  readerMode?: ReaderMode
}>(), {
  decks: () => [],
  questions: () => [],
  tags: () => [],
  available: 0,
  readerMode: 'rotate'
})

const emit = defineEmits<{
  /** A section was saved: the settings patch to apply to the table + deck. */
  change: [patch: Partial<CardReadingSettings>]
  /** DEAL THE CARDS: start the game with what is on this card. */
  play: []
  /** The deck's name or description changed (TITLE / DESCRIPTION dialogs). */
  'update-deck': [form: DeckForm]
  /** COPY: a copy of this deck is saved under the given name + description. */
  'copy-deck': [sourceId: string, form: DeckForm]
  /** DELETE: the player's own deck is removed (after the confirm). */
  'delete-deck': []
  /** Star / unstar the deck as a GOLDEN DECK (the landing page quick access). */
  'favourite-deck': [favourite: boolean]
  /** The reader rotation changed (table state, not a deck setting). */
  'reader-mode': [mode: ReaderMode]
}>()

/** The five editable blocks of a deck card, in the order they print. */
type SectionId = 'title' | 'description' | 'questions' | 'players' | 'style'

/** What the block's accessible name says (it opens that block's dialog). */
const SECTION_ARIA: Record<SectionId, string> = {
  title: 'Edit title',
  description: 'Edit description',
  questions: 'Edit questions',
  players: 'Edit players',
  style: 'Edit game style'
}

/** Which section's overlay is open (owned by the setup screen: the trail reads it). */
const section = defineModel<SectionId | null>('section', { default: null })

/** A v-model:open for one section's dialog. */
function dialogOpen(id: SectionId) {
  return computed<boolean>({
    get: () => section.value === id,
    set: (value: boolean) => {
      if (!value && section.value === id) section.value = null
    }
  })
}

const titleOpen = dialogOpen('title')
const descriptionOpen = dialogOpen('description')
const questionsOpen = dialogOpen('questions')
const playersOpen = dialogOpen('players')
const styleOpen = dialogOpen('style')

/** A hard default is read-only: play it as-is, or copy it to own it. */
const locked = computed(() => props.deck.isDefault)

/** Starred custom deck — shown inside the Clever Decks category on the landing page. */
const isFavourite = computed(() => props.deck.favourite === true)

/** Seats belong to the table, not to a template — PLAYERS is always editable. */
function isEditable(id: SectionId): boolean {
  return id === 'players' ? true : !locked.value
}

function openSection(id: SectionId) {
  if (!isEditable(id)) return
  section.value = id
}

/**
 * What the card prints. The multiple-choice deck hands over to another play
 * page, so the table's card-reading settings are not its own — it prints the
 * settings it ships with.
 */
const viewed = computed<CardReadingSettings>(() => (props.deck.mode === 'multiple-choice' ? props.deck.settings : props.settings))

const isCardReading = computed(() => props.deck.mode === 'card-reading')

/* -------------------------------------------------------------------------- */
/* Pack forecast — what this card deals                                        */
/* -------------------------------------------------------------------------- */

const hasBank = computed(() => props.questions.length > 0)
const slotForecast = computed<SlotPackForecast | null>(() => (hasBank.value
  ? forecastPackForSlots(props.questions, viewed.value)
  : null))
const forecast = computed<PackForecast>(() => slotForecast.value ?? forecastPack(props.available, viewed.value))
const summaryText = computed(() => forecastSummaryText(forecast.value))
const deckShort = computed(() => forecast.value.deckShort)

/* -------------------------------------------------------------------------- */
/* The blocks' content                                                         */
/* -------------------------------------------------------------------------- */

/** Question skeleton lines — one per slot on the card, then the colour dot. */
interface SkeletonLine {
  slot: number
  colour: string
  /** Bar width — varied so the block reads as abstract text, not as a table. */
  width: string
}

const BAR_WIDTHS = ['78%', '56%', '88%', '66%', '82%', '50%', '72%', '60%']

const skeletonLines = computed<SkeletonLine[]>(() => {
  const colours = activeSlotColours(viewed.value)
  return colours.map((colour, index) => ({
    slot: index + 1,
    colour,
    width: BAR_WIDTHS[index % BAR_WIDTHS.length]!
  }))
})

/** "6 PER CARD · 6 TURNS · ALL" — what the questions block prints under the lines. */
const questionsCaption = computed(() => (isCardReading.value
  ? deckSummary({ settings: viewed.value })
  : 'CLASSIC MULTIPLE CHOICE QUIZ'))

/** "ALL SLOTS: FRIENDS" or "Q1: FRIENDS · Q2: BBT · ..." */
const slotTagLine = computed(() => {
  const perSlot = activeSlotTags(viewed.value).map(tags => (tags.length ? tags.join(' + ').toUpperCase() : 'ANY'))
  const unique = [...new Set(perSlot)]
  return unique.length === 1
    ? `ALL SLOTS: ${unique[0]}`
    : perSlot.map((tags, index) => `Q${index + 1}: ${tags}`).join(' · ')
})

const questionsDetail = computed(() => (isCardReading.value
  ? slotTagLine.value
  : 'PLAY OPENS THE FRIENDS TRIVIA PAGE'))

/** One tinted seat icon per player at the table. */
const playerIcons = computed(() => activePlayerColours(viewed.value))

const playersDetail = computed(() => {
  if (viewed.value.playerMode === 'solo') return 'SOLO RUN — READ IT OUT LOUD, MARK YOURSELF'
  const names = activePlayerNames(viewed.value).map((name, index) => name || `PLAYER ${index + 1}`)
  return names.join(' · ').toUpperCase()
})

const PLAYER_ORDER_LABELS: Record<CardReadingSettings['playerOrder'], string> = {
  default: 'TABLE ORDER',
  ascending: 'A → Z',
  descending: 'Z → A'
}

const styleDetail = computed(() => {
  const answers = answersPerCardLabel(viewed.value.answersPerCard)
  return viewed.value.gameType === 'free-play'
    ? `PLAYER ORDER: ${PLAYER_ORDER_LABELS[viewed.value.playerOrder]} · ${answers}`
    : `ONE CARD PER TURN · ${answers}`
})

/** The table plays on one screen — the device count is a fact, never a field. */
const deviceCountText = '1 DEVICE'

/** The tags printed on the card: the deck's data set(s) + difficulty. */
const deckTagList = computed(() => deckTags(props.deck))

/* -------------------------------------------------------------------------- */
/* TITLE + DESCRIPTION — single-field dialogs (drafts owned here)              */
/* -------------------------------------------------------------------------- */

const titleDraft = ref(props.deck.name)
const descriptionDraft = ref(props.deck.description)

// Opening a section re-seeds its field from the deck as it stands — and so
// does a deck view that mounts with a section already open.
watch(section, (next) => {
  if (next === 'title') titleDraft.value = props.deck.name
  if (next === 'description') descriptionDraft.value = props.deck.description
}, { immediate: true })

/** Blocking validation for the deck name: empty, or shadowing another deck. */
const nameError = computed(() => {
  const name = normaliseDeckName(titleDraft.value)
  if (!name) return 'GIVE THE DECK A NAME.'
  if (deckIdForName(name) === props.deck.id) return ''
  if (defaultDeckNameTaken(props.decks, name)) return 'THAT NAME BELONGS TO A HARD DEFAULT DECK — PICK ANOTHER.'
  if (customDeckNameTaken(props.decks, name)) return 'A DECK WITH THAT NAME ALREADY EXISTS — PICK ANOTHER.'
  return ''
})

function saveTitle() {
  if (nameError.value) return
  const name = normaliseDeckName(titleDraft.value)
  if (name !== props.deck.name) emit('update-deck', { name, description: props.deck.description })
  section.value = null
}

function saveDescription() {
  const description = normaliseDeckDescription(descriptionDraft.value)
  if (description !== props.deck.description) emit('update-deck', { name: props.deck.name, description })
  section.value = null
}

/* -------------------------------------------------------------------------- */
/* Overlay saves                                                               */
/* -------------------------------------------------------------------------- */

function onQuestionsSave(patch: Partial<CardReadingSettings>) {
  emit('change', patch)
  section.value = null
}

function onPlayersSave(players: PlayerSettings) {
  emit('change', players)
  section.value = null
}

function onStyleSave(payload: {
  gameType: CardReadingSettings['gameType']
  playerOrder: CardReadingSettings['playerOrder']
  readerMode: ReaderMode
  answersPerCard: CardReadingSettings['answersPerCard']
}) {
  emit('change', {
    gameType: payload.gameType,
    playerOrder: payload.playerOrder,
    answersPerCard: payload.answersPerCard
  })
  emit('reader-mode', payload.readerMode)
  section.value = null
}

/* -------------------------------------------------------------------------- */
/* Deck actions — PLAY / COPY / DELETE                                        */
/* -------------------------------------------------------------------------- */

const copyDialog = ref(false)
const copySeed = ref<{ name: string, description: string }>({ name: '', description: '' })
const deleteDialog = ref(false)

/** DEAL THE CARDS — or, for the multiple-choice deck, open its play page. */
const playLabel = computed(() => (props.deck.mode === 'multiple-choice' ? 'OPEN MULTIPLE CHOICE' : 'DEAL THE CARDS'))

function openCopy() {
  copySeed.value = { name: `${props.deck.name} COPY`, description: props.deck.description }
  copyDialog.value = true
}

function onCopySave(form: DeckForm) {
  emit('copy-deck', props.deck.id, form)
}

function confirmDelete() {
  deleteDialog.value = false
  emit('delete-deck')
}
</script>

<template>
  <section class="gg-deck" aria-label="Deck card" :data-deck-card="deck.id">
    <!-- TITLE — the deck's name, in the title font. No label above it. -->
    <component
      :is="isEditable('title') ? 'button' : 'div'"
      class="gg-deck__block gg-deck__block--title"
      :class="{ 'gg-deck__block--locked': !isEditable('title') }"
      data-section="title"
      :type="isEditable('title') ? 'button' : null"
      :aria-label="isEditable('title') ? SECTION_ARIA.title : null"
      @click="openSection('title')"
    >
      <span class="gg-deck__title font-pixel">{{ deck.name.toUpperCase() }}</span>
    </component>

    <!-- DESCRIPTION — one line under the title. -->
    <component
      :is="isEditable('description') ? 'button' : 'div'"
      class="gg-deck__block gg-deck__block--description"
      :class="{ 'gg-deck__block--locked': !isEditable('description') }"
      data-section="description"
      :type="isEditable('description') ? 'button' : null"
      :aria-label="isEditable('description') ? SECTION_ARIA.description : null"
      @click="openSection('description')"
    >
      <span class="gg-deck__description font-pixel">
        {{ deck.description || 'NO DESCRIPTION YET' }}
      </span>
    </component>

    <!-- QUESTIONS — abstract skeleton lines, a colour dot at the start of each. -->
    <component
      :is="isEditable('questions') ? 'button' : 'div'"
      class="gg-deck__block gg-deck__block--questions"
      :class="{ 'gg-deck__block--locked': !isEditable('questions') }"
      data-section="questions"
      :type="isEditable('questions') ? 'button' : null"
      :aria-label="isEditable('questions') ? SECTION_ARIA.questions : null"
      @click="openSection('questions')"
    >
      <span class="gg-deck__lines" aria-hidden="true">
        <span v-for="line in skeletonLines" :key="line.slot" class="gg-deck__line">
          <span class="gg-deck__dot" :style="{ background: line.colour }" />
          <span class="gg-deck__bar" :style="{ width: line.width }" />
        </span>
      </span>
      <span class="gg-deck__caption font-pixel">{{ questionsCaption }}</span>
      <span class="gg-deck__detail font-pixel">{{ questionsDetail }}</span>
    </component>

    <!-- PLAYERS — seat icons + how many. Always editable: seats are the table's. -->
    <button
      class="gg-deck__block gg-deck__block--players"
      data-section="players"
      type="button"
      :aria-label="SECTION_ARIA.players"
      @click="openSection('players')"
    >
      <span class="gg-deck__seats">
        <svg
          v-for="(colour, index) in playerIcons"
          :key="index"
          class="gg-deck__seat"
          :style="{ color: colour }"
          viewBox="0 0 8 8"
          shape-rendering="crispEdges"
          aria-hidden="true"
        >
          <rect x="2" y="0" width="4" height="2" fill="currentColor" />
          <rect x="1" y="2" width="6" height="2" fill="currentColor" />
          <rect x="0" y="4" width="8" height="4" fill="currentColor" />
        </svg>
      </span>
      <span class="gg-deck__value font-pixel">{{ playerCountText(viewed.playerCount) }}</span>
      <span class="gg-deck__detail font-pixel">{{ playersDetail }}</span>
    </button>

    <!-- GAME STYLE — One for One / Free Play. -->
    <component
      :is="isEditable('style') ? 'button' : 'div'"
      class="gg-deck__block gg-deck__block--style"
      :class="{ 'gg-deck__block--locked': !isEditable('style') }"
      data-section="style"
      :data-answers-per-card="viewed.answersPerCard"
      :type="isEditable('style') ? 'button' : null"
      :aria-label="isEditable('style') ? SECTION_ARIA.style : null"
      @click="openSection('style')"
    >
      <span class="gg-deck__value font-pixel">{{ gameTypeLabel(viewed.gameType) }}</span>
      <span class="gg-deck__detail font-pixel">{{ styleDetail }}</span>
    </component>

    <!-- DEVICE COUNT — a fact about the table, never a field. -->
    <p class="gg-deck__device font-pixel" data-device-count>
      {{ deviceCountText }}
    </p>

    <!-- TAGS — small badges, display only. -->
    <p v-if="deckTagList.length" class="gg-deck__tags" data-deck-tags>
      <UBadge v-for="tag in deckTagList" :key="tag" class="gg-deck__tag" :ui="BADGE_TAG_UI">
        {{ tag }}
      </UBadge>
    </p>

    <footer class="gg-deck__foot">
      <p v-if="isCardReading" class="gg-deck__summary font-pixel" data-deck-summary>
        {{ summaryText }}
      </p>
      <p v-if="isCardReading && deckShort" class="gg-deck__warn font-pixel" data-deck-short>
        ONLY {{ forecast.available }} MATCH — THIS DECK WILL BE SHORT.
      </p>
      <p v-if="locked" class="gg-deck__locked font-pixel" data-locked>
        HARD DEFAULT DECK — IT CANNOT BE ALTERED. COPY IT TO MAKE IT YOUR OWN.
      </p>

      <div class="gg-deck__actions">
        <UButton
          class="gg-deck__play font-pixel"
          :ui="{ base: BTN_PRIMARY }"
          :label="playLabel"
          aria-label="Deal the cards"
          @click="emit('play')"
        />
        <UButton
          class="gg-deck__copy font-pixel"
          :ui="{ base: BTN_OUTLINE }"
          :label="locked ? 'COPY & EDIT' : 'DUPLICATE'"
          :aria-label="locked ? 'Copy deck and edit' : 'Duplicate deck'"
          @click="openCopy"
        />
        <UButton
          v-if="!locked"
          class="gg-deck__favourite font-pixel"
          :ui="{ base: BTN_OUTLINE }"
          :label="isFavourite ? '★ GOLDEN DECK' : '☆ MAKE GOLDEN'"
          :aria-label="isFavourite ? 'Remove from golden decks' : 'Star as a golden deck'"
          :aria-pressed="isFavourite"
          data-deck-favourite
          @click="emit('favourite-deck', !isFavourite)"
        />
        <UButton
          v-if="!locked"
          class="gg-deck__delete font-pixel"
          :ui="{ base: BTN_GHOST }"
          label="DELETE"
          aria-label="Delete deck"
          @click="deleteDialog = true"
        />
      </div>
    </footer>

    <!-- TITLE — the deck's name -->
    <CardReadingSectionFieldDialog
      v-model:open="titleOpen"
      v-model:value="titleDraft"
      heading="DECK TITLE"
      label="DECK NAME"
      placeholder="DECK NAME"
      input-id="gg-deck-title-input"
      aria-label="Deck title"
      :maxlength="MAX_DECK_NAME"
      :error="nameError"
      @save="saveTitle"
    />

    <!-- DESCRIPTION — the deck's one-liner -->
    <CardReadingSectionFieldDialog
      v-model:open="descriptionOpen"
      v-model:value="descriptionDraft"
      heading="DESCRIPTION"
      label="DESCRIPTION (OPTIONAL)"
      placeholder="E.G. SEASON 1-3, HARD QUESTIONS, 6 PER CARD"
      input-id="gg-deck-description-input"
      aria-label="Deck description"
      :maxlength="MAX_DECK_DESCRIPTION"
      @save="saveDescription"
    />

    <!-- QUESTIONS — questions per card, turns, difficulty, slot colours/tags/titles -->
    <CardReadingQuestionsDialog
      v-model:open="questionsOpen"
      :settings="viewed"
      :questions="questions"
      :tags="tags"
      :available="available"
      @save="onQuestionsSave"
    />

    <!-- PLAYERS — count, names, colours -->
    <CardReadingPlayersDialog
      v-model:open="playersOpen"
      :settings="viewed"
      :deck-name="deck.name"
      @save="onPlayersSave"
    />

    <!-- GAME STYLE — One for One / Free Play, turn order, reader -->
    <CardReadingStyleDialog
      v-model:open="styleOpen"
      :settings="viewed"
      :reader-mode="readerMode"
      @save="onStyleSave"
    />

    <!-- COPY — name + description for the copy -->
    <CardReadingDeckNameDialog
      v-model:open="copyDialog"
      mode="copy"
      :decks="decks"
      :name="copySeed.name"
      :description="copySeed.description"
      @save="onCopySave"
    />

    <!-- DELETE — confirm before the deck is gone -->
    <UModal v-model:open="deleteDialog" :ui="MODAL_UI">
      <template #header>
        <h2 class="gg-deck__modal-title font-pixel">
          DELETE DECK?
        </h2>
      </template>
      <template #body>
        <p class="gg-deck__hint font-pixel">
          DELETE "{{ deck.name.toUpperCase() }}"? THIS CANNOT BE UNDONE.
        </p>
      </template>
      <template #footer>
        <div class="gg-deck__confirm-actions">
          <UButton
            class="gg-deck__confirm-cancel font-pixel"
            :ui="{ base: BTN_GHOST }"
            label="CANCEL"
            @click="deleteDialog = false"
          />
          <UButton
            class="gg-deck__confirm-yes font-pixel"
            :ui="{ base: BTN_PRIMARY }"
            label="DELETE"
            @click="confirmDelete"
          />
        </div>
      </template>
    </UModal>
  </section>
</template>

<style scoped>
.gg-deck {
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
  width: 100%;
  max-width: 36rem;
  margin: 0 auto;
  padding: 0.75rem;
  border: 3px solid var(--color-nes-cyan);
  background: color-mix(in srgb, var(--color-nes-blue) 25%, var(--color-nes-black));
  box-shadow: 6px 6px 0 0 color-mix(in srgb, var(--color-nes-cyan) 28%, transparent);
}

/* A block is a part of the card, not a boxed row: it lights up on hover/focus
   to say "this bit is editable" and opens its dialog on click. */
.gg-deck__block {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.4rem;
  width: 100%;
  padding: 0.65rem 0.7rem;
  text-align: left;
  color: inherit;
  background: transparent;
  border: 2px solid transparent;
  cursor: pointer;
  transition: border-color 120ms ease, background-color 120ms ease;
}

.gg-deck__block:hover,
.gg-deck__block:focus-visible {
  border-color: var(--color-nes-yellow);
  background: color-mix(in srgb, var(--color-nes-yellow) 12%, transparent);
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--color-nes-yellow) 30%, transparent);
  outline: none;
}

.gg-deck__block--locked {
  cursor: default;
}

.gg-deck__block--locked:hover,
.gg-deck__block--locked:focus-visible {
  border-color: transparent;
  background: transparent;
  box-shadow: none;
}

/* TITLE — the title font, the biggest thing on the card. */
.gg-deck__block--title {
  padding-top: 0.85rem;
}

.gg-deck__title {
  font-size: clamp(0.95rem, 4.6vw, 1.35rem);
  line-height: 1.5;
  letter-spacing: 0.05em;
  color: var(--color-nes-yellow);
  text-shadow: 3px 3px 0 var(--color-nes-black);
  overflow-wrap: anywhere;
}

/* DESCRIPTION — smaller, muted, right under the title. */
.gg-deck__description {
  font-size: 9px;
  line-height: 1.8;
  letter-spacing: 0.04em;
  color: color-mix(in srgb, var(--color-nes-white) 78%, transparent);
}

/* QUESTIONS — skeleton lines: a slot colour dot, then an abstract bar. */
.gg-deck__lines {
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
  width: 100%;
  padding: 0.15rem 0 0.2rem;
}

.gg-deck__line {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  width: 100%;
}

.gg-deck__dot {
  flex: 0 0 auto;
  width: 10px;
  height: 10px;
  border: 2px solid var(--color-nes-black);
}

.gg-deck__bar {
  height: 8px;
  background: color-mix(in srgb, var(--color-nes-white) 22%, transparent);
}

.gg-deck__caption {
  font-size: 9px;
  line-height: 1.6;
  letter-spacing: 0.06em;
  color: var(--color-nes-white);
}

.gg-deck__detail {
  font-size: 8px;
  line-height: 1.7;
  letter-spacing: 0.05em;
  color: color-mix(in srgb, var(--color-nes-white) 60%, transparent);
}

/* PLAYERS — seat icons (tinted per player) + the count. */
.gg-deck__seats {
  display: flex;
  flex-wrap: wrap;
  gap: 0.3rem;
}

.gg-deck__seat {
  width: 18px;
  height: 18px;
  filter: drop-shadow(2px 2px 0 var(--color-nes-black));
}

.gg-deck__value {
  font-size: 10px;
  letter-spacing: 0.06em;
  color: var(--color-nes-cyan);
}

/* GAME STYLE — text only. */
.gg-deck__block--style .gg-deck__value {
  color: var(--color-nes-white);
}

/* DEVICE COUNT — display only. */
.gg-deck__device {
  padding: 0.2rem 0.7rem;
  font-size: 8px;
  letter-spacing: 0.08em;
  color: color-mix(in srgb, var(--color-nes-white) 55%, transparent);
}

/* TAGS — small badges, display only. */
.gg-deck__tags {
  display: flex;
  flex-wrap: wrap;
  gap: 0.3rem;
  padding: 0.2rem 0.7rem 0;
}

.gg-deck__foot {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  margin-top: 0.4rem;
  padding: 0.6rem 0.7rem 0;
  border-top: 2px solid color-mix(in srgb, var(--color-nes-cyan) 30%, transparent);
}

.gg-deck__summary {
  font-size: 9px;
  letter-spacing: 0.06em;
  color: var(--color-nes-yellow);
}

.gg-deck__warn,
.gg-deck__locked {
  font-size: 8px;
  line-height: 1.8;
  letter-spacing: 0.06em;
  color: var(--color-nes-yellow);
}

.gg-deck__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}

.gg-deck__play {
  flex: 1 1 100%;
}

.gg-deck__modal-title {
  font-size: 11px;
  letter-spacing: 0.1em;
  color: var(--color-nes-yellow);
}

.gg-deck__hint {
  font-size: 8px;
  line-height: 1.8;
  letter-spacing: 0.06em;
  color: color-mix(in srgb, var(--color-nes-white) 70%, transparent);
}

.gg-deck__confirm-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  justify-content: flex-end;
}

@media (min-width: 768px) {
  .gg-deck {
    padding: 1rem 1rem 0.9rem;
  }

  .gg-deck__title {
    font-size: clamp(1.2rem, 2.4vw, 1.6rem);
  }
}
</style>
