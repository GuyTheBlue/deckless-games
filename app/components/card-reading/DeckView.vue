<script setup lang="ts">
import { playerCountText } from '~~/layers/trivia/app/utils/card-reading'
import {
  MAX_DECK_DESCRIPTION,
  MAX_DECK_NAME,
  activePlayerNames,
  activeSlotTags,
  customDeckNameTaken,
  deckIdForName,
  deckSummary,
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
  BADGE_CUSTOM_UI,
  BADGE_DEFAULT_UI,
  BADGE_TAG_UI,
  BTN_GHOST,
  BTN_OUTLINE,
  BTN_PRIMARY,
  MODAL_UI
} from '~/utils/nes-ui'

// DECK CARD VIEW — one deck, shown as a card made of section cards.
//
// TITLE · DESCRIPTION · QUESTIONS · PLAYERS · GAME STYLE, each its own row:
// tap a row and its overlay dialog opens, edit, SAVE, and the deck card behind
// it shows the new value. Nothing is crammed into one panel and there is no
// scrolling inside a scrolling box — the page is the only scroll container.
//
// A HARD DEFAULT (template) is read-only: its rows are facts, not fields, so
// they are not tappable and the card offers COPY & EDIT instead. PLAYERS is the
// exception — the seats belong to the table, not to a template, so they are
// always editable. Everything a custom deck changes is saved the moment the
// overlay closes (the setup screen writes it back through update-deck).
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
  /** The reader rotation changed (table state, not a deck setting). */
  'reader-mode': [mode: ReaderMode]
}>()

/** The five sections of a deck card, in the order they print. */
type SectionId = 'title' | 'description' | 'questions' | 'players' | 'style'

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

/**
 * What the rows print. The multiple-choice deck hands over to another play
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
/* Section rows                                                                */
/* -------------------------------------------------------------------------- */

const PLAYER_ORDER_LABELS: Record<CardReadingSettings['playerOrder'], string> = {
  default: 'TABLE ORDER',
  ascending: 'A → Z',
  descending: 'Z → A'
}

/** "ALL SLOTS: FRIENDS" or "Q1: FRIENDS · Q2: BBT · ..." */
const slotTagLine = computed(() => {
  const perSlot = activeSlotTags(viewed.value).map(tags => (tags.length ? tags.join(' + ').toUpperCase() : 'ANY'))
  const unique = [...new Set(perSlot)]
  return unique.length === 1
    ? `ALL SLOTS: ${unique[0]}`
    : perSlot.map((tags, index) => `Q${index + 1}: ${tags}`).join(' · ')
})

const playersDetail = computed(() => {
  if (viewed.value.playerMode === 'solo') return 'SOLO RUN — READ IT OUT LOUD, MARK YOURSELF'
  const names = activePlayerNames(viewed.value).map((name, index) => name || `PLAYER ${index + 1}`)
  return names.join(' · ').toUpperCase()
})

const styleDetail = computed(() => (viewed.value.gameType === 'free-play'
  ? `PLAYER ORDER: ${PLAYER_ORDER_LABELS[viewed.value.playerOrder]}`
  : 'ONE CARD PER TURN · ONE QUESTION PER CARD'))

interface SectionCard {
  id: SectionId
  label: string
  value: string
  detail: string
  /** Read-only rows are facts about a hard default, not fields. */
  editable: boolean
  /** What the dialog that opens for this row is called (the trail prints it). */
  edit: string
}

const sections = computed<SectionCard[]>(() => {
  const readOnly = locked.value
  return [
    {
      id: 'title',
      label: 'TITLE',
      value: props.deck.name.toUpperCase(),
      detail: '',
      editable: !readOnly,
      edit: 'EDIT DECK NAME'
    },
    {
      id: 'description',
      label: 'DESCRIPTION',
      value: props.deck.description || 'NO DESCRIPTION YET',
      detail: '',
      editable: !readOnly,
      edit: 'EDIT DESCRIPTION'
    },
    {
      id: 'questions',
      label: 'QUESTIONS',
      value: isCardReading.value ? deckSummary({ settings: viewed.value }) : 'CLASSIC MULTIPLE CHOICE QUIZ',
      detail: isCardReading.value ? slotTagLine.value : 'PLAY OPENS THE FRIENDS TRIVIA PAGE',
      editable: !readOnly,
      edit: 'EDIT QUESTIONS'
    },
    {
      id: 'players',
      label: 'PLAYERS',
      value: playerCountText(viewed.value.playerCount),
      detail: playersDetail.value,
      // Seats are the table's, not the template's — always editable.
      editable: true,
      edit: 'PLAYERS'
    },
    {
      id: 'style',
      label: 'GAME STYLE',
      value: gameTypeLabel(viewed.value.gameType),
      detail: styleDetail.value,
      editable: !readOnly,
      edit: 'EDIT GAME STYLE'
    }
  ]
})

function openSection(card: SectionCard) {
  if (!card.editable) return
  section.value = card.id
}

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

