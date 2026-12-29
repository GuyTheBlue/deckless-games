<script setup lang="ts">
import { findGame } from '~/utils/games'

// Play page. The route id picks the game from the registry; everything below
// the shell is the trivia layer's engine wrapped by useGame().
const route = useRoute()
const config = useRuntimeConfig()
const gameId = String(route.params.id ?? '')
const game = findGame(gameId, config.public.features)

if (!game) {
  throw createError({ statusCode: 404, statusMessage: 'Game not found', fatal: true })
}

const CARDS_PER_GAME = 10

const { session, card, progress, isPlaying, isFinished, start, answer, reveal, next, back } = useGame(gameId)

// What the table called on each card, keyed by card id, so going back to a
// multiple-choice card still shows which option was picked. A verdict itself
// lives on the card (answerState), so it survives navigation too.
const picks = ref<Record<string, string>>({})
const selected = computed<string | null>(() => (card.value ? (picks.value[card.value.id] ?? null) : null))

// The bank comes from the PocketBase-backed useQuestions() composable. The page
// waits for it before dealing (useAsyncData blocks first paint), paints the
// loading panel while it is on its way, and offers a RETRY if no bank could be
// loaded at all.
const { loading: bankLoading, error: bankError, reload: reloadBank } = useQuestions()

onMounted(() => {
  if (!session.value && !bankError.value) start({ count: CARDS_PER_GAME })
})

async function onRetryBank() {
  await reloadBank()
  if (!bankError.value) {
    picks.value = {}
    start({ count: CARDS_PER_GAME })
  }
}

function onAnswer(choice: string | null) {
  if (card.value && choice !== null) picks.value[card.value.id] = choice
  answer(choice)
}

function onNext() {
  next()
}

/** Free navigation: step back to the previous card (reworks a finished game). */
function onPrev() {
  back()
}

function playAgain() {
  picks.value = {}
  start({ count: CARDS_PER_GAME })
}

const isLastCard = computed(() => (
  progress.value.total > 0
  && !!session.value
  && session.value.currentIndex >= progress.value.total - 1
))

// A card is face-up once every question on it is revealed.
const cardRevealed = computed(() => !!card.value && card.value.questions.some(q => q.revealed))

usePageSeo({
  title: () => `${game.title} — Deckless Card Bored Games`,
  description: () => `${game.title} — a retro 8-bit game on Deckless Card Bored Games.`
})
</script>

<template>
  <div class="gg-play">
    <h1 class="gg-play__title font-pixel">
      {{ game.title }}
    </h1>

    <UiPixelPanel v-if="!session && bankError" accent="yellow" class="gg-play__panel">
      <p class="gg-play__over-title font-pixel">
        QUESTIONS UNAVAILABLE
      </p>
      <p class="gg-play__loading font-pixel">
        {{ bankError }}
      </p>
      <button type="button" class="gg-play__btn font-pixel" @click="onRetryBank">
        TRY AGAIN
      </button>
    </UiPixelPanel>

    <UiPixelPanel v-else-if="!session || bankLoading" accent="cyan" class="gg-play__panel">
      <p class="gg-play__loading font-pixel gg-blink">
        LOADING...
      </p>
    </UiPixelPanel>

    <template v-else>
      <GameScoreBoard
        :score="progress.score"
        :answered="progress.answered"
        :total="progress.total"
        :index="session.currentIndex"
      />

      <GameCard
        v-if="isPlaying && card"
        :card="card"
        :selected="selected"
        @reveal="reveal"
        @answer="onAnswer"
      />

      <div v-if="isPlaying && (session.currentIndex > 0 || cardRevealed)" class="gg-play__next">
        <button
          v-if="session.currentIndex > 0"
          type="button"
          class="gg-play__btn gg-play__btn--ghost font-pixel"
          aria-label="Previous card"
          @click="onPrev"
        >
          PREV CARD
        </button>
        <button v-if="cardRevealed" type="button" class="gg-play__btn font-pixel" @click="onNext">
          {{ isLastCard ? 'FINISH' : 'NEXT CARD' }}
        </button>
      </div>

      <UiPixelPanel v-if="isFinished" accent="yellow" class="gg-play__panel gg-play__panel--over">
        <h2 class="gg-play__over-title font-pixel">GAME OVER</h2>
        <p class="gg-play__score font-pixel">
          {{ progress.score }} / {{ progress.total }}
        </p>
        <div class="gg-play__actions">
          <button type="button" class="gg-play__btn font-pixel" @click="playAgain">
            PLAY AGAIN
          </button>
          <button
            type="button"
            class="gg-play__btn gg-play__btn--ghost font-pixel"
            aria-label="Back to the cards"
            @click="onPrev"
          >
            BACK TO CARDS
          </button>
          <NuxtLink to="/" class="gg-play__btn gg-play__btn--ghost font-pixel">
            BACK TO MENU
          </NuxtLink>
        </div>
      </UiPixelPanel>
    </template>
  </div>
</template>

<style scoped>
.gg-play {
  display: flex;
  flex-direction: column;
  gap: 1.25rem;
  padding: 1.25rem 1rem 2.5rem;
  width: 100%;
  max-width: 40rem;
  margin: 0 auto;
}

.gg-play__title {
  font-size: clamp(0.9rem, 4.5vw, 1.4rem);
  text-align: center;
  color: var(--color-nes-yellow);
  text-shadow: 3px 3px 0 var(--color-nes-black);
  text-transform: uppercase;
  line-height: 1.4;
}

.gg-play__panel {
  padding: 1.5rem 1.25rem;
  text-align: center;
}

.gg-play__loading {
  font-size: 10px;
  color: var(--color-nes-cyan);
  letter-spacing: 0.15em;
}

.gg-play__next {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 0.75rem;
}

.gg-play__btn {
  display: inline-block;
  font-size: 10px;
  letter-spacing: 0.1em;
  text-decoration: none;
  padding: 0.75rem 1rem;
  color: var(--color-nes-black);
  background: var(--color-nes-cyan);
  border: 3px solid var(--color-nes-black);
  box-shadow: 4px 4px 0 0 var(--color-nes-yellow);
  cursor: pointer;
}

.gg-play__btn:hover,
.gg-play__btn:focus-visible {
  transform: translate(-2px, -2px);
  box-shadow: 6px 6px 0 0 var(--color-nes-yellow);
  outline: none;
}

.gg-play__btn--ghost {
  background: transparent;
  color: var(--color-nes-white);
  border-color: var(--color-nes-cyan);
  box-shadow: 4px 4px 0 0 rgba(53, 224, 255, 0.25);
}

.gg-play__over-title {
  font-size: 1rem;
  color: var(--color-nes-yellow);
  letter-spacing: 0.15em;
}

.gg-play__score {
  margin: 1rem 0 1.5rem;
  font-size: 1.5rem;
  color: var(--color-nes-cyan);
}

.gg-play__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.75rem;
  justify-content: center;
}

@media (min-width: 768px) {
  .gg-play {
    padding: 2.5rem 2rem 3rem;
    max-width: 44rem;
  }
}
</style>
