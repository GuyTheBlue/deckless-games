/**
 * Deck storage — PocketBase-backed, with localStorage as the offline cache.
 *
 *   system decks   seeded in PocketBase (`is_system = true`), readable by
 *                  everyone, editable by nobody — loaded through GET /api/decks
 *                  and falling back to the shipped code defaults when the API
 *                  cannot be reached.
 *   custom decks   owned by the signed-in user (`owner = @request.auth.id`).
 *                  Every save/update/delete goes through the /api/decks routes
 *                  (the session cookie carries the auth, SSR and browser alike).
 *   offline        the local list is mirrored into localStorage
 *                  (`deckless-games:card-reading:decks`) and a deck saved while
 *                  signed out (or when PocketBase is unreachable) keeps a
 *                  `local-…` id so the UI stays instant. On the next signed-in
 *                  load those pending decks are pushed to the account and their
 *                  ids become the PocketBase record ids.
 *
 * Deck ids: system decks keep their seeded slug (`friends-6`, `mixed-6`, …);
 * custom decks use their PocketBase record id once saved; anything else
 * (`local-…`, legacy `custom-…`) is a pending local deck (`isPendingDeckId`).
 *
 * Pushes for the same deck are queued in order, so the rapid-fire saves the
 * deck editor emits (one per section edit) never create the same pending deck
 * twice; a pending deck that was pushed swaps its id through an alias map and
 * `resolveDeckId()` follows it.
 */
import {
  deckIdForName,
  defaultCardReadingDecks,
  normaliseCardReadingSettings,
  normaliseDeckDescription,
  normaliseDeckMode,
  normaliseDeckName,
  readCustomDecks,
  writeCustomDecks
} from '~~/layers/trivia/app/utils/card-reading-settings'
import type {
  CardReadingDeck,
  CardReadingSettings,
  DeckMode,
  StoredCardReadingDeck
} from '~~/layers/trivia/app/utils/card-reading-settings'
import { isPendingDeckId, storedDeckFromDeck } from '~~/layers/trivia/app/utils/deck-records'

/** Where the deck list came from last time it loaded. */
export type DeckSource = 'pocketbase' | 'local' | null

export interface DecksState {
  /** Shipped system decks — from PocketBase once loaded, code defaults before/offline. */
  systemDecks: CardReadingDeck[]
  /** The player's own decks — PocketBase record ids once synced, `local-…` while pending. */
  customDecks: StoredCardReadingDeck[]
  loaded: boolean
  loading: boolean
  source: DeckSource
  /** Non-fatal sync problem (offline, save failed) — the list is still usable. */
  warning: string | null
  /** Auth user the custom list belongs to (null = guest). */
  ownerId: string | null
  /** Pending deck id → the PocketBase record id it became. */
  aliases: Record<string, string>
}

/** What a caller hands to save a deck. */
export interface DeckMutationInput {
  name: string
  description?: string
  mode?: DeckMode
  /** Starred (golden) deck. Omitted on an update keeps the current star. */
  favourite?: boolean
  settings: CardReadingSettings
}

interface DecksResponse {
  decks?: CardReadingDeck[]
  authenticated?: boolean
}

const STATE_KEY = 'gg-decks-state'
export const DECKS_TIMEOUT_MS = 5000
export const DECK_SYNC_WARNING = 'DECK SYNC UNAVAILABLE — SAVED ON THIS DEVICE'

function initialDecksState(): DecksState {
  return {
    systemDecks: defaultCardReadingDecks(),
    customDecks: [],
    loaded: false,
    loading: false,
    source: null,
    warning: null,
    ownerId: null,
    aliases: {}
  }
}

/**
 * The local id of a not-yet-synced deck: the same `custom-<name>` slug the
 * localStorage store has always minted (so existing local decks keep their
 * ids), with a numeric suffix if that id is somehow taken.
 */
function pendingDeckId(name: string, taken: readonly StoredCardReadingDeck[]): string {
  const base = deckIdForName(name)
  if (!taken.some(deck => deck.id === base)) return base
  let suffix = 2
  while (taken.some(deck => deck.id === `${base}-${suffix}`)) suffix += 1
  return `${base}-${suffix}`
}