function onStyleSave(payload: { gameType: CardReadingSettings['gameType'], playerOrder: CardReadingSettings['playerOrder'], readerMode: ReaderMode }) {
  emit('change', { gameType: payload.gameType, playerOrder: payload.playerOrder })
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
    <header class="gg-deck__head">
      <div class="gg-deck__head-top">
        <span class="gg-deck__eyebrow font-pixel">DECK</span>
        <span class="gg-deck__badges">
          <UBadge :ui="locked ? BADGE_DEFAULT_UI : BADGE_CUSTOM_UI">
            {{ locked ? 'TEMPLATE' : 'MY DECK' }}
          </UBadge>
          <UBadge v-if="deck.mode === 'multiple-choice'" :ui="BADGE_TAG_UI">
            MULTIPLE CHOICE PAGE
          </UBadge>
        </span>
      </div>

      <p v-if="isCardReading" class="gg-deck__summary font-pixel" data-deck-summary>
        {{ summaryText }}
      </p>
      <p v-if="isCardReading && deckShort" class="gg-deck__warn font-pixel" data-deck-short>
        ONLY {{ forecast.available }} MATCH — THIS DECK WILL BE SHORT.
      </p>
      <p v-if="locked" class="gg-deck__locked font-pixel" data-locked>
        HARD DEFAULT DECK — IT CANNOT BE ALTERED. COPY IT TO MAKE IT YOUR OWN.
      </p>
    </header>

    <ul class="gg-deck__sections">
      <li v-for="card in sections" :key="card.id" class="gg-deck__li">
        <component
          :is="card.editable ? 'button' : 'div'"
          class="gg-deck__section"
          :class="{ 'gg-deck__section--locked': !card.editable }"
          :data-section="card.id"
          :type="card.editable ? 'button' : null"
          :aria-label="card.editable ? `Edit ${card.label.toLowerCase()}` : null"
          @click="openSection(card)"
        >
          <span class="gg-deck__section-label font-pixel">{{ card.label }}</span>
          <span class="gg-deck__section-value font-pixel">{{ card.value }}</span>
          <span v-if="card.detail" class="gg-deck__section-detail font-pixel">{{ card.detail }}</span>
          <span class="gg-deck__chev font-pixel" aria-hidden="true">
            {{ card.editable ? 'EDIT ›' : 'LOCKED' }}
          </span>
        </component>
      </li>
    </ul>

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
        class="gg-deck__delete font-pixel"
        :ui="{ base: BTN_GHOST }"
        label="DELETE"
        aria-label="Delete deck"
        @click="deleteDialog = true"
      />
    </div>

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
  gap: 0.9rem;
  width: 100%;
  max-width: 40rem;
  margin: 0 auto;
  padding: 1rem;
  border: 3px solid var(--color-nes-cyan);
  background: color-mix(in srgb, var(--color-nes-blue) 25%, var(--color-nes-black));
  box-shadow: 6px 6px 0 0 color-mix(in srgb, var(--color-nes-cyan) 28%, transparent);
}

.gg-deck__head {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.gg-deck__head-top {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.4rem;
}

.gg-deck__eyebrow {
  font-size: 9px;
  letter-spacing: 0.14em;
  color: var(--color-nes-cyan);
}

.gg-deck__badges {
  display: inline-flex;
  flex-wrap: wrap;
  gap: 0.25rem;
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

/* One list of section cards. The page scrolls — no inner scroller. */
.gg-deck__sections {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.gg-deck__section {
  display: grid;
  grid-template-columns: 1fr auto;
  gap: 0.25rem 0.6rem;
  width: 100%;
  padding: 0.7rem 0.75rem;
  text-align: left;
  color: inherit;
  background: color-mix(in srgb, var(--color-nes-black) 70%, transparent);
  border: 2px solid color-mix(in srgb, var(--color-nes-cyan) 40%, transparent);
  cursor: pointer;
}

.gg-deck__section:hover,
.gg-deck__section:focus-visible {
  border-color: var(--color-nes-yellow);
  outline: none;
}

.gg-deck__section--locked {
  cursor: default;
  border-style: dashed;
}

.gg-deck__section-label {
  font-size: 8px;
  letter-spacing: 0.12em;
  color: var(--color-nes-cyan);
}

.gg-deck__section-value {
  grid-column: 1;
  font-size: 9px;
  line-height: 1.6;
  letter-spacing: 0.05em;
  color: var(--color-nes-white);
}

.gg-deck__section-detail {
  grid-column: 1;
  font-size: 8px;
  line-height: 1.7;
  letter-spacing: 0.05em;
  color: color-mix(in srgb, var(--color-nes-white) 65%, transparent);
}

.gg-deck__chev {
  grid-column: 2;
  grid-row: 1 / -1;
  align-self: center;
  font-size: 8px;
  letter-spacing: 0.08em;
  color: var(--color-nes-yellow);
  white-space: nowrap;
}

.gg-deck__section--locked .gg-deck__chev {
  color: color-mix(in srgb, var(--color-nes-white) 45%, transparent);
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
    padding: 1.25rem 1.25rem 1.1rem;
  }

  .gg-deck__section {
    grid-template-columns: 7.5rem minmax(0, 1fr) auto;
    align-items: center;
  }

  .gg-deck__section-label {
    grid-row: 1 / -1;
    align-self: start;
  }

  .gg-deck__chev {
    grid-column: 3;
  }
}
</style>
