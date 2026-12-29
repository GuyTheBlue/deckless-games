<script setup lang="ts">
import type { AnswersPerCard, GameType, PlayerOrder, ReaderMode } from '~/types/game'
import type { CardReadingSettings } from '~~/layers/trivia/app/utils/card-reading-settings'
import { BTN_GHOST, BTN_OUTLINE, BTN_PRIMARY, MODAL_UI } from '~/utils/nes-ui'

// GAME STYLE section dialog — how the table plays this deck: ONE FOR ONE (the
// board-game model: one card per turn, one question read off it) or FREE PLAY
// (one card in the middle, read as many as you like, taps switch the turn),
// how many ANSWERS A CARD takes (single = one question per card, multiple =
// every question on the card — a deck setting independent of the play style),
// the turn order Free Play walks, and whether the reader rotates between
// players. Edits sit on a draft: SAVE writes them, CANCEL throws them away.
const open = defineModel<boolean>('open', { default: false })

const props = withDefaults(defineProps<{
  settings: CardReadingSettings
  /** Who reads next: around the table ('rotate') or one reader ('stay'). */
  readerMode?: ReaderMode
}>(), {
  readerMode: 'rotate'
})

const emit = defineEmits<{
  /** SAVE pressed: the style the table plays with. */
  save: [payload: { gameType: GameType, playerOrder: PlayerOrder, readerMode: ReaderMode, answersPerCard: AnswersPerCard }]
}>()

const GAME_TYPES: { value: GameType, label: string }[] = [
  { value: 'one-for-one', label: 'ONE FOR ONE' },
  { value: 'free-play', label: 'FREE PLAY' }
]

const ANSWERS_PER_CARD: { value: AnswersPerCard, label: string }[] = [
  { value: 'single', label: 'SINGLE' },
  { value: 'multiple', label: 'MULTIPLE' }
]

const PLAYER_ORDERS: { value: PlayerOrder, label: string }[] = [
  { value: 'default', label: 'TABLE ORDER' },
  { value: 'ascending', label: 'A → Z' },
  { value: 'descending', label: 'Z → A' }
]

const READERS: { value: ReaderMode, label: string }[] = [
  { value: 'rotate', label: 'ROTATES' },
  { value: 'stay', label: 'STAYS' }
]

const gameType = ref<GameType>('one-for-one')
const answersPerCard = ref<AnswersPerCard>('single')
const playerOrder = ref<PlayerOrder>('default')
const reader = ref<ReaderMode>('rotate')

watch(open, (isOpen) => {
  if (!isOpen) return
  gameType.value = props.settings.gameType
  answersPerCard.value = props.settings.answersPerCard === 'multiple' ? 'multiple' : 'single'
  playerOrder.value = props.settings.playerOrder
  reader.value = props.readerMode
}, { immediate: true })

/** A reader only rotates when there is a table to rotate around. */
const hasTable = computed(() => props.settings.playerMode === 'group')

function save() {
  emit('save', {
    gameType: gameType.value,
    playerOrder: playerOrder.value,
    readerMode: reader.value,
    answersPerCard: answersPerCard.value
  })
  open.value = false
}

function cancel() {
  open.value = false
}
</script>

