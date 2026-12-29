<script setup lang="ts">
import type { Card, CardMark, CardQuestion } from '~/types/game'
import { questionEpisodeLabel, questionPackLabel } from '~~/layers/trivia/app/utils/question-tags'
import { answerOptionIndex, answerWithLetter, optionLabel, optionLetter } from '~~/layers/trivia/app/utils/answer-format'

// One card in play — one card = one turn. A card holds X colour-coded
// questions; the reader picks ONE of them off the card (tap a dot), reads it
// aloud, reveals the answer and marks it CORRECT or WRONG. That single mark is
// the turn's verdict, then the table moves on to the next card. Marks are
// always editable — tapping the active mark clears it.
//
// Each question slot (Q1..QX) paints in the colour assigned to it in the game
// settings — slot 1 = red = Q1, slot 2 = blue = Q2 — so the colour on the dot
// matches the number on the card. No colours passed = the question's own colour.
// A slot can also carry an optional title (a label like "Season 1-2"); it is
// shown small and muted above the question when that slot's question is picked.
const props = defineProps<{
  card: Card
  /** 0-based position of this card (= turn) in the deck. */
  index: number
  /** Cards dealt — the same number as turns. */
  total: number
  /** The turn's verdict: the mark on the picked question. */
  mark: CardMark
  /**
   * A verdict per question on the card (index = card order). Passed when a
   * deck takes 'multiple' answers per card, so every answered question keeps
   * its own CORRECT / WRONG dot. Omitted = only the picked question's mark.
   */
  marks?: CardMark[]
  readerName: string
  /** Who is answering (null in solo mode — the reader is also the answerer). */
  answererName: string | null
  /** Colour per question slot, index 0 = slot 1 (Q1). */
  colours?: string[]
  /** Optional label per question slot, index 0 = slot 1 (Q1). '' / missing = no label. */
  titles?: string[]
}>()

const emit = defineEmits<{
  reveal: []
  hide: []
  mark: [mark: CardMark]
  pick: [index: number]
}>()

const questions = computed(() => props.card.questions)
const pickedIndex = computed(() => props.card.pickedQuestionIndex)
const current = computed<CardQuestion | undefined>(() => (
  pickedIndex.value === null ? undefined : questions.value[pickedIndex.value]
))
const question = computed(() => current.value?.question)
const revealed = computed(() => current.value?.revealed ?? false)
const cardColor = computed(() => (
  (pickedIndex.value === null ? undefined : props.colours?.[pickedIndex.value])
  || question.value?.color
  || 'var(--color-nes-cyan)'
))
/**
 * The optional label for the slot the picked question sits in (e.g. "Season
 * 1-2"). A label only — it never filters anything, it just tells the table
 * what kind of question they are looking at.
 */
const pickedTitle = computed(() => {
  if (pickedIndex.value === null) return ''
  return (props.titles?.[pickedIndex.value] ?? '').trim()
})

/**
 * "S1 E5 · The One with the Thumb" — the episode coordinates of the picked
 * question, read off its display fields (never off the identification tags).
 * '' when the question carries none, so the line disappears.
 */
const episodeMeta = computed(() => (question.value ? questionEpisodeLabel(question.value) : ''))

/**
 * Which series the picked question belongs to — the pack badge (e.g.
 * "FRIENDS", "THE BIG BANG THEORY"). Matters in mixed decks where the card
 * draws from more than one series; '' when the question carries no pack tag.
 */
const packBadge = computed(() => (question.value ? questionPackLabel(question.value) : ''))

/**
 * Multiple-choice questions carry their four options with them: the card lists
 * them lettered A) B) C) D) so the reader can read them out, and once the
 * answer is revealed the right option lights up.
 */
const options = computed<string[]>(() => {
  const q = question.value
  return q?.type === 'multiple-choice' && Array.isArray(q.options) ? q.options : []
})
const answerIndex = computed(() => (
  question.value ? answerOptionIndex(question.value.answer, question.value.options) : -1
))
/** The answer as displayed: "B) Paul" for multiple-choice, the bare text for open. */
const answerText = computed(() => {
  const q = question.value
  if (!q) return ''
  return q.type === 'multiple-choice' ? answerWithLetter(q.answer, q.options) : q.answer
})

