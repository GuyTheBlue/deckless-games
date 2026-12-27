<script setup lang="ts">
import { MAX_QUESTIONS_PER_CARD, MAX_SLOT_TITLE, SLOT_PALETTE, defaultSlotColour, isHexColour, normaliseSlotTitle, playerCountText } from '~~/layers/trivia/app/utils/card-reading'
import {
  DECK_SORTS,
  MAX_DECK_DESCRIPTION,
  MAX_DECK_NAME,
  MIN_QUESTIONS_PER_CARD,
  MIN_TURNS,
  customDeckNameTaken,
  defaultDeckNameTaken,
  deckPlayerCount,
  deckSummary,
  deckTags,
  filterDecks,
  forecastPack,
  forecastPackForSlots,
  forecastPackText,
  forecastUsageText,
  normaliseDeckDescription,
  normaliseDeckName
} from '~~/layers/trivia/app/utils/card-reading-settings'
import type {
  CardReadingDeck,
  CardReadingSettings,
  DeckForm,
  DeckSort,
  PackForecast,
  PlayerSettings,
  SlotPackForecast
} from '~~/layers/trivia/app/utils/card-reading-settings'
import { TAG_CATEGORY_LABELS, normaliseTags, tagCatalog, tagCategory } from '~~/layers/trivia/app/utils/question-tags'
import type { TagCategory } from '~~/layers/trivia/app/utils/question-tags'
import type { Question } from '~/types/game'

// Deck picker + deck editor for the card-reading game, built out of Nuxt UI
// components (UButton / UInput / USelect / UCard / UBadge / UModal).
//
// There is ONE game. Decks are just configurations of it — no game-type step:
// the flow opens straight on the deck cards.
//   1. DECKS — a filterable + sortable grid of deck cards, narrowed by TAG
//      (never by a game type). Each card shows the deck's name, description,
//      data-set tags, a PLAYER CHIP (👤 seat count — opens the players overlay:
//      count, names, colours, saved with the deck) and a settings cog (opens
//      the deck's settings). PLAY starts the game with that deck. Hard defaults
//      can be copied, custom decks can be deleted. NEW DECK starts one from
//      scratch.
//   2. EDITOR — the deck's settings (name, description, questions per card,
//      turns, difficulty, colour + tag filter + title per question slot, pack
//      forecast). A HARD DEFAULT is read-only: it can only be copied. A CUSTOM
//      deck can be saved over in place (with a confirm dialog) or saved as a
//      new copy.
//
// Presentational only: the setup screen owns the state and listens for the
// emitted events (change / reorder / reset / apply-deck / play-deck /
// new-deck / copy-deck / save-deck / update-deck / delete-deck).
const props = withDefaults(defineProps<{
  settings: CardReadingSettings
  /** Questions in the bank matching the active difficulty filter. */
  available: number
  /** The loaded question bank — enables per-slot tag forecasts. */
  questions?: Question[]
  /** Tag catalogue offered in the slot tag picker (defaults to the bank's). */
  tags?: string[]
  /** Decks offered in the picker (hard defaults + saved). */
  decks?: CardReadingDeck[]
  /** Id of the deck currently selected ('' or null = hand-made set-up). */
  activeDeckId?: string | null
}>(), {
  questions: () => [],
  tags: () => [],
  decks: () => [],
  activeDeckId: null
})

const emit = defineEmits<{
  change: [patch: Partial<CardReadingSettings>]
  reorder: [from: number, to: number]
  reset: []
  'apply-deck': [id: string]
  /** PLAY on a deck card: deal with this deck's settings. */
  'play-deck': [id: string]
  /** NEW DECK from scratch: save the game's default settings under this name. */
  'new-deck': [form: DeckForm]
  /** COPY on a hard default: apply the default, save a copy under this name. */
  'copy-deck': [sourceId: string, form: DeckForm]
  /** SAVE AS NEW from the editor: save the current settings under this name. */
  'save-deck': [form: DeckForm]
  /** SAVE over one of the player's own decks in place. */
  'update-deck': [id: string, form: DeckForm]
  'delete-deck': [id: string]
}>()

/* -------------------------------------------------------------------------- */
/* Retro 8-bit skin for the Nuxt UI components (component-local)               */
/* The shared theme belongs to the design layer — these :ui overrides only     */
/* restyle THIS panel from the existing NES tokens.                            */
/* -------------------------------------------------------------------------- */

const BTN_BASE = 'font-pixel uppercase rounded-none border-3 min-h-11 px-3 py-2 text-[10px] leading-tight tracking-[0.08em] disabled:opacity-40'
const BTN_PRIMARY = `${BTN_BASE} border-[var(--color-nes-black)] bg-[var(--color-nes-yellow)] text-[var(--color-nes-black)] hover:bg-[var(--color-nes-cyan)] active:bg-[var(--color-nes-cyan)] disabled:bg-[var(--color-nes-yellow)]`
const BTN_OUTLINE = `${BTN_BASE} border-[var(--color-nes-cyan)] bg-transparent text-[var(--color-nes-white)] hover:bg-[var(--color-nes-cyan)] active:bg-[var(--color-nes-cyan)] active:text-[var(--color-nes-black)] disabled:bg-transparent`
const BTN_GHOST = `${BTN_BASE} border-[var(--color-nes-white)] bg-transparent text-[var(--color-nes-white)] hover:bg-[var(--color-nes-white)] hover:text-[var(--color-nes-black)] disabled:bg-transparent`

const INPUT_UI = {
  base: 'font-pixel rounded-none w-full min-h-11 bg-[var(--color-nes-black)] text-[var(--color-nes-yellow)] ring-0 border-2 border-[var(--color-nes-cyan)] text-[10px] px-2 py-2 placeholder:text-[var(--color-nes-white)]/45 focus-visible:outline-2 focus-visible:outline-[var(--color-nes-yellow)] disabled:opacity-50'
}

