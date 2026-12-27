import {
  allCardReadingPresets,
  applyPresetToSettings,
  defaultCardReadingSettings,
  deleteCustomPreset,
  findPreset,
  normaliseCardReadingSettings,
  presetIdForName,
  readCardReadingSettings,
  readCustomPresets,
  moveSlot,
  rekeyPresetId,
  saveCustomPreset,
  setSlotTags,
  setSlotTitle as setSlotTitleIn,
  updateCustomPreset,
  writeCardReadingSettings
} from '~~/layers/trivia/app/utils/card-reading-settings'
import type {
  CardReadingPreset,
  CardReadingSettings,
  PlayerMode,
  StoredCardReadingPreset
} from '~~/layers/trivia/app/utils/card-reading-settings'
import type { QuestionDifficulty } from '~/types/game'

export type { CardReadingPreset, CardReadingSettings, PlayerMode, StoredCardReadingPreset }

/**
 * Card-reading game-type settings, shared by every card-reading game and
 * persisted in localStorage (key `guy-games:card-reading:settings`).
 *
 * Lives in useState so the setup screen and the play screen agree, and so
 * navigating away and back keeps the table's settings. The stored copy is read
 * client-side on mount (never during SSR) so the server-rendered setup screen
 * always paints the defaults and hydration stays clean.
 *
 * Presets: built-ins ("Friends Trivia 6", "Friends Trivia 10", "Mixed Trivia
 * 6") always show; the player's saved presets live in localStorage under
 * `guy-games:card-reading:presets`.
 */
export function useCardReadingSettings() {
  const settings = useState<CardReadingSettings>('gg-card-reading-settings', () => defaultCardReadingSettings())
  const hydrated = useState<boolean>('gg-card-reading-settings-hydrated', () => false)
  const customPresets = useState<StoredCardReadingPreset[]>('gg-card-reading-presets', () => [])

  /** Built-in presets first, then the player's saved ones. */
  const presets = computed<CardReadingPreset[]>(() => allCardReadingPresets(customPresets.value))

  /** Read the stored settings + saved presets once, after hydration. No-op on the server. */
  function loadSettings() {
    if (!import.meta.client || hydrated.value) return
    settings.value = readCardReadingSettings(window.localStorage)
    customPresets.value = readCustomPresets(window.localStorage)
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

  /** Save the current settings as a named preset into localStorage. */
  function savePreset(name: string): string | null {
    if (!import.meta.client) return null
    const clean = name.trim()
    if (!clean) return null
    customPresets.value = saveCustomPreset(window.localStorage, clean, settings.value)
    return presetIdForName(clean)
  }

  /** Remove one of the player's own presets. Built-ins are never stored. */
  function deletePreset(id: string) {
    if (!import.meta.client) return
    customPresets.value = deleteCustomPreset(window.localStorage, id)
  }

  /**
   * Save over one of the player's own presets IN PLACE (the "SAVE" action):
   * same id, new name and the current settings. Built-ins are never stored,
   * so an unknown id is a no-op — a default preset can only be copied.
   */
  function updatePreset(id: string, name?: string): string | null {
    if (!import.meta.client) return null
    const existing = customPresets.value.find(preset => preset.id === id)
    if (!existing) return null
    const wantedName = name ?? existing.name
    // A rename re-keys the id to the new name's slug — report the id it ends up on.
    const nextId = rekeyPresetId(customPresets.value, existing.id, wantedName)
    customPresets.value = updateCustomPreset(window.localStorage, existing.id, wantedName, settings.value)
    return nextId
  }

  /** Apply a preset by id (built-in or saved) and persist the result. */
  function applyPresetById(id: string): CardReadingPreset | undefined {
    const preset = findPreset(presets.value, id)
    if (!preset) return undefined
    settings.value = applyPresetToSettings(settings.value, preset)
    if (import.meta.client) writeCardReadingSettings(window.localStorage, settings.value)
    return preset
  }

  /** Back to the shipped defaults and persist them. */
  function resetSettings() {
    settings.value = defaultCardReadingSettings()
    if (import.meta.client) writeCardReadingSettings(window.localStorage, settings.value)
  }

  const setDifficulty = (difficulty: QuestionDifficulty | 'all') => updateSettings({ difficulty })
  const setPlayerMode = (playerMode: PlayerMode) => updateSettings({ playerMode })

  return {
    settings,
    presets,
    customPresets,
    loadSettings,
    updateSettings,
    setSlotColour,
    setSlotTagFilter,
    setSlotTitle,
    reorderSlots,
    savePreset,
    deletePreset,
    updatePreset,
    applyPresetById,
    setDifficulty,
    setPlayerMode,
    resetSettings
  }
}
