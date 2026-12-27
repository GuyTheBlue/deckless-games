<script setup lang="ts">
import type { Card, CardMark } from '~/types/game'

// One card in play: the question prompt plus whatever the answer surface is —
// multiple-choice options, or a reveal button for open questions.
const props = defineProps<{
  card: Card
  selected: string | null
}>()

const emit = defineEmits<{
  reveal: []
  answer: [choice: string | null]
}>()

// Trivia mode deals one question per card, so a card's question is its first.
const question = computed(() => props.card.questions[0]?.question)
const isOpen = computed(() => question.value?.type === 'open')
const revealed = computed(() => props.card.questions.some(q => q.revealed))

// The card's verdict, straight off its single question — the same source of
// truth multiple-choice reads from, so an open question can be called CORRECT
// or WRONG and the call is always editable (tapping the other one flips it).
const verdict = computed<CardMark>(() => {
  const state = props.card.questions[0]?.answerState
  if (state === 'correct') return 'correct'
  if (state === 'incorrect') return 'wrong'
  return null
})

function onSelect(option: string) {
  emit('answer', option)
}
</script>

<template>
  <UiPixelPanel v-if="question" as="article" accent="yellow" class="gg-card">
    <GameQuestionPrompt :question="question" />

    <GameAnswerList
      v-if="!isOpen && question.options?.length"
      :options="question.options"
      :answer="question.answer"
      :revealed="revealed"
      :selected="selected"
      @select="onSelect"
    />

    <template v-else>
      <div v-if="!revealed" class="gg-card__reveal">
        <button type="button" class="gg-card__btn font-pixel" @click="emit('reveal')">
          REVEAL ANSWER
        </button>
      </div>

      <div v-else class="gg-card__open-result">
        <p class="gg-card__answer font-pixel">
          A: {{ question.answer }}
        </p>

        <p
          v-if="verdict"
          class="gg-card__verdict font-pixel"
          :class="`gg-card__verdict--${verdict}`"
          data-verdict
        >
          {{ verdict === 'correct' ? 'CORRECT' : 'WRONG' }}
        </p>

        <div class="gg-card__score" role="group" aria-label="Mark the answer">
          <button
            type="button"
            class="gg-card__btn font-pixel"
            :class="{ 'gg-card__btn--on': verdict === 'correct' }"
            :aria-pressed="verdict === 'correct'"
            data-mark="correct"
            @click="emit('answer', question.answer)"
          >
            CORRECT
          </button>
          <button
            type="button"
            class="gg-card__btn gg-card__btn--ghost font-pixel"
            :class="{ 'gg-card__btn--on': verdict === 'wrong' }"
            :aria-pressed="verdict === 'wrong'"
            data-mark="wrong"
            @click="emit('answer', null)"
          >
            WRONG
          </button>
        </div>
      </div>
    </template>
  </UiPixelPanel>
</template>

<style scoped>
.gg-card {
  display: flex;
  flex-direction: column;
  gap: 1.25rem;
  padding: 1.25rem;
  width: 100%;
}

.gg-card__btn {
  font-size: 10px;
  letter-spacing: 0.1em;
  padding: 0.75rem 0.9rem;
  color: var(--color-nes-black);
  background: var(--color-nes-yellow);
  border: 3px solid var(--color-nes-black);
  box-shadow: 4px 4px 0 0 var(--color-nes-cyan);
  cursor: pointer;
}

.gg-card__btn:hover,
.gg-card__btn:focus-visible {
  transform: translate(-2px, -2px);
  box-shadow: 6px 6px 0 0 var(--color-nes-cyan);
  outline: none;
}

.gg-card__btn--ghost {
  background: transparent;
  color: var(--color-nes-white);
  border-color: var(--color-nes-cyan);
  box-shadow: 4px 4px 0 0 rgba(53, 224, 255, 0.25);
}

/* The pressed verdict button: CORRECT lights up yellow, WRONG strikes through. */
.gg-card__btn--on {
  color: var(--color-nes-black);
  background: var(--color-nes-yellow);
  border-color: var(--color-nes-black);
}

.gg-card__btn--ghost.gg-card__btn--on {
  color: var(--color-nes-black);
  background: var(--color-nes-white);
  border-color: var(--color-nes-black);
  text-decoration: line-through;
}

.gg-card__answer {
  font-size: clamp(0.8rem, 3.6vw, 1rem);
  line-height: 1.8;
  color: var(--color-nes-yellow);
}

.gg-card__verdict {
  font-size: 9px;
  letter-spacing: 0.14em;
}

.gg-card__verdict--correct {
  color: var(--color-nes-yellow);
}

.gg-card__verdict--wrong {
  color: var(--color-nes-white);
}

.gg-card__score {
  display: flex;
  flex-wrap: wrap;
  gap: 0.75rem;
  margin-top: 1rem;
}
</style>
