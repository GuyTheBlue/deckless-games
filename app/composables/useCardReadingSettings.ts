import {
  allCardReadingDecks,
  applyDeckToSettings,
  customDeckNameTaken,
  deckIdForName,
  defaultCardReadingSettings,
  deleteCustomDeck,
  findDeck,
  moveSlot,
  normaliseCardReadingSettings,
  normaliseDeckName,
  readCardReadingSettings,
  readCustomDecks,
  rekeyDeckId,
  saveCustomDeck,
  setSlotTags,
  setSlotTitle as setSlotTitleIn,
  updateCustomDeck,
  writeCardReadingSettings
} from '~~/layers/trivia/app/utils/card-reading-settings'
import type {
  CardReadingDeck,
  CardReadingSettings,
  DeckDraft,
  DeckMode,
  PlayerMode,
  StoredCardReadingDeck
} from '~~/layers/trivia/app/utils/card-reading-settings'
import type { QuestionDifficulty } from '~/types/game'

export type { CardReadingDeck, CardReadingSettings, DeckMode, PlayerMode, StoredCardReadingDeck }

/** What the setup screen hands in when saving a custom deck. */
export interface DeckInput {
  name: string
  description?: string
  /** Which play page the deck opens (defaults to the read-aloud game). */
  mode?: DeckMode
}

/**
 * Card-reading game-type settings, shared by every card-reading game and
 * persisted in localStorage (key `guy-games:card-reading:settings`).
 *
 * Lives in useState so the setup screen and the play screen agree, and so
 * navigating away and back keeps the table's settings. The stored copy is read
 * client-side on mount (never during SSR) so the server-rendered setup screen
 * always paints the defaults and hydration stays clean.
 *
 * Decks: hard defaults ("Friends Trivia 6", "Friends Trivia 10", "Mixed Trivia
 * 6") always show and can only be copied; the player's own decks live in
 * localStorage under `guy-games:card-reading:decks` (legacy `presets` blobs
 * are migrated on read).
 */
