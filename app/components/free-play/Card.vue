<script setup lang="ts">
import type { CardMark } from '~/types/game'
import type { FreePlayCard, FreePlayQuestion } from '~~/layers/trivia/app/utils/free-play'
import { questionEpisodeLabel, questionPackLabel } from '~~/layers/trivia/app/utils/question-tags'
import { answerOptionIndex, answerWithLetter, optionLabel, optionLetter } from '~~/layers/trivia/app/utils/answer-format'

// The single Free Play card in the middle. Unlike One for One, EVERY question
// on the card can be played: the reader walks the card with the question pager
// (or taps a dot) and decides how many to read. Each question carries its own
// verdict — an answered question shows a ✓ (correct) or ✗ (wrong) badge on its
// dot, and the mark always applies to the question in play (tap the active
// mark again to clear it). A dot never changes colour for an answer: it always
// stays the colour assigned to its slot, so the number, the colour and the
// slot title on the card keep matching each other.
const props = defineProps<{
  card: FreePlayCard
  /** Index of the question in play on this card (0-based). */
  questionIndex: number
  /** 0-based position of this card in the deck. */
  cardIndex: number
  /** Cards dealt in the deck. */
  cardsTotal: number
  readerName: string
  answererName: string
  /** Colour per question slot, index 0 = slot 1 (Q1). */
  colours?: string[]
  /** Optional label per question slot, index 0 = slot 1 (Q1); '' = none. */
  titles?: string[]
}>()

const emit = defineEmits<{
  'pick-question': [index: number]
  'prev-question': []
  'next-question': []
  reveal: []
  hide: []
  mark: [mark: CardMark]
}>()

const questions = computed<FreePlayQuestion[]>(() => props.card.questions)
const current = computed<FreePlayQuestion | undefined>(() => questions.value[props.questionIndex])
const question = computed(() => current.value?.question)
const revealed = computed(() => current.value?.revealed ?? false)
const mark = computed<CardMark>(() => {
  const state = current.value?.answerState
  if (state === 'correct') return 'correct'
  if (state === 'incorrect') return 'wrong'
  return null
})
/** The title (label) of the slot the question in play sits in ('' = none). */
const slotTitle = computed(() => (props.titles?.[props.questionIndex] ?? '').trim())
/**
 * "S1 E5 · The One with the Thumb" — the episode coordinates of the question
 * in play, read off its display fields (never off the identification tags).
 * '' when the question carries none, so the line disappears.
 */
const episodeMeta = computed(() => (question.value ? questionEpisodeLabel(question.value) : ''))

/**
 * Which series the question in play belongs to — the pack badge (e.g.
 * "FRIENDS", "THE BIG BANG THEORY"). Matters in mixed decks where the card
 * draws from more than one series; '' when the question carries no pack tag.
 */
const packBadge = computed(() => (question.value ? questionPackLabel(question.value) : ''))

/**
 * Multiple-choice questions carry their four options with them: the card lists
 * them lettered A) B) C) D) and lights the right one once the answer is
 * revealed.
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
const cardColour = computed(() => (
  props.colours?.[props.questionIndex] || question.value?.color || 'var(--color-nes-cyan)'
))
const atFirst = computed(() => props.questionIndex <= 0)
const atLast = computed(() => props.questionIndex >= questions.value.length - 1)

function questionColour(index: number): string {
  return props.colours?.[index] || questions.value[index]?.question.color || 'var(--color-nes-cyan)'
}

/** Answer verdict of one question on the card. */
function answerStateOf(index: number): FreePlayQuestion['answerState'] {
  return questions.value[index]?.answerState ?? 'unanswered'
}

/** The tick / cross badge for an answered question ('' = not answered yet). */
function verdictGlyph(index: number): string {
  const state = answerStateOf(index)
  if (state === 'correct') return '✓'
  if (state === 'incorrect') return '✗'
  return ''
}

/** Only the question in play is highlighted — the verdict never repaints a dot. */
function dotClasses(index: number): Record<string, boolean> {
  return { 'gg-fpcard__q--current': index === props.questionIndex }
}

function dotLabel(index: number): string {
  const state = answerStateOf(index)
  const verdict = state === 'correct' ? ' — correct' : state === 'incorrect' ? ' — wrong' : ''
  return `Question ${index + 1} on this card${verdict}`
}

function toggle(value: Exclude<CardMark, null>) {
  emit('mark', mark.value === value ? null : value)
}
</script>

