<script setup lang="ts">
import { gameTypeLabel } from '~~/layers/trivia/app/utils/card-reading-settings'
import type { ResultSummary } from '~~/layers/trivia/app/utils/session-records'

// The GAME HISTORY list: finished games, one row per game_results record
// (owner-only). Each row is the deck, the game type, when it finished, the
// tally and the per-seat breakdown.
defineProps<{
  results: ResultSummary[]
}>()

const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC']

/** Deterministic date label (`28 DEC 2026`) — no locale formatting, so SSR and client agree. */
function dateLabel(iso: string): string {
  const parsed = Date.parse(iso)
  if (!Number.isFinite(parsed)) return ''
  const date = new Date(parsed)
  return `${date.getDate().toString().padStart(2, '0')} ${MONTHS[date.getMonth()]} ${date.getFullYear()}`
}

/** `correct / total` where total is every mark the result counted. */
function scored(result: ResultSummary): string {
  return `${result.correct} / ${result.correct + result.wrong + result.unanswered}`
}

/** `ALICE 3 · BOB 1` — who answered and how many they got right. */
function seats(result: ResultSummary): string {
  return result.players.map(player => `${player.name.toUpperCase()} ${player.correct}`).join(' · ')
}
</script>

<template>
  <section v-if="results.length" class="gg-history" aria-label="Game history" data-game-history>
    <h2 class="gg-history__heading font-pixel text-[10px] text-nes-cyan sm:text-xs">
      &gt; GAME HISTORY
    </h2>

    <ul class="gg-history__list">
      <li
        v-for="result in results"
        :key="result.id"
        class="gg-history__row"
        :data-result="result.id"
      >
        <div class="gg-history__main">
          <p class="gg-history__deck font-pixel" data-history-name>
            {{ result.name || result.deckName }}
          </p>
          <p class="gg-history__meta font-pixel">
            <span
              class="gg-history__status font-pixel"
              data-session-status="finished"
              aria-label="Closed game"
            >■ CLOSED</span>
            {{ gameTypeLabel(result.gameType) }} · {{ dateLabel(result.finishedAt) }}
            <span v-if="result.name && result.name !== result.deckName" data-history-deck> · {{ result.deckName }}</span>
          </p>
          <p v-if="result.players.length" class="gg-history__seats font-pixel">
            {{ seats(result) }}
          </p>
        </div>

        <p class="gg-history__score font-pixel">
          {{ scored(result) }} CORRECT
        </p>
      </li>
    </ul>
  </section>
</template>

<style scoped>
.gg-history {
  display: flex;
  flex-direction: column;
  gap: 0.9rem;
  padding: 1rem 1rem 0;
  max-width: 56rem;
  margin: 0 auto;
  width: 100%;
}

.gg-history__heading {
  text-align: center;
  letter-spacing: 0.2em;
}

.gg-history__list {
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
  list-style: none;
  margin: 0;
  padding: 0;
}

.gg-history__row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  padding: 0.75rem 1rem;
  background: color-mix(in srgb, var(--color-nes-black) 70%, var(--color-nes-blue));
  border: 2px solid color-mix(in srgb, var(--color-nes-cyan) 45%, transparent);
}

.gg-history__main {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  min-width: 0;
}

.gg-history__deck {
  font-size: 9px;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--color-nes-white);
}

.gg-history__meta,
.gg-history__seats {
  font-size: 8px;
  letter-spacing: 0.08em;
  color: color-mix(in srgb, var(--color-nes-white) 70%, transparent);
}

.gg-history__status {
  color: var(--color-nes-cyan);
}

.gg-history__score {
  font-size: 9px;
  letter-spacing: 0.08em;
  color: var(--color-nes-cyan);
  white-space: nowrap;
}
</style>
