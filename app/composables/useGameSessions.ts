/**
 * Game sessions — PocketBase-backed persistence for a game in play, the
 * resume list and the finished-game history.
 *
 *   save(payload)       POST /api/sessions the first time, then a queued
 *                       PATCH /api/sessions/:id on every change (card change,
 *                       pick, reveal, mark, reader/answerer switch)
 *   finish(payload, r)  POST /api/sessions/:id/finish — session → finished +
 *                       the game_results row
 *   abandon(payload)    PATCH status `abandoned` (EXIT / NEW GAME mid-game)
 *   loadPlaying()       GET /api/sessions?status=playing — the CONTINUE list
 *   loadResults()       GET /api/results — the GAME HISTORY list
 *   fetchSession(id)    GET /api/sessions/:id — the record a resume rebuilds from
 *
 * Writes are optimistic and coalesced: the page calls save() on every state
 * change, the queue keeps at most one pending patch per session id and always
 * sends the LATEST payload, so a rapid run of clicks becomes one or two PATCHes
 * instead of one per click. A failed write never breaks the game — it sets
 * `warning` and the next write tries again (the game stays playable offline;
 * only the account copy suffers).
 *
 * A guest has no account copy: every call is a no-op and the lists stay empty.
 * Nothing here runs on the server (the page calls it from client-side
 * watchers/mount hooks).
 */
import type {
  PbGameSessionRecord,
  ResultSummary,
  ResultWritePayload,
  SessionSummary,
  SessionWritePayload
} from '~~/layers/trivia/app/utils/session-records'

export type { PbGameSessionRecord, ResultSummary, ResultWritePayload, SessionSummary, SessionWritePayload }

export interface GameSessionsState {
  /** PocketBase record id of the session in play (null = no record yet). */
  activeId: string | null
  /** Unfinished games — the landing page's CONTINUE list. */
  playing: SessionSummary[]
  /** Finished games — the landing page's GAME HISTORY list. */
  results: ResultSummary[]
  loadedPlaying: boolean
  loadedResults: boolean
  loadingPlaying: boolean
  loadingResults: boolean
  /** Non-fatal save problem (the game is still playable). */
  warning: string | null
}

export const SESSION_SYNC_WARNING = 'GAME NOT SAVED TO YOUR ACCOUNT — POCKETBASE UNAVAILABLE'
export const SESSIONS_TIMEOUT_MS = 5000

const STATE_KEY = 'gg-game-sessions'

function initialGameSessionsState(): GameSessionsState {
  return {
    activeId: null,
    playing: [],
    results: [],
    loadedPlaying: false,
    loadedResults: false,
    loadingPlaying: false,
    loadingResults: false,
    warning: null
  }
}

/*
 * Module-scoped write queue. One app instance on the client shares it, so the
 * page's rapid saves coalesce even though useGameSessions() is called more
 * than once (page + components).
 */
let patchQueue: Promise<void> = Promise.resolve()
/** Latest unsent payload per session record id. */
const pendingPatches = new Map<string, SessionWritePayload>()
/** The in-flight POST that creates the record for a freshly dealt game. */
let createPromise: Promise<string | null> | null = null
/** The newest payload that arrived while that POST was in flight. */
let latestDraftAfterCreate: SessionWritePayload | null = null

