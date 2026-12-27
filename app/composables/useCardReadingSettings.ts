import {
  defaultCardReadingSettings,
  normaliseCardReadingSettings,
  readCardReadingSettings,
  writeCardReadingSettings
} from '~~/layers/trivia/app/utils/card-reading-settings'
import type { CardReadingSettings, PlayerMode } from '~~/layers/trivia/app/utils/card-reading-settings'
import type { QuestionDifficulty } from '~/types/game'

export type { CardReadingSettings, PlayerMode }

/**
 * Card-reading game-type settings, shared by every card-reading game and
 * persisted in localStorage (key `guy-games:card-reading:settings`).
 *
 * Lives in useState so the setup screen and the play screen agree, and so
 * navigating away and back keeps the table's settings. The stored copy is read
 * client-side on mount (never during SSR) so the server-rendered setup screen
 * always paints the defaults and hydration stays clean.
 */
export function useCardReadingSettings() {
  const settings = useState<CardReadingSettings>('gg-card-reading-settings', () => defaultCardReadingSettings())
  const hydrated = useState<boolean>('gg-card-reading-settings-hydrated', () => false)

  /** Read the stored settings once, after hydration. No-op on the server. */
  function loadSettings() {
    if (!import.meta.client || hydrated.value) return
    settings.value = readCardReadingSettings(window.localStorage)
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

  /** Back to the shipped defaults and persist them. */
  function resetSettings() {
    settings.value = defaultCardReadingSettings()
    if (import.meta.client) writeCardReadingSettings(window.localStorage, settings.value)
  }

  const setDifficulty = (difficulty: QuestionDifficulty | 'all') => updateSettings({ difficulty })
  const setPlayerMode = (playerMode: PlayerMode) => updateSettings({ playerMode })

  return {
    settings,
    loadSettings,
    updateSettings,
    setSlotColour,
    setDifficulty,
    setPlayerMode,
    resetSettings
  }
}