const SELECT_UI = {
  base: 'font-pixel rounded-none w-full min-h-11 bg-[var(--color-nes-black)] text-[var(--color-nes-yellow)] ring-0 border-2 border-[var(--color-nes-cyan)] text-[10px] px-2 py-2 disabled:opacity-50',
  value: 'text-[var(--color-nes-yellow)]',
  placeholder: 'text-[var(--color-nes-white)]/45',
  trailingIcon: 'text-[var(--color-nes-cyan)]',
  content: 'rounded-none border-2 border-[var(--color-nes-cyan)] bg-[var(--color-nes-black)]',
  viewport: 'bg-[var(--color-nes-black)]',
  group: 'p-1',
  item: 'font-pixel rounded-none text-[10px] text-[var(--color-nes-white)] data-[highlighted]:bg-[var(--color-nes-cyan)] data-[highlighted]:text-[var(--color-nes-black)]',
  itemLabel: 'text-[10px] tracking-[0.06em]'
}

const CARD_UI = {
  root: 'rounded-none border-2 border-[var(--color-nes-cyan)]/40 bg-[var(--color-nes-black)]/60 ring-0 divide-[var(--color-nes-cyan)]/25',
  header: 'p-3',
  body: 'p-3',
  footer: 'p-3'
}

const BADGE_BASE = 'font-pixel rounded-none text-[8px] px-1.5 py-0.5 tracking-[0.08em] uppercase border-2'
const BADGE_DEFAULT_UI = { base: `${BADGE_BASE} border-[var(--color-nes-cyan)] bg-[var(--color-nes-cyan)] text-[var(--color-nes-black)]` }
const BADGE_CUSTOM_UI = { base: `${BADGE_BASE} border-[var(--color-nes-white)] bg-transparent text-[var(--color-nes-white)]` }
const BADGE_ACTIVE_UI = { base: `${BADGE_BASE} border-[var(--color-nes-yellow)] bg-[var(--color-nes-yellow)] text-[var(--color-nes-black)]` }
const BADGE_TAG_UI = { base: `${BADGE_BASE} border-[var(--color-nes-cyan)]/50 bg-transparent text-[var(--color-nes-cyan)]` }

/** Palette swatch: fixed 30px square, the colour itself rides on style. */
const SWATCH_BASE = 'rounded-none p-0 w-[30px] h-[30px] min-w-[30px] min-h-[30px] border-2 border-[var(--color-nes-black)] bg-transparent hover:bg-transparent active:bg-transparent'
const SWATCH_ON_UI = `gg-swatch--on ${SWATCH_BASE}`
const SWATCH_OFF_UI = `gg-swatch ${SWATCH_BASE}`

const MODAL_UI = {
  overlay: 'bg-black/75',
  content: 'rounded-none border-4 border-[var(--color-nes-cyan)] bg-[var(--color-nes-black)] text-[var(--color-nes-white)]',
  header: 'p-4',
  body: 'p-4',
  footer: 'p-4',
  title: 'font-pixel text-[11px] uppercase tracking-[0.1em] text-[var(--color-nes-yellow)]',
  description: 'font-pixel text-[9px] leading-relaxed text-[var(--color-nes-white)]/80',
  close: 'text-[var(--color-nes-white)] hover:bg-[var(--color-nes-cyan)] hover:text-[var(--color-nes-black)] rounded-none'
}

/* -------------------------------------------------------------------------- */
/* Stage + picker state                                                        */
/* -------------------------------------------------------------------------- */

/** Deck picker, or the editor for the selected deck. */
const stage = ref<'decks' | 'editor'>('decks')
/** Tag the deck list is narrowed to (null = every deck). */
const tagFilter = ref<string | null>(null)
const search = ref('')
const sort = ref<DeckSort>('default-first')

const GAME_TYPE_OPTIONS: { value: CardReadingSettings['gameType'], label: string }[] = [
  { value: 'one-for-one', label: 'ONE FOR ONE' },
  { value: 'free-play', label: 'FREE PLAY' }
]

const PLAYER_ORDER_OPTIONS: { value: CardReadingSettings['playerOrder'], label: string }[] = [
  { value: 'default', label: 'TABLE ORDER' },
  { value: 'ascending', label: 'A → Z' },
  { value: 'descending', label: 'Z → A' }
]

const DIFFICULTIES: { value: CardReadingSettings['difficulty'], label: string }[] = [
  { value: 'all', label: 'ALL' },
  { value: 'easy', label: 'EASY' },
  { value: 'medium', label: 'MEDIUM' },
  { value: 'hard', label: 'HARD' }
]

/** Every tag a deck in the list carries — the tag filter chips (never a game type). */
const deckTagOptions = computed(() => {
  const seen = new Set<string>()
  for (const deck of props.decks) for (const tag of deckTags(deck)) seen.add(tag)
  return [...seen].sort()
})

/** The deck list after tag filter, search and sort. */
const visibleDecks = computed(() => filterDecks(props.decks, {
  tag: tagFilter.value,
  search: search.value,
  sort: sort.value
}))

const activeDeck = computed(() => props.decks.find(deck => deck.id === props.activeDeckId) ?? null)
/** A hard default is locked: it can be played as-is or copied, never altered. */
const locked = computed(() => activeDeck.value?.isDefault === true)

const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC']

/** "HARD DEFAULT · SHIPS WITH THE GAME" / "SAVED 27 DEC 2026" / "NOT SAVED YET". */
function deckMeta(deck: CardReadingDeck): string {
  if (deck.isDefault) return 'HARD DEFAULT · SHIPS WITH THE GAME'
  const stamp = deck.updatedAt ?? 0
  if (!stamp) return 'NOT SAVED YET'
  const date = new Date(stamp)
  return `SAVED ${date.getDate()} ${MONTHS[date.getMonth()]} ${date.getFullYear()}`
}