export function useGameSessions() {
  const state = useState<GameSessionsState>(STATE_KEY, initialGameSessionsState)
  const auth = useAuth()
  const signedIn = computed(() => auth.isSignedIn.value)

  /* ---------------------------------------------------------------------- */
  /* The record in play                                                      */
  /* ---------------------------------------------------------------------- */

  /** Start tracking a NEW game: the next save() creates the record. */
  function begin() {
    state.value.activeId = null
    state.value.warning = null
    latestDraftAfterCreate = null
  }

  /** Resume: the record already exists (its id comes from the session list). */
  function adopt(id: string) {
    state.value.activeId = String(id ?? '').trim() || null
  }

  /** Forget the active record without calling the API. */
  function reset() {
    state.value.activeId = null
  }

  /* ---------------------------------------------------------------------- */
  /* Writes                                                                  */
  /* ---------------------------------------------------------------------- */

  function enqueuePatch(id: string, body: SessionWritePayload) {
    pendingPatches.set(id, body)
    patchQueue = patchQueue.catch(() => {}).then(async () => {
      const next = pendingPatches.get(id)
      if (!next) return
      pendingPatches.delete(id)
      try {
        await $fetch(`/api/sessions/${encodeURIComponent(id)}`, {
          method: 'PATCH',
          body: next,
          timeout: SESSIONS_TIMEOUT_MS
        })
        state.value.warning = null
      }
      catch {
        state.value.warning = SESSION_SYNC_WARNING
      }
    })
  }

  async function createRecord(payload: SessionWritePayload): Promise<string | null> {
    try {
      const res = await $fetch<{ session?: { id?: string } }>('/api/sessions', {
        method: 'POST',
        body: payload,
        timeout: SESSIONS_TIMEOUT_MS
      })
      const id = String(res?.session?.id ?? '').trim()
      if (!id) throw new Error('Session create returned no id')
      state.value.activeId = id
      state.value.warning = null
      // A change landed while the create was in flight — push it now.
      const after = latestDraftAfterCreate
      latestDraftAfterCreate = null
      if (after && after !== payload) enqueuePatch(id, after)
      return id
    }
    catch {
      state.value.warning = SESSION_SYNC_WARNING
      return null
    }
  }

  /**
   * Persist the latest session state. The first save for a deal creates the
   * record (POST); every later save queues a PATCH carrying the whole state —
   * pointers + the resume snapshot.
   */
  function save(payload: SessionWritePayload) {
    if (!import.meta.client || !signedIn.value) return
    if (createPromise) {
      latestDraftAfterCreate = payload
      return
    }
    const id = state.value.activeId
    if (id) {
      enqueuePatch(id, payload)
      return
    }

    latestDraftAfterCreate = payload
    const run = createRecord(payload).finally(() => {
      if (createPromise === run) createPromise = null
      if (latestDraftAfterCreate === payload) latestDraftAfterCreate = null
    })
    createPromise = run
  }

  /**
   * Finish the game: the session goes to status `finished` and the
   * `game_results` row is written. When the record never made it to the server
   * (offline at deal time) it is created here first so the result still lands.
   */
  function finish(payload: SessionWritePayload, result: ResultWritePayload) {
    if (!import.meta.client || !signedIn.value) return
    patchQueue = patchQueue.catch(() => {}).then(async () => {
      let id = state.value.activeId
      if (!id && createPromise) id = await createPromise
      if (!id) id = await createRecord(payload)
      if (!id) return
      try {
        await $fetch(`/api/sessions/${encodeURIComponent(id)}/finish`, {
          method: 'POST',
          body: { session: payload, result },
          timeout: SESSIONS_TIMEOUT_MS
        })
        state.value.warning = null
        void loadResults(true)
        void loadPlaying(true)
      }
      catch {
        state.value.warning = SESSION_SYNC_WARNING
      }
    })
  }

  /**
   * Walk away from a game in flight: the record goes to status `abandoned` so
   * it drops off the CONTINUE list (the deck is untouched; the game is gone).
   */
  function abandon(payload: SessionWritePayload) {
    if (!import.meta.client || !signedIn.value) return
    const id = state.value.activeId
    if (id) {
      enqueuePatch(id, payload)
      void loadPlaying(true)
      return
    }
    // The create is still in flight — let it land, then send the abandoned state.
    if (createPromise) latestDraftAfterCreate = payload
  }

  /* ---------------------------------------------------------------------- */
  /* Reads                                                                   */
  /* ---------------------------------------------------------------------- */

  /** Load the unfinished games (the CONTINUE list). Silent on failure. */
  async function loadPlaying(force = false): Promise<void> {
    if (!import.meta.client) return
    if (!signedIn.value) {
      state.value.playing = []
      return
    }
    if (state.value.loadingPlaying || (state.value.loadedPlaying && !force)) return
    state.value.loadingPlaying = true
    try {
      const res = await $fetch<{ sessions?: SessionSummary[] }>('/api/sessions', {
        query: { status: 'playing' },
        timeout: SESSIONS_TIMEOUT_MS
      })
      state.value.playing = Array.isArray(res?.sessions) ? res.sessions : []
      state.value.loadedPlaying = true
    }
    catch {
      // Offline / signed out mid-flight: the list stays empty, the section hides.
    }
    finally {
      state.value.loadingPlaying = false
    }
  }

  /** Load the finished-game history (newest first). Silent on failure. */
  async function loadResults(force = false): Promise<void> {
    if (!import.meta.client) return
    if (!signedIn.value) {
      state.value.results = []
      return
    }
    if (state.value.loadingResults || (state.value.loadedResults && !force)) return
    state.value.loadingResults = true
    try {
      const res = await $fetch<{ results?: ResultSummary[] }>('/api/results', { timeout: SESSIONS_TIMEOUT_MS })
      state.value.results = Array.isArray(res?.results) ? res.results : []
      state.value.loadedResults = true
    }
    catch {
      // silently keep the previous list
    }
    finally {
      state.value.loadingResults = false
    }
  }

  /** One session record (snapshot included) for a resume; null when it cannot be read. */
  async function fetchSession(id: string): Promise<PbGameSessionRecord | null> {
    if (!signedIn.value) return null
    const target = String(id ?? '').trim()
    if (!target) return null
    try {
      const res = await $fetch<{ session?: PbGameSessionRecord }>(
        `/api/sessions/${encodeURIComponent(target)}`,
        { timeout: SESSIONS_TIMEOUT_MS }
      )
      return res?.session ?? null
    }
    catch {
      return null
    }
  }

  return {
    activeId: computed(() => state.value.activeId),
    playing: computed(() => state.value.playing),
    results: computed(() => state.value.results),
    loading: computed(() => state.value.loadingPlaying || state.value.loadingResults),
    warning: computed(() => state.value.warning),
    signedIn,
    begin,
    adopt,
    reset,
    save,
    finish,
    abandon,
    loadPlaying,
    loadResults,
    fetchSession
  }
}