function sameName(a: unknown, b: unknown): boolean {
  const left = normaliseDeckName(a).toLowerCase()
  const right = normaliseDeckName(b).toLowerCase()
  return left.length > 0 && left === right
}

export function useDecks() {
  const state = useState<DecksState>(STATE_KEY, initialDecksState)
  const auth = useAuth()
  const userId = computed<string | null>(() => auth.user?.id ?? null)

  /** Push queue per deck (resolved id) — keeps saves in order, one create per deck. */
  const pushes = new Map<string, Promise<void>>()

  /* ---------------------------------------------------------------------- */
  /* localStorage cache                                                      */
  /* ---------------------------------------------------------------------- */

  function cacheRead(): StoredCardReadingDeck[] {
    if (!import.meta.client) return []
    return readCustomDecks(window.localStorage)
  }

  function cacheWrite(decks: readonly StoredCardReadingDeck[]): void {
    if (!import.meta.client) return
    writeCustomDecks(window.localStorage, decks)
  }

  function setCustomDecks(next: StoredCardReadingDeck[]): void {
    state.value.customDecks = next
    cacheWrite(next)
  }

  /* ---------------------------------------------------------------------- */
  /* Ids                                                                     */
  /* ---------------------------------------------------------------------- */

  /** Follow a pending deck id to the PocketBase id it became (no-op for a live id). */
  function resolveDeckId(id: string): string {
    let current = id
    const seen = new Set<string>()
    while (state.value.aliases[current] && !seen.has(current)) {
      seen.add(current)
      current = state.value.aliases[current]!
    }
    return current
  }

  function rememberAlias(from: string, to: string): void {
    if (from && to && from !== to) state.value.aliases[from] = to
  }

  /* ---------------------------------------------------------------------- */
  /* Load — PocketBase first, localStorage fallback                          */
  /* ---------------------------------------------------------------------- */

  function deckBody(deck: Pick<StoredCardReadingDeck, 'name' | 'description' | 'mode' | 'favourite' | 'settings'>) {
    return {
      name: deck.name,
      description: deck.description,
      mode: deck.mode,
      favourite: deck.favourite === true,
      settings: deck.settings
    }
  }

  async function postDeck(deck: StoredCardReadingDeck): Promise<StoredCardReadingDeck> {
    const response = await $fetch<{ deck: CardReadingDeck }>('/api/decks', {
      method: 'POST',
      body: deckBody(deck),
      timeout: DECKS_TIMEOUT_MS
    })
    if (!response?.deck) throw new Error('Deck save returned nothing')
    return storedDeckFromDeck(response.deck)
  }

  async function putDeck(id: string, deck: StoredCardReadingDeck): Promise<StoredCardReadingDeck> {
    const response = await $fetch<{ deck: CardReadingDeck }>(`/api/decks/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: deckBody(deck),
      timeout: DECKS_TIMEOUT_MS
    })
    if (!response?.deck) throw new Error('Deck save returned nothing')
    return storedDeckFromDeck(response.deck)
  }

  /**
   * Load the deck list: system decks + the account's custom decks from
   * PocketBase; anything custom that only exists on this device (pending ids)
   * is pushed to the account first when signed in. Any failure degrades to the
   * code default system decks + the local cache (`source: 'local'`).
   *
   * A guest has no account list: localStorage IS their store, so a repeated
   * load re-reads the cache (picks up decks saved in another tab / earlier in
   * the session) without calling the API again.
   */
  async function loadDecks(force = false): Promise<void> {
    if (!import.meta.client) return
    const uid = userId.value
    const sameOwner = state.value.ownerId === uid

    if (state.value.loaded && !force && sameOwner) {
      if (!uid) syncGuestFromCache()
      return
    }
    if (state.value.loading && !force) return

    state.value.loading = true
    // A different account (or a sign-out) never inherits the previous
    // account's synced cache — only this device's pending decks survive it.
    if (!sameOwner) pruneForeignCache()

    try {
      const response = await $fetch<DecksResponse>('/api/decks', { timeout: DECKS_TIMEOUT_MS })
      const remote = Array.isArray(response?.decks) ? response.decks : []
      const system = remote.filter(deck => deck.isDefault)
      const remoteCustom = remote.filter(deck => !deck.isDefault).map(storedDeckFromDeck)

      // Read the cache AFTER the round-trip: a deck saved while the list was
      // in flight is already in the cache and must not be clobbered.
      const pending = cacheRead().filter(deck => isPendingDeckId(deck.id))

      let custom: StoredCardReadingDeck[]
      let warning: string | null = null
      if (uid) {
        const created: StoredCardReadingDeck[] = []
        const leftover: StoredCardReadingDeck[] = []
        // A deck already being pushed by its own queued save is left alone.
        const racing = pending.filter(deck => pushes.has(deck.id))
        for (const deck of pending) {
          if (pushes.has(deck.id)) continue
          // the same name already lives on the account: the account copy wins
          if (remoteCustom.some(row => sameName(row.name, deck.name))) continue
          try {
            const saved = await postDeck(deck)
            created.push(saved)
            rememberAlias(deck.id, saved.id)
          }
          catch {
            leftover.push(deck)
          }
        }
        custom = [...remoteCustom, ...created, ...leftover, ...racing]
        if (leftover.length > 0) warning = DECK_SYNC_WARNING
      }
      else {
        // Guest: account decks are not theirs — only this device's pending ones.
        custom = pending
      }

      state.value.systemDecks = system.length > 0 ? system : defaultCardReadingDecks()
      setCustomDecks(custom)
      state.value.source = 'pocketbase'
      state.value.warning = warning
    }
    catch {
      state.value.systemDecks = defaultCardReadingDecks()
      setCustomDecks(cacheRead())
      state.value.source = 'local'
      state.value.warning = DECK_SYNC_WARNING
    }
    finally {
      state.value.loaded = true
      state.value.loading = false
      state.value.ownerId = uid
    }
  }

  /** Guest: adopt this device's local decks (localStorage is the store). */
  function syncGuestFromCache(): void {
    const pending = cacheRead().filter(deck => isPendingDeckId(deck.id))
    if (JSON.stringify(pending) !== JSON.stringify(state.value.customDecks)) {
      state.value.customDecks = pending
    }
  }

  /** Drop a previous account's synced decks from the local cache. */
  function pruneForeignCache(): void {
    const cachedList = cacheRead()
    const pending = cachedList.filter(deck => isPendingDeckId(deck.id))
    if (pending.length !== cachedList.length) cacheWrite(pending)
  }

  /* ---------------------------------------------------------------------- */
  /* Writes — optimistic locally, pushed to PocketBase in the background     */
  /* ---------------------------------------------------------------------- */

  function replaceDeck(fromId: string, saved: StoredCardReadingDeck): void {
    const current = state.value.customDecks
    if (!current.some(deck => deck.id === fromId)) return
    const next = current.map(deck => (deck.id === fromId ? saved : deck))
    rememberAlias(fromId, saved.id)
    setCustomDecks(next)
  }

  /** Queue one deck's save: POST while pending, PUT once it has a PocketBase id. */
  function schedulePush(id: string): void {
    if (!userId.value) return
    const key = resolveDeckId(id)
    const previous = pushes.get(key) ?? Promise.resolve()
    const task = previous.catch(() => {}).then(async () => {
      const target = resolveDeckId(id)
      const deck = state.value.customDecks.find(row => row.id === target)
      if (!deck) return
      try {
        const saved = isPendingDeckId(target) ? await postDeck(deck) : await putDeck(target, deck)
        replaceDeck(target, saved)
        state.value.warning = null
      }
      catch {
        state.value.warning = DECK_SYNC_WARNING
      }
    })
    pushes.set(key, task)
    void task.finally(() => {
      if (pushes.get(key) === task) pushes.delete(key)
    })
  }

  /** Save a new custom deck (same name replaces the existing one), then push it. */
  function createDeck(draft: DeckMutationInput, now: number = Date.now()): StoredCardReadingDeck | null {
    const name = normaliseDeckName(draft.name)
    if (!name) return null
    const clash = state.value.customDecks.find(deck => sameName(deck.name, name))
    if (clash) return updateDeck(clash.id, draft, now)

    const deck: StoredCardReadingDeck = {
      id: pendingDeckId(name, state.value.customDecks),
      name,
      description: normaliseDeckDescription(draft.description ?? ''),
      mode: normaliseDeckMode(draft.mode ?? 'card-reading'),
      settings: normaliseCardReadingSettings(draft.settings),
      ...(draft.favourite === true ? { favourite: true } : {}),
      createdAt: now,
      updatedAt: now
    }
    setCustomDecks([...state.value.customDecks, deck])
    schedulePush(deck.id)
    return deck
  }

  /** Overwrite one custom deck in place (its id never changes), then push it. */
  function updateDeck(id: string, draft: DeckMutationInput, now: number = Date.now()): StoredCardReadingDeck | null {
    const target = resolveDeckId(id)
    const existing = state.value.customDecks.find(deck => deck.id === target)
    if (!existing) return null

    const favourite = draft.favourite === undefined ? existing.favourite === true : draft.favourite === true
    const next: StoredCardReadingDeck = {
      ...existing,
      name: normaliseDeckName(draft.name) || existing.name,
      description: draft.description === undefined ? existing.description : normaliseDeckDescription(draft.description),
      mode: draft.mode === undefined ? existing.mode : normaliseDeckMode(draft.mode),
      settings: normaliseCardReadingSettings(draft.settings),
      ...(favourite ? { favourite: true } : {}),
      createdAt: existing.createdAt || now,
      updatedAt: now
    }
    if (!favourite) delete next.favourite
    setCustomDecks(state.value.customDecks.map(deck => (deck.id === target ? next : deck)))
    schedulePush(next.id)
    return next
  }

  /**
   * Star / unstar one of the player's own decks as a GOLDEN DECK (the landing
   * page quick-access list). Optimistic like every other deck write: the star
   * flips immediately and the PUT follows in the background.
   */
  function setFavourite(id: string, favourite: boolean, now: number = Date.now()): StoredCardReadingDeck | null {
    const target = resolveDeckId(id)
    const existing = state.value.customDecks.find(deck => deck.id === target)
    if (!existing) return null
    const starred = favourite === true
    const next: StoredCardReadingDeck = {
      ...existing,
      ...(starred ? { favourite: true } : {}),
      updatedAt: now
    }
    if (!starred) delete next.favourite
    setCustomDecks(state.value.customDecks.map(deck => (deck.id === target ? next : deck)))
    schedulePush(next.id)
    return next
  }

  /** Delete one of the player's own decks locally and (when synced) on the account. */
  function removeDeck(id: string): void {
    const target = resolveDeckId(id)
    setCustomDecks(state.value.customDecks.filter(deck => deck.id !== target))
    if (userId.value && !isPendingDeckId(target)) {
      void $fetch(`/api/decks/${encodeURIComponent(target)}`, { method: 'DELETE', timeout: DECKS_TIMEOUT_MS })
        .catch(() => { state.value.warning = DECK_SYNC_WARNING })
    }
  }

  /** System decks + the player's own decks — what the picker and the engines read. */
  const decks = computed<CardReadingDeck[]>(() => [
    ...state.value.systemDecks,
    ...state.value.customDecks.map(deck => ({ ...deck, isDefault: false }))
  ])

  const customDecks = computed<StoredCardReadingDeck[]>(() => state.value.customDecks)

  return {
    /** System decks as loaded (code defaults before the first load / offline). */
    systemDecks: computed<CardReadingDeck[]>(() => state.value.systemDecks),
    customDecks,
    decks,
    loading: computed(() => state.value.loading),
    loaded: computed(() => state.value.loaded),
    source: computed<DeckSource>(() => state.value.source),
    warning: computed(() => state.value.warning),
    loadDecks,
    createDeck,
    updateDeck,
    setFavourite,
    removeDeck,
    resolveDeckId
  }
}