/** The custom deck's draft name/description in the editor (rename lives here). */
const draftName = ref('')
const draftDescription = ref('')
watch(activeDeck, (deck) => {
  draftName.value = deck ? deck.name : ''
  draftDescription.value = deck ? deck.description : ''
}, { immediate: true })

/** Has anything changed since the active custom deck was applied? */
const dirty = computed(() => {
  const deck = activeDeck.value
  if (!deck) return true
  if (normaliseDeckName(draftName.value) !== deck.name) return true
  if (normaliseDeckDescription(draftDescription.value) !== (deck.description ?? '')) return true
  return JSON.stringify(props.settings) !== JSON.stringify(deck.settings)
})

/* -------------------------------------------------------------------------- */
/* Dialogs: name + description entry (new / copy / save as new) + confirm      */
/* -------------------------------------------------------------------------- */

/** Where a name dialog was opened from — decides what SAVE does. */
type NameDialogMode = 'new' | 'copy' | 'save-as-new'

const nameDialog = ref<{ open: boolean, mode: NameDialogMode, name: string, description: string, sourceId: string | null }>({
  open: false,
  mode: 'new',
  name: '',
  description: '',
  sourceId: null
})

const nameClean = computed(() => normaliseDeckName(nameDialog.value.name))
const descriptionClean = computed(() => normaliseDeckDescription(nameDialog.value.description))
/** A new/copy deck must not shadow a hard default's name. */
const nameShadowsDefault = computed(() =>
  nameDialog.value.mode !== 'save-as-new' && defaultDeckNameTaken(props.decks, nameClean.value))
/** Saving this name replaces an existing custom deck (custom ids come from the name). */
const nameReplacesCustom = computed(() => customDeckNameTaken(props.decks, nameClean.value))
const nameValid = computed(() => nameClean.value.length > 0 && !nameShadowsDefault.value)

function openNameDialog(mode: NameDialogMode, sourceId: string | null = null, name = '', description = '') {
  nameDialog.value = { open: true, mode, name, description, sourceId }
}

function closeNameDialog() {
  nameDialog.value = { ...nameDialog.value, open: false }
}

/** Apply the name dialog: new deck (from scratch), copy of a default, or save as new. */
function confirmNameDialog() {
  if (!nameValid.value) return
  const { mode, sourceId } = nameDialog.value
  const form: DeckForm = { name: nameClean.value, description: descriptionClean.value }
  closeNameDialog()
  if (mode === 'copy' && sourceId) emit('copy-deck', sourceId, form)
  else if (mode === 'new') emit('new-deck', form)
  else emit('save-deck', form)
  stage.value = 'editor'
}

const confirmDialog = ref<{ open: boolean, kind: 'overwrite' | 'delete' | null, id: string, name: string }>({
  open: false,
  kind: null,
  id: '',
  name: ''
})

function closeConfirm() {
  confirmDialog.value = { ...confirmDialog.value, open: false }
}

/** SAVE on a custom deck — confirm before writing over it. */
function askOverwrite() {
  const deck = activeDeck.value
  if (!deck || deck.isDefault) return
  confirmDialog.value = { open: true, kind: 'overwrite', id: deck.id, name: deck.name }
}

function askDelete(deck: CardReadingDeck) {
  if (deck.isDefault) return
  confirmDialog.value = { open: true, kind: 'delete', id: deck.id, name: deck.name }
}

/* -------------------------------------------------------------------------- */
/* Players overlay — the deck card's player chip (count, names, colours)       */
/* Separate from the settings cog: the cog is deck settings, this is the table */
/* -------------------------------------------------------------------------- */

const playerDialog = ref<{ open: boolean, deckId: string | null }>({ open: false, deckId: null })

/** The deck whose player chip was pressed (null = the table's own players). */
const playerDialogDeck = computed(() => props.decks.find(deck => deck.id === playerDialog.value.deckId) ?? null)

/**
 * Seed the dialog from the seats the deck actually plays with: a custom deck
 * keeps the players it was saved with, while a hard default plays with the
 * table's own seats (a default never overwrites the table's players — see
 * applyDeckToSettings). SAVE writes to the table, so the dialog must show the
 * same values the table holds or the edits would be overwritten on reopen.
 */
const playerDialogSettings = computed<CardReadingSettings>(() => {
  const deck = playerDialogDeck.value
  return deck && !deck.isDefault ? deck.settings : props.settings
})

/**
 * The deck card's player chip: shows the seat count the deck plays with, opens
 * the players overlay. A hard default plays with the table's seats; a custom
 * deck with the players it was saved with.
 */
function deckPlayerText(deck: CardReadingDeck): string {
  return playerCountText(deck.isDefault ? props.settings.playerCount : deckPlayerCount(deck))
}

function openPlayers(deck: CardReadingDeck) {
  // Selecting the deck first keeps the table and the dialog on the same seats.
  if (deck.id !== props.activeDeckId) emit('apply-deck', deck.id)
  playerDialog.value = { open: true, deckId: deck.id }
}

/**
 * SAVE on the players overlay: the seat count, names and colours become the
 * table's settings. A custom deck keeps them — they are written back into the
 * deck in place. A hard default can never be altered, so the table detaches
 * from it instead (the setup screen's deck settle handles that).
 */
function savePlayers(players: PlayerSettings) {
  const deck = playerDialogDeck.value
  emit('change', players)
  if (deck && !deck.isDefault) {
    emit('update-deck', deck.id, { name: deck.name, description: deck.description })
  }
}

function confirmYes() {
  const { kind, id } = confirmDialog.value
  closeConfirm()
  if (kind === 'overwrite') {
    emit('update-deck', id, {
      name: normaliseDeckName(draftName.value) || activeDeck.value?.name || '',
      description: normaliseDeckDescription(draftDescription.value)
    })
  }
  else if (kind === 'delete') {
    emit('delete-deck', id)
    if (props.activeDeckId === id) stage.value = 'decks'
  }
}

