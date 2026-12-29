import type { Question, QuestionDifficulty, QuestionFilter } from '~/types/game'
import { combineQuestionBanks, bankSeriesFromFile } from '~~/layers/trivia/app/utils/question-banks'
import { questionMatchesTags, tagCatalog, normaliseTag, filterTagGroups } from '~~/layers/trivia/app/utils/question-tags'
import {
  EMPTY_QUESTION_BANK,
  fetchPocketBaseQuestions,
  loadQuestionBank
} from '~~/layers/trivia/app/utils/question-bank-source'
import type { LoadedQuestionBank, PbListFetcher, PbListResponse } from '~~/layers/trivia/app/utils/question-bank-source'

/**
 * Question bank access — the bank comes from PocketBase's `questions` collection.
 *
 * The whole bank is fetched once (tags + questions, paged) and cached in Nuxt
 * shared state (`gg-question-bank`), then filtered in memory: filtering is what
 * the card-reading engines do per slot on every settings tweak (forecast counts,
 * pool sizes), so having the array locally is what keeps that synchronous. The
 * filter vocabulary is unchanged from the JSON-bank days — `question-tags.ts`
 * does the AND-across-categories / OR-within matching, and a pack filter is
 * just the pack tag (`friends`) every question of that pack carries:
 *
 *   filterQuestions()                          → every question in the bank
 *   filterQuestions({ pack: 'friends' })       → only that pack's questions
 *   filterQuestions({ tags: ['friends', 'hard', 'friends-s3'] }) → hard Friends season 3
 *   filterQuestions({ tags: ['uk', 'us'], type: 'multiple-choice' }) → either topic, MC only
 *
 * The `data/*-questions.json` banks stay as the OFFLINE fallback: if PocketBase
 * cannot be reached (or holds no questions) the bundled JSON bank is loaded
 * lazily and the game stays playable — `source` says which one is live and
 * `warning` says why the fallback happened. If both fail, `error` carries the
 * fatal message and `reload()` retries.
 *
 * Implementation notes
 *  - `useAsyncData` is what makes SSR wait for the bank (and what keeps the
 *    payload serialised to the client), so the setup screen renders real counts
 *    server-side; the shared `useState` holds the result so every caller of
 *    `useQuestions()` in the app sees the same bank.
 *  - The fetch is a plain `$fetch` to PocketBase's public REST API, NOT `$pb`:
 *    the `$pb` plugin is client-only and question content is public-read, so
 *    this works identically during SSR and in the browser.
 */
const STATE_KEY = 'gg-question-bank'
const ASYNC_KEY = 'gg-question-bank-load'
const PB_TIMEOUT_MS = 8000

/** Offline fallback: every bundled `data/*-questions.json`, loaded on demand. */
const FALLBACK_BANKS = import.meta.glob<{ default: unknown }>('../../data/*-questions.json')

interface QuestionBankState extends LoadedQuestionBank {
  loaded: boolean
}

function emptyState(): QuestionBankState {
  return { ...EMPTY_QUESTION_BANK, loaded: false }
}

/** `$fetch` as the loader's fetcher (plain REST GETs against PocketBase). */
const pbFetcher: PbListFetcher = <T>(path: string, options: { query: Record<string, string | number>, timeout?: number }) =>
  $fetch<PbListResponse<T>>(path, options)

async function loadBank(baseUrl: string): Promise<LoadedQuestionBank> {
  return loadQuestionBank({
    fromPocketBase: () => fetchPocketBaseQuestions(baseUrl, pbFetcher, PB_TIMEOUT_MS),
    fromFallback: loadFallbackBank
  })
}

/** Every dataset bundled at build time, merged in filename order (lazy chunk). */
async function loadFallbackBank(): Promise<Question[]> {
  const sources = await Promise.all(
    Object.entries(FALLBACK_BANKS)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(async ([path, load]) => ({
        series: bankSeriesFromFile(path),
        questions: (await load() as { default: unknown }).default as readonly Question[]
      }))
  )

  return combineQuestionBanks(sources)
}

export function useQuestions() {
  const config = useRuntimeConfig()
  const baseUrl = String(config.public.pocketbaseUrl || 'http://127.0.0.1:8090')

  const state = useState<QuestionBankState>(STATE_KEY, emptyState)
  const { status, refresh } = useAsyncData(ASYNC_KEY, async () => {
    // A bank that is already in shared state is never re-fetched on navigation;
    // a hard failure (error set) is not retried automatically either — reload().
    if (!state.value.loaded && !state.value.error) {
      state.value = { ...(await loadBank(baseUrl)), loaded: true }
    }
    return state.value
  }, { default: emptyState })

  const questions = computed<Question[]>(() => state.value.questions)
  const total = computed(() => state.value.questions.length)
  const loading = computed(() => status.value === 'pending' && !state.value.loaded)
  const error = computed(() => state.value.error)
  const warning = computed(() => state.value.warning)
  const source = computed(() => state.value.source)

  // Only the 7 filter axes — episode / name identification tags stay on the
  // questions but are never offered as filter tags.
  const catalogue = computed(() => tagCatalog(state.value.questions))

  const availableTags = computed(() => catalogue.value.filterable)

  /**
   * The same filter vocabulary grouped for the collapsible filter UI: the 7
   * filter axes in order, each with its label and tags, empty axes dropped.
   * Episode and name identification tags never appear here.
   */
  const availableTagGroups = computed(() => filterTagGroups(catalogue.value.byCategory))

  const tagCatalogue = computed(() => catalogue.value)

  const difficulties = computed<QuestionDifficulty[]>(() => ['easy', 'medium', 'hard'])

  function filterQuestions(filter: QuestionFilter = {}): Question[] {
    const wantDifficulty = filter.difficulty && filter.difficulty !== 'all' ? filter.difficulty : null
    const wantType = filter.type && filter.type !== 'all' ? filter.type : null
    const wantTags = filter.tags?.length ? filter.tags : null
    const wantPack = filter.pack ? normaliseTag(filter.pack) : null

    return state.value.questions.filter((q) => {
      if (wantDifficulty && q.difficulty !== wantDifficulty) return false
      if (wantType && q.type !== wantType) return false
      // The pack is a tag on every question of that pack (importer writes it).
      if (wantPack && !q.tags.includes(wantPack)) return false
      if (wantTags && !questionMatchesTags(q, wantTags)) return false
      return true
    })
  }

  /** Drop the bank and fetch it again from PocketBase (the retry button). */
  async function reload(): Promise<void> {
    state.value = emptyState()
    await refresh()
  }

  return {
    questions,
    total,
    availableTags,
    availableTagGroups,
    tagCatalogue,
    difficulties,
    filterQuestions,
    loading,
    error,
    warning,
    source,
    reload
  }
}
