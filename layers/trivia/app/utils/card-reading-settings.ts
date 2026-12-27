/**
 * Card-reading game settings — pure, dependency-free, storage-agnostic.
 *
 * These are GAME-TYPE-LEVEL settings: one shared set for every card-reading
 * game (questions per card, turns, difficulty, player count, and the colour,
 * TAG FILTER and optional TITLE assigned to each question slot). They live in
 * localStorage under CARD_READING_SETTINGS_KEY and survive a reload.
 *
 * A slot is a colour, a tag filter and an optional title travelling together
 * (index 0 = slot 1 = Q1). Each slot deals only questions carrying ALL its
 * tags (AND logic); a slot with no tags deals from every question. The title
 * is just a LABEL (e.g. "Season 1-2") — it never filters. Reordering slots
 * (drag-and-drop on the setup screen) moves colour, tags and title as one
 * unit — see `moveSlot`.
 *
 * SETTINGS PRESETS: a named preset is a saved copy of these settings
 * ("Friends Trivia 6", "Friends Trivia 10", "Mixed Trivia 6" ship built in;
 * the player can save their own into localStorage under
 * CARD_READING_PRESETS_KEY and delete them again). The built-ins always exist;
 * the stored list holds custom presets only.
 *
 * `readCardReadingSettings(storage)` / `writeCardReadingSettings(storage, s)`
 * take any `Storage` (window.localStorage in the app, an in-memory fake in
 * tests) so nothing in here touches Vue, Nuxt or a global.
 *
 * Pack forecasting: total cards in a pack = total available questions ÷
 * questions per card, ROUNDED DOWN, never capped. A 727-question bank at 6 per
 * card is 121 potential cards — the whole pack, not a 10-card slice. That same
 * floor is the ceiling on turns: there is no fixed turn cap, max turns =
 * floor(matching questions ÷ questions per card), so mixing datasets in
 * (Friends + BBT) raises the ceiling with the bank. With slot tag filters the
 * "available" figure is the questions matching ANY slot's filter (the deck's
 * difficulty applied), and per-slot counts ride along so a filtered slot that
 * cannot fill every card shows as short.
 */
import type { Question, QuestionDifficulty } from '../../../../app/types/game'
import {
  DEFAULT_QUESTIONS_PER_CARD,
  DEFAULT_TURNS,
  MAX_PLAYERS,
  MAX_QUESTIONS_PER_CARD,
  defaultSlotColours,
  maxTurnsFor,
  normaliseSlotColours,
  normaliseSlotTags,
  normaliseSlotTitles,
  normaliseSlotTitle,
  slotColourAt,
  slotTagsAt,
  slotTitleAt
} from './card-reading'
import { filterQuestionsByTags, questionsMatchingAnySlot, SERIES_TAGS } from './question-tags'

/** localStorage key — one settings object for the whole card-reading game type. */
export const CARD_READING_SETTINGS_KEY = 'guy-games:card-reading:settings'
/** localStorage key — the player's own saved presets (built-ins are code). */
export const CARD_READING_PRESETS_KEY = 'guy-games:card-reading:presets'

export const MIN_QUESTIONS_PER_CARD = 1
export const MIN_TURNS = 1
/** Never let the stored preset list grow without bound. */
export const MAX_CUSTOM_PRESETS = 30
/** Longest preset name the UI accepts. */
export const MAX_PRESET_NAME = 40

export type PlayerMode = 'solo' | 'group'

/** Everything the card-reading game remembers between sessions. */
export interface CardReadingSettings {
  /** X — how many questions sit on each card. */
  questionsPerCard: number
  /** N — how many turns (cards) to deal. One turn = one card. */
  turns: number
  /** Difficulty filter for the deck. */
  difficulty: QuestionDifficulty | 'all'
  /** Player count: 1 (solo) or 2+ (group/table). */
  playerMode: PlayerMode
  /** How many seats at the table when playerMode is 'group' (2..MAX_PLAYERS). */
  playerCount: number
  /** Colour per question slot, index 0 = slot 1 (Q1). Always MAX_QUESTIONS_PER_CARD long. */
  colours: string[]
  /**
   * Tag filter per question slot, index 0 = slot 1 (Q1). A slot deals only
   * questions carrying ALL its tags; `[]` = no filter (any question). Always
   * MAX_QUESTIONS_PER_CARD long.
   */
  slotTags: string[][]
  /**
   * Optional title (label) per question slot, index 0 = slot 1 (Q1) — e.g.
   * "Season 1-2", "Hard Questions". '' = no label. Always
   * MAX_QUESTIONS_PER_CARD long. A label ONLY: it never filters the deal; it
   * rides with the slot (colour + tags + title move together on reorder).
   */
  slotTitles: string[]
}

