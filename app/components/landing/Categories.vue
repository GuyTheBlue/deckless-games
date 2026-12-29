<script setup lang="ts">
import type { GameSummary } from '~/types/game'
import {
  BBT_LOGO,
  CLEVER_DECKS_BLURB,
  CLEVER_DECKS_TITLE,
  COMING_SOON_CATEGORIES,
  COMING_SOON_LABEL,
  FRIENDS_LOGO,
  IN_DEVELOPMENT_LABEL,
  LONELY_DECK_DEVICE_LABEL,
  LONELY_DECK_LABEL,
  POPULAR_DECKS_BLURB,
  POPULAR_DECK_LABEL,
  TRIVIA_CATEGORY_TITLE,
  deckCardCountLabel,
  type ComingSoonCategory,
  type GoldenDeck
} from '~/utils/landing'

// The landing page's category menu.
//
//   TRIVIA ─▶ CLEVER DECKS (brain icon)
//     · GOLDEN DECKS — the player's starred custom decks (max 2, signed in only)
//     · LONELY DECKS — 1 device: every current Clever Decks game, Friends pack
//     · POPULAR DECK — 2+ devices: coming soon / in development
//   DECKS WE'VE SEEN · ODD DECKS · BIG DECKS / FANCY DECKS · NAUGHTY DECKS
//     — coming soon, each with its own icon + label
//
// Pure presentation: the page hands in the available games and the starred
// decks (already filtered/capped by `goldenDecksFor`).
const props = withDefaults(defineProps<{
  /** Registered Clever Decks games (route + title etc.). */
  games?: GameSummary[]
  /** The player's starred (golden) custom decks — at most MAX_GOLDEN_DECKS. */
  goldenDecks?: GoldenDeck[]
  /** Coming-soon categories (defaults to the shipped list). */
  categories?: ComingSoonCategory[]
}>(), {
  games: () => [],
  goldenDecks: () => [],
  categories: () => COMING_SOON_CATEGORIES
})

/** Quick access opens the deck card straight away on the game page. */
function deckRoute(id: string): string {
  return `/game/clever-decks?deck=${encodeURIComponent(id)}`
}

const comingSoonCount = computed(() => props.categories.length)
</script>

<template>
  <section class="gg-cats" aria-label="Game categories">
    <h2 class="gg-cats__heading font-pixel">
      &gt; SELECT GAME
    </h2>

    <!-- TRIVIA ─▶ CLEVER DECKS -->
    <section class="gg-cats__trivia" data-category="trivia" aria-labelledby="gg-cat-trivia-title">
      <h2 id="gg-cat-trivia-title" class="gg-cats__group-title font-pixel">
        {{ TRIVIA_CATEGORY_TITLE }}
      </h2>

      <article class="gg-clever" data-category="clever-decks" aria-labelledby="gg-cat-clever-title">
        <header class="gg-clever__head">
          <LandingPixelIcon name="brain" :size="40" />
          <div class="gg-clever__intro">
            <h3 id="gg-cat-clever-title" class="gg-clever__title font-pixel">
              {{ CLEVER_DECKS_TITLE }}
            </h3>
            <p class="gg-clever__blurb font-pixel">
              {{ CLEVER_DECKS_BLURB }}
            </p>
          </div>
        </header>

        <!-- GOLDEN DECKS — inside the category box, signed-in + starred only -->
        <section v-if="goldenDecks.length" class="gg-clever__golden" data-golden-decks aria-label="Golden decks">
          <h4 class="gg-clever__golden-title font-pixel">
            ★ GOLDEN DECKS
          </h4>
          <ul class="gg-clever__golden-list">
            <li v-for="deck in goldenDecks" :key="deck.id">
              <NuxtLink
                :to="deckRoute(deck.id)"
                class="gg-golden font-pixel"
                :data-golden-deck="deck.id"
              >
                <span class="gg-golden__name">{{ deck.name }}</span>
                <span class="gg-golden__count" data-golden-count>{{ deckCardCountLabel(deck) }}</span>
              </NuxtLink>
            </li>
          </ul>
        </section>

        <div class="gg-clever__decks">
          <template v-if="games.length">
            <NuxtLink
              v-for="game in games"
              :key="game.id"
              :to="game.route"
              class="gg-deckchoice gg-menu__card"
              :style="{ '--game-accent': game.accent }"
              data-deck="lonely"
            >
              <span class="gg-deckchoice__label font-pixel" data-device-count aria-label="1 device">
                {{ LONELY_DECK_DEVICE_LABEL }}
              </span>
              <h4 class="gg-deckchoice__title font-pixel">
                {{ LONELY_DECK_LABEL }}
              </h4>
              <p class="gg-deckchoice__line font-pixel">
                {{ game.players }} · read it out loud — reveal, mark, repeat.
              </p>
              <div class="gg-deckchoice__packs">
                <span class="gg-deckchoice__packs-label font-pixel">PACKS AVAILABLE</span>
                <span class="gg-friends font-pixel" data-friends-logo>{{ FRIENDS_LOGO }}</span>
                <span class="gg-friends font-pixel" data-bbt-logo>{{ BBT_LOGO }}</span>
              </div>
              <span class="gg-deckchoice__cta font-pixel">PRESS START &gt;</span>
            </NuxtLink>
          </template>
          <p v-else class="gg-clever__empty font-pixel">
            NO GAMES LOADED. CHECK THE LAYER FLAGS.
          </p>

          <div class="gg-deckchoice gg-deckchoice--soon" data-deck="popular" aria-disabled="true">
            <span class="gg-deckchoice__label gg-deckchoice__label--soon font-pixel">
              {{ POPULAR_DECK_LABEL }}
            </span>
            <h4 class="gg-deckchoice__title font-pixel">
              POPULAR DECKS
            </h4>
            <p class="gg-deckchoice__line font-pixel">
              {{ POPULAR_DECKS_BLURB }}
            </p>
            <span class="gg-deckchoice__soon font-pixel" data-coming-soon>
              {{ COMING_SOON_LABEL }} — {{ IN_DEVELOPMENT_LABEL }}
            </span>
          </div>
        </div>
      </article>
    </section>

    <!-- Host slot — the landing page drops the coffee banner in here, right
         after Clever Decks and before the coming-soon categories. -->
    <slot name="after-clever" />

    <!-- COMING SOON categories -->
    <section class="gg-cats__soon" aria-label="Coming soon" :data-coming-soon-count="comingSoonCount">
      <article
        v-for="cat in categories"
        :key="cat.id"
        class="gg-soon"
        :data-category="cat.id"
      >
        <LandingPixelIcon :name="cat.icon" :size="34" />
        <div class="gg-soon__text">
          <h3 class="gg-soon__title font-pixel">
            {{ cat.title }}
          </h3>
          <p class="gg-soon__blurb font-pixel">
            {{ cat.blurb }}
          </p>
        </div>
        <span class="gg-soon__label font-pixel" data-coming-soon>{{ COMING_SOON_LABEL }}</span>
      </article>
    </section>
  </section>
