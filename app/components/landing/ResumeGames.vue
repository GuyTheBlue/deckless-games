<script setup lang="ts">
import { gameTypeLabel } from '~~/layers/trivia/app/utils/card-reading-settings'
import type { SessionSummary } from '~~/layers/trivia/app/utils/session-records'

// The CONTINUE list: games the table has not finished, one row per
// game_sessions record (owner-only, so it only ever shows the signed-in
// player's own games). RESUME re-opens the game page with ?session=<id>, which
// rebuilds the deal from the record's snapshot.
defineProps<{
  sessions: SessionSummary[]
}>()
</script>

<template>
  <section v-if="sessions.length" class="gg-resume" aria-label="Continue game" data-resume-games>
    <h2 class="gg-resume__heading font-pixel text-[10px] text-nes-cyan sm:text-xs">
      &gt; CONTINUE GAME
    </h2>

    <ul class="gg-resume__list">
      <li
        v-for="session in sessions"
        :key="session.id"
        class="gg-resume__card"
        :data-session="session.id"
      >
        <div class="gg-resume__body">
          <p class="gg-resume__deck font-pixel">
            {{ session.deckName }}
          </p>
          <p class="gg-resume__meta font-pixel">
            {{ gameTypeLabel(session.gameType) }} ·
            TURN {{ session.currentTurn }} OF {{ session.turnsPlanned }} ·
            {{ session.players.join(' · ').toUpperCase() || 'SOLO' }}
          </p>
        </div>

        <NuxtLink
          :to="{ path: '/game/card-reading', query: { session: session.id } }"
          class="gg-resume__cta font-pixel"
        >
          RESUME &gt;
        </NuxtLink>
      </li>
    </ul>
  </section>
</template>

<style scoped>
.gg-resume {
  display: flex;
  flex-direction: column;
  gap: 0.9rem;
  padding: 1rem 1rem 0;
  max-width: 56rem;
  margin: 0 auto;
  width: 100%;
}

.gg-resume__heading {
  text-align: center;
  letter-spacing: 0.2em;
}

.gg-resume__list {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  list-style: none;
  margin: 0;
  padding: 0;
}

.gg-resume__card {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  padding: 0.9rem 1rem;
  background: color-mix(in srgb, var(--color-nes-blue) 65%, var(--color-nes-black));
  border: 3px solid var(--color-nes-cyan);
  box-shadow: 6px 6px 0 0 color-mix(in srgb, var(--color-nes-cyan) 35%, transparent);
}

.gg-resume__body {
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
  min-width: 0;
}

.gg-resume__deck {
  font-size: 10px;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--color-nes-yellow);
}

.gg-resume__meta {
  font-size: 8px;
  letter-spacing: 0.08em;
  color: var(--color-nes-white);
}

.gg-resume__cta {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 44px;
  padding: 0.6rem 0.9rem;
  font-size: 10px;
  letter-spacing: 0.1em;
  text-decoration: none;
  color: var(--color-nes-black);
  background: var(--color-nes-cyan);
  border: 3px solid var(--color-nes-black);
  box-shadow: 4px 4px 0 0 color-mix(in srgb, var(--color-nes-cyan) 40%, transparent);
}

.gg-resume__cta:hover,
.gg-resume__cta:focus-visible {
  transform: translate(-2px, -2px);
  outline: none;
  box-shadow: 6px 6px 0 0 var(--color-nes-cyan);
}
</style>