const DIFFICULTIES: readonly (QuestionDifficulty | 'all')[] = ['all', 'easy', 'medium', 'hard']

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const num = typeof value === 'number' ? value : Number.NaN
  if (!Number.isFinite(num)) return fallback
  return Math.min(max, Math.max(min, Math.round(num)))
}

/**
 * Min-only clamp: turns have NO artificial upper cap in settings — the pack
 * decides the ceiling (max turns = floor(matching questions ÷ per card)), so
 * the stored value only has to be a whole number of at least one turn.
 */
function clampMinInt(value: unknown, min: number, fallback: number): number {
  const num = typeof value === 'number' ? value : Number.NaN
  if (!Number.isFinite(num)) return fallback
  return Math.max(min, Math.round(num))
}

/** Factory for a fresh set of defaults (new arrays every call — never shared). */
export function defaultCardReadingSettings(): CardReadingSettings {
  return {
    questionsPerCard: DEFAULT_QUESTIONS_PER_CARD,
    turns: DEFAULT_TURNS,
    difficulty: 'all',
    playerMode: 'solo',
    playerCount: 1,
    colours: defaultSlotColours(MAX_QUESTIONS_PER_CARD),
    slotTags: normaliseSlotTags([], MAX_QUESTIONS_PER_CARD),
    slotTitles: normaliseSlotTitles([], MAX_QUESTIONS_PER_CARD)
  }
}

/**
 * Clean anything (parsed JSON, a partial patch, a half-broken object) into a
 * valid settings object: numbers clamped into range, difficulty/player mode
 * falling back to defaults, colours checked and padded, slot tag filters
 * normalised to a full slot list.
 */
export function normaliseCardReadingSettings(input: unknown): CardReadingSettings {
  const defaults = defaultCardReadingSettings()
  const source = (typeof input === 'object' && input !== null ? input : {}) as Partial<CardReadingSettings>

  const difficulty = DIFFICULTIES.includes(source.difficulty as QuestionDifficulty | 'all')
    ? source.difficulty as QuestionDifficulty | 'all'
    : defaults.difficulty

  const playerMode: PlayerMode = source.playerMode === 'group' ? 'group' : 'solo'
  const playerCount = playerMode === 'solo'
    ? 1
    : clampInt(source.playerCount, 2, MAX_PLAYERS, 2)

  return {
    questionsPerCard: clampInt(source.questionsPerCard, MIN_QUESTIONS_PER_CARD, MAX_QUESTIONS_PER_CARD, defaults.questionsPerCard),
    turns: clampMinInt(source.turns, MIN_TURNS, defaults.turns),
    difficulty,
    playerMode,
    playerCount,
    colours: normaliseSlotColours(source.colours, MAX_QUESTIONS_PER_CARD),
    slotTags: normaliseSlotTags(source.slotTags, MAX_QUESTIONS_PER_CARD),
    slotTitles: normaliseSlotTitles(source.slotTitles, MAX_QUESTIONS_PER_CARD)
  }
}

/** Parse a stored string (or null) into settings; garbage falls back to defaults. */
export function parseCardReadingSettings(raw: string | null | undefined): CardReadingSettings {
  if (!raw) return defaultCardReadingSettings()
  try {
    return normaliseCardReadingSettings(JSON.parse(raw))
  }
  catch {
    return defaultCardReadingSettings()
  }
}

/** The string shape written to localStorage. */
export function serialiseCardReadingSettings(settings: CardReadingSettings): string {
  return JSON.stringify(normaliseCardReadingSettings(settings))
}

/** Load the stored settings, or the defaults when nothing usable is stored. */
export function readCardReadingSettings(storage: Storage): CardReadingSettings {
  try {
    return parseCardReadingSettings(storage.getItem(CARD_READING_SETTINGS_KEY))
  }
  catch {
    // Storage can throw (private mode, disabled cookies) — settings still work for the session.
    return defaultCardReadingSettings()
  }
}

