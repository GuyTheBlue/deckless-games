<script setup lang="ts">
import type { AnswersPerCard, Question, QuestionDifficulty, ReaderMode } from '~/types/game'
import { maxTurnsFor, normalisePlayerNames } from '~~/layers/trivia/app/utils/card-reading'
import {
  applyDeckToSettings,
  defaultCardReadingSettings,
  findDeck,
  forecastPackForSlots,
  normaliseCardReadingSettings
} from '~~/layers/trivia/app/utils/card-reading-settings'
import type {
  CardReadingDeck,
  CardReadingSettings,
  DeckForm,
  SlotPackForecast
} from '~~/layers/trivia/app/utils/card-reading-settings'
import { MULTIPLE_CHOICE_ROUTE } from '~/utils/games'
import { normaliseGameName } from '~~/layers/trivia/app/utils/game-name'

// Setup flow for a card-reading game — a card-based walk through the deck:
//
//   TEMPLATES ──▶ DECK CARD ──▶ (section overlay) ──▶ PLAY
//
//   1. TEMPLATES — the first screen: one card per template (hard defaults) and
//      per saved deck, plus MAKE YOUR OWN. Tap a card to open it.
//   2. DECK CARD — that deck shown as a card made of section cards (title,
//      description, questions, players, game style). Tap a section, its
//      overlay dialog opens, edit, save — the deck card behind it shows the new
//      value. A hard default is read-only (copy it to change it); the seats
//      belong to the table, so PLAYERS is always editable.
//   3. The trail (HOME › DECKS › <deck> › <section>) shows where you are and
//      takes you back a step at a time.
//
// There is ONE game — decks are configurations of it, so the flow opens
// straight on the templates with no game-type step. The page owns persistence
// (localStorage) and mirrors the settings back in as a prop; this screen owns
// the flow and emits every change up.
export interface CardReadingSetupPayload {
  players: { name: string }[]
  readerMode: ReaderMode
  difficulty: QuestionDifficulty | 'all'
  /** How many answers a card takes: 'single' (one mark per card) or 'multiple' (every question). */
  answersPerCard: AnswersPerCard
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
  /** Optional custom game name typed in the deal dialog (absent = no custom name). */
  name?: string
}

