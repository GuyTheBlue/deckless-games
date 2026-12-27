<script setup lang="ts">
import type { Card, CardMark } from '~/types/game'
import { markOfCard, pickedQuestionOf } from '~~/layers/trivia/app/utils/card-reading'

// Free navigation across turns: prev/next, a "turn N of M" counter and a jump
// grid where every card is one tap away. One card = one turn, so the grid has
// one button per turn; each carries the card's colour and the verdict of the
// ONE question picked off it.
const props = defineProps<{
  cards: Card[]
  /** Index of the card (= turn) in play. */
  currentIndex: number
  /** Colour per question slot, index 0 = slot 1 (Q1). */
  colours?: string[]
  /**
   * Compact mode: no jump grid — just prev/next and the card count ("CARD 2
   * OF 6" + "6 CARDS IN THE DECK"). The play page uses it so the deck is not
   * spread out across the table.
   */
  compact?: boolean
}>()

const emit = defineEmits<{
  go: [index: number]
  prev: []
  next: []
}>()

const total = computed(() => props.cards.length)
const atStart = computed(() => props.currentIndex <= 0)
const atEnd = computed(() => props.currentIndex >= total.value - 1)

/** A turn/card reads as correct/wrong once its picked question is marked. */
function turnMark(index: number): CardMark {
  return markOfCard(props.cards[index])
}

function buttonClasses(index: number): Record<string, boolean> {
  const mark = turnMark(index)
  return {
    'gg-qnav__dot-button--current': index === props.currentIndex,
    'gg-qnav__dot-button--correct': mark === 'correct',
    'gg-qnav__dot-button--wrong': mark === 'wrong'
  }
}

function colorAt(index: number): string {
  const card = props.cards[index]
  if (!card) return 'var(--color-nes-cyan)'
  // Slot colour of the question picked off the card (slot 1 = red = Q1), else
  // the question's own colour, else the theme default.
  const slot = card.pickedQuestionIndex
  const slotColour = slot === null ? undefined : props.colours?.[slot]
  return slotColour || pickedQuestionOf(card)?.question.color || card.questions[0]?.question.color || 'var(--color-nes-cyan)'
}

function labelFor(index: number): string {
  const mark = turnMark(index)
  const verdict = mark === 'correct' ? ' (correct)' : mark === 'wrong' ? ' (wrong)' : ''
  return `Go to turn ${index + 1}${verdict}`
}
</script>

<template>
  <nav class="gg-qnav" :class="{ 'gg-qnav--compact': compact }" aria-label="Turn navigation">
    <div class="gg-qnav__controls">
      <button
        type="button"
        class="gg-qnav__step font-pixel"
        :disabled="atStart"
        aria-label="Previous turn"
        @click="emit('prev')"
      >
        &lt; PREV
      </button>

      <p class="gg-qnav__counter font-pixel" aria-live="polite">
        <template v-if="compact">CARD {{ currentIndex + 1 }} OF {{ total }}</template>
        <template v-else>TURN {{ currentIndex + 1 }} OF {{ total }}</template>
      </p>

      <button
        type="button"
        class="gg-qnav__step font-pixel"
        :disabled="atEnd"
        aria-label="Next turn"
        @click="emit('next')"
      >
        NEXT &gt;
      </button>
    </div>

    <p v-if="compact" class="gg-qnav__count font-pixel" data-card-count>
      {{ total }} CARD{{ total === 1 ? '' : 'S' }} IN THE DECK
    </p>

    <div v-else class="gg-qnav__jump">
      <ul class="gg-qnav__grid">
        <li v-for="(card, index) in cards" :key="card.id">
          <button
            type="button"
            class="gg-qnav__dot-button font-pixel"
            :class="buttonClasses(index)"
            :style="{ '--q-color': colorAt(index) }"
            :aria-label="labelFor(index)"
            :aria-current="index === currentIndex ? 'true' : undefined"
            @click="emit('go', index)"
          >
            {{ index + 1 }}
          </button>
        </li>
      </ul>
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

/* Compact mode — the deck count sits under the prev/next controls instead of
   a grid of every card spread across the table. */
.gg-qnav__count {
  font-size: 8px;
  letter-spacing: 0.1em;
  text-align: center;
  color: var(--color-nes-cyan);
}

.gg-qnav__jump {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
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