</template>

<style scoped>
.gg-cats {
  display: flex;
  flex-direction: column;
  gap: 1.25rem;
  width: 100%;
  max-width: 56rem;
  margin: 0 auto;
  padding: 1.5rem 1rem;
}

.gg-cats__heading {
  text-align: center;
  font-size: 10px;
  letter-spacing: 0.2em;
  color: var(--color-nes-cyan);
}

.gg-cats__trivia {
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
}

.gg-cats__group-title {
  font-size: 9px;
  letter-spacing: 0.18em;
  color: var(--color-nes-yellow);
}

.gg-clever {
  display: flex;
  flex-direction: column;
  gap: 1rem;
  padding: 1rem;
  background: color-mix(in srgb, var(--color-nes-blue) 30%, var(--color-nes-black));
  border: 4px solid var(--color-nes-cyan);
  box-shadow:
    0 0 0 4px var(--color-nes-black),
    8px 8px 0 0 color-mix(in srgb, var(--color-nes-cyan) 35%, transparent);
}

.gg-clever__head {
  display: flex;
  align-items: flex-start;
  gap: 0.75rem;
}

.gg-clever__intro {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  min-width: 0;
}

.gg-clever__title {
  font-size: clamp(0.85rem, 4vw, 1.1rem);
  line-height: 1.4;
  letter-spacing: 0.06em;
  color: var(--color-nes-yellow);
  text-shadow: 2px 2px 0 var(--color-nes-black);
}

.gg-clever__blurb {
  font-size: 8px;
  line-height: 1.8;
  letter-spacing: 0.05em;
  color: var(--color-nes-white);
}

/* GOLDEN DECKS — the starred quick-access cards, inside the category box. */
.gg-clever__golden {
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
  padding: 0.6rem;
  border: 2px dashed var(--color-nes-yellow);
  background: color-mix(in srgb, var(--color-nes-yellow) 8%, var(--color-nes-black));
}

.gg-clever__golden-title {
  font-size: 8px;
  letter-spacing: 0.14em;
  color: var(--color-nes-yellow);
}

