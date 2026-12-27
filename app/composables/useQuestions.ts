import type { Question, QuestionDifficulty, QuestionFilter } from '~/types/game'
import { combineQuestionBanks, bankSeriesFromFile } from '~~/layers/trivia/app/utils/question-banks'
import { questionMatchesTags, tagCatalog } from '~~/layers/trivia/app/utils/question-tags'

/**
 * Question bank access. Every `data/*-questions.json` file is loaded and
 * merged into one bank — friends-questions.json, bbt-questions.json, ...
 * Each question carries its series as a tag (see question-banks.ts), so the
 * tag filters can mix datasets: one slot Friends, the next Big Bang Theory.
 *
 * A PocketBase-backed bank swaps in behind this same composable later.
 *
 * Note: `data/` lives at the project root (not inside app/) so the bank can be
 * shared by every feature layer and read by scripts without a Nuxt build.
 */
const BANK_MODULES = import.meta.glob<{ default: unknown }>('../../data/*-questions.json', { eager: true })

export function useQuestions() {
  const questions = useState<Question[]>('gg-question-bank', loadBank)

  const total = computed(() => questions.value.length)

  const availableTags = computed(() => tagCatalog(questions.value).all)

  const tagCatalogue = computed(() => tagCatalog(questions.value))

  const difficulties = computed<QuestionDifficulty[]>(() => ['easy', 'medium', 'hard'])

  function filterQuestions(filter: QuestionFilter = {}): Question[] {
    const wantDifficulty = filter.difficulty && filter.difficulty !== 'all' ? filter.difficulty : null
    const wantType = filter.type && filter.type !== 'all' ? filter.type : null
    const wantTags = filter.tags?.length ? filter.tags : null

    return questions.value.filter((q) => {
      if (wantDifficulty && q.difficulty !== wantDifficulty) return false
      if (wantType && q.type !== wantType) return false
      if (wantTags && !questionMatchesTags(q, wantTags)) return false
      return true
    })
  }

  return { questions, total, availableTags, tagCatalogue, difficulties, filterQuestions }
}

/** Every dataset bundled at build time, merged in filename order. */
function loadBank(): Question[] {
  const sources = Object.entries(BANK_MODULES)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([path, module]) => ({
      series: bankSeriesFromFile(path),
      questions: (module as { default: unknown }).default as readonly Question[]
    }))

  return combineQuestionBanks(sources)
}