<template>
  <article v-if="questions.length" class="gg-fpcard" :style="{ '--q-color': cardColour }">
    <UiPixelPanel accent="yellow" class="gg-fpcard__panel">
      <span class="gg-fpcard__stripe" aria-hidden="true" />

      <header class="gg-fpcard__meta">
        <span v-if="packBadge" class="gg-fpcard__pack font-pixel" data-pack-badge>{{ packBadge }}</span>
        <span v-if="question" class="gg-fpcard__badge font-pixel">{{ question.difficulty }}</span>
        <span v-else class="gg-fpcard__badge font-pixel">NO QUESTION</span>
        <span class="gg-fpcard__counter font-pixel" data-question-counter>
          QUESTION {{ questionIndex + 1 }} OF {{ questions.length }} ON THIS CARD
        </span>
        <span class="gg-fpcard__card-tag font-pixel">
          CARD {{ cardIndex + 1 }} OF {{ cardsTotal }}
        </span>
      </header>

      <ul class="gg-fpcard__qs" role="group" aria-label="Questions on this card">
        <li v-for="(entry, qIndex) in questions" :key="entry.question.id">
          <button
            type="button"
            class="gg-fpcard__q font-pixel"
            :class="dotClasses(qIndex)"
            :style="{ '--q-color': questionColour(qIndex) }"
            :aria-label="dotLabel(qIndex)"
            :aria-pressed="qIndex === questionIndex"
            :aria-current="qIndex === questionIndex ? 'true' : undefined"
            :data-answer="answerStateOf(qIndex)"
            @click="emit('pick-question', qIndex)"
          >
            <span class="gg-fpcard__q-num">{{ qIndex + 1 }}</span>
            <span
              v-if="verdictGlyph(qIndex)"
              class="gg-fpcard__q-mark"
              :class="answerStateOf(qIndex) === 'correct' ? 'gg-fpcard__q-mark--correct' : 'gg-fpcard__q-mark--wrong'"
              :data-answer-mark="answerStateOf(qIndex) === 'correct' ? 'correct' : 'wrong'"
              aria-hidden="true"
            >{{ verdictGlyph(qIndex) }}</span>
          </button>
        </li>
      </ul>

      <template v-if="question">
        <p v-if="slotTitle" class="gg-fpcard__qtitle font-pixel" data-slot-title>
          <span class="gg-fpcard__qtitle-chip" aria-hidden="true" />
          <span class="gg-fpcard__qtitle-text">{{ slotTitle }}</span>
        </p>

        <p v-if="episodeMeta" class="gg-fpcard__episode font-pixel" data-episode-meta>
          {{ episodeMeta }}
        </p>

        <p class="gg-fpcard__question">
          {{ question.question }}
        </p>

        <ul v-if="options.length" class="gg-fpcard__options" aria-label="Answer options">
          <li
            v-for="(option, optionIndex) in options"
            :key="option"
            class="gg-fpcard__option font-pixel"
            :class="{ 'gg-fpcard__option--correct': revealed && optionIndex === answerIndex }"
            :data-option-letter="optionLetter(optionIndex)"
          >
            {{ optionLabel(option, optionIndex) }}
          </li>
        </ul>

        <p class="gg-fpcard__turn font-pixel">
          READER: {{ readerName }} · ANSWERING: {{ answererName }}
        </p>

        <div v-if="!revealed" class="gg-fpcard__actions">
          <button
            type="button"
            class="gg-fpcard__btn gg-fpcard__btn--reveal font-pixel"
            @click="emit('reveal')"
          >
            REVEAL ANSWER
          </button>
        </div>

        <div v-else class="gg-fpcard__answer">
          <div class="gg-fpcard__answer-box">
            <p class="gg-fpcard__answer-label font-pixel">
              ANSWER
            </p>
            <p class="gg-fpcard__answer-text font-pixel">
              {{ answerText }}
            </p>
          </div>

          <div class="gg-fpcard__marks" role="group" aria-label="Mark the answer">
            <button
              type="button"
              class="gg-fpcard__btn gg-fpcard__btn--correct font-pixel"
              :class="{ 'gg-fpcard__btn--on': mark === 'correct' }"
              :aria-pressed="mark === 'correct'"
              data-mark="correct"
              @click="toggle('correct')"
            >
              CORRECT
            </button>
            <button
              type="button"
              class="gg-fpcard__btn gg-fpcard__btn--wrong font-pixel"
              :class="{ 'gg-fpcard__btn--on': mark === 'wrong' }"
              :aria-pressed="mark === 'wrong'"
              data-mark="wrong"
              @click="toggle('wrong')"
            >
              WRONG
            </button>
          </div>

          <button type="button" class="gg-fpcard__hide font-pixel" @click="emit('hide')">
            HIDE ANSWER
          </button>
        </div>

        <div class="gg-fpcard__pager">
          <button
            type="button"
            class="gg-fpcard__step font-pixel"
            :disabled="atFirst"
            aria-label="Previous question"
            @click="emit('prev-question')"
          >
            &lt; PREV Q
          </button>
          <span class="gg-fpcard__pager-count font-pixel">
            Q{{ questionIndex + 1 }} / {{ questions.length }}
          </span>
          <button
            type="button"
            class="gg-fpcard__step gg-fpcard__step--next font-pixel"
            :disabled="atLast"
            aria-label="Next question"
            @click="emit('next-question')"
          >
            NEXT Q &gt;
          </button>
        </div>
      </template>

      <p v-else class="gg-fpcard__empty font-pixel">
        THIS CARD IS EMPTY.
      </p>
    </UiPixelPanel>
  </article>