/** Persist the settings; a storage that refuses the write is swallowed. */
export function writeCardReadingSettings(storage: Storage, settings: CardReadingSettings): void {
  try {
    storage.setItem(CARD_READING_SETTINGS_KEY, serialiseCardReadingSettings(settings))
  }
  catch {
    // Quota / disabled storage — the in-memory settings still hold for this session.
  }
}

/** The colours for the slots actually on a card of `settings.questionsPerCard` questions. */
export function activeSlotColours(settings: CardReadingSettings): string[] {
  return normaliseSlotColours(settings.colours, settings.questionsPerCard)
}

/** The tag filters for the slots actually on a card of `settings.questionsPerCard` questions. */
export function activeSlotTags(settings: CardReadingSettings): string[][] {
  return normaliseSlotTags(settings.slotTags, settings.questionsPerCard)
}

/** The titles (labels) for the slots actually on a card of `settings.questionsPerCard` questions. */
export function activeSlotTitles(settings: CardReadingSettings): string[] {
  return normaliseSlotTitles(settings.slotTitles, settings.questionsPerCard)
}

/** Replace one slot's title (0-based) and return the new settings; '' clears it. */
export function setSlotTitle(
  settings: CardReadingSettings,
  slotIndex: number,
  title: unknown
): CardReadingSettings {
  const index = clampInt(slotIndex, 0, MAX_QUESTIONS_PER_CARD - 1, 0)
  const slotTitles = normaliseSlotTitles(settings.slotTitles, MAX_QUESTIONS_PER_CARD)
  slotTitles[index] = normaliseSlotTitle(title)
  return normaliseCardReadingSettings({ ...settings, slotTitles })
}

/** Replace one slot's tag filter (0-based) and return the new settings. */
export function setSlotTags(
  settings: CardReadingSettings,
  slotIndex: number,
  tags: readonly unknown[]
): CardReadingSettings {
  const index = clampInt(slotIndex, 0, MAX_QUESTIONS_PER_CARD - 1, 0)
  const slotTags = normaliseSlotTags(settings.slotTags, MAX_QUESTIONS_PER_CARD)
  slotTags[index] = normaliseSlotTags([tags], 1)[0] ?? []
  return normaliseCardReadingSettings({ ...settings, slotTags })
}

/**
 * Drag-and-drop reorder of the question slots: the slot at `from` moves to
 * `to`, carrying its colour, its tag filter AND its title with it (a slot is
 * one unit, not a position). Out-of-range indexes are clamped; moving onto
 * itself is a no-op.
 */
export function moveSlot(
  settings: CardReadingSettings,
  from: number,
  to: number
): CardReadingSettings {
  const last = MAX_QUESTIONS_PER_CARD - 1
  const source = clampInt(from, 0, last, 0)
  const target = clampInt(to, 0, last, 0)
  if (source === target) return normaliseCardReadingSettings(settings)

  const colours = normaliseSlotColours(settings.colours, MAX_QUESTIONS_PER_CARD)
  const slotTags = normaliseSlotTags(settings.slotTags, MAX_QUESTIONS_PER_CARD)
  const slotTitles = normaliseSlotTitles(settings.slotTitles, MAX_QUESTIONS_PER_CARD)
  const [colour] = colours.splice(source, 1)
  const [tags] = slotTags.splice(source, 1)
  const [title] = slotTitles.splice(source, 1)
  colours.splice(target, 0, colour ?? defaultSlotColours(1)[0] as string)
  slotTags.splice(target, 0, tags ?? [])
  slotTitles.splice(target, 0, title ?? '')

  return normaliseCardReadingSettings({ ...settings, colours, slotTags, slotTitles })
}

export interface PackForecast {
  /** Z — questions in the bank matching the difficulty filter. */
  available: number
  /** X — questions per card. */
  questionsPerCard: number
  /** N — turns actually forecast (one turn = one card), capped by maxTurns. */
  turns: number
  /** floor(Z ÷ X) — the ceiling on turns. No artificial turn cap. */
  maxTurns: number
  /** Y — X × N, the questions a session takes off the bank. */
  questionsUsed: number
  /** floor(Z ÷ X) — how many cards the whole pack could yield. Never capped. */
  potentialCards: number
  /** Cards a session will actually deal: N, limited by what the bank can fill. */
  cardsDealt: number
  /** True when the turns asked for (before the maxTurns clamp) outrun the bank. */
  deckShort: boolean
}

