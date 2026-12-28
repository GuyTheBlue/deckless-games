<script setup lang="ts">
import type { Question } from '~/types/game'
import { questionEpisodeLabel } from '~~/layers/trivia/app/utils/question-tags'

// The question side of a card: difficulty chip, theme colour strip, the prompt.
const props = defineProps<{
  question: Question
}>()

/** "S1 E5 · The One with the Thumb" from the display fields ('' = none). */
const episodeMeta = computed(() => questionEpisodeLabel(props.question))
</script>

<template>
  <div class="gg-prompt">
    <div class="gg-prompt__meta">
      <span class="gg-prompt__chip font-pixel">{{ question.difficulty }}</span>
      <span class="gg-prompt__chip gg-prompt__chip--type font-pixel">{{ question.type }}</span>
      <span class="gg-prompt__swatch" :style="{ background: question.color }" aria-hidden="true" />
    </div>

    <p v-if="episodeMeta" class="gg-prompt__episode font-pixel" data-episode-meta>
      {{ episodeMeta }}
    </p>

    <p class="gg-prompt__text">
      {{ question.question }}
    </p>
  </div>
</template>

<style scoped>
.gg-prompt {
  display: flex;
  flex-direction: column;
  gap: 0.9rem;
}

.gg-prompt__meta {
  display: flex;
  align-items: center;
  gap: 0.5rem;
}

.gg-prompt__chip {
  font-size: 8px;
  letter-spacing: 0.1em;
  text-transform: uppercase;
  padding: 0.3rem 0.45rem;
  color: var(--color-nes-black);
  background: var(--color-nes-cyan);
}

.gg-prompt__chip--type {
  background: var(--color-nes-white);
}

/* Episode coordinates from the display fields (S1 E5 · The One with the ...). */
.gg-prompt__episode {
  font-size: 8px;
  line-height: 1.6;
  letter-spacing: 0.1em;
  color: color-mix(in srgb, var(--color-nes-cyan) 80%, var(--color-nes-white));
}

.gg-prompt__swatch {
  width: 12px;
  height: 12px;
  margin-left: auto;
  border: 2px solid var(--color-nes-black);
}

.gg-prompt__text {
  font-size: clamp(0.75rem, 3.6vw, 1rem);
  line-height: 1.9;
  color: var(--color-nes-white);
}
</style>
