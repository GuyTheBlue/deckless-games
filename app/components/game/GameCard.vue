<script setup lang="ts">
import type { Card } from '~/types/game'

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

const isOpen = computed(() => props.card.question.type === 'open')
const revealed = computed(() => props.card.revealed)

function onSelect(option: string) {
  emit('answer', option)
}
</script>

<template>
  <UiPixelPanel as="article" accent="yellow" class="gg-card">
    <GameQuestionPrompt :question="card.question" />

    <GameAnswerList
      v-if="!isOpen && card.question.options?.length"
      :options="card.question.options"
      :answer="card.question.answer"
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
          A: {{ card.question.answer }}
        </p>
        <div class="gg-card__score">
          <button type="button" class="gg-card__btn font-pixel" @click="emit('answer', card.question.answer)">
            I GOT IT
          </button>
          <button type="button" class="gg-card__btn gg-card__btn--ghost font-pixel" @click="emit('answer', null)">
            NOPE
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

.gg-card__answer {
  font-size: clamp(0.8rem, 3.6vw, 1rem);
  line-height: 1.8;
  color: var(--color-nes-yellow);
}

.gg-card__score {
  display: flex;
  flex-wrap: wrap;
  gap: 0.75rem;
  margin-top: 1rem;
}
</style>