/** PLAY: deal the cards with this deck straight away. */
function playDeck(deck: CardReadingDeck) {
  emit('play-deck', deck.id)
}

/** Settings cog: select the deck and open its settings. */
function openDeckEditor(deck: CardReadingDeck) {
  emit('apply-deck', deck.id)
  stage.value = 'editor'
}

/** Copy a hard default (applied first so the copy starts from its settings). */
function copyDeck(deck: CardReadingDeck) {
  openNameDialog('copy', deck.id, `${deck.name} COPY`, deck.description)
}

function copyActive() {
  if (!activeDeck.value) return
  copyDeck(activeDeck.value)
}

/** SAVE AS NEW from inside the editor (custom deck, or a hand-made set-up). */
function saveAsNew() {
  const base = activeDeck.value?.name ?? 'MY DECK'
  const description = activeDeck.value?.description ?? ''
  openNameDialog('save-as-new', null, `${base} COPY`, description)
}

/* -------------------------------------------------------------------------- */
/* Settings editors                                                            */
/* -------------------------------------------------------------------------- */

/** One colour row per question slot on a card (Q1..QX). */
const slotColours = computed(() => props.settings.colours.slice(0, props.settings.questionsPerCard))
const slotTagFilters = computed(() => props.settings.slotTags.slice(0, props.settings.questionsPerCard))
/** Optional label per question slot ('' = no title). A label only — never a filter. */
const slotTitles = computed(() => props.settings.slotTitles.slice(0, props.settings.questionsPerCard))
/** Uncommitted text of a title input that has focus (raw, not yet trimmed). */
const titleDrafts = ref<Record<number, { raw: string, clean: string } | undefined>>({})

// A draft only describes the title it was typed against. When the slot's
// stored title changes underneath — a reorder, a deck load, a reset — the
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

/** Which slot's tag picker is open (null = none). */
const openTagSlot = ref<number | null>(null)

function toggleTagPicker(slot: number) {
  openTagSlot.value = openTagSlot.value === slot ? null : slot
}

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

function onCountInput(value: string | number) {
  emit('change', { questionsPerCard: Number(value) })
}