</template>

<style scoped>
.gg-fpcard {
  width: 100%;
}

.gg-fpcard__panel {
  position: relative;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  gap: 1rem;
  padding: 1.5rem 1.1rem 1.25rem;
  min-height: 20rem;
}

.gg-fpcard__stripe {
  position: absolute;
  inset: 0 0 auto 0;
  height: 10px;
  background: var(--q-color);
}

.gg-fpcard__meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
  margin-top: 0.35rem;
}

.gg-fpcard__badge {
  font-size: 8px;
  letter-spacing: 0.1em;
  text-transform: uppercase;
  padding: 0.3rem 0.45rem;
  color: var(--color-nes-black);
  background: var(--color-nes-cyan);
}

/* Pack badge — which series the question belongs to (e.g. FRIENDS, BBT). */
.gg-fpcard__pack {
  font-size: 8px;
  letter-spacing: 0.1em;
  text-transform: uppercase;
  padding: 0.3rem 0.5rem;
  color: var(--color-nes-black);
  background: var(--color-nes-white);
  border-radius: 999px;
}

.gg-fpcard__counter {
  font-size: 8px;
  letter-spacing: 0.08em;
  color: var(--color-nes-cyan);
}

.gg-fpcard__card-tag {
  flex-basis: 100%;
  font-size: 8px;
  letter-spacing: 0.14em;
  color: var(--color-nes-yellow);
}