/** One question slot's tag filter and how many bank questions it can draw from. */
export interface SlotAvailability {
  /** 1-based slot number (Q1, Q2, ...). */
  slot: number
  /** The tags assigned to the slot ([] = no filter). */
  tags: string[]
  /** Questions in the bank carrying ALL the slot's tags (difficulty applied). */
  available: number
}

/** Pack forecast plus the per-slot tag-filter breakdown. */
export interface SlotPackForecast extends PackForecast {
  slots: SlotAvailability[]
  /** True when some slot's own filter cannot fill every turn asked for. */
  slotShort: boolean
}

/**
 * Forecast the pack: "using X × N = Y questions out of Z available; Z ÷ X = W
 * potential cards in this pack (max W turns)". Potential cards — and with them
 * the turns ceiling — are NOT capped: 727 ÷ 6 is 121 cards and 121 max turns,
 * mix BBT in and both numbers grow. Turns asked for beyond maxTurns are pulled
 * down to the ceiling, and `deckShort` stays true so the screen can say the
 * request was cut short.
 */
export function forecastPack(available: number, settings: Pick<CardReadingSettings, 'questionsPerCard' | 'turns'>): PackForecast {
  const bank = Math.max(0, Math.trunc(Number.isFinite(available) ? available : 0))
  const perCard = clampInt(settings.questionsPerCard, MIN_QUESTIONS_PER_CARD, MAX_QUESTIONS_PER_CARD, DEFAULT_QUESTIONS_PER_CARD)
  const maxTurns = maxTurnsFor(bank, perCard)
  const askedTurns = clampMinInt(settings.turns, MIN_TURNS, DEFAULT_TURNS)
  const turns = Math.min(askedTurns, maxTurns)

  const questionsUsed = perCard * turns
  const potentialCards = Math.floor(bank / perCard)
  const cardsDealt = Math.min(turns, Math.ceil(bank / perCard))

  return {
    available: bank,
    questionsPerCard: perCard,
    turns,
    maxTurns,
    questionsUsed,
    potentialCards,
    cardsDealt,
    deckShort: perCard * askedTurns > bank
  }
}

/**
 * Tag-aware pack forecast. "Available" is the total questions matching the
 * combined filters — the union of every slot's tag filter (deck difficulty
 * applied; a slot with no tags means the whole bank). Each slot also reports
 * how many questions it alone can draw from; if any slot cannot fill all the
 * turns asked for, the deck is flagged short.
 */
export function forecastPackForSlots(
  questions: readonly Question[],
  settings: Pick<CardReadingSettings, 'questionsPerCard' | 'turns' | 'difficulty'> & { slotTags?: string[][] }
): SlotPackForecast {
  const perCard = clampInt(settings.questionsPerCard, MIN_QUESTIONS_PER_CARD, MAX_QUESTIONS_PER_CARD, DEFAULT_QUESTIONS_PER_CARD)
  const askedTurns = clampMinInt(settings.turns, MIN_TURNS, DEFAULT_TURNS)
  const difficulty = settings.difficulty ?? 'all'
  const slotTags = normaliseSlotTags(settings.slotTags, perCard)

  const slots: SlotAvailability[] = slotTags.map((tags, index) => ({
    slot: index + 1,
    tags,
    available: filterQuestionsByTags(questions, tags, difficulty).length
  }))

  const available = questionsMatchingAnySlot(questions, slotTags, difficulty).length
  const forecast = forecastPack(available, { questionsPerCard: perCard, turns: askedTurns })
  const slotShort = slots.some(slot => slot.available < askedTurns)

  return {
    ...forecast,
    deckShort: forecast.deckShort || slotShort,
    slots,
    slotShort
  }
}

/** "USING 6 × 6 = 36 QUESTIONS OUT OF 727 AVAILABLE" */
export function forecastUsageText(forecast: PackForecast): string {
  return `USING ${forecast.questionsPerCard} × ${forecast.turns} = ${forecast.questionsUsed} QUESTIONS OUT OF ${forecast.available} AVAILABLE`
}