const props = withDefaults(defineProps<{
  /** How many bank questions match each difficulty. */
  counts?: Record<'all' | 'easy' | 'medium' | 'hard', number>
  /** Game-type settings (persisted by the page). */
  settings?: CardReadingSettings
  /** The loaded question bank — enables tag-aware slot counts + forecasts. */
  questions?: Question[]
  /** Tag catalogue offered in the slot tag picker. */
  tags?: string[]
  /** Templates + saved decks. */
  decks?: CardReadingDeck[]
  /** Id of the deck the table is on (null = none yet). */
  activeDeckId?: string | null
}>(), {
  counts: () => ({ all: 0, easy: 0, medium: 0, hard: 0 }),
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
  /** The deck the table is on changed (null = none). */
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
  /** Star / unstar a custom deck as a golden deck (landing page quick access). */
  'favourite-deck': [id: string, favourite: boolean]
  /** A deck that opens another play page (the multiple-choice deck) — the page navigates. */
  'play-route': [route: string]
}>()

/** The sections a deck card is made of (same ids the deck view opens). */
type SectionId = 'title' | 'description' | 'questions' | 'players' | 'style'

const SECTION_LABELS: Record<SectionId, string> = {
  title: 'TITLE',
  description: 'DESCRIPTION',
  questions: 'QUESTIONS',
  players: 'PLAYERS',
  style: 'GAME STYLE'
}

/** Local, always-normalised copy of the settings; every change is emitted up. */
const state = reactive<CardReadingSettings>(normaliseCardReadingSettings(props.settings))

/** Who reads next — table state, not a deck setting, so it is not persisted. */
const readerMode = ref<ReaderMode>('rotate')

/** Which screen of the flow we are on: template selection, or one deck's card. */
const screen = ref<'templates' | 'deck'>('templates')
/** Which section card's overlay is open (null = none). */
const section = ref<SectionId | null>(null)

/** The DEAL dialog: what is about to be dealt (name + info) — null when closed. */
const dealDialog = ref(false)
const pendingDeal = ref<CardReadingSetupPayload | null>(null)

/** The deck the table is on (undefined = none). */
const activeDeck = computed(() => props.decks.find(deck => deck.id === props.activeDeckId))
/** A custom deck stays SELECTED while it is edited, so its edits save back into it. */
const editingCustomDeck = computed(() => activeDeck.value !== undefined && !activeDeck.value.isDefault)
/** The deck card screen only exists while there is a deck to show. */
const showDeck = computed(() => screen.value === 'deck' && activeDeck.value !== undefined)

/**
 * Leaving the page (or deleting the deck) drops the active deck — the flow
 * falls back to the template picker rather than showing a card for nothing.
 * A deck selected from OUTSIDE the picker (the landing page quick access,
 * `/game/clever-decks?deck=<id>`) opens its deck card straight away.
 */
watch(() => props.activeDeckId, (id) => {
  if (id) {
    if (screen.value === 'templates' && props.decks.some(deck => deck.id === id)) {
      section.value = null
      screen.value = 'deck'
    }
    return
  }
  if (screen.value !== 'deck') return
  screen.value = 'templates'
  section.value = null
})

/* -------------------------------------------------------------------------- */
/* Pack forecast — what the table will deal                                    */
/* -------------------------------------------------------------------------- */

const hasBank = computed(() => props.questions.length > 0)
const slotForecast = computed<SlotPackForecast | null>(() => (hasBank.value
  ? forecastPackForSlots(props.questions, state)
  : null))
/** Questions the table can draw from at the deck's difficulty (tag filters included). */
const matching = computed(() => (slotForecast.value
  ? slotForecast.value.available
  : props.counts[state.difficulty] ?? 0))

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

function cloneSettings(next: CardReadingSettings): CardReadingSettings {
  return {
    ...next,
    playerNames: [...next.playerNames],
    playerColours: [...next.playerColours],
    colours: [...next.colours],
    slotTags: next.slotTags.map(tags => [...tags]),
    slotTitles: [...next.slotTitles]
  }
}

function commit(next: CardReadingSettings) {
  Object.assign(state, next)
  emit('update:settings', cloneSettings(next))
}

/**
 * A seat edit is the table's own business: seats belong to whoever is sitting
 * there, so it never alters a hard default deck and the deck stays selected.
 */
const SEAT_KEYS: readonly string[] = ['playerMode', 'playerCount', 'playerNames', 'playerColours']

function isSeatPatch(patch: Partial<CardReadingSettings>): boolean {
  const keys = Object.keys(patch)
  return keys.length > 0 && keys.every(key => SEAT_KEYS.includes(key))
}

/**
 * A hand-edit keeps a custom deck selected (its edits are saved straight back
 * into it) but detaches from a hard default: a default can never be altered,
 * so editing away from it means the table is on its own settings.
 */
function settleDeck() {
  emit('deck-applied', editingCustomDeck.value ? activeDeck.value!.id : null)
}

/** A custom deck is saved the moment a section is saved — close the overlay, the deck holds. */
function persistCustomDeck() {
  const deck = activeDeck.value
  if (!deck || deck.isDefault) return
  emit('update-deck', deck.id, { name: deck.name, description: deck.description })
}

/** Apply a settings patch locally and hand the whole set up to be persisted. */
function apply(patch: Partial<CardReadingSettings>) {
  commit(withPackMaxTurns(normaliseCardReadingSettings({ ...state, ...patch })))
  if (!isSeatPatch(patch)) settleDeck()
  persistCustomDeck()
}

/* -------------------------------------------------------------------------- */
/* Flow — templates ⇄ deck card                                                */
/* -------------------------------------------------------------------------- */

/** Select a deck (from the picker) and apply it to the table. */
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

/** A template (or saved deck) card was tapped: open it as the deck card. */
function pickDeck(id: string) {
  applyDeckFromList(id)
  section.value = null
  screen.value = 'deck'
}

/** Back up a step: the template picker (the table stays on its deck). */
function showTemplates() {
  section.value = null
  screen.value = 'templates'
}

/** DEAL THE CARDS on the deck card: open the deal dialog (name + info) first. */
function playDeck() {
  const deck = activeDeck.value
  if (!deck) return
  if (deck.mode === 'multiple-choice') {
    emit('deck-applied', deck.id)
    emit('play-route', MULTIPLE_CHOICE_ROUTE)
    return
  }
  const next = withPackMaxTurns(applyDeckToSettings(state, deck))
  commit(next)
  emit('deck-applied', deck.id)
  // Hold the deal until the table presses CONTINUE in the dialog — CANCEL
  // leaves the deck card (and its settings) exactly as it was.
  pendingDeal.value = buildPayload(next)
  dealDialog.value = true
}

/** The facts the deal dialog prints about the deal that is waiting on CONTINUE. */
const dealInfo = computed(() => ({
  deckName: activeDeck.value?.name ?? '',
  cards: pendingDeal.value?.turns ?? state.turns,
  questionsPerCard: pendingDeal.value?.questionsPerCard ?? state.questionsPerCard,
  questionsInPack: matching.value,
  difficulty: state.difficulty,
  players: pendingDeal.value?.players ?? [],
  gameType: state.gameType
}))

/** CONTINUE in the deal dialog: deal the cards, carrying the optional name. */
function confirmDeal(name: string) {
  const payload = pendingDeal.value
  dealDialog.value = false
  pendingDeal.value = null
  if (!payload) return
  const clean = normaliseGameName(name)
  emit('start', clean ? { ...payload, name: clean } : payload)
}

/** CANCEL in the deal dialog: back to the deck card, nothing dealt. */
function cancelDeal() {
  dealDialog.value = false
  pendingDeal.value = null
}

/** NEW DECK from scratch: back to the game's default settings, then save + open it. */
function newDeck(form: DeckForm) {
  const defaults = withPackMaxTurns(defaultCardReadingSettings())
  commit(defaults)
  emit('reset-settings')
  emit('new-deck', form)
  section.value = null
  screen.value = 'deck'
}

/** COPY of a deck: apply it to the table, then save the copy (the page opens it). */
function copyDeck(sourceId: string, form: DeckForm) {
  applyDeckFromList(sourceId)
  emit('copy-deck', sourceId, form)
  section.value = null
  screen.value = 'deck'
}

/** TITLE / DESCRIPTION dialog saved: rename / re-describe the custom deck in place. */
function updateDeckForm(form: DeckForm) {
  const deck = activeDeck.value
  if (!deck || deck.isDefault) return
  emit('update-deck', deck.id, form)
}

/** Star / unstar the deck card's custom deck as a golden deck. */
function favouriteDeck(favourite: boolean) {
  const deck = activeDeck.value
  if (!deck || deck.isDefault) return
  emit('favourite-deck', deck.id, favourite)
}

/** DELETE on the deck card (already confirmed): drop the deck, back to the templates. */
function deleteDeck() {
  const deck = activeDeck.value
  if (!deck || deck.isDefault) return
  emit('delete-deck', deck.id)
  section.value = null
  screen.value = 'templates'
}

/* -------------------------------------------------------------------------- */
/* The trail                                                                   */
/* -------------------------------------------------------------------------- */

interface TrailItem {
  key: 'home' | 'decks' | 'deck' | 'section'
  label: string
  current: boolean
}

const trail = computed<TrailItem[]>(() => {
  const items: TrailItem[] = [
    { key: 'home', label: 'HOME', current: false },
    { key: 'decks', label: 'DECKS', current: !showDeck.value }
  ]
  if (showDeck.value && activeDeck.value) {
    items.push({ key: 'deck', label: activeDeck.value.name.toUpperCase(), current: section.value === null })
    if (section.value) {
      items.push({ key: 'section', label: SECTION_LABELS[section.value], current: true })
    }
  }
  return items
})

/* -------------------------------------------------------------------------- */
/* Start the game                                                              */
/* -------------------------------------------------------------------------- */

function buildPayload(snapshot: CardReadingSettings): CardReadingSetupPayload {
  const players = snapshot.playerMode === 'solo'
    ? [{ name: 'You' }]
    : normalisePlayerNames(snapshot.playerNames, snapshot.playerCount)
        .map((name, index) => ({ name: name || `Player ${index + 1}` }))

  return {
    players,
    readerMode: readerMode.value,
    difficulty: snapshot.difficulty,
    answersPerCard: snapshot.answersPerCard,
    questionsPerCard: snapshot.questionsPerCard,
    turns: snapshot.turns,
    colours: snapshot.colours.slice(0, snapshot.questionsPerCard),
    slotTags: snapshot.slotTags.slice(0, snapshot.questionsPerCard).map(tags => [...tags]),
    slotTitles: snapshot.slotTitles.slice(0, snapshot.questionsPerCard)
  }
}

// The page loads the stored settings after hydration — mirror them in, pulled
// down to the pack's own turn ceiling.
watch(() => props.settings, (next) => {
  Object.assign(state, withPackMaxTurns(normaliseCardReadingSettings(next)))
})
</script>

<template>
  <div class="gg-setup">
    <nav class="gg-setup__trail" aria-label="Breadcrumb">
      <ol class="gg-setup__trail-list">
        <li
          v-for="(item, index) in trail"
          :key="item.key"
          class="gg-setup__trail-item"
          :data-trail="item.key"
        >
          <NuxtLink
            v-if="item.key === 'home'"
            to="/"
            class="gg-setup__trail-link font-pixel"
          >
            HOME
          </NuxtLink>
          <button
            v-else-if="item.key === 'decks' && !item.current"
            type="button"
            class="gg-setup__trail-link font-pixel"
            @click="showTemplates"
          >
            DECKS
          </button>
          <button
            v-else-if="item.key === 'deck' && !item.current"
            type="button"
            class="gg-setup__trail-link font-pixel"
            @click="section = null"
          >
            {{ item.label }}
          </button>
          <span
            v-else
            class="gg-setup__trail-current font-pixel"
            aria-current="page"
          >{{ item.label }}</span>
          <span
            v-if="index < trail.length - 1"
            class="gg-setup__trail-sep font-pixel"
            aria-hidden="true"
          >›</span>
        </li>
      </ol>
    </nav>

    <CardReadingDeckView
      v-if="showDeck && activeDeck"
      v-model:section="section"
      :deck="activeDeck"
      :decks="decks"
      :settings="state"
      :questions="questions"
      :tags="tags"
      :available="matching"
      :reader-mode="readerMode"
      @change="apply"
      @play="playDeck"
      @update-deck="updateDeckForm"
      @copy-deck="copyDeck"
      @delete-deck="deleteDeck"
      @favourite-deck="favouriteDeck"
      @reader-mode="readerMode = $event"
    />

    <CardReadingDeckPicker
      v-else
      :decks="decks"
      :active-deck-id="activeDeckId"
      @pick="pickDeck"
      @new-deck="newDeck"
    />

    <!-- DEAL THE CARDS — confirm the deal, optionally name the game -->
    <CardReadingGameNameDialog
      v-model:open="dealDialog"
      :deck-name="dealInfo.deckName"
      :cards="dealInfo.cards"
      :questions-per-card="dealInfo.questionsPerCard"
      :questions-in-pack="dealInfo.questionsInPack"
      :difficulty="dealInfo.difficulty"
      :players="dealInfo.players"
      :game-type="dealInfo.gameType"
      @continue="confirmDeal"
      @cancel="cancelDeal"
    />
  </div>
</template>

<style scoped>
.gg-setup {
  display: flex;
  flex-direction: column;
  gap: 1rem;
  width: 100%;
  margin: 0 auto;
}

.gg-setup__trail-list {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.35rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.gg-setup__trail-item {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
}

.gg-setup__trail-link {
  padding: 0;
  font-size: 8px;
  letter-spacing: 0.1em;
  color: var(--color-nes-cyan);
  text-decoration: underline;
  background: transparent;
  border: 0;
  cursor: pointer;
}

.gg-setup__trail-link:hover,
.gg-setup__trail-link:focus-visible {
  color: var(--color-nes-yellow);
  outline: none;
}

.gg-setup__trail-current {
  font-size: 8px;
  letter-spacing: 0.1em;
  color: var(--color-nes-yellow);
}

.gg-setup__trail-sep {
  font-size: 8px;
  color: color-mix(in srgb, var(--color-nes-white) 55%, transparent);
}
</style>
