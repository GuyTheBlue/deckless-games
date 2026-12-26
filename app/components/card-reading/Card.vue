<script setup lang="ts">
import type { Card, CardMark, CardQuestion } from '~/types/game'

// One card in play — one card = one turn, and a card holds X questions. The
// reader reads the current question aloud, reveals the answer, marks it
// CORRECT or WRONG, then steps through the rest of the card. Marks are always
// editable — tapping the active mark clears it.
const props = defineProps<{
  card: Card
  /** 0-based position of this card (= turn) in the deck. */
  index: number
  /** Cards dealt — the same number as turns. */
  total: number
  /** 0-based position of the question in play inside the card. */
  questionIndex: number
  /** Verdict for the question in play. */
  mark: CardMark
  readerName: string
  /** Who is answering (null in solo mode — the reader is also the answerer). */
  answererName: string | null
}>()

const emit = defineEmits<{
  reveal: []
  hide: []
  mark: [mark: CardMark]
  question: [index: number]
}>()

const questions = computed(() => props.card.questions)
const current = computed<CardQuestion | undefined>(() => questions.value[props.questionIndex])
const question = computed(() => current.value?.question)
const revealed = computed(() => current.value?.revealed ?? false)

function toggle(value: Exclude<CardMark, null>) {
  emit('mark', props.mark === value ? null : value)
}

function questionStateClass(entry: CardQuestion, index: number): Record<string, boolean> {
  return {
    'gg-rcard__q--current': index === props.questionIndex,
    'gg-rcard__q--correct': entry.answerState === 'correct',
    'gg-rcard__q--wrong': entry.answerState === 'incorrect'
  }
}
</script>

<template>
  <article v-if="question" class="gg-rcard" :style="{ '--q-color': question.color || 'var(--color-nes-cyan)' }">
    <UiPixelPanel accent="yellow" class="gg-rcard__panel">
      <span class="gg-rcard__stripe" aria-hidden="true" />

      <header class="gg-rcard__meta">
        <span class="gg-rcard__badge font-pixel">{{ question.difficulty }}</span>
        <span class="gg-rcard__dot" aria-hidden="true" />
        <span class="gg-rcard__counter font-pixel">Q{{ questionIndex + 1 }} / {{ questions.length }}</span>
        <span class="gg-rcard__turn-tag font-pixel">TURN {{ index + 1 }} / {{ total }}</span>
      </header>

      <ul class="gg-rcard__qs" role="group" aria-label="Questions on this card">
        <li v-for="(entry, qIndex) in questions" :key="entry.question.id">
          <button
            type="button"
            class="gg-rcard__q font-pixel"
            :class="questionStateClass(entry, qIndex)"
            :aria-label="`Question ${qIndex + 1} on this card`"
            :aria-current="qIndex === questionIndex ? 'true' : undefined"
            @click="emit('question', qIndex)"
          >
            {{ qIndex + 1 }}
          </button>
        </li>
      </ul>

      <p class="gg-rcard__question">
        {{ question.question }}
      </p>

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
            {{ question.answer }}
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

.gg-rcard__dot {
  width: 14px;
  height: 14px;
  border: 2px solid var(--color-nes-black);
  background: var(--q-color);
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
  gap: 0.4rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.gg-rcard__q {
  min-width: 36px;
  min-height: 36px;
  font-size: 8px;
  color: var(--color-nes-white);
  background: var(--color-nes-black);
  border: 2px solid var(--color-nes-cyan);
  cursor: pointer;
}

.gg-rcard__q--current {
  color: var(--color-nes-black);
  background: var(--color-nes-white);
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
}

.gg-rcard__question {
  font-size: clamp(0.95rem, 5vw, 1.55rem);
  line-height: 1.75;
  color: var(--color-nes-white);
  text-shadow: 2px 2px 0 var(--color-nes-black);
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