function toggle(value: Exclude<CardMark, null>) {
  emit('mark', props.mark === value ? null : value)
}

/**
 * The verdict on one question of the card: the per-question marks when the
 * card is played with multiple answers per card, else the turn's single mark
 * (only the picked question ever carries one).
 */
function markFor(index: number): CardMark {
  if (props.marks) return props.marks[index] ?? null
  return index === pickedIndex.value ? props.mark : null
}

function questionStateClass(_entry: CardQuestion, index: number): Record<string, boolean> {
  const picked = index === pickedIndex.value
  const mark = markFor(index)
  return {
    'gg-rcard__q--picked': picked,
    'gg-rcard__q--correct': mark === 'correct',
    'gg-rcard__q--wrong': mark === 'wrong'
  }
}

function questionColor(entry: CardQuestion, index: number): string {
  return props.colours?.[index] || entry.question.color || 'var(--color-nes-cyan)'
}
</script>

<template>
  <article v-if="questions.length" class="gg-rcard" :style="{ '--q-color': cardColor }">
    <UiPixelPanel accent="yellow" class="gg-rcard__panel">
      <span class="gg-rcard__stripe" aria-hidden="true" />

      <header class="gg-rcard__meta">
        <span v-if="packBadge" class="gg-rcard__pack font-pixel" data-pack-badge>{{ packBadge }}</span>
        <span v-if="question" class="gg-rcard__badge font-pixel">{{ question.difficulty }}</span>
        <span v-else class="gg-rcard__badge font-pixel">PICK ONE</span>
        <span class="gg-rcard__counter font-pixel">
          <template v-if="pickedIndex !== null">Q{{ pickedIndex + 1 }} / {{ questions.length }}</template>
          <template v-else>{{ questions.length }} QUESTION{{ questions.length === 1 ? '' : 'S' }}</template>
        </span>
        <span class="gg-rcard__turn-tag font-pixel">TURN {{ index + 1 }} / {{ total }}</span>
      </header>

      <ul class="gg-rcard__qs" role="group" aria-label="Pick one question off this card">
        <li v-for="(entry, qIndex) in questions" :key="entry.question.id">
          <button
            type="button"
            class="gg-rcard__q font-pixel"
            :class="questionStateClass(entry, qIndex)"
            :style="{ '--q-color': questionColor(entry, qIndex) }"
            :aria-label="`Pick question ${qIndex + 1} on this card`"
            :aria-pressed="qIndex === pickedIndex"
            :aria-current="qIndex === pickedIndex ? 'true' : undefined"
            @click="emit('pick', qIndex)"
          >
            {{ qIndex + 1 }}
          </button>
        </li>
      </ul>

      <template v-if="question">
        <p v-if="pickedTitle" class="gg-rcard__qtitle font-pixel">
          {{ pickedTitle }}
        </p>

        <p v-if="episodeMeta" class="gg-rcard__episode font-pixel" data-episode-meta>
          {{ episodeMeta }}
        </p>

        <p class="gg-rcard__question">
          {{ question.question }}
        </p>

        <ul v-if="options.length" class="gg-rcard__options" aria-label="Answer options">
          <li
            v-for="(option, optionIndex) in options"
            :key="option"
            class="gg-rcard__option font-pixel"
            :class="{ 'gg-rcard__option--correct': revealed && optionIndex === answerIndex }"
            :data-option-letter="optionLetter(optionIndex)"
          >
            {{ optionLabel(option, optionIndex) }}
          </li>
        </ul>

        <p class="gg-rcard__turn font-pixel">
          READER: {{ readerName }}<template v-if="answererName"> · ANSWERING: {{ answererName }}</template>
        </p>

        <div v-if="!revealed" class="gg-rcard__actions">
          <button
            type="button"
            class="gg-rcard__btn gg-rcard__btn--reveal font-pixel"
            @click="emit('reveal')"
          >
            REVEAL ANSWER
          </button>
        </div>

        <div v-else class="gg-rcard__answer">
          <div class="gg-rcard__answer-box">
            <p class="gg-rcard__answer-label font-pixel">
              ANSWER
            </p>
            <p class="gg-rcard__answer-text font-pixel">
              {{ answerText }}
            </p>
          </div>

          <div class="gg-rcard__marks" role="group" aria-label="Mark the answer">
            <button
              type="button"
              class="gg-rcard__btn gg-rcard__btn--correct font-pixel"
              :class="{ 'gg-rcard__btn--on': mark === 'correct' }"
              :aria-pressed="mark === 'correct'"
              data-mark="correct"
              @click="toggle('correct')"
            >
              CORRECT
            </button>
            <button
              type="button"
              class="gg-rcard__btn gg-rcard__btn--wrong font-pixel"
              :class="{ 'gg-rcard__btn--on': mark === 'wrong' }"
              :aria-pressed="mark === 'wrong'"
              data-mark="wrong"
              @click="toggle('wrong')"
            >
              WRONG
            </button>
          </div>

          <button type="button" class="gg-rcard__hide font-pixel" @click="emit('hide')">
            HIDE ANSWER
          </button>
        </div>
      </template>

      <p v-else class="gg-rcard__empty font-pixel">
        ONE QUESTION PER TURN — TAP A DOT TO PICK THE ONE YOU READ.
      </p>
    </UiPixelPanel>
  </article>
