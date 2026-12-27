<script setup lang="ts">
import type { FreePlayPlayerStats, FreePlaySummary } from '~~/layers/trivia/app/utils/free-play'

// Free Play scoreboard: the deck totals plus one line per player with
// CORRECT / WRONG / TOTAL (total = the questions put to that player). Used
// during play and again on the end-of-deck stats summary.
withDefaults(defineProps<{
  stats: FreePlayPlayerStats[]
  summary: FreePlaySummary
  /** Player id reading right now — gets a READING tag. */
  readerId?: string | null
  /** Player id answering right now — gets an ANSWERING tag. */
  answererId?: string | null
  heading?: string
}>(), {
  readerId: null,
  answererId: null,
  heading: 'SCOREBOARD'
})
</script>

<template>
  <UiPixelPanel as="section" accent="cyan" class="gg-fpstats" :class="{ 'gg-fpstats--large': true }">
    <h2 class="gg-fpstats__heading font-pixel">
      {{ heading }}
    </h2>

    <div class="gg-fpstats__totals">
      <div class="gg-fpstats__total">
        <span class="gg-fpstats__label font-pixel">CORRECT</span>
        <span class="gg-fpstats__value gg-fpstats__value--good font-pixel" data-total-correct>{{ summary.correct }}</span>
      </div>
      <div class="gg-fpstats__total">
        <span class="gg-fpstats__label font-pixel">WRONG</span>
        <span class="gg-fpstats__value font-pixel" data-total-wrong>{{ summary.wrong }}</span>
      </div>
      <div class="gg-fpstats__total">
        <span class="gg-fpstats__label font-pixel">UNANSWERED</span>
        <span class="gg-fpstats__value font-pixel" data-total-unanswered>{{ summary.unanswered }}</span>
      </div>
    </div>

    <ul v-if="stats.length" class="gg-fpstats__players">
      <li
        v-for="stat in stats"
        :key="stat.playerId"
        class="gg-fpstats__player"
        :style="{ '--player-colour': stat.colour }"
        :data-stat-player="stat.playerId"
      >
        <span class="gg-fpstats__name font-pixel">
          <span class="gg-fpstats__dot" aria-hidden="true" />
          {{ stat.name }}
          <span v-if="readerId === stat.playerId" class="gg-fpstats__tag gg-fpstats__tag--reader font-pixel">READING</span>
          <span v-if="answererId === stat.playerId" class="gg-fpstats__tag gg-fpstats__tag--answering font-pixel">ANSWERING</span>
        </span>
        <span class="gg-fpstats__score font-pixel">
          <span class="gg-fpstats__cell">
            <span class="gg-fpstats__cell-label">✓</span>
            <span class="gg-fpstats__value--good" data-stat-correct>{{ stat.correct }}</span>
          </span>
          <span class="gg-fpstats__cell">
            <span class="gg-fpstats__cell-label">✗</span>
            <span data-stat-wrong>{{ stat.wrong }}</span>
          </span>
          <span class="gg-fpstats__cell">
            <span class="gg-fpstats__cell-label">Σ</span>
            <span data-stat-total>{{ stat.total }}</span>
          </span>
        </span>
      </li>
    </ul>

    <p class="gg-fpstats__legend font-pixel">
      CORRECT / WRONG / TOTAL PER PLAYER
    </p>
  </UiPixelPanel>
</template>

<style scoped>
.gg-fpstats {
  display: flex;
  flex-direction: column;
  gap: 0.9rem;
  padding: 1.2rem 1rem;
}

.gg-fpstats__heading {
  font-size: 10px;
  letter-spacing: 0.14em;
  color: var(--color-nes-cyan);
}

.gg-fpstats__totals {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0.4rem;
}

.gg-fpstats__total {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  text-align: center;
}

.gg-fpstats__label {
  font-size: 7px;
  letter-spacing: 0.1em;
  color: color-mix(in srgb, var(--color-nes-white) 70%, transparent);
}

.gg-fpstats__value {
  font-size: 1.4rem;
  color: var(--color-nes-white);
}

.gg-fpstats__value--good {
  color: var(--color-nes-yellow);
}

.gg-fpstats__players {
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
  margin: 0;
  padding: 0.9rem 0 0;
  list-style: none;
  border-top: 3px solid color-mix(in srgb, var(--color-nes-cyan) 35%, transparent);
}

.gg-fpstats__player {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
}

.gg-fpstats__name {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  font-size: 10px;
  color: var(--color-nes-white);
  overflow-wrap: anywhere;
}

.gg-fpstats__dot {
  flex: 0 0 auto;
  width: 12px;
  height: 12px;
  background: var(--player-colour, var(--color-nes-cyan));
  border: 2px solid var(--color-nes-black);
}

.gg-fpstats__tag {
  font-size: 7px;
  padding: 0.15rem 0.3rem;
}

.gg-fpstats__tag--reader {
  color: var(--color-nes-black);
  background: var(--color-nes-cyan);
}

.gg-fpstats__tag--answering {
  color: var(--color-nes-black);
  background: var(--color-nes-yellow);
}

.gg-fpstats__score {
  display: inline-flex;
  gap: 0.6rem;
  font-size: 11px;
  white-space: nowrap;
}

.gg-fpstats__cell {
  display: inline-flex;
  align-items: baseline;
  gap: 0.2rem;
}

.gg-fpstats__cell-label {
  font-size: 7px;
  color: color-mix(in srgb, var(--color-nes-white) 55%, transparent);
}

.gg-fpstats__legend {
  font-size: 7px;
  letter-spacing: 0.1em;
  color: color-mix(in srgb, var(--color-nes-white) 55%, transparent);
}
</style>