/** "727 ÷ 6 = 121 POTENTIAL CARDS (MAX 121 TURNS)" — potential cards = the turns ceiling. */
export function forecastPackText(forecast: PackForecast): string {
  return `${forecast.available} ÷ ${forecast.questionsPerCard} = ${forecast.potentialCards} POTENTIAL CARDS (MAX ${forecast.maxTurns} TURNS)`
}

/** "Q1: FRIENDS · 632 MATCH" — the per-slot availability line. */
export function slotAvailabilityText(slot: SlotAvailability): string {
  const filter = slot.tags.length > 0 ? slot.tags.join(' + ').toUpperCase() : 'ANY QUESTION'
  return `Q${slot.slot}: ${filter} · ${slot.available} MATCH${slot.available === 1 ? '' : 'ES'}`
}

/* -------------------------------------------------------------------------- */
/* Settings presets                                                           */
/* -------------------------------------------------------------------------- */

/** A named snapshot of the game-type settings. */
export interface CardReadingPreset {
  id: string
  name: string
  /** True for the presets that ship with the game (cannot be deleted or altered). */
  builtIn: boolean
  settings: CardReadingSettings
  /** Epoch ms the preset was first saved (0 for built-ins). */
  createdAt?: number
  /** Epoch ms the preset was last saved/updated (0 for built-ins). */
  updatedAt?: number
}

/** The stored shape of a custom preset (built-ins live in code). */
export interface StoredCardReadingPreset {
  id: string
  name: string
  settings: CardReadingSettings
  /** Epoch ms the preset was first saved. */
  createdAt: number
  /** Epoch ms the preset was last saved/updated. */
  updatedAt: number
}

/** Trim and collapse a preset name; empty means "no name given". */
export function normalisePresetName(name: unknown): string {
  if (typeof name !== 'string') return ''
  return name.trim().replace(/\s+/g, ' ').slice(0, MAX_PRESET_NAME)
}

/** Epoch-ms timestamp from stored JSON; anything unusable becomes the fallback. */
function timestampOf(value: unknown, fallback: number): number {
  const num = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(num) || num < 0) return fallback
  return Math.trunc(num)
}

/** Stable id for a custom preset name — same name, same id (upsert). */
export function presetIdForName(name: unknown): string {
  const slug = normalisePresetName(name)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
  return `custom-${slug || 'preset'}`
}

function presetSettings(overrides: Partial<CardReadingSettings>): CardReadingSettings {
  return normaliseCardReadingSettings({ ...defaultCardReadingSettings(), ...overrides })
}

/** Slot tag list of `slots` slots, each carrying the same tags. */
function repeatedSlotTags(slots: number, tags: string[]): string[][] {
  return Array.from({ length: slots }, () => [...tags])
}

/**
 * The presets that ship with the game:
 *  - "Friends Trivia 6"  — 6 questions per card, 6 turns, every slot FRIENDS
 *  - "Friends Trivia 10" — 10 questions per card, 10 turns, every slot FRIENDS
 *  - "Mixed Trivia 6"    — 6 questions per card, 6 turns, no tag filter: every
 *    loaded dataset (Friends, BBT, ...) mixed together
 */
export function defaultCardReadingPresets(): CardReadingPreset[] {
  return [
    {
      id: 'friends-6',
      name: 'Friends Trivia 6',
      builtIn: true,
      settings: presetSettings({
        questionsPerCard: 6,
        turns: 6,
        slotTags: repeatedSlotTags(6, ['friends'])
      })
    },
    {
      id: 'friends-10',
      name: 'Friends Trivia 10',
      builtIn: true,
      settings: presetSettings({
        questionsPerCard: 10,
        turns: 10,
        slotTags: repeatedSlotTags(10, ['friends'])
      })
    },
    {
      id: 'mixed-6',
      name: 'Mixed Trivia 6',
      builtIn: true,
      settings: presetSettings({
        questionsPerCard: 6,
        turns: 6,
        slotTags: repeatedSlotTags(6, [])
      })
    }
  ]
}