.gg-clever__golden-list {
  display: grid;
  grid-template-columns: 1fr;
  gap: 0.45rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.gg-golden {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.6rem;
  padding: 0.65rem 0.7rem;
  text-decoration: none;
  color: var(--color-nes-black);
  background: var(--color-nes-yellow);
  border: 2px solid var(--color-nes-black);
  box-shadow: 3px 3px 0 0 color-mix(in srgb, var(--color-nes-yellow) 45%, transparent);
  transition: transform 0.08s steps(2, end);
}

.gg-golden:hover,
.gg-golden:focus-visible {
  transform: translate(-2px, -2px);
  background: var(--color-nes-cyan);
  outline: none;
}

.gg-golden__name {
  font-size: 9px;
  letter-spacing: 0.06em;
  overflow-wrap: anywhere;
}

.gg-golden__count {
  flex: 0 0 auto;
  font-size: 8px;
  letter-spacing: 0.08em;
  padding: 0.25rem 0.35rem;
  background: var(--color-nes-black);
  color: var(--color-nes-yellow);
}

.gg-clever__decks {
  display: grid;
  grid-template-columns: 1fr;
  gap: 0.85rem;
}

.gg-deckchoice {
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
  padding: 1rem 0.9rem;
  text-decoration: none;
  color: var(--color-nes-white);
  background: color-mix(in srgb, var(--color-nes-blue) 65%, var(--color-nes-black));
  border: 3px solid var(--game-accent, var(--color-nes-yellow));
  box-shadow:
    0 0 0 3px var(--color-nes-black),
    7px 7px 0 0 color-mix(in srgb, var(--game-accent, var(--color-nes-yellow)) 40%, transparent);
  transition: transform 0.08s steps(2, end), box-shadow 0.08s steps(2, end);
}

a.gg-deckchoice:hover,
a.gg-deckchoice:focus-visible {
  transform: translate(-2px, -2px);
  box-shadow:
    0 0 0 3px var(--color-nes-black),
    10px 10px 0 0 color-mix(in srgb, var(--game-accent, var(--color-nes-yellow)) 60%, transparent);
  outline: none;
}

.gg-deckchoice--soon {
  border-style: dashed;
  border-color: color-mix(in srgb, var(--color-nes-white) 45%, transparent);
  box-shadow: none;
  opacity: 0.85;
}

.gg-deckchoice__label {
  align-self: flex-start;
  font-size: 8px;
  letter-spacing: 0.1em;
  padding: 0.3rem 0.45rem;
  color: var(--color-nes-black);
  background: var(--game-accent, var(--color-nes-yellow));
}

.gg-deckchoice__label--soon {
  background: color-mix(in srgb, var(--color-nes-white) 55%, var(--color-nes-black));
  color: var(--color-nes-white);
}

.gg-deckchoice__title {
  font-size: clamp(0.95rem, 4.4vw, 1.35rem);
  line-height: 1.35;
  letter-spacing: 0.04em;
  color: var(--color-nes-yellow);
  text-shadow: 2px 2px 0 var(--color-nes-black);
}

.gg-deckchoice__line {
  font-size: 8px;
  line-height: 1.8;
  letter-spacing: 0.04em;
  color: var(--color-nes-white);
}

.gg-deckchoice__packs {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
}

.gg-deckchoice__packs-label {
  font-size: 8px;
  letter-spacing: 0.1em;
  color: color-mix(in srgb, var(--color-nes-white) 70%, transparent);
}

.gg-friends {
  font-size: 11px;
  letter-spacing: 0.12em;
  color: var(--color-nes-yellow);
  text-shadow: 2px 2px 0 var(--color-nes-black);
}

.gg-deckchoice__cta {
  margin-top: auto;
  font-size: 9px;
  letter-spacing: 0.1em;
  color: var(--color-nes-cyan);
}

.gg-deckchoice__soon {
  margin-top: auto;
  font-size: 8px;
  letter-spacing: 0.08em;
  color: var(--color-nes-yellow);
}

.gg-clever__empty {
  font-size: 8px;
  letter-spacing: 0.08em;
  color: var(--color-nes-yellow);
  text-align: center;
}

/* COMING SOON — one boxed category row each, icon + copy + label. */
.gg-cats__soon {
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
}

.gg-soon {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  padding: 0.7rem 0.75rem;
  background: color-mix(in srgb, var(--color-nes-blue) 20%, var(--color-nes-black));
  border: 2px dashed color-mix(in srgb, var(--color-nes-cyan) 45%, transparent);
}

.gg-soon__text {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  min-width: 0;
  flex: 1 1 auto;
}

.gg-soon__title {
  font-size: 9px;
  line-height: 1.5;
  letter-spacing: 0.08em;
  color: var(--color-nes-white);
}

.gg-soon__blurb {
  font-size: 8px;
  line-height: 1.7;
  letter-spacing: 0.04em;
  color: color-mix(in srgb, var(--color-nes-white) 60%, transparent);
}

.gg-soon__label {
  flex: 0 0 auto;
  align-self: flex-start;
  padding: 0.3rem 0.4rem;
  font-size: 8px;
  letter-spacing: 0.08em;
  color: var(--color-nes-black);
  background: var(--color-nes-yellow);
}

@media (min-width: 768px) {
  .gg-cats {
    padding: 2.5rem 2rem;
  }

  .gg-clever {
    padding: 1.25rem;
  }

  .gg-clever__decks {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .gg-clever__golden-list {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
</style>