</template>

<style scoped>
.gg-rcard {
  width: 100%;
}

.gg-rcard__panel {
  position: relative;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  gap: 1rem;
  padding: 1.5rem 1.1rem 1.25rem;
  min-height: 20rem;
}

.gg-rcard__stripe {
  position: absolute;
  inset: 0 0 auto 0;
  height: 10px;
  background: var(--q-color);
}

.gg-rcard__meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
  margin-top: 0.35rem;
}

.gg-rcard__badge {
  font-size: 8px;
  letter-spacing: 0.1em;
  text-transform: uppercase;
  padding: 0.3rem 0.45rem;
  color: var(--color-nes-black);
  background: var(--color-nes-cyan);
}

/* Pack badge — which series the question belongs to (e.g. FRIENDS, BBT). */
.gg-rcard__pack {
  font-size: 8px;
  letter-spacing: 0.1em;
  text-transform: uppercase;
  padding: 0.3rem 0.5rem;
  color: var(--color-nes-black);
  background: var(--color-nes-white);
  border-radius: 999px;
}

.gg-rcard__counter {
  margin-left: auto;
  font-size: 8px;
  letter-spacing: 0.1em;
  color: var(--color-nes-white);
}

.gg-rcard__turn-tag {
  flex-basis: 100%;
  font-size: 8px;
  letter-spacing: 0.14em;
  color: var(--color-nes-yellow);
}

