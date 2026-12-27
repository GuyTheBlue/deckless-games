<script setup lang="ts">
import { nextAnswererIndex } from '~~/layers/trivia/app/utils/free-play'

// The Free Play table: ONE card in the middle, the roster above it (tap a
// player to switch the answerer, READ to hand them the card), the stats board
// alongside. Nothing is forced — the reader reads as many questions off the
// card as they like, marks are per question, END TURN walks the answerer on in
// the configured player order, and the deck ends when the table says so. At the
// end of the deck: the stats summary plus RESHUFFLE (same deck, same setup).
const emit = defineEmits<{
  'new-game': []
  /** Cancel the game in flight and go back to the landing page (deck stays saved). */
  exit: []
}>()

const {
  session,
  card,
  questionIndex,
  questionCount,
  cardIndex,
  cardsTotal,
  onLastCard,
  reader,
  answerer,
  nextAnswerer,
  stats,
  summary,
  complete,
  finished,
  selectAnswerer,
  selectReader,
  endTurn,
  nextCard,
  goToQuestion,
  prevQuestion,
  nextQuestion,
  reveal,
  setVerdict,
  finish,
  reshuffle
} = useFreePlay()

/** Seat index of who answers next — the tile the roster highlights. */
const nextIndex = computed(() => (session.value ? nextAnswererIndex(session.value) : null))
const readerName = computed(() => reader.value?.name ?? 'You')
const answererName = computed(() => answerer.value?.name ?? 'You')
</script>

<template>
  <div v-if="session" class="gg-fpb">
    <template v-if="!finished">
      <FreePlayPlayers
        :players="session.players"
        :reader-index="session.readerIndex"
        :answerer-index="session.answererIndex"
        :next-index="nextIndex"
        @answerer="selectAnswerer"
        @reader="selectReader"
      />

      <div class="gg-fpb__table">
        <div class="gg-fpb__main">
          <FreePlayCard
            v-if="card"
            :card="card"
            :question-index="questionIndex"
            :card-index="cardIndex"
            :cards-total="cardsTotal"
            :reader-name="readerName"
            :answerer-name="answererName"
            :colours="session.colours"
            :titles="session.slotTitles"
            @pick-question="goToQuestion"
            @prev-question="prevQuestion"
            @next-question="nextQuestion"
            @reveal="reveal(true)"
            @hide="reveal(false)"
            @mark="setVerdict"
          />

          <div class="gg-fpb__turn">
            <button
              type="button"
              class="gg-fpb__btn gg-fpb__btn--turn font-pixel"
              aria-label="End turn"
              @click="endTurn"
            >
              END TURN<template v-if="nextAnswerer"> → {{ nextAnswerer.name.toUpperCase() }}</template>
            </button>

            <button
              v-if="!onLastCard"
              type="button"
              class="gg-fpb__btn gg-fpb__btn--next font-pixel"
              aria-label="Next card"
              @click="nextCard"
            >
              NEXT CARD &gt;
            </button>

            <button
              v-if="onLastCard"
              type="button"
              class="gg-fpb__btn gg-fpb__btn--next font-pixel"
              aria-label="Finish deck"
              data-finish-deck
              @click="finish"
            >
              FINISH DECK
            </button>

            <button
              v-if="complete && !onLastCard"
              type="button"
              class="gg-fpb__btn gg-fpb__btn--ghost font-pixel"
              aria-label="See stats summary"
              data-see-summary
              @click="finish"
            >
              SEE STATS SUMMARY
            </button>
          </div>
        </div>

        <aside class="gg-fpb__side">
          <FreePlayStats
            :stats="stats"
            :summary="summary"
            :reader-id="reader?.id ?? null"
            :answerer-id="answerer?.id ?? null"
          />

          <p class="gg-fpb__progress font-pixel" data-deck-progress>
            {{ questionCount }} QUESTION{{ questionCount === 1 ? '' : 'S' }} ON THIS CARD
            · CARD {{ cardIndex + 1 }} OF {{ cardsTotal }}
          </p>

          <button type="button" class="gg-fpb__btn gg-fpb__btn--ghost font-pixel" @click="emit('new-game')">
            NEW GAME
          </button>

          <button
            type="button"
            class="gg-fpb__btn gg-fpb__btn--ghost font-pixel"
            data-exit-game
            aria-label="Exit game"
            @click="emit('exit')"
          >
            EXIT
          </button>
        </aside>
      </div>
    </template>

    <UiPixelPanel v-else accent="yellow" class="gg-fpb__over">
      <h2 class="gg-fpb__over-title font-pixel">
        DECK COMPLETE — STATS
      </h2>
      <p class="gg-fpb__final font-pixel" data-summary-final>
        {{ summary.correct }} / {{ summary.asked }} CORRECT
      </p>
      <p class="gg-fpb__over-sub font-pixel">
        {{ summary.wrong }} WRONG · {{ summary.unanswered }} UNANSWERED · {{ summary.questions }} QUESTIONS IN THE DECK
      </p>

      <FreePlayStats
        heading="STATS SUMMARY"
        :stats="stats"
        :summary="summary"
      />

      <div class="gg-fpb__actions">
        <button
          type="button"
          class="gg-fpb__btn gg-fpb__btn--turn font-pixel"
          aria-label="Reshuffle deck"
          data-reshuffle
          @click="reshuffle"
        >
          RESHUFFLE
        </button>
        <button type="button" class="gg-fpb__btn gg-fpb__btn--ghost font-pixel" @click="emit('new-game')">
          NEW SETUP
        </button>
        <NuxtLink to="/" class="gg-fpb__btn gg-fpb__btn--ghost font-pixel">
          MENU
        </NuxtLink>
      </div>
    </UiPixelPanel>
  </div>
