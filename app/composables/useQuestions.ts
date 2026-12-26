import type { Question, QuestionDifficulty, QuestionFilter } from '~/types/game'
import RAW_BANK from '~~/data/friends-questions.json'

/**
 * Question bank access. The static JSON in data/ is the source of truth for
 * now; a PocketBase-backed bank swaps in behind this same composable later.
 *
 * Note: `data/` lives at the project root (not inside app/) so the bank can be
 * shared by every feature layer and read by scripts without a Nuxt build.
 */
export function useQuestions() {
  const questions = useState<Question[]>('gg-question-bank', loadBank)

  const total = computed(() => questions.value.length)

  const availableTags = computed(() => {
    const tags = new Set<string>()
    for (const q of questions.value) {
      for (const tag of q.tags) tags.add(tag)
    }
    return [...tags].sort()
  })

  const difficulties = computed<QuestionDifficulty[]>(() => ['easy', 'medium', 'hard'])

  function filterQuestions(filter: QuestionFilter = {}): Question[] {
    const wantDifficulty = filter.difficulty && filter.difficulty !== 'all' ? filter.difficulty : null
    const wantType = filter.type && filter.type !== 'all' ? filter.type : null
    const wantTags = filter.tags?.length ? filter.tags : null

    return questions.value.filter((q) => {
      if (wantDifficulty && q.difficulty !== wantDifficulty) return false
      if (wantType && q.type !== wantType) return false
      if (wantTags && !wantTags.every(tag => q.tags.includes(tag))) return false
      return true
    })
  }

  return { questions, total, availableTags, difficulties, filterQuestions }
}

/** The question bank ships as a bundled JSON import — no runtime fetch. */
function loadBank(): Question[] {
  return RAW_BANK as unknown as Question[]
}
