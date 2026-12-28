/**
 * Multiple-choice display helpers — pure, dependency-free.
 *
 * Every surface that shows a multiple-choice question (the multiple-choice
 * game's GameCard/AnswerList, Clever Decks' read-aloud card and the Free Play
 * card) prints options lettered `A)`, `B)`, `C)`, `D)` and, once the answer is
 * revealed, prints the answer as letter + text — `B) Paul` — never the bare
 * `Paul`. Sharing the formatting here keeps the letter of an option identical
 * everywhere: the letter is always the option's 0-based index in the
 * question's `options` array.
 */

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'

/** 0-based option index → letter: 0 → "A", 1 → "B", …; beyond Z falls back to the 1-based number. */
export function optionLetter(index: number): string {
  if (!Number.isInteger(index) || index < 0) return ''
  return index < LETTERS.length ? LETTERS[index]! : String(index + 1)
}

/** One option as shown on a button / list item: "A) Richard". */
export function optionLabel(option: string, index: number): string {
  const letter = optionLetter(index)
  const text = String(option ?? '')
  return letter ? `${letter}) ${text}` : text
}

/**
 * Index of the answer inside the options: exact match first, then a trimmed,
 * case-insensitive match. -1 when the answer is not one of the options (or the
 * question has no options).
 */
export function answerOptionIndex(answer: string, options: readonly string[] | null | undefined): number {
  if (!Array.isArray(options) || options.length === 0) return -1
  const exact = options.findIndex(option => option === answer)
  if (exact >= 0) return exact

  const wanted = String(answer ?? '').trim().toLowerCase()
  if (!wanted) return -1
  return options.findIndex(option => String(option ?? '').trim().toLowerCase() === wanted)
}

/**
 * The answer as displayed: "B) Paul" when the answer is one of the options,
 * otherwise the bare answer text (open questions, or a hand-edited row whose
 * answer drifted away from its options).
 */
export function answerWithLetter(answer: string, options: readonly string[] | null | undefined): string {
  const index = answerOptionIndex(answer, options)
  if (index < 0) return answer
  return optionLabel(options![index] ?? answer, index)
}