</template>

<style scoped>
.gg-fpb {
  display: flex;
  flex-direction: column;
  gap: 1rem;
  width: 100%;
}

.gg-fpb__table {
  display: flex;
  flex-direction: column;
  gap: 1.25rem;
  width: 100%;
}

.gg-fpb__main,
.gg-fpb__side {
  display: flex;
  flex-direction: column;
  gap: 1rem;
  min-width: 0;
}

.gg-fpb__turn {
  display: grid;
  grid-template-columns: 1fr;
  gap: 0.6rem;
}

.gg-fpb__progress {
  font-size: 8px;
  letter-spacing: 0.08em;
  line-height: 1.8;
  color: color-mix(in srgb, var(--color-nes-white) 70%, transparent);
}

.gg-fpb__btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 52px;
  font-size: 10px;
  letter-spacing: 0.1em;
  text-decoration: none;
  padding: 0.75rem 1rem;
  border: 3px solid var(--color-nes-black);
  cursor: pointer;
}

.gg-fpb__btn--turn {
  color: var(--color-nes-black);
  background: var(--color-nes-cyan);
  box-shadow: 4px 4px 0 0 var(--color-nes-black);
}

.gg-fpb__btn--next {
  color: var(--color-nes-black);
  background: var(--color-nes-yellow);
  box-shadow: 4px 4px 0 0 var(--color-nes-cyan);
}

.gg-fpb__btn--ghost {
  color: var(--color-nes-white);
  background: transparent;
  border-color: var(--color-nes-cyan);
  box-shadow: 4px 4px 0 0 color-mix(in srgb, var(--color-nes-cyan) 30%, transparent);
}

.gg-fpb__btn:hover,
.gg-fpb__btn:focus-visible {
  transform: translate(-2px, -2px);
  outline: none;
}

.gg-fpb__over {
  display: flex;
  flex-direction: column;
  gap: 0.9rem;
  padding: 1.75rem 1.25rem;
  text-align: center;
  max-width: 40rem;
  margin: 0 auto;
  width: 100%;
}

.gg-fpb__over-title {
  font-size: 1rem;
  letter-spacing: 0.14em;
  color: var(--color-nes-yellow);
}

.gg-fpb__final {
  font-size: clamp(1rem, 5vw, 1.4rem);
  color: var(--color-nes-cyan);
}

.gg-fpb__over-sub {
  font-size: 8px;
  letter-spacing: 0.1em;
  color: var(--color-nes-white);
}

.gg-fpb__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.75rem;
  justify-content: center;
  margin-top: 0.75rem;
}

/* Desktop: board-game layout — the card in the middle, stats docked. */
@media (min-width: 900px) {
  .gg-fpb__table {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 20rem;
    align-items: start;
    gap: 1.5rem;
  }

  .gg-fpb__side {
    position: sticky;
    top: 1.25rem;
  }

  .gg-fpb__turn {
    grid-template-columns: 1fr 1fr;
  }
}
</style>
