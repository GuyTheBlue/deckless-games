/**
 * Question bank loading — cross-dataset mixing, pure and dependency-free.
 *
 * Every `data/<series>-questions.json` file is one dataset. The series name
 * comes from the filename: `friends-questions.json` → "friends",
 * `bbt-questions.json` → "bbt". Combining the files gives one bank in which
 * every question carries its series as a tag, so the tag system (and the slot
 * tag filters) can mix datasets freely — e.g. slot 1 = friends, slot 2 = bbt,
 * slot 3 = friends + bbt + hard + multiple-choice.
 *
 * Nothing here touches Vue, Nuxt or the filesystem; useQuestions() globs the
 * JSON files in and hands the parsed arrays to `combineQuestionBanks`.
 */
import type { Question } from '../../../../app/types/game'
import { normaliseTags } from './question-tags'

/** One loaded dataset: the series tag its questions belong to + the questions. */
export interface QuestionBankSource {
  series: string
  questions: readonly Question[]
}

/** "data/bbt-questions.json" → "bbt" (lowercase series tag). */
export function bankSeriesFromFile(path: string): string {
  const file = String(path).split('/').pop() ?? ''
  return file.replace(/-questions\.json$/i, '').trim().toLowerCase()
}

/**
 * Make one question safe to use in the mixed bank: normalise its tag list and
 * make sure the dataset's series tag is on it (a question with no tags at all
 * still identifies its series).
 */
export function normaliseBankQuestion(question: Question, series: string): Question {
  const seriesTag = series.trim().toLowerCase()
  const tags = normaliseTags(question.tags)
  const withSeries = seriesTag && !tags.includes(seriesTag) ? [seriesTag, ...tags] : tags

  return {
    ...question,
    difficulty: question.difficulty,
    type: question.type,
    options: question.options ?? null,
    tags: withSeries,
    color: question.color ?? '#4CAF50'
  }
}

/**
 * Combine every loaded dataset into one bank. A question id that already
 * exists is re-keyed with its series prefix so ids stay unique across files
 * (the deal uses ids to avoid repeating a question).
 */
export function combineQuestionBanks(sources: readonly QuestionBankSource[]): Question[] {
  const out: Question[] = []
  const seen = new Set<string>()

  for (const source of sources) {
    if (!Array.isArray(source.questions)) continue
    const series = bankSeriesFromFile(source.series).replace(/\.json$/, '') || source.series.trim().toLowerCase()

    for (const raw of source.questions) {
      if (!raw || typeof raw !== 'object') continue
      const question = normaliseBankQuestion(raw, series)
      const baseId = String(question.id ?? '').trim() || `${series}-${out.length + 1}`
      let id = baseId
      let attempt = 2
      while (seen.has(id)) id = `${series}-${baseId}-${attempt++}`
      seen.add(id)
      out.push(id === question.id ? question : { ...question, id })
    }
  }

  return out
}