function onTurnsInput(value: string | number) {
  emit('change', { turns: Number(value) })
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
function onSlotTitleInput(slot: number, value: string | number) {
  const raw = String(value)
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
</script>

<template>
  <section class="gg-cset" aria-label="Card-reading decks">
    <!-- STAGE 1 — deck cards (no game-type step: decks are just configurations) -->
    <template v-if="stage === 'decks'">
      <div class="gg-cset__block gg-cset__decks">
        <div class="gg-cset__decks-head">
          <span class="gg-cset__label font-pixel">1 · DECKS</span>
          <UButton
            class="gg-cset__deck-new font-pixel"
            :ui="{ base: BTN_PRIMARY }"
            label="NEW DECK"
            aria-label="New deck"
            @click="openNameDialog('new')"
          />
        </div>

        <div v-if="deckTagOptions.length > 1" class="gg-cset__tagfilter" role="group" aria-label="Filter decks by tag">
          <UButton
            class="gg-cset__tagfilter-chip font-pixel"
            data-deck-tag-filter="all"
            :ui="{ base: tagFilter === null ? BTN_PRIMARY : BTN_OUTLINE }"
            label="ALL"
            :aria-pressed="tagFilter === null"
            @click="tagFilter = null"
          />
          <UButton
            v-for="tag in deckTagOptions"
            :key="tag"
            class="gg-cset__tagfilter-chip font-pixel"
            :data-deck-tag-filter="tag"
            :ui="{ base: tagFilter === tag ? BTN_PRIMARY : BTN_OUTLINE }"
            :label="tag.toUpperCase()"
            :aria-pressed="tagFilter === tag"
            @click="tagFilter = tagFilter === tag ? null : tag"
          />
        </div>

        <div class="gg-cset__tools">
          <UInput
            id="gg-cset-deck-search"
            v-model="search"
            placeholder="SEARCH DECKS"
            :ui="INPUT_UI"
            aria-label="Search decks"
            autocomplete="off"
          />
          <USelect
            id="gg-cset-deck-sort"
            v-model="sort"
            :items="DECK_SORTS"
            :ui="SELECT_UI"
            aria-label="Sort decks"
          />
        </div>

        <div v-if="!activeDeck" class="gg-cset__current">
          <p class="gg-cset__hint">
            THIS TABLE IS ON A HAND-MADE SET-UP THAT ISN'T SAVED AS A DECK YET.
          </p>
          <UButton
            class="gg-cset__current-edit font-pixel"
            :ui="{ base: BTN_OUTLINE }"
            label="EDIT CURRENT SET-UP"
            aria-label="Edit current set-up"
            @click="stage = 'editor'"
          />
        </div>

        <ul v-if="visibleDecks.length" class="gg-cset__deck-list">
          <li v-for="deck in visibleDecks" :key="deck.id">
            <UCard
              :ui="CARD_UI"
              class="gg-cset__deck-card"
              :class="{
                'gg-cset__deck-card--active': deck.id === activeDeckId,
                'gg-cset__deck-card--default': deck.isDefault
              }"
              :data-deck="deck.id"
            >
              <template #header>
                <div class="gg-cset__deck-top">
                  <h3 class="gg-cset__deck-name font-pixel">
                    {{ deck.name.toUpperCase() }}
                  </h3>
                  <span class="gg-cset__deck-badges">
                    <UBadge :ui="deck.isDefault ? BADGE_DEFAULT_UI : BADGE_CUSTOM_UI">
                      {{ deck.isDefault ? 'DEFAULT' : 'CUSTOM' }}
                    </UBadge>
                    <UBadge
                      v-if="deck.id === activeDeckId"
                      :ui="BADGE_ACTIVE_UI"
                    >
                      ACTIVE
                    </UBadge>
                  </span>
                </div>
                <p v-if="deck.description" class="gg-cset__deck-desc font-pixel">
                  {{ deck.description }}
                </p>
                <p v-if="deck.mode === 'multiple-choice'" class="gg-cset__deck-mode-wrap">
                  <UBadge class="gg-cset__deck-mode" :ui="BADGE_TAG_UI">
                    MULTIPLE CHOICE PAGE
                  </UBadge>
                </p>
                <p class="gg-cset__deck-tags">
                  <UBadge
                    v-for="tag in deckTags(deck)"
                    :key="tag"
                    class="gg-cset__deck-tag"
                    :ui="BADGE_TAG_UI"
                  >
                    {{ tag }}
                  </UBadge>
                </p>
                <p class="gg-cset__deck-summary font-pixel">
                  {{ deckSummary(deck) }}
                </p>
                <p class="gg-cset__deck-meta font-pixel">
                  {{ deckMeta(deck) }}
                </p>
              </template>

              <template #footer>
                <div class="gg-cset__deck-actions">
                  <UButton
                    class="gg-cset__play font-pixel"
                    :ui="{ base: BTN_PRIMARY }"
                    label="PLAY"
                    :aria-label="`Play ${deck.name}`"
                    @click="playDeck(deck)"
                  />
                  <UButton
                    class="gg-cset__players font-pixel"
                    :ui="{ base: BTN_OUTLINE }"
                    :label="`👤 ${deckPlayerText(deck)}`"
                    :aria-label="`Players for ${deck.name}`"
                    @click="openPlayers(deck)"
                  />
                  <UButton
                    class="gg-cset__cog font-pixel"
                    :ui="{ base: BTN_OUTLINE }"
                    label="⚙"
                    :aria-label="`Deck settings for ${deck.name}`"
                    @click="openDeckEditor(deck)"
                  />
                  <UButton
                    v-if="deck.isDefault"
                    class="gg-cset__deck-copy font-pixel"
                    :ui="{ base: BTN_OUTLINE }"
                    label="COPY"
                    :aria-label="`Copy ${deck.name}`"
                    @click="copyDeck(deck)"
                  />
                  <UButton
                    v-if="!deck.isDefault"
                    class="gg-cset__deck-delete font-pixel"
                    :ui="{ base: BTN_GHOST }"
                    label="DELETE"
                    :aria-label="`Delete ${deck.name}`"
                    @click="askDelete(deck)"
                  />
                </div>
              </template>
            </UCard>
          </li>
        </ul>

        <p v-else class="gg-cset__hint gg-cset__decks-empty" data-decks-empty>
          NO DECKS MATCH THIS SEARCH.
        </p>
      </div>
    </template>

    <!-- STAGE 2 — the selected deck's settings -->
    <template v-else>
      <div class="gg-cset__editor-head">
        <UButton
          class="gg-cset__back font-pixel"
          :ui="{ base: BTN_GHOST }"
          label="DECKS"
          aria-label="Back to decks"
          @click="stage = 'decks'"
        />
        <span class="gg-cset__label font-pixel">
          {{ activeDeck ? (locked ? 'HARD DEFAULT DECK' : 'MY DECK') : 'CUSTOM SET-UP' }}
        </span>
      </div>

      <!-- Hard defaults cannot be altered: play as-is, or copy to edit. -->
      <div v-if="locked" class="gg-cset__locked" data-locked>
        <p class="gg-cset__locked-text font-pixel">
          {{ activeDeck?.name.toUpperCase() }} IS A HARD DEFAULT DECK — IT CANNOT BE ALTERED.
          COPY IT TO MAKE YOUR OWN.
        </p>
        <div class="gg-cset__locked-actions">
          <UButton
            class="gg-cset__copy-edit font-pixel"
            :ui="{ base: BTN_PRIMARY }"
            label="COPY & EDIT"
            aria-label="Copy deck and edit"
            @click="copyActive"
          />
          <UButton
            class="gg-cset__play-default font-pixel"
            :ui="{ base: BTN_OUTLINE }"
            label="PLAY"
            :aria-label="`Play ${activeDeck?.name}`"
            @click="activeDeck && playDeck(activeDeck)"
          />
        </div>
      </div>

      <!-- Custom deck / hand-made set-up: name + description can be edited here. -->
      <template v-else>
        <div class="gg-cset__block gg-cset__name">
          <span class="gg-cset__label font-pixel">DECK NAME</span>
          <UInput
            id="gg-cset-deck-name"
            v-model="draftName"
            :ui="INPUT_UI"
            :maxlength="MAX_DECK_NAME"
            placeholder="DECK NAME"
            aria-label="Deck name"
            autocomplete="off"
          />
        </div>
        <div class="gg-cset__block gg-cset__description">
          <span class="gg-cset__label font-pixel">DESCRIPTION (OPTIONAL)</span>
          <UInput
            id="gg-cset-deck-description"
            v-model="draftDescription"
            :ui="INPUT_UI"
            :maxlength="MAX_DECK_DESCRIPTION"
            placeholder="E.G. SEASON 1-3, HARD QUESTIONS, 6 PER CARD"
            aria-label="Deck description"
            autocomplete="off"
          />
        </div>
      </template>

      <div class="gg-cset__block">
        <label class="gg-cset__label font-pixel" for="gg-cset-per-card">QUESTIONS PER CARD</label>
        <UInput
          id="gg-cset-per-card"
          :ui="INPUT_UI"
          type="number"
          inputmode="numeric"
          :min="MIN_QUESTIONS_PER_CARD"
          :max="MAX_QUESTIONS_PER_CARD"
          :model-value="settings.questionsPerCard"
          :disabled="locked"
          aria-label="Questions per card"
          @update:model-value="onCountInput"
        />
        <p class="gg-cset__hint">
          SLOTS 1-{{ settings.questionsPerCard }} — ONE COLOUR AND TAG FILTER EACH. THE READER PICKS ONE PER TURN.
        </p>
      </div>

      <div class="gg-cset__block">
        <label class="gg-cset__label font-pixel" for="gg-cset-turns">TURNS (CARDS)</label>
        <UInput
          id="gg-cset-turns"
          :ui="INPUT_UI"
          type="number"
          inputmode="numeric"
          :min="MIN_TURNS"
          :max="maxTurns"
          :model-value="settings.turns"
          :disabled="locked"
          aria-label="Turns"
          @update:model-value="onTurnsInput"
        />
        <p class="gg-cset__hint" data-max-turns>
          ONE TURN = ONE CARD · MAX {{ maxTurns }} TURNS ({{ forecast.available }} ÷ {{ settings.questionsPerCard }})
        </p>
      </div>

      <div class="gg-cset__block gg-cset__playstyle">
        <span class="gg-cset__label font-pixel">PLAY STYLE</span>
        <div class="gg-cset__choices" role="group" aria-label="Play style (settings)">
          <UButton
            v-for="option in GAME_TYPE_OPTIONS"
            :key="option.value"
            class="gg-cset__choice font-pixel"
            :ui="{ base: settings.gameType === option.value ? BTN_PRIMARY : BTN_OUTLINE }"
            :label="option.label"
            :disabled="locked"
            :aria-pressed="settings.gameType === option.value"
            @click="emit('change', { gameType: option.value })"
          />
        </div>
        <p class="gg-cset__hint">
          ONE FOR ONE: ONE CARD PER TURN, ONE QUESTION PER CARD. FREE PLAY: CARD IN THE MIDDLE,
          READ AS MANY QUESTIONS AS YOU LIKE, TAP A PLAYER ICON TO SWITCH TURN, STATS PER PLAYER.
        </p>

        <div v-if="settings.gameType === 'free-play'" class="gg-cset__choices" role="group" aria-label="Player order (settings)">
          <UButton
            v-for="order in PLAYER_ORDER_OPTIONS"
            :key="order.value"
            class="gg-cset__choice font-pixel"
            :ui="{ base: settings.playerOrder === order.value ? BTN_PRIMARY : BTN_OUTLINE }"
            :label="order.label"
            :disabled="locked"
            :aria-pressed="settings.playerOrder === order.value"
            @click="emit('change', { playerOrder: order.value })"
          />
        </div>
        <p v-if="settings.gameType === 'free-play'" class="gg-cset__hint">
          PLAYER ORDER — WHO END TURN PRESELECTS NEXT.
        </p>
      </div>

      <div class="gg-cset__block">
        <span class="gg-cset__label font-pixel">DIFFICULTY</span>
        <div class="gg-cset__choices" role="group" aria-label="Difficulty (settings)">
          <UButton
            v-for="option in DIFFICULTIES"
            :key="option.value"
            class="gg-cset__choice font-pixel"
            :ui="{ base: settings.difficulty === option.value ? BTN_PRIMARY : BTN_OUTLINE }"
            :label="option.label"
            :disabled="locked"
            :aria-pressed="settings.difficulty === option.value"
            @click="emit('change', { difficulty: option.value })"
          />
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
            :draggable="!locked"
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
              <UButton
                v-for="swatch in SLOT_PALETTE"
                :key="swatch.hex"
                class="gg-cset__swatch"
                :ui="{ base: paletteColour(slot) === swatch.hex ? SWATCH_ON_UI : SWATCH_OFF_UI }"
                :style="{ background: swatch.hex }"
                :aria-label="`Slot ${slot + 1}: ${swatch.name}`"
                :aria-pressed="paletteColour(slot) === swatch.hex"
                :disabled="locked"
                @click="pickColour(slot, swatch.hex)"
              />
            </span>
            <input
              class="gg-cset__colour-input"
              type="color"
              :value="colour"
              :disabled="locked"
              :aria-label="`Custom colour for slot ${slot + 1}`"
              @change="onColourInput(slot, $event)"
            >

            <UInput
              class="gg-cset__title-input"
              :ui="{ base: 'font-pixel rounded-none w-full min-h-11 bg-[var(--color-nes-black)] text-[var(--color-nes-yellow)] ring-0 border-2 border-[var(--color-nes-cyan)]/45 text-[10px] px-2 py-2 placeholder:text-[var(--color-nes-white)]/45 disabled:opacity-50' }"
              type="text"
              :model-value="slotTitleValue(slot)"
              :placeholder="`TITLE FOR Q${slot + 1} (OPTIONAL)`"
              :aria-label="`Slot ${slot + 1} title`"
              :maxlength="MAX_SLOT_TITLE"
              :disabled="locked"
              autocomplete="off"
              @update:model-value="onSlotTitleInput(slot, $event)"
              @blur="onSlotTitleBlur(slot)"
            />

            <div class="gg-cset__tagpick">
              <UButton
                class="gg-cset__tagpick-toggle font-pixel"
                :ui="{ base: BTN_OUTLINE }"
                :label="slotTagLabel(slot)"
                :aria-label="`Slot ${slot + 1} tag filter`"
                :aria-expanded="openTagSlot === slot"
                :disabled="locked"
                @click="toggleTagPicker(slot)"
              />
              <div v-if="openTagSlot === slot" class="gg-cset__tagpick-body">
                <div
                  v-for="group in tagGroups"
                  :key="group.category"
                  class="gg-cset__taggroup"
                  role="group"
                  :aria-label="`Slot ${slot + 1} ${group.label.toLowerCase()} tags`"
                >
                  <span class="gg-cset__taggrouplabel font-pixel">{{ group.label }}</span>
                  <UButton
                    v-for="tag in group.tags"
                    :key="tag"
                    class="gg-cset__tag font-pixel"
                    :ui="{ base: slotHasTag(slot, tag) ? BTN_PRIMARY : BTN_OUTLINE }"
                    :label="tag.toUpperCase()"
                    :aria-label="`Slot ${slot + 1} tag ${tag}`"
                    :aria-pressed="slotHasTag(slot, tag)"
                    :disabled="locked"
                    @click="toggleTag(slot, tag)"
                  />
                </div>
                <UButton
                  v-if="(slotTagFilters[slot] ?? []).length > 0"
                  class="gg-cset__tagclear font-pixel"
                  :ui="{ base: BTN_GHOST }"
                  label="CLEAR TAGS (ANY QUESTION)"
                  :aria-label="`Clear tags for slot ${slot + 1}`"
                  :disabled="locked"
                  @click="clearSlotTags(slot)"
                />
              </div>
            </div>

            <span v-if="slotMatchText(slot)" class="gg-cset__slot-count font-pixel">
              {{ slotMatchText(slot) }}
            </span>

            <span class="gg-cset__moves" role="group" :aria-label="`Slot ${slot + 1} position`">
              <UButton
                class="gg-cset__move font-pixel"
                :ui="{ base: BTN_OUTLINE }"
                label="^"
                :aria-label="`Move slot ${slot + 1} earlier`"
                :disabled="locked || slot === 0"
                @click="moveSlot(slot, slot - 1)"
              />
              <UButton
                class="gg-cset__move font-pixel"
                :ui="{ base: BTN_OUTLINE }"
                label="v"
                :aria-label="`Move slot ${slot + 1} later`"
                :disabled="locked || slot >= settings.questionsPerCard - 1"
                @click="moveSlot(slot, slot + 1)"
              />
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

      <div class="gg-cset__actions">
        <template v-if="!locked && activeDeck">
          <UButton
            class="gg-cset__save font-pixel"
            :ui="{ base: BTN_PRIMARY }"
            label="SAVE"
            aria-label="Save deck"
            :disabled="!dirty"
            @click="askOverwrite"
          />
          <UButton
            class="gg-cset__save-new font-pixel"
            :ui="{ base: BTN_OUTLINE }"
            label="SAVE AS NEW"
            aria-label="Save as new deck"
            @click="saveAsNew"
          />
          <UButton
            class="gg-cset__deck-delete font-pixel"
            :ui="{ base: BTN_GHOST }"
            label="DELETE"
            aria-label="Delete deck"
            @click="askDelete(activeDeck)"
          />
        </template>
        <template v-else-if="!locked">
          <span class="gg-cset__label font-pixel">2 · SAVE</span>
          <UButton
            class="gg-cset__save-new font-pixel"
            :ui="{ base: BTN_PRIMARY }"
            label="SAVE AS NEW DECK"
            aria-label="Save as new deck"
            @click="saveAsNew"
          />
        </template>
      </div>

      <UButton
        class="gg-cset__reset font-pixel"
        :ui="{ base: BTN_GHOST }"
        label="RESET TO DEFAULTS"
        aria-label="Reset to defaults"
        @click="emit('reset')"
      />
    </template>

    <!-- NAME DIALOG — new deck / copy of a default / save as new -->
    <UModal v-model:open="nameDialog.open" :ui="MODAL_UI">
      <template #header>
        <h2 class="gg-cset__modal-title font-pixel">
          {{ nameDialog.mode === 'copy' ? 'COPY DECK' : nameDialog.mode === 'save-as-new' ? 'SAVE AS NEW DECK' : 'NEW DECK' }}
        </h2>
      </template>
      <template #body>
        <div class="gg-cset__modal-body">
          <p class="gg-cset__hint">
            {{ nameDialog.mode === 'copy'
              ? 'A HARD DEFAULT DECK CANNOT BE ALTERED. YOUR COPY STARTS FROM ITS SETTINGS AND IS FULLY EDITABLE.'
              : nameDialog.mode === 'save-as-new'
                ? 'SAVES THE CURRENT SETTINGS UNDER A NEW NAME.'
                : 'START FROM SCRATCH WITH THE GAME\'S DEFAULT SETTINGS.' }}
          </p>
          <label class="gg-cset__label font-pixel" for="gg-cset-name-input">DECK NAME</label>
          <UInput
            id="gg-cset-name-input"
            v-model="nameDialog.name"
            :ui="INPUT_UI"
            :maxlength="MAX_DECK_NAME"
            placeholder="DECK NAME"
            aria-label="Deck name (new)"
            autocomplete="off"
            @keyup.enter="confirmNameDialog"
          />
          <label class="gg-cset__label font-pixel" for="gg-cset-desc-input">DESCRIPTION (OPTIONAL)</label>
          <UInput
            id="gg-cset-desc-input"
            v-model="nameDialog.description"
            :ui="INPUT_UI"
            :maxlength="MAX_DECK_DESCRIPTION"
            placeholder="E.G. SEASON 1-3, HARD QUESTIONS"
            aria-label="Deck description (new)"
            autocomplete="off"
            @keyup.enter="confirmNameDialog"
          />
          <p v-if="nameShadowsDefault" class="gg-cset__warn font-pixel" data-name-clash>
            THAT NAME BELONGS TO A HARD DEFAULT DECK — PICK ANOTHER.
          </p>
          <p v-else-if="nameReplacesCustom" class="gg-cset__warn font-pixel" data-name-replace>
            A DECK WITH THAT NAME ALREADY EXISTS — SAVING REPLACES IT.
          </p>
        </div>
      </template>
      <template #footer>
        <div class="gg-cset__modal-actions">
          <UButton
            class="gg-cset__name-cancel font-pixel"
            :ui="{ base: BTN_GHOST }"
            label="CANCEL"
            @click="closeNameDialog"
          />
          <UButton
            class="gg-cset__name-save font-pixel"
            :ui="{ base: BTN_PRIMARY }"
            :label="nameDialog.mode === 'copy' ? 'COPY & EDIT' : 'SAVE'"
            :disabled="!nameValid"
            @click="confirmNameDialog"
          />
        </div>
      </template>
    </UModal>

    <!-- PLAYERS OVERLAY — the deck card's player chip: count, names, colours -->
    <CardReadingPlayersDialog
      v-model:open="playerDialog.open"
      :settings="playerDialogSettings"
      :deck-name="playerDialogDeck?.name ?? ''"
      @save="savePlayers"
    />

    <!-- CONFIRM DIALOG — overwrite / delete a deck -->
    <UModal v-model:open="confirmDialog.open" :ui="MODAL_UI">
      <template #header>
        <h2 class="gg-cset__modal-title font-pixel">
          {{ confirmDialog.kind === 'delete' ? 'DELETE DECK?' : 'OVERWRITE DECK?' }}
        </h2>
      </template>
      <template #body>
        <p class="gg-cset__hint">
          {{ confirmDialog.kind === 'delete'
            ? `DELETE "${confirmDialog.name.toUpperCase()}"? THIS CANNOT BE UNDONE.`
            : `SAVE YOUR CHANGES OVER "${confirmDialog.name.toUpperCase()}"? ITS OLD SETTINGS ARE REPLACED.` }}
        </p>
      </template>
      <template #footer>
        <div class="gg-cset__modal-actions">
          <UButton
            class="gg-cset__confirm-cancel font-pixel"
            :ui="{ base: BTN_GHOST }"
            label="CANCEL"
            @click="closeConfirm"
          />
          <UButton
            class="gg-cset__confirm-yes font-pixel"
            :ui="{ base: BTN_PRIMARY }"
            :label="confirmDialog.kind === 'delete' ? 'DELETE' : 'OVERWRITE'"
            @click="confirmYes"
          />
        </div>
      </template>
    </UModal>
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

.gg-cset__hint {
  font-size: 8px;
  line-height: 1.8;
  letter-spacing: 0.06em;
  color: color-mix(in srgb, var(--color-nes-white) 70%, transparent);
}

/* ---- deck cards ---- */

.gg-cset__decks-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
}

