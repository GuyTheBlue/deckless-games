<script setup lang="ts">
import { optionLabel, optionLetter } from '~~/layers/trivia/app/utils/answer-format'

// Answer options, lettered A) B) C) D) in option order. Once the card is
// revealed the correct option lights up and a wrong pick greys out; the parent
// owns the scoring.
const props = defineProps<{
  options: string[]
  answer: string
  revealed: boolean
  selected: string | null
}>()

const emit = defineEmits<{
  select: [option: string]
}>()

function stateOf(option: string): 'correct' | 'wrong' | 'picked' | 'idle' {
  if (!props.revealed) return props.selected === option ? 'picked' : 'idle'
  if (option === props.answer) return 'correct'
  if (option === props.selected) return 'wrong'
  return 'idle'
}
</script>

<template>
  <ul class="gg-answers">
    <li v-for="(option, index) in options" :key="option">
      <button
        type="button"
        class="gg-answers__btn font-pixel"
        :class="`gg-answers__btn--${stateOf(option)}`"
        :data-option-letter="optionLetter(index)"
        :disabled="revealed"
        @click="emit('select', option)"
      >
        {{ optionLabel(option, index) }}
      </button>
    </li>
  </ul>
</template>

<style scoped>
.gg-answers {
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.gg-answers__btn {
  width: 100%;
  text-align: left;
  font-size: clamp(0.65rem, 3vw, 0.8rem);
  line-height: 1.6;
  padding: 0.85rem 0.9rem;
  color: var(--color-nes-white);
  background: color-mix(in srgb, var(--color-nes-blue) 70%, var(--color-nes-black));
  border: 3px solid var(--color-nes-cyan);
  cursor: pointer;
}

.gg-answers__btn:hover:not(:disabled),
.gg-answers__btn:focus-visible {
  background: var(--color-nes-cyan);
  color: var(--color-nes-black);
  outline: none;
}

.gg-answers__btn:disabled {
  cursor: default;
}

.gg-answers__btn--correct {
  background: var(--color-nes-yellow);
  border-color: var(--color-nes-yellow);
  color: var(--color-nes-black);
}

.gg-answers__btn--wrong {
  border-color: var(--color-nes-white);
  color: var(--color-nes-white);
  opacity: 0.55;
  text-decoration: line-through;
}
</style>
