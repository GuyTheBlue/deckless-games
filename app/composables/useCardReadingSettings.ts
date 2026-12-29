import {
  applyDeckToSettings,
  customDeckNameTaken,
  defaultCardReadingSettings,
  findDeck,
  moveSlot,
  normaliseCardReadingSettings,
  normaliseDeckName,
  readCardReadingSettings,
  setSlotTags,
  setSlotTitle as setSlotTitleIn,
  writeCardReadingSettings
} from '~~/layers/trivia/app/utils/card-reading-settings'
import type {
  CardReadingDeck,
  CardReadingSettings,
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
  /** Starred (golden) deck. Omitted on an update keeps the current star. */
  favourite?: boolean
}

/**
 * Card-reading game-type settings — shared by every card-reading game and
 * persisted in localStorage (key `deckless-games:card-reading:settings`).
 *
 * Lives in useState so the setup screen and the play screen agree, and so
 * navigating away and back keeps the table's settings. The stored copy is read
 * client-side on mount (never during SSR) so the server-rendered setup screen
 * always paints the defaults and hydration stays clean.
 *
 * Decks live in PocketBase (see `useDecks`): the system decks come from the
 * `decks` collection (seeded, read-only) and the player's own decks are saved
 * per user, with localStorage kept as the offline cache. Saves are optimistic —
 * the deck list updates straight away and the PocketBase write follows in the
 * background — so the setup screen stays synchronous while PocketBase holds the
 * source of truth for signed-in players.
 */
export function useCardReadingSettings() {
  const settings = useState<CardReadingSettings>('gg-card-reading-settings', () => defaultCardReadingSettings())
  const hydrated = useState<boolean>('gg-card-reading-settings-hydrated', () => false)
  /** Id of the deck the table is currently on (null = hand-made set-up). */
  const activeDeckId = useState<string | null>('gg-card-reading-active-deck', () => null)

  const {
    customDecks,
    decks,
    loading: decksLoading,
    source: decksSource,
    warning: decksWarning,
    loadDecks,
    createDeck,
    updateDeck: updateStoredDeck,
    setFavourite: setStoredFavourite,
    removeDeck,
    resolveDeckId
  } = useDecks()

  /**
   * A pending deck (`local-…`) that finished syncing has a PocketBase record
   * id — keep the table attached to it by following the alias.
   */
  watch(customDecks, () => {
    const current = activeDeckId.value
    if (!current) return
    const resolved = resolveDeckId(current)
    if (resolved !== current) activeDeckId.value = resolved
  })

  /**
   * Read the stored settings once after hydration, then load/sync the deck
   * list (PocketBase first, localStorage cache as the offline fallback).
   * No-op on the server.
   */
  function loadSettings() {
    if (!import.meta.client) return
    if (!hydrated.value) {
      settings.value = readCardReadingSettings(window.localStorage)
      hydrated.value = true
    }
    void loadDecks()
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
    activeDeckId.value = id ? resolveDeckId(id) : null
  }

  /** Save the current settings as a named custom deck and select it. */
  function saveDeck(input: DeckInput): string | null {
    if (!import.meta.client) return null
    const clean = normaliseDeckName(input.name)
    if (!clean) return null
    const deck = createDeck({
      name: clean,
      description: input.description ?? '',
      mode: input.mode ?? 'card-reading',
      settings: settings.value
    })
    if (!deck) return null
    activeDeckId.value = deck.id
    return deck.id
  }

  /**
   * COPY a deck — system or the player's own — into a brand-new, INDEPENDENT
   * custom deck under a new name, and select it.
   *
   * The copy is built from the SOURCE deck's own snapshot (its settings + its
   * deck mode), never from the table's live settings: those may belong to
   * whatever was playing before (e.g. the player's own custom deck), which is
   * how a "copy & edit" of a template used to end up as a copy of the wrong
   * deck. A system deck keeps the table's seats (seats belong to the table),
   * exactly like applying it does.
   *
   * A name that is already taken is REFUSED (null): copying never overwrites
   * an existing custom deck — the copy must be a new, separate deck.
   */
  function copyDeck(sourceId: string, input: DeckInput): string | null {
    if (!import.meta.client) return null
    const source = findDeck(decks.value, resolveDeckId(sourceId))
    if (!source) return null
    const clean = normaliseDeckName(input.name)
    if (!clean) return null
    if (customDeckNameTaken(decks.value, clean)) return null

    const deck = createDeck({
      name: clean,
      description: input.description ?? '',
      mode: input.mode ?? source.mode,
      settings: applyDeckToSettings(settings.value, source)
    })
    if (!deck) return null
    activeDeckId.value = deck.id
    return deck.id
  }

  /** Remove one of the player's own decks. System decks are never stored locally. */
  function deleteDeck(id: string) {
    if (!import.meta.client) return
    const target = resolveDeckId(id)
    removeDeck(target)
    if (activeDeckId.value === id || activeDeckId.value === target) activeDeckId.value = null
  }

  /**
   * Save over one of the player's own decks IN PLACE (the "SAVE" action):
   * new name/description/mode and the current settings. System decks can only
   * be copied. Returns the id the deck ends up on (the same id — custom deck
   * ids are stable now).
   */
  function updateDeck(id: string, input: Partial<DeckInput>): string | null {
    if (!import.meta.client) return null
    const target = resolveDeckId(id)
    const existing = customDecks.value.find(deck => deck.id === target)
    if (!existing) return null

    const wantedName = input.name ? (normaliseDeckName(input.name) || existing.name) : existing.name
    const favourite = input.favourite === undefined ? existing.favourite === true : input.favourite === true
    const deck = updateStoredDeck(target, {
      name: wantedName,
      description: input.description === undefined ? existing.description : input.description,
      mode: input.mode === undefined ? existing.mode : input.mode,
      favourite,
      settings: settings.value
    })
    if (!deck) return null
    if (activeDeckId.value === id || activeDeckId.value === target) activeDeckId.value = deck.id
    return deck.id
  }

  /** Star / unstar a custom deck as a GOLDEN DECK (the landing page quick access). */
  function setDeckFavourite(id: string, favourite: boolean) {
    if (!import.meta.client) return null
    return setStoredFavourite(id, favourite)
  }

  /** Apply a deck by id (system or saved), select it and persist the result. */
  function applyDeckById(id: string): CardReadingDeck | undefined {
    const deck = findDeck(decks.value, resolveDeckId(id))
    if (!deck) return undefined
    settings.value = applyDeckToSettings(settings.value, deck)
    if (import.meta.client) writeCardReadingSettings(window.localStorage, settings.value)
    activeDeckId.value = deck.id
    return deck
  }

  /** Re-fetch the deck list (system + own) from PocketBase. */
  function reloadDecks(): Promise<void> {
    return loadDecks(true)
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
    decksLoading,
    decksSource,
    decksWarning,
    loadSettings,
    reloadDecks,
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
    setDeckFavourite,
    applyDeckById,
    setDifficulty,
    setPlayerMode,
    resetSettings
  }
}
