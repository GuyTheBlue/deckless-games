<script setup lang="ts">
import type { GameSummary } from '~/types/game'

// The menu. Today it holds one game, so it renders as a single big feature
// card; the grid kicks in as soon as a second game is registered.
defineProps<{
  games: GameSummary[]
}>()
</script>

<template>
  <section class="gg-menu" aria-label="Game menu">
    <h2 class="gg-menu__heading font-pixel text-[10px] text-nes-cyan sm:text-xs">
      &gt; SELECT GAME
    </h2>

    <div v-if="games.length" class="gg-menu__grid" :class="games.length === 1 ? 'gg-menu__grid--single' : ''">
      <NuxtLink
        v-for="game in games"
        :key="game.id"
        :to="game.route"
        class="gg-menu__card"
        :style="{ '--game-accent': game.accent }"
      >
        <div class="gg-menu__badge font-pixel">
          {{ game.players }}
        </div>

        <h3 class="gg-menu__title font-pixel">
          {{ game.title }}
        </h3>

        <p class="gg-menu__tagline">
          {{ game.tagline }}
        </p>

        <span class="gg-menu__cta font-pixel">
          PRESS START &gt;
        </span>
      </NuxtLink>
    </div>

    <p v-else class="gg-menu__empty font-pixel text-[10px] text-nes-white/70">
      NO GAMES LOADED. CHECK THE LAYER FLAGS.
    </p>
  </section>
</template>

<style scoped>
.gg-menu {
  display: flex;
  flex-direction: column;
  gap: 1rem;
  padding: 1.5rem 1rem;
}

.gg-menu__heading {
  text-align: center;
  letter-spacing: 0.2em;
}

.gg-menu__grid {
  display: grid;
  gap: 1.25rem;
  grid-template-columns: 1fr;
  max-width: 56rem;
  margin: 0 auto;
  width: 100%;
}

.gg-menu__card {
  display: flex;
  flex-direction: column;
  gap: 0.9rem;
  padding: 1.4rem 1.2rem;
  text-decoration: none;
  color: var(--color-nes-white);
  background: color-mix(in srgb, var(--color-nes-blue) 65%, var(--color-nes-black));
  border: 4px solid var(--game-accent, var(--color-nes-yellow));
  box-shadow:
    0 0 0 4px var(--color-nes-black),
    10px 10px 0 0 color-mix(in srgb, var(--game-accent, var(--color-nes-yellow)) 40%, transparent);
  transition: transform 0.08s steps(2, end), box-shadow 0.08s steps(2, end);
}

.gg-menu__card:hover,
.gg-menu__card:focus-visible {
  transform: translate(-3px, -3px);
  box-shadow:
    0 0 0 4px var(--color-nes-black),
    13px 13px 0 0 color-mix(in srgb, var(--game-accent, var(--color-nes-yellow)) 60%, transparent);
  outline: none;
}

.gg-menu__badge {
  align-self: flex-start;
  font-size: 8px;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  padding: 0.35rem 0.5rem;
  color: var(--color-nes-black);
  background: var(--game-accent, var(--color-nes-yellow));
}

.gg-menu__title {
  font-size: clamp(1.05rem, 5vw, 1.75rem);
  line-height: 1.3;
  text-transform: uppercase;
  color: var(--color-nes-yellow);
  text-shadow: 3px 3px 0 var(--color-nes-black);
}

.gg-menu__tagline {
  font-family: var(--font-pixel);
  font-size: 0.7rem;
  line-height: 1.8;
  color: var(--color-nes-white);
  opacity: 0.95;
}

.gg-menu__cta {
  margin-top: auto;
  font-size: 10px;
  letter-spacing: 0.1em;
  color: var(--color-nes-cyan);
}

.gg-menu__empty {
  text-align: center;
}

/* Desktop: board-game layout — table-felt depth, the card sits in the middle. */
@media (min-width: 768px) {
  .gg-menu {
    padding: 2.5rem 2rem;
  }

  .gg-menu__grid--single .gg-menu__card {
    padding: 2.5rem 2.25rem;
    gap: 1.25rem;
  }

  .gg-menu__tagline {
    font-size: 0.8rem;
    max-width: 34rem;
  }
}
</style>
