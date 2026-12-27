<script setup lang="ts">
// Running scoreboard: deck totals plus a correct/wrong line per player.
import type { PlayerTally } from '~~/layers/trivia/app/utils/card-reading'

defineProps<{
  summary: { total: number, correct: number, wrong: number, unanswered: number }
  tallies: PlayerTally[]
  /** Player id currently reading — gets a READER tag. */
  readerId?: string | null
  /** Bigger board: larger values and player lines (the play page's main score display). */
  large?: boolean
}>()
</script>

<template>
  <UiPixelPanel as="section" accent="cyan" class="gg-board" :class="{ 'gg-board--large': large }">
    <h2 class="gg-board__heading font-pixel">
      SCOREBOARD
    </h2>

    <div class="gg-board__totals">
      <div class="gg-board__total">
        <span class="gg-board__label font-pixel">CORRECT</span>
        <span class="gg-board__value gg-board__value--good font-pixel">{{ summary.correct }}</span>
      </div>
      <div class="gg-board__total">
        <span class="gg-board__label font-pixel">WRONG</span>
        <span class="gg-board__value gg-board__value--bad font-pixel">{{ summary.wrong }}</span>
      </div>
      <div class="gg-board__total">
        <span class="gg-board__label font-pixel">LEFT</span>
        <span class="gg-board__value font-pixel">{{ summary.unanswered }}</span>
      </div>
    </div>

    <ul v-if="tallies.length" class="gg-board__players">
      <li v-for="tally in tallies" :key="tally.playerId" class="gg-board__player">
        <span class="gg-board__name font-pixel">
          {{ tally.name }}
          <span v-if="readerId === tally.playerId" class="gg-board__tag font-pixel">READER</span>
        </span>
        <span class="gg-board__player-score font-pixel">
          <span class="gg-board__value--good">{{ tally.correct }}</span>
          <span class="gg-board__sep">/</span>
          <span class="gg-board__value--bad">{{ tally.wrong }}</span>
        </span>
      </li>
    </ul>

    <p class="gg-board__legend font-pixel">
      CORRECT / WRONG PER PLAYER
    </p>
  </UiPixelPanel>
</template>

<style scoped>
.gg-board {
  display: flex;
  flex-direction: column;
  gap: 0.9rem;
  padding: 1.1rem 0.9rem;
}

.gg-board__heading {
  font-size: 8px;
  letter-spacing: 0.14em;
  color: var(--color-nes-cyan);
}

.gg-board__totals {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0.4rem;
}

.gg-board__total {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  text-align: center;
}

.gg-board__label {
  font-size: 7px;
  letter-spacing: 0.1em;
  color: color-mix(in srgb, var(--color-nes-white) 70%, transparent);
}

.gg-board__value {
  font-size: 1.05rem;
  color: var(--color-nes-white);
}

.gg-board__value--good {
  color: var(--color-nes-yellow);
}

.gg-board__value--bad {
  color: var(--color-nes-white);
}

.gg-board__players {
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
  margin: 0;
  padding: 0.75rem 0 0;
  list-style: none;
  border-top: 3px solid color-mix(in srgb, var(--color-nes-cyan) 35%, transparent);
}

.gg-board__player {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
}

.gg-board__name {
  font-size: 9px;
  color: var(--color-nes-white);
  overflow-wrap: anywhere;
}

.gg-board__tag {
  margin-left: 0.35rem;
  font-size: 7px;
  padding: 0.15rem 0.3rem;
  color: var(--color-nes-black);
  background: var(--color-nes-cyan);
}

.gg-board__player-score {
  display: inline-flex;
  gap: 0.3rem;
  font-size: 9px;
  white-space: nowrap;
}

.gg-board__sep {
  color: color-mix(in srgb, var(--color-nes-white) 50%, transparent);
}

.gg-board__legend {
  font-size: 7px;
  letter-spacing: 0.1em;
  color: color-mix(in srgb, var(--color-nes-white) 55%, transparent);
}

/* Bigger scoring board — the play page's main score display. */
.gg-board--large {
  gap: 1.1rem;
  padding: 1.4rem 1.1rem;
}

.gg-board--large .gg-board__heading {
  font-size: 10px;
}

.gg-board--large .gg-board__label {
  font-size: 8px;
}

.gg-board--large .gg-board__value {
  font-size: 1.6rem;
}

.gg-board--large .gg-board__player {
  padding: 0.35rem 0;
}

.gg-board--large .gg-board__name,
.gg-board--large .gg-board__player-score {
  font-size: 11px;
}

.gg-board--large .gg-board__tag {
  font-size: 7px;
  padding: 0.2rem 0.35rem;
}
</style>