<template>
  <UModal v-model:open="open" :ui="MODAL_UI">
    <template #header>
      <h2 class="gg-sdlg__title font-pixel">
        GAME STYLE
      </h2>
    </template>

    <template #body>
      <div class="gg-sdlg__body">
        <div class="gg-sdlg__block">
          <span class="gg-sdlg__label font-pixel">PLAY STYLE</span>
          <div class="gg-sdlg__choices" role="group" aria-label="Play style">
            <UButton
              v-for="option in GAME_TYPES"
              :key="option.value"
              class="gg-sdlg__choice font-pixel"
              :data-game-type="option.value"
              :ui="{ base: gameType === option.value ? `gg-sdlg__choice--on ${BTN_PRIMARY}` : BTN_OUTLINE }"
              :label="option.label"
              :aria-pressed="gameType === option.value"
              @click="gameType = option.value"
            />
          </div>
          <p v-if="gameType === 'free-play'" class="gg-sdlg__hint font-pixel">
            CARD IN THE MIDDLE · READ AS MANY QUESTIONS AS YOU LIKE · ONE PLAYER ANSWERS EACH TURN ·
            TAP A PLAYER ICON TO MAKE THEM THE ANSWERER · STATS PER ANSWERER · RESHUFFLE AT THE END.
          </p>
          <p v-else class="gg-sdlg__hint font-pixel">
            {{ answersPerCard === 'multiple'
              ? 'EACH PLAYER GETS A CARD IN TURN · READ EVERY QUESTION ON IT · REVEAL · MARK EACH ONE · NEXT CARD.'
              : 'EACH PLAYER GETS A CARD IN TURN · READ ONE QUESTION · REVEAL · MARK IT · NEXT CARD.' }}
          </p>

          <template v-if="gameType === 'free-play'">
            <span class="gg-sdlg__label font-pixel">PLAYER ORDER (WHO END TURN PRESELECTS NEXT)</span>
            <div class="gg-sdlg__choices" role="group" aria-label="Player order">
              <UButton
                v-for="option in PLAYER_ORDERS"
                :key="option.value"
                class="gg-sdlg__choice font-pixel"
                :data-player-order="option.value"
                :ui="{ base: playerOrder === option.value ? `gg-sdlg__choice--on ${BTN_PRIMARY}` : BTN_OUTLINE }"
                :label="option.label"
                :aria-pressed="playerOrder === option.value"
                @click="playerOrder = option.value"
              />
            </div>
          </template>
        </div>

        <div class="gg-sdlg__block">
          <span class="gg-sdlg__label font-pixel">ANSWERS PER CARD</span>
          <div class="gg-sdlg__choices" role="group" aria-label="Answers per card">
            <UButton
              v-for="option in ANSWERS_PER_CARD"
              :key="option.value"
              class="gg-sdlg__choice font-pixel"
              :data-answers-per-card="option.value"
              :ui="{ base: answersPerCard === option.value ? `gg-sdlg__choice--on ${BTN_PRIMARY}` : BTN_OUTLINE }"
              :label="option.label"
              :aria-pressed="answersPerCard === option.value"
              @click="answersPerCard = option.value"
            />
          </div>
          <p class="gg-sdlg__hint font-pixel">
            SINGLE: ONE QUESTION ON THE CARD IS ANSWERED, THEN NEXT CARD · MULTIPLE: EVERY QUESTION ON THE CARD CAN BE MARKED.
          </p>
          <p v-if="gameType === 'free-play'" class="gg-sdlg__hint font-pixel" data-answers-free-play-note>
            FREE PLAY MARKS EVERY QUESTION ON THE CARD WHATEVER THIS SAYS.
          </p>
        </div>

        <div v-if="hasTable" class="gg-sdlg__block">
          <span class="gg-sdlg__label font-pixel">READER</span>
          <div class="gg-sdlg__choices" role="group" aria-label="Reader rotation">
            <UButton
              v-for="option in READERS"
              :key="option.value"
              class="gg-sdlg__choice font-pixel"
              :data-reader-mode="option.value"
              :ui="{ base: reader === option.value ? `gg-sdlg__choice--on ${BTN_PRIMARY}` : BTN_OUTLINE }"
              :label="option.label"
              :aria-pressed="reader === option.value"
              @click="reader = option.value"
            />
          </div>
          <p class="gg-sdlg__hint font-pixel">
            ROTATES: EVERY PLAYER READS A CARD IN TURN · STAYS: ONE READER READS THE WHOLE DECK.
          </p>
        </div>
      </div>
    </template>

    <template #footer>
      <div class="gg-sdlg__actions">
        <UButton
          class="gg-sdlg__cancel font-pixel"
          :ui="{ base: BTN_GHOST }"
          label="CANCEL"
          @click="cancel"
        />
        <UButton
          class="gg-sdlg__save font-pixel"
          :ui="{ base: BTN_PRIMARY }"
          label="SAVE"
          @click="save"
        />
      </div>
    </template>
  </UModal>
</template>

<style scoped>
.gg-sdlg__body {
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

.gg-sdlg__title {
  font-size: 11px;
  letter-spacing: 0.1em;
  color: var(--color-nes-yellow);
}

.gg-sdlg__block {
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
}

.gg-sdlg__label {
  font-size: 8px;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  color: var(--color-nes-cyan);
}

.gg-sdlg__choices {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}

.gg-sdlg__hint {
  font-size: 8px;
  line-height: 1.8;
  letter-spacing: 0.06em;
  color: color-mix(in srgb, var(--color-nes-white) 70%, transparent);
}

.gg-sdlg__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  justify-content: flex-end;
}
</style>