.gg-cset__tools {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

/* Tag chips narrow the deck list — tags, never a game type. */
.gg-cset__tagfilter {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
}

.gg-cset__deck-mode-wrap {
  margin-top: 0.4rem;
}

.gg-cset__current {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
  padding: 0.5rem;
  border: 2px dashed color-mix(in srgb, var(--color-nes-cyan) 45%, transparent);
}

/* ONE scroll area: the deck list never scrolls inside the page — the page
   itself is the only scroll container (nested scroll traps the thumb). */
.gg-cset__deck-list {
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.gg-cset__deck-card--active {
  border-color: var(--color-nes-yellow);
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--color-nes-yellow) 55%, transparent);
}

.gg-cset__deck-card--default {
  border-style: dashed;
}

.gg-cset__deck-top {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.4rem;
}

.gg-cset__deck-name {
  font-size: 9px;
  letter-spacing: 0.06em;
  color: var(--color-nes-yellow);
}

.gg-cset__deck-badges {
  display: inline-flex;
  flex-wrap: wrap;
  gap: 0.25rem;
}

.gg-cset__deck-desc {
  margin-top: 0.4rem;
  font-size: 8px;
  line-height: 1.7;
  letter-spacing: 0.05em;
  color: var(--color-nes-white);
}

.gg-cset__deck-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 0.25rem;
  margin-top: 0.4rem;
}