/** Parse the stored custom-preset list; garbage entries are dropped. */
export function parseCustomPresets(raw: string | null | undefined): StoredCardReadingPreset[] {
  if (!raw) return []
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  }
  catch {
    return []
  }
  if (!Array.isArray(parsed)) return []

  const out: StoredCardReadingPreset[] = []
  const seen = new Set<string>()

  for (const entry of parsed) {
    if (typeof entry !== 'object' || entry === null) continue
    const source = entry as Partial<StoredCardReadingPreset>
    const name = normalisePresetName(source.name)
    if (!name) continue
    const id = typeof source.id === 'string' && source.id.trim()
      ? source.id.trim()
      : presetIdForName(name)
    if (seen.has(id)) continue
    seen.add(id)
    const updatedAt = timestampOf(source.updatedAt, 0)
    out.push({
      id,
      name,
      settings: normaliseCardReadingSettings(source.settings),
      createdAt: timestampOf(source.createdAt, updatedAt),
      updatedAt
    })
    if (out.length >= MAX_CUSTOM_PRESETS) break
  }

  return out
}

/** Load the player's saved presets from storage (any failure = none saved). */
export function readCustomPresets(storage: Storage): StoredCardReadingPreset[] {
  try {
    return parseCustomPresets(storage.getItem(CARD_READING_PRESETS_KEY))
  }
  catch {
    return []
  }
}

/** Persist the player's saved presets; a refusing storage is swallowed. */
export function writeCustomPresets(storage: Storage, presets: readonly StoredCardReadingPreset[]): void {
  try {
    storage.setItem(CARD_READING_PRESETS_KEY, JSON.stringify(presets))
  }
  catch {
    // Quota / disabled storage — presets still hold in memory for this session.
  }
}

/** Built-in presets first, then the player's own saved ones. */
export function allCardReadingPresets(custom: readonly StoredCardReadingPreset[] = []): CardReadingPreset[] {
  return [
    ...defaultCardReadingPresets(),
    ...custom.map(preset => ({ ...preset, builtIn: false }))
  ]
}

/** Find a preset by id in a preset list. */
export function findPreset(
  presets: readonly CardReadingPreset[],
  id: string | null | undefined
): CardReadingPreset | undefined {
  if (!id) return undefined
  return presets.find(preset => preset.id === id)
}

/**
 * Save the current settings as a named preset. Same name overwrites the
 * earlier preset (upsert by id). Returns the new custom list.
 * `now` (epoch ms) stamps createdAt/updatedAt and is injectable for tests.
 */
export function saveCustomPreset(
  storage: Storage,
  name: unknown,
  settings: CardReadingSettings,
  now: number = Date.now()
): StoredCardReadingPreset[] {
  const clean = normalisePresetName(name)
  if (!clean) return readCustomPresets(storage)

  const id = presetIdForName(clean)
  const snapshot = normaliseCardReadingSettings(settings)
  const existing = readCustomPresets(storage)
  const at = existing.findIndex(preset => preset.id === id)
  const stamp = timestampOf(now, 0)
  const next: StoredCardReadingPreset = {
    id,
    name: clean,
    settings: snapshot,
    createdAt: at >= 0 ? existing[at]!.createdAt || stamp : stamp,
    updatedAt: stamp
  }

  if (at >= 0) existing.splice(at, 1, next)
  else existing.push(next)

  const trimmed = existing.slice(0, MAX_CUSTOM_PRESETS)
  writeCustomPresets(storage, trimmed)
  return trimmed
}

/**
 * The id a custom preset answers to after a rename: custom ids are the name's
 * slug, so renaming re-keys the preset — unless another preset already owns
 * that id, in which case it keeps its current one (nothing is clobbered).
 */
export function rekeyPresetId(
  presets: readonly { id: string }[],
  currentId: string,
  name: unknown
): string {
  const clean = normalisePresetName(name)
  if (!clean) return currentId
  const wanted = presetIdForName(clean)
  if (wanted === currentId) return currentId
  return presets.some(preset => preset.id === wanted) ? currentId : wanted
}

/**
 * Save over a custom preset IN PLACE (the "SAVE" action on a custom preset):
 * same preset, new name and settings, updatedAt bumped, createdAt kept.
 * Renaming re-keys the id to the new name's slug (see rekeyPresetId).
 * Built-ins are never stored, so an unknown id is a no-op — a default preset
 * can never be altered, only copied. Returns the new custom list.
 */
