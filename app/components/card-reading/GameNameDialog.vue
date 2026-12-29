<script setup lang="ts">
import { MAX_GAME_NAME, normaliseGameName } from '~~/layers/trivia/app/utils/game-name'
import type { GameType } from '~/types/game'
import { BTN_GHOST, BTN_PRIMARY, INPUT_UI, MODAL_UI } from '~/utils/nes-ui'

// DEAL dialog: opened when the table presses DEAL THE CARDS. Shows what is
// about to be dealt (cards, questions per card, size of the matching pack,
// difficulty, seats), a one-line rules reminder and an optional game name
// field. CANCEL goes back to the deck card; CONTINUE deals the cards with the
// name (blank = the deck name is used everywhere the game is listed).
const open = defineModel<boolean>('open', { default: false })

const props = withDefaults(defineProps<{
  /** Name of the deck being dealt (the default game name). */
  deckName?: string
  /** N — cards (turns) about to be dealt. */
  cards?: number
  /** X — questions on each card. */
  questionsPerCard?: number
  /** How many matching questions the bank holds for this deal. */
  questionsInPack?: number
  /** Difficulty filter of the deal ('all' | 'easy' | 'medium' | 'hard'). */
  difficulty?: string
  /** Seats at the table. */
  players?: { name: string }[]
  /** Which play style the game will use (rules reminder). */
  gameType?: GameType
  /** Seed name when the dialog opens ('' = blank). */
  name?: string
}>(), {
  deckName: '',
  cards: 0,
  questionsPerCard: 0,
  questionsInPack: 0,
  difficulty: 'all',
  players: () => [],
  gameType: 'one-for-one',
  name: ''
})

const emit = defineEmits<{
  /** CONTINUE was pressed: deal the cards with this (possibly empty) name. */
  continue: [name: string]
  /** CANCEL was pressed: the deal was called off, back to the deck card. */
  cancel: []
}>()

const draftName = ref('')

// A fresh draft each time the dialog opens — typed names never leak between deals.
watch(open, (isOpen) => {
  if (!isOpen) return
  draftName.value = props.name
}, { immediate: true })

const cleanName = computed(() => normaliseGameName(draftName.value))
const deckLabel = computed(() => normaliseGameName(props.deckName) || 'CUSTOM DECK')
const difficultyLabel = computed(() => String(props.difficulty || 'all').toUpperCase())
const playerNames = computed(() => {
  const names = (props.players ?? [])
    .map(player => String(player?.name ?? '').trim())
    .filter(Boolean)
    .map(name => name.toUpperCase())
  return names.length > 1 ? names.join(' · ') : (names[0] ?? 'SOLO')
})
const rules = computed(() => (props.gameType === 'free-play'
  ? 'ONE CARD SITS IN THE MIDDLE. READ AS MANY QUESTIONS AS YOU LIKE, ANY PLAYER CAN ANSWER, TAP A PLAYER TO SWITCH TURNS.'
  : 'ONE CARD PER TURN. THE READER PICKS ONE QUESTION, READS IT OUT LOUD, REVEALS THE ANSWER AND MARKS IT RIGHT OR WRONG.'))

function confirmDeal() {
  emit('continue', cleanName.value)
  open.value = false
}

function cancelDeal() {
  emit('cancel')
  open.value = false
}
</script>

<template>
  <UModal v-model:open="open" :ui="MODAL_UI">
    <template #header>
      <h2 class="gg-deal__title font-pixel" data-deal-dialog>
        DEAL THE CARDS
      </h2>
    </template>

    <template #body>
      <div class="gg-deal__body" data-deal-info>
        <p class="gg-deal__deck font-pixel" data-info="deck">
          {{ deckLabel }}
        </p>

        <dl class="gg-deal__stats">
          <div class="gg-deal__stat">
            <dt class="gg-deal__label font-pixel">CARDS</dt>
            <dd class="gg-deal__value font-pixel" data-info="cards">{{ cards }}</dd>
          </div>
          <div class="gg-deal__stat">
            <dt class="gg-deal__label font-pixel">QUESTIONS PER CARD</dt>
            <dd class="gg-deal__value font-pixel" data-info="questions-per-card">{{ questionsPerCard }}</dd>
          </div>
          <div class="gg-deal__stat">
            <dt class="gg-deal__label font-pixel">QUESTIONS IN PACK</dt>
            <dd class="gg-deal__value font-pixel" data-info="questions-in-pack">{{ questionsInPack }}</dd>
          </div>
          <div class="gg-deal__stat">
            <dt class="gg-deal__label font-pixel">DIFFICULTY</dt>
            <dd class="gg-deal__value font-pixel" data-info="difficulty">{{ difficultyLabel }}</dd>
          </div>
          <div class="gg-deal__stat">
            <dt class="gg-deal__label font-pixel">PLAYERS</dt>
            <dd class="gg-deal__value font-pixel" data-info="players">{{ playerNames }}</dd>
          </div>
        </dl>

        <p class="gg-deal__rules font-pixel" data-info="rules">
          {{ rules }}
        </p>

        <label class="gg-deal__label font-pixel" for="gg-deal-name">GAME NAME (OPTIONAL)</label>
        <UInput
          id="gg-deal-name"
          v-model="draftName"
          class="gg-deal__field"
          :ui="INPUT_UI"
          :maxlength="MAX_GAME_NAME"
          :placeholder="`LEAVE BLANK TO USE ${deckLabel}`"
          aria-label="Game name"
          data-deal-name
          autocomplete="off"
          @keyup.enter="confirmDeal"
        />
        <p class="gg-deal__hint font-pixel">
          LEAVE BLANK TO USE THE DECK NAME.
        </p>
      </div>
    </template>

    <template #footer>
      <div class="gg-deal__actions">
        <UButton
          class="gg-deal__cancel font-pixel"
          data-deal-cancel
          :ui="{ base: BTN_GHOST }"
          label="CANCEL"
          @click="cancelDeal"
        />
        <UButton
          class="gg-deal__continue font-pixel"
          data-deal-continue
          :ui="{ base: BTN_PRIMARY }"
          label="CONTINUE"
          @click="confirmDeal"
        />
      </div>
    </template>
  </UModal>
</template>

<style scoped>
.gg-deal__body {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}

.gg-deal__title {
  font-size: 11px;
  letter-spacing: 0.1em;
  color: var(--color-nes-yellow);
}

.gg-deal__deck {
  font-size: 10px;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--color-nes-yellow);
}

.gg-deal__stats {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(9rem, 1fr));
  gap: 0.5rem 0.9rem;
  margin: 0;
}

.gg-deal__stat {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
}

.gg-deal__label {
  font-size: 8px;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  color: var(--color-nes-cyan);
}

.gg-deal__value {
  margin: 0;
  font-size: 9px;
  letter-spacing: 0.06em;
  color: var(--color-nes-white);
}

.gg-deal__rules {
  font-size: 8px;
  line-height: 1.8;
  letter-spacing: 0.06em;
  color: color-mix(in srgb, var(--color-nes-white) 75%, transparent);
}

.gg-deal__hint {
  font-size: 8px;
  letter-spacing: 0.08em;
  color: color-mix(in srgb, var(--color-nes-white) 65%, transparent);
}

.gg-deal__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  justify-content: flex-end;
}
</style>