export function useCardReadingSettings() {
  const settings = useState<CardReadingSettings>('gg-card-reading-settings', () => defaultCardReadingSettings())
  const hydrated = useState<boolean>('gg-card-reading-settings-hydrated', () => false)
  const customDecks = useState<StoredCardReadingDeck[]>('gg-card-reading-decks', () => [])
  /** Id of the deck the table is currently on (null = hand-made set-up). */
  const activeDeckId = useState<string | null>('gg-card-reading-active-deck', () => null)

  /** Hard defaults first, then the player's own saved decks. */
  const decks = computed<CardReadingDeck[]>(() => allCardReadingDecks(customDecks.value))

  /** Read the stored settings + saved decks once, after hydration. No-op on the server. */
  function loadSettings() {
    if (!import.meta.client || hydrated.value) return
    settings.value = readCardReadingSettings(window.localStorage)
    customDecks.value = readCustomDecks(window.localStorage)
    hydrated.value = true
  }

  /** Merge a patch into the settings, clamp it and write it back to storage. */
  function updateSettings(patch: Partial<CardReadingSettings>) {
    settings.value = normaliseCardReadingSettings({ ...settings.value, ...patch })
    if (import.meta.client) writeCardReadingSettings(window.localStorage, settings.value)
  }

  /** Repaint one question slot (0-based) and persist. */
  function setSlotColour(slotIndex: number, hex: string) {
    const colours = [...settings.value.colours]
    colours[slotIndex] = hex
    updateSettings({ colours })
  }

  /** Assign a tag filter (AND logic) to one question slot (0-based) and persist. */
  function setSlotTagFilter(slotIndex: number, tags: readonly string[]) {
    settings.value = setSlotTags(settings.value, slotIndex, tags)
    if (import.meta.client) writeCardReadingSettings(window.localStorage, settings.value)
  }

  /** Set the optional title (label) on one question slot (0-based) and persist. */
  function setSlotTitle(slotIndex: number, title: string) {
    settings.value = setSlotTitleIn(settings.value, slotIndex, title)
    if (import.meta.client) writeCardReadingSettings(window.localStorage, settings.value)
  }

  /** Drag-and-drop reorder: the slot (colour + tags + title) moves from `from` to `to`. */
  function reorderSlots(from: number, to: number) {
    settings.value = moveSlot(settings.value, from, to)
    if (import.meta.client) writeCardReadingSettings(window.localStorage, settings.value)
  }

  /** Select the deck the table is on (null = hand-made set-up). */
  function selectDeck(id: string | null) {
    activeDeckId.value = id
  }

  /** Save the current settings as a named custom deck and select it. */
  function saveDeck(input: DeckInput): string | null {
    if (!import.meta.client) return null
    const clean = normaliseDeckName(input.name)
    if (!clean) return null
    const draft: DeckDraft = {
      name: clean,
      description: input.description ?? '',
      mode: input.mode ?? 'card-reading',
      settings: settings.value
    }
    customDecks.value = saveCustomDeck(window.localStorage, draft)
    const id = customDecks.value.find(deck => deck.id === deckIdForName(clean))?.id ?? null
    if (id) activeDeckId.value = id
    return id
  }

  /**
   * COPY a deck — hard default or the player's own — into a brand-new,
   * INDEPENDENT custom deck under a new name, and select it.
   *
   * The copy is built from the SOURCE deck's own snapshot (its settings + its
   * deck mode), never from the table's live settings: those may belong to
   * whatever was playing before (e.g. the player's own custom deck), which is
   * how a "copy & edit" of a template used to end up as a copy of the wrong
   * deck. A default deck keeps the table's seats (seats belong to the table),
   * exactly like applying it does.
   *
   * A name that is already taken is REFUSED (null): copying never overwrites
   * an existing custom deck — the copy must be a new, separate deck.
   */
  function copyDeck(sourceId: string, input: DeckInput): string | null {
    if (!import.meta.client) return null
    const source = findDeck(decks.value, sourceId)
    if (!source) return null
    const clean = normaliseDeckName(input.name)
    if (!clean) return null
    if (customDeckNameTaken(decks.value, clean)) return null

    const draft: DeckDraft = {
      name: clean,
      description: input.description ?? '',
      mode: input.mode ?? source.mode,
      settings: applyDeckToSettings(settings.value, source)
    }
    customDecks.value = saveCustomDeck(window.localStorage, draft)
    const id = customDecks.value.find(deck => deck.id === deckIdForName(clean))?.id ?? null
    if (id) activeDeckId.value = id
    return id
  }

  /** Remove one of the player's own decks. Hard defaults are never stored. */
  function deleteDeck(id: string) {
    if (!import.meta.client) return
    customDecks.value = deleteCustomDeck(window.localStorage, id)
    if (activeDeckId.value === id) activeDeckId.value = null
  }

  /**
   * Save over one of the player's own decks IN PLACE (the "SAVE" action):
   * new name/description/game type and the current settings. Hard defaults
   * are never stored, so an unknown id is a no-op — a default deck can only
   * be copied. Returns the id the deck ends up on (a rename re-keys it).
   */
  function updateDeck(id: string, input: Partial<DeckInput>): string | null {
    if (!import.meta.client) return null
    const existing = customDecks.value.find(deck => deck.id === id)
    if (!existing) return null
    const wantedName = input.name ? (normaliseDeckName(input.name) || existing.name) : existing.name
    const nextId = rekeyDeckId(customDecks.value, existing.id, wantedName)
    const draft: DeckDraft = {
      name: wantedName,
      description: input.description === undefined ? existing.description : input.description,
      mode: input.mode === undefined ? existing.mode : input.mode,
      settings: settings.value
    }
    customDecks.value = updateCustomDeck(window.localStorage, existing.id, draft)
    if (activeDeckId.value === id) activeDeckId.value = nextId
    return nextId
  }

  /** Apply a deck by id (hard default or saved), select it and persist the result. */
  function applyDeckById(id: string): CardReadingDeck | undefined {
    const deck = findDeck(decks.value, id)
    if (!deck) return undefined
    settings.value = applyDeckToSettings(settings.value, deck)
    if (import.meta.client) writeCardReadingSettings(window.localStorage, settings.value)
    activeDeckId.value = deck.id
    return deck
  }

  /** Back to the shipped defaults and persist them; detaches from any deck. */
  function resetSettings() {
    settings.value = defaultCardReadingSettings()
    if (import.meta.client) writeCardReadingSettings(window.localStorage, settings.value)
    activeDeckId.value = null
  }

  const setDifficulty = (difficulty: QuestionDifficulty | 'all') => updateSettings({ difficulty })
  const setPlayerMode = (playerMode: PlayerMode) => updateSettings({ playerMode })

  return {
    settings,
    decks,
    customDecks,
    activeDeckId,
    loadSettings,
    updateSettings,
    setSlotColour,
    setSlotTagFilter,
    setSlotTitle,
    reorderSlots,
    selectDeck,
    saveDeck,
    copyDeck,
    deleteDeck,
    updateDeck,
    applyDeckById,
    setDifficulty,
    setPlayerMode,
    resetSettings
  }
}