export function updateCustomPreset(
  storage: Storage,
  id: string,
  name: unknown,
  settings: CardReadingSettings,
  now: number = Date.now()
): StoredCardReadingPreset[] {
  const existing = readCustomPresets(storage)
  const at = existing.findIndex(preset => preset.id === id)
  if (at < 0) return existing

  const current = existing[at]!
  const stamp = timestampOf(now, 0)
  const nextName = normalisePresetName(name) || current.name
  const next: StoredCardReadingPreset = {
    id: rekeyPresetId(existing, current.id, nextName),
    name: nextName,
    settings: normaliseCardReadingSettings(settings),
    createdAt: current.createdAt || stamp,
    updatedAt: stamp
  }
  existing.splice(at, 1, next)
  writeCustomPresets(storage, existing)
  return existing
}

/** Delete a custom preset by id. Returns the new custom list. */
export function deleteCustomPreset(storage: Storage, id: string): StoredCardReadingPreset[] {
  const next = readCustomPresets(storage).filter(preset => preset.id !== id)
  writeCustomPresets(storage, next)
  return next
}

/**
 * Apply a preset to settings: questions per card, turns, difficulty, slot
 * colours and slot tag filters come from the preset; the table's player mode
 * and seat count stay as they are.
 */
export function applyPresetToSettings(
  current: CardReadingSettings,
  preset: CardReadingPreset | StoredCardReadingPreset
): CardReadingSettings {
  const source = normaliseCardReadingSettings(preset.settings)
  const base = normaliseCardReadingSettings(current)
  return normaliseCardReadingSettings({
    ...source,
    playerMode: base.playerMode,
    playerCount: base.playerCount
  })
}

/** The slot definition (colour + tag filter + title label) for one slot, all from the same index. */
export function slotAssignmentAt(
  settings: CardReadingSettings,
  slotIndex: number
): { colour: string, tags: string[], title: string } {
  return {
    colour: slotColourAt(settings.colours, slotIndex),
    tags: slotTagsAt(settings.slotTags, slotIndex),
    title: slotTitleAt(settings.slotTitles, slotIndex)
  }
}

/* -------------------------------------------------------------------------- */
/* Preset picker: game types, search, sort, summary                           */
/* -------------------------------------------------------------------------- */

/** The "any game type" id — the presets list is not narrowed by series. */
export const ANY_GAME_TYPE = 'all'

/** One entry in the game-type picker (the step before the preset list). */
export interface GameTypeOption {
  id: string
  label: string
}

const SERIES_GAME_TYPE_LABELS: Record<string, string> = {
  friends: 'Friends Trivia',
  bbt: 'Big Bang Theory Trivia',
  lotr: 'Lord of the Rings Trivia'
}

/** "friends" → "Friends Trivia"; an unknown series is title-cased. */
export function gameTypeLabel(series: string): string {
  const key = String(series ?? '').trim().toLowerCase()
  if (!key) return 'Mixed Trivia'
  const known = SERIES_GAME_TYPE_LABELS[key]
  if (known) return known
  return `${key.replace(/[-_]+/g, ' ').replace(/\b[a-z]/g, ch => ch.toUpperCase())} Trivia`
}

/**
 * Game types offered in the picker: "All Games" plus one per series in the
 * loaded bank. With no bank yet (SSR, or a build with no datasets) every known
 * series tag is listed so the picker is never empty.
 */
export function gameTypesForSeries(series: readonly string[] = []): GameTypeOption[] {
  const clean = [...new Set(series.map(name => String(name ?? '').trim().toLowerCase()).filter(Boolean))]
  const list = clean.length > 0 ? clean : [...SERIES_TAGS]
  return [
    { id: ANY_GAME_TYPE, label: 'All Games' },
    ...list.map(id => ({ id, label: gameTypeLabel(id) }))
  ]
}

/** The series a preset deals from — the series tags on its active slots ([] = mixed). */
export function presetSeries(preset: Pick<CardReadingPreset, 'settings'>): string[] {
  const settings = normaliseCardReadingSettings(preset.settings)
  const out = new Set<string>()
  for (const tags of normaliseSlotTags(settings.slotTags, settings.questionsPerCard)) {
    for (const tag of tags) if (SERIES_TAGS.includes(tag)) out.add(tag)
  }
  return [...out]
}