.gg-fpcard__qs {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

/* One colour-coded dot per question on the card; the number labels it. The
   dot ALWAYS keeps its slot colour — only the question in play is filled, and
   the answer verdict is the ✓ / ✗ badge, never a colour change. */
.gg-fpcard__q {
  position: relative;
  min-width: 42px;
  min-height: 42px;
  font-size: 9px;
  color: var(--color-nes-white);
  background: var(--color-nes-black);
  border: 3px solid var(--q-color);
  cursor: pointer;
}

.gg-fpcard__q:hover,
.gg-fpcard__q:focus-visible {
  outline: 2px solid var(--color-nes-white);
  outline-offset: 1px;
}

.gg-fpcard__q--current {
  color: var(--color-nes-black);
  background: var(--q-color);
  border-color: var(--color-nes-white);
}

/* ✓ (correct) / ✗ (wrong) badge pinned to the dot's corner. */
.gg-fpcard__q-mark {
  position: absolute;
  top: -8px;
  right: -8px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 20px;
  min-height: 20px;
  font-family: system-ui, sans-serif;
  font-size: 13px;
  line-height: 1;
  background: var(--color-nes-black);
  border: 2px solid currentColor;
  pointer-events: none;
}

.gg-fpcard__q-mark--correct {
  color: var(--color-nes-yellow);
}

.gg-fpcard__q-mark--wrong {
  color: var(--color-nes-white);
}

.gg-fpcard__question {
  font-size: clamp(0.95rem, 5vw, 1.55rem);
  line-height: 1.75;
  color: var(--color-nes-white);
  text-shadow: 2px 2px 0 var(--color-nes-black);
}

/* Multiple-choice options, lettered A) B) C) D). The right one lights up once
   the answer is revealed. */
.gg-fpcard__options {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.gg-fpcard__option {
  font-size: clamp(0.65rem, 3vw, 0.8rem);
  line-height: 1.6;
  padding: 0.6rem 0.75rem;
  color: var(--color-nes-white);
  background: color-mix(in srgb, var(--color-nes-blue) 70%, var(--color-nes-black));
  border: 3px solid var(--color-nes-cyan);
}

.gg-fpcard__option--correct {
  color: var(--color-nes-black);
  background: var(--color-nes-yellow);
  border-color: var(--color-nes-yellow);
}

/* The slot's own title (e.g. "Season 1") — read off the settings and shown on
   the card in play, above the question, in the slot's colour. */
.gg-fpcard__qtitle {
  display: flex;
  align-items: center;
  gap: 0.55rem;
  font-size: clamp(0.7rem, 3.2vw, 0.95rem);
  line-height: 1.4;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  color: var(--color-nes-yellow);
}

.gg-fpcard__qtitle-chip {
  flex: none;
  width: 12px;
  height: 12px;
  background: var(--q-color);
  border: 2px solid var(--color-nes-white);
}

.gg-fpcard__qtitle-text {
  min-width: 0;
  overflow-wrap: anywhere;
}

/* Episode coordinates of the question in play (S1 E5 · The One with the ...). */
.gg-fpcard__episode {
  font-size: 8px;
  line-height: 1.6;
  letter-spacing: 0.1em;
  color: color-mix(in srgb, var(--color-nes-cyan) 80%, var(--color-nes-white));
}

.gg-fpcard__empty {
  font-size: 8px;
  line-height: 1.8;
  letter-spacing: 0.1em;
  color: var(--color-nes-cyan);
}

.gg-fpcard__turn {
  font-size: 8px;
  line-height: 1.7;
  letter-spacing: 0.08em;
  color: var(--color-nes-cyan);
}

.gg-fpcard__actions,
.gg-fpcard__answer {
  display: flex;
  flex-direction: column;
  gap: 0.85rem;
  margin-top: auto;
}

.gg-fpcard__answer-box {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  padding: 0.9rem 0.85rem;
  background: color-mix(in srgb, var(--color-nes-yellow) 12%, var(--color-nes-black));
  border: 3px solid var(--color-nes-yellow);
}

.gg-fpcard__answer-label {
  font-size: 8px;
  letter-spacing: 0.12em;
  color: var(--color-nes-yellow);
}

.gg-fpcard__answer-text {
  font-size: clamp(0.85rem, 4.2vw, 1.15rem);
  line-height: 1.7;
  color: var(--color-nes-white);
}

.gg-fpcard__marks {
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
}

.gg-fpcard__btn {
  width: 100%;
  min-height: 56px;
  font-size: 11px;
  letter-spacing: 0.1em;
  padding: 0.9rem 0.75rem;
  border: 3px solid var(--color-nes-black);
  cursor: pointer;
}

.gg-fpcard__btn:hover,
.gg-fpcard__btn:focus-visible {
  transform: translate(-2px, -2px);
  outline: none;
}

.gg-fpcard__btn--reveal {
  color: var(--color-nes-black);
  background: var(--color-nes-yellow);
  box-shadow: 4px 4px 0 0 var(--color-nes-cyan);
}

.gg-fpcard__btn--correct {
  color: var(--color-nes-yellow);
  background: transparent;
  border-color: var(--color-nes-yellow);
  box-shadow: 4px 4px 0 0 color-mix(in srgb, var(--color-nes-yellow) 30%, transparent);
}

.gg-fpcard__btn--wrong {
  color: var(--color-nes-white);
  background: transparent;
  border-color: var(--color-nes-white);
  box-shadow: 4px 4px 0 0 color-mix(in srgb, var(--color-nes-white) 25%, transparent);
}

.gg-fpcard__btn--correct.gg-fpcard__btn--on {
  color: var(--color-nes-black);
  background: var(--color-nes-yellow);
}

.gg-fpcard__btn--wrong.gg-fpcard__btn--on {
  color: var(--color-nes-black);
  background: var(--color-nes-white);
}

.gg-fpcard__hide {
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

.gg-fpcard__hide:hover,
.gg-fpcard__hide:focus-visible {
  color: var(--color-nes-cyan);
  outline: none;
}

/* Question pager — the reader decides how many questions to read off the card. */
.gg-fpcard__pager {
  display: grid;
  grid-template-columns: 1fr auto 1fr;
  align-items: center;
  gap: 0.5rem;
  padding-top: 0.75rem;
  border-top: 3px solid color-mix(in srgb, var(--color-nes-cyan) 30%, transparent);
}

.gg-fpcard__step {
  min-height: 44px;
  font-size: 8px;
  letter-spacing: 0.08em;
  padding: 0.5rem 0.4rem;
  color: var(--color-nes-white);
  background: transparent;
  border: 3px solid var(--color-nes-cyan);
  cursor: pointer;
}

.gg-fpcard__step--next {
  border-color: var(--color-nes-yellow);
  color: var(--color-nes-yellow);
}

.gg-fpcard__step:disabled {
  opacity: 0.35;
  cursor: default;
}

.gg-fpcard__step:focus-visible {
  outline: 2px solid var(--color-nes-white);
  outline-offset: 2px;
}

.gg-fpcard__pager-count {
  font-size: 8px;
  letter-spacing: 0.08em;
  color: var(--color-nes-white);
}

@media (min-width: 768px) {
  .gg-fpcard__panel {
    padding: 2rem 1.75rem 1.5rem;
    gap: 1.25rem;
    min-height: 22rem;
  }

  .gg-fpcard__marks {
    flex-direction: row;
  }

  .gg-fpcard__marks .gg-fpcard__btn {
    flex: 1 1 0;
  }
}
</style>