.gg-cset__deck-summary {
  margin-top: 0.4rem;
  font-size: 8px;
  letter-spacing: 0.06em;
  color: var(--color-nes-white);
}

.gg-cset__deck-meta {
  margin-top: 0.3rem;
  font-size: 8px;
  letter-spacing: 0.06em;
  color: color-mix(in srgb, var(--color-nes-cyan) 75%, transparent);
}

.gg-cset__deck-actions,
.gg-cset__actions,
.gg-cset__locked-actions,
.gg-cset__modal-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}

.gg-cset__play {
  flex: 1 1 auto;
}

.gg-cset__players {
  white-space: nowrap;
  border-style: dashed;
}

.gg-cset__cog {
  min-width: 44px;
}

.gg-cset__actions {
  flex-direction: column;
}

/* ---- editor ---- */

.gg-cset__editor-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
}

.gg-cset__locked {
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
  padding: 0.6rem;
  border: 2px dashed var(--color-nes-yellow);
  background: color-mix(in srgb, var(--color-nes-yellow) 8%, transparent);
}

.gg-cset__locked-text {
  font-size: 8px;
  line-height: 1.8;
  letter-spacing: 0.06em;
  color: var(--color-nes-yellow);
}

.gg-cset__choices {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}

/* Same rule as the deck list: the slot rows grow the page, they never
   become a second scroll container of their own. */
.gg-cset__slots {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  margin: 0;
  padding: 0;
  list-style: none;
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
  min-width: 30px;
}

.gg-swatch--on {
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

.gg-cset__title-input {
  flex: 1 1 100%;
  min-width: 0;
}

.gg-cset__tagpick {
  flex: 1 1 100%;
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
  border: 2px solid color-mix(in srgb, var(--color-nes-cyan) 30%, transparent);
  padding: 0.35rem;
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

.gg-cset__modal-body {
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
}

.gg-cset__modal-title {
  font-size: 11px;
  letter-spacing: 0.1em;
  color: var(--color-nes-yellow);
}

@media (min-width: 768px) {
  .gg-cset {
    padding: 1.25rem 1.1rem;
  }

  .gg-cset__tools {
    flex-direction: row;
  }

  .gg-cset__deck-list {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    align-items: stretch;
  }

  .gg-cset__actions {
    flex-direction: row;
    flex-wrap: wrap;
    align-items: center;
  }
}
</style>