.gg-rcard__qs {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

/* One colour-coded dot per question on the card; the number labels it. */
.gg-rcard__q {
  min-width: 42px;
  min-height: 42px;
  font-size: 9px;
  color: var(--color-nes-white);
  background: var(--color-nes-black);
  border: 3px solid var(--q-color);
  cursor: pointer;
}

.gg-rcard__q:hover,
.gg-rcard__q:focus-visible {
  outline: 2px solid var(--color-nes-white);
  outline-offset: 1px;
}

.gg-rcard__q--picked {
  color: var(--color-nes-black);
  background: var(--q-color);
  border-color: var(--color-nes-white);
}

.gg-rcard__q--correct {
  color: var(--color-nes-black);
  background: var(--color-nes-yellow);
  border-color: var(--color-nes-yellow);
}

.gg-rcard__q--wrong {
  text-decoration: line-through;
  opacity: 0.6;
  border-style: dashed;
  border-color: var(--color-nes-white);
}

.gg-rcard__question {
  font-size: clamp(0.95rem, 5vw, 1.55rem);
  line-height: 1.75;
  color: var(--color-nes-white);
  text-shadow: 2px 2px 0 var(--color-nes-black);
}

/* Multiple-choice options, lettered A) B) C) D). The right one lights up once
   the answer is revealed. */
.gg-rcard__options {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.gg-rcard__option {
  font-size: clamp(0.65rem, 3vw, 0.8rem);
  line-height: 1.6;
  padding: 0.6rem 0.75rem;
  color: var(--color-nes-white);
  background: color-mix(in srgb, var(--color-nes-blue) 70%, var(--color-nes-black));
  border: 3px solid var(--color-nes-cyan);
}

.gg-rcard__option--correct {
  color: var(--color-nes-black);
  background: var(--color-nes-yellow);
  border-color: var(--color-nes-yellow);
}

/* Optional slot label above the question — small and muted. */
.gg-rcard__qtitle {
  font-size: 8px;
  line-height: 1.6;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: color-mix(in srgb, var(--color-nes-white) 60%, transparent);
}

/* Episode coordinates of the picked question (S1 E5 · The One with the ...). */
.gg-rcard__episode {
  font-size: 8px;
  line-height: 1.6;
  letter-spacing: 0.1em;
  color: color-mix(in srgb, var(--color-nes-cyan) 80%, var(--color-nes-white));
}

.gg-rcard__empty {
  font-size: 8px;
  line-height: 1.8;
  letter-spacing: 0.1em;
  color: var(--color-nes-cyan);
}

.gg-rcard__turn {
  font-size: 8px;
  line-height: 1.7;
  letter-spacing: 0.08em;
  color: var(--color-nes-cyan);
}

.gg-rcard__actions,
.gg-rcard__answer {
  display: flex;
  flex-direction: column;
  gap: 0.85rem;
  margin-top: auto;
}

.gg-rcard__answer-box {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  padding: 0.9rem 0.85rem;
  background: color-mix(in srgb, var(--color-nes-yellow) 12%, var(--color-nes-black));
  border: 3px solid var(--color-nes-yellow);
}

.gg-rcard__answer-label {
  font-size: 8px;
  letter-spacing: 0.12em;
  color: var(--color-nes-yellow);
}

.gg-rcard__answer-text {
  font-size: clamp(0.85rem, 4.2vw, 1.15rem);
  line-height: 1.7;
  color: var(--color-nes-white);
}

.gg-rcard__marks {
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
}

.gg-rcard__btn {
  width: 100%;
  min-height: 56px;
  font-size: 11px;
  letter-spacing: 0.1em;
  padding: 0.9rem 0.75rem;
  border: 3px solid var(--color-nes-black);
  cursor: pointer;
}

.gg-rcard__btn:hover,
.gg-rcard__btn:focus-visible {
  transform: translate(-2px, -2px);
  outline: none;
}

.gg-rcard__btn--reveal {
  color: var(--color-nes-black);
  background: var(--color-nes-yellow);
  box-shadow: 4px 4px 0 0 var(--color-nes-cyan);
}

.gg-rcard__btn--reveal:hover,
.gg-rcard__btn--reveal:focus-visible {
  box-shadow: 6px 6px 0 0 var(--color-nes-cyan);
}

.gg-rcard__btn--correct {
  color: var(--color-nes-yellow);
  background: transparent;
  border-color: var(--color-nes-yellow);
  box-shadow: 4px 4px 0 0 color-mix(in srgb, var(--color-nes-yellow) 30%, transparent);
}

.gg-rcard__btn--wrong {
  color: var(--color-nes-white);
  background: transparent;
  border-color: var(--color-nes-white);
  box-shadow: 4px 4px 0 0 color-mix(in srgb, var(--color-nes-white) 25%, transparent);
}

.gg-rcard__btn--correct.gg-rcard__btn--on {
  color: var(--color-nes-black);
  background: var(--color-nes-yellow);
}

.gg-rcard__btn--wrong.gg-rcard__btn--on {
  color: var(--color-nes-black);
  background: var(--color-nes-white);
}

.gg-rcard__hide {
  align-self: flex-start;
  min-height: 40px;
  font-size: 8px;
  letter-spacing: 0.1em;
  padding: 0.4rem 0.2rem;
  color: color-mix(in srgb, var(--color-nes-white) 70%, transparent);
  background: transparent;
  border: 0;
  text-decoration: underline;
  cursor: pointer;
}

.gg-rcard__hide:hover,
.gg-rcard__hide:focus-visible {
  color: var(--color-nes-cyan);
  outline: none;
}

@media (min-width: 768px) {
  .gg-rcard__panel {
    padding: 2rem 1.75rem 1.5rem;
    gap: 1.25rem;
    min-height: 22rem;
  }

  .gg-rcard__marks {
    flex-direction: row;
  }

  .gg-rcard__marks .gg-rcard__btn {
    flex: 1 1 0;
  }
}
</style>
