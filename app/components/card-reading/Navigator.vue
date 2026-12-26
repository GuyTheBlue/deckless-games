<script setup lang="ts">
import type { Card, CardMark } from '~/types/game'

// Free navigation: prev/next, a "question N of M" counter and a jump grid
// where every question is one tap away. Each jump button carries the
// question's colour marker and its verdict, so the whole deck is scannable.
const props = defineProps<{
  cards: Card[]
  marks: CardMark[]
  currentIndex: number
  /** Questions per round — used to split the jump grid into rounds. */
  questionsPerCard: number
  rounds: number
}>()

const emit = defineEmits<{
  go: [index: number]
  prev: []
  next: []
}>()

interface JumpGroup {
  round: number
  start: number
  cards: Card[]
}

const groups = computed<JumpGroup[]>(() => {
  const out: JumpGroup[] = []
  const size = Math.max(1, props.questionsPerCard)
  for (let start = 0; start < props.cards.length; start += size) {
    out.push({ round: out.length + 1, start, cards: props.cards.slice(start, start + size) })
  }
  return out
})

const total = computed(() => props.cards.length)
const atStart = computed(() => props.currentIndex <= 0)
const atEnd = computed(() => props.currentIndex >= total.value - 1)

function markAt(index: number): CardMark {
  return props.marks[index] ?? null
}

function dotClasses(index: number): Record<string, boolean> {
  const mark = markAt(index)
  return {
    'gg-qnav__dot-button--current': index === props.currentIndex,
    'gg-qnav__dot-button--correct': mark === 'correct',
    'gg-qnav__dot-button--wrong': mark === 'wrong'
  }
}

function labelFor(index: number): string {
  const mark = markAt(index)
  const verdict = mark === 'correct' ? ' (correct)' : mark === 'wrong' ? ' (wrong)' : ''
  return `Go to question ${index + 1}${verdict}`
}
</script>

<template>
  <nav class="gg-qnav" aria-label="Question navigation">
    <div class="gg-qnav__controls">
      <button
        type="button"
        class="gg-qnav__step font-pixel"
        :disabled="atStart"
        aria-label="Previous question"
        @click="emit('prev')"
      >
        &lt; PREV
      </button>

      <p class="gg-qnav__counter font-pixel" aria-live="polite">
        QUESTION {{ currentIndex + 1 }} OF {{ total }}
      </p>

      <button
        type="button"
        class="gg-qnav__step font-pixel"
        :disabled="atEnd"
        aria-label="Next question"
        @click="emit('next')"
      >
        NEXT &gt;
      </button>
    </div>

    <div class="gg-qnav__jump">
      <div v-for="group in groups" :key="group.round" class="gg-qnav__group">
        <span v-if="rounds > 1" class="gg-qnav__round font-pixel">ROUND {{ group.round }}</span>
        <ul class="gg-qnav__grid">
          <li v-for="(card, offset) in group.cards" :key="card.id">
            <button
              type="button"
              class="gg-qnav__dot-button font-pixel"
              :class="dotClasses(group.start + offset)"
              :style="{ '--q-color': card.question.color || 'var(--color-nes-cyan)' }"
              :aria-label="labelFor(group.start + offset)"
              :aria-current="group.start + offset === currentIndex ? 'true' : undefined"
              @click="emit('go', group.start + offset)"
            >
              {{ group.start + offset + 1 }}
            </button>
          </li>
        </ul>
      </div>
    </div>
  </nav>
</template>

<style scoped>
.gg-qnav {
  display: flex;
  flex-direction: column;
  gap: 0.9rem;
  width: 100%;
}

.gg-qnav__controls {
  display: grid;
  grid-template-columns: 1fr auto 1fr;
  align-items: center;
  gap: 0.5rem;
}

.gg-qnav__step {
  min-height: 48px;
  font-size: 9px;
  letter-spacing: 0.08em;
  padding: 0.6rem 0.5rem;
  color: var(--color-nes-black);
  background: var(--color-nes-cyan);
  border: 3px solid var(--color-nes-black);
  cursor: pointer;
}

.gg-qnav__step:last-child {
  background: var(--color-nes-yellow);
  box-shadow: 4px 4px 0 0 var(--color-nes-cyan);
}

.gg-qnav__step:disabled {
  opacity: 0.35;
  box-shadow: none;
  cursor: default;
}

.gg-qnav__step:focus-visible {
  outline: 2px solid var(--color-nes-white);
  outline-offset: 2px;
}

.gg-qnav__counter {
  font-size: 8px;
  letter-spacing: 0.08em;
  text-align: center;
  color: var(--color-nes-white);
}

.gg-qnav__jump {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}

.gg-qnav__group {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
}

.gg-qnav__round {
  font-size: 7px;
  letter-spacing: 0.12em;
  color: var(--color-nes-yellow);
}

.gg-qnav__grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(42px, 1fr));
  gap: 0.45rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.gg-qnav__dot-button {
  width: 100%;
  min-height: 44px;
  font-size: 10px;
  color: var(--color-nes-white);
  background: var(--color-nes-black);
  border: 3px solid var(--q-color);
  cursor: pointer;
}

.gg-qnav__dot-button:hover,
.gg-qnav__dot-button:focus-visible {
  outline: 2px solid var(--color-nes-cyan);
  outline-offset: 1px;
}

.gg-qnav__dot-button--current {
  color: var(--color-nes-black);
  background: var(--color-nes-white);
  border-color: var(--color-nes-white);
}

.gg-qnav__dot-button--correct {
  color: var(--color-nes-black);
  background: var(--color-nes-yellow);
  border-color: var(--color-nes-yellow);
}

.gg-qnav__dot-button--wrong {
  text-decoration: line-through;
  opacity: 0.6;
  border-style: dashed;
}
</style>