/**
 * Does this preset belong to a game type? A slot that carries no series tag
 * (empty filter, or difficulty/topic only) deals from every dataset, so it
 * matches any game type; otherwise every active slot has to allow the series.
 */
export function presetMatchesSeries(
  preset: Pick<CardReadingPreset, 'settings'>,
  series: string | null | undefined
): boolean {
  const want = String(series ?? '').trim().toLowerCase()
  if (!want || want === ANY_GAME_TYPE) return true
  const settings = normaliseCardReadingSettings(preset.settings)
  const slots = normaliseSlotTags(settings.slotTags, settings.questionsPerCard)
  return slots.every((tags) => {
    const seriesTags = tags.filter(tag => SERIES_TAGS.includes(tag))
    return seriesTags.length === 0 || seriesTags.includes(want)
  })
}

/** "6 PER CARD · 6 TURNS · ALL" — one line describing a preset. */
export function presetSummary(preset: Pick<CardReadingPreset, 'settings'>): string {
  const settings = normaliseCardReadingSettings(preset.settings)
  return `${settings.questionsPerCard} PER CARD · ${settings.turns} TURN${settings.turns === 1 ? '' : 'S'} · ${settings.difficulty.toUpperCase()}`
}

/** Free-text search over a preset: name, summary, series. Empty query matches all. */
export function presetMatchesSearch(
  preset: Pick<CardReadingPreset, 'name' | 'settings'>,
  query: string | null | undefined
): boolean {
  const needle = String(query ?? '').trim().toLowerCase()
  if (!needle) return true
  const haystack = [
    preset.name,
    presetSummary(preset),
    presetSeries(preset).join(' ')
  ].join(' ').toLowerCase()
  return haystack.includes(needle)
}

/** How the preset list is ordered. */
export type PresetSort = 'default-first' | 'name' | 'recent'

/** The sort options offered in the picker. */
export const PRESET_SORTS: { value: PresetSort, label: string }[] = [
  { value: 'default-first', label: 'DEFAULTS FIRST' },
  { value: 'name', label: 'NAME (A-Z)' },
  { value: 'recent', label: 'RECENTLY SAVED' }
]

/**
 * Order a preset list. Built-ins have no timestamps, so "recently saved"
 * puts them last and "defaults first" keeps them on top in shipped order.
 */
export function sortPresets(
  presets: readonly CardReadingPreset[],
  sort: PresetSort = 'default-first'
): CardReadingPreset[] {
  const byName = (a: CardReadingPreset, b: CardReadingPreset) => a.name.toLowerCase().localeCompare(b.name.toLowerCase())
  const list = [...presets]
  if (sort === 'name') return list.sort(byName)
  if (sort === 'recent') {
    return list.sort((a, b) =>
      (b.updatedAt ?? 0) - (a.updatedAt ?? 0)
      || Number(b.builtIn) - Number(a.builtIn)
      || byName(a, b))
  }
  return list.sort((a, b) =>
    Number(b.builtIn) - Number(a.builtIn)
    || (a.builtIn ? 0 : byName(a, b)))
}

/** Search + game type + sort in one pass — what the picker shows. */
export function filterPresets(
  presets: readonly CardReadingPreset[],
  options: { search?: string, series?: string | null, sort?: PresetSort } = {}
): CardReadingPreset[] {
  const matched = presets.filter(preset =>
    presetMatchesSeries(preset, options.series)
    && presetMatchesSearch(preset, options.search))
  return sortPresets(matched, options.sort ?? 'default-first')
}

/**
 * Does a name collide with an existing custom preset? Used to warn before a
 * "save as new" would replace one (custom ids are derived from the name).
 */
export function customPresetNameTaken(
  presets: readonly CardReadingPreset[],
  name: unknown
): boolean {
  const id = presetIdForName(name)
  if (!normalisePresetName(name)) return false
  return presets.some(preset => !preset.builtIn && preset.id === id)
}

/** Same but for a built-in preset's name — a new preset may not shadow one. */
export function builtInPresetNameTaken(
  presets: readonly CardReadingPreset[],
  name: unknown
): boolean {
  const want = normalisePresetName(name).toLowerCase()
  if (!want) return false
  return presets.some(preset => preset.builtIn && preset.name.toLowerCase() === want)
}
