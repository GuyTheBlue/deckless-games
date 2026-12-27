<script setup lang="ts">
import {
  MAX_PLAYERS,
  MAX_PLAYER_NAME,
  SLOT_PALETTE,
  isHexColour,
  normalisePlayerColours,
  normalisePlayerNames,
  playerCountText
} from '~~/layers/trivia/app/utils/card-reading'
import { playerSettingsOf } from '~~/layers/trivia/app/utils/card-reading-settings'
import type { CardReadingSettings, PlayerSettings } from '~~/layers/trivia/app/utils/card-reading-settings'

// Players overlay — the quick "who's at the table?" dialog that hangs off the
// deck card's player chip. It edits the player half of the deck settings only
// (count, names, colours); the deck's own settings live behind the cog.
//
// The dialog works on a draft: nothing is written until SAVE, CANCEL (or the
// overlay / X) throws the draft away. Editing a name keeps the raw text so a
// space between words is never eaten mid-type — the draft is normalised on
// save (trim, collapse, cap) and the seats pad back out to MAX_PLAYERS.
const open = defineModel<boolean>('open', { default: false })

const props = withDefaults(defineProps<{
  /** The table's (or the deck's) current settings — seeds the draft on open. */
  settings: CardReadingSettings
  /** Name of the deck the chip belongs to — shown in the dialog header. */
  deckName?: string
}>(), {
  deckName: ''
})

const emit = defineEmits<{
  /** SAVE was pressed: the player half of the settings, ready to persist. */
  save: [players: PlayerSettings]
}>()

/* -------------------------------------------------------------------------- */
/* Retro 8-bit skin for the Nuxt UI components (component-local)               */
/* Same NES tokens as the settings panel — never the shared theme.             */
/* -------------------------------------------------------------------------- */

const BTN_BASE = 'font-pixel uppercase rounded-none border-3 min-h-11 px-3 py-2 text-[10px] leading-tight tracking-[0.08em] disabled:opacity-40'
const BTN_PRIMARY = `${BTN_BASE} border-[var(--color-nes-black)] bg-[var(--color-nes-yellow)] text-[var(--color-nes-black)] hover:bg-[var(--color-nes-cyan)] active:bg-[var(--color-nes-cyan)] disabled:bg-[var(--color-nes-yellow)]`
const BTN_OUTLINE = `${BTN_BASE} border-[var(--color-nes-cyan)] bg-transparent text-[var(--color-nes-white)] hover:bg-[var(--color-nes-cyan)] active:bg-[var(--color-nes-cyan)] active:text-[var(--color-nes-black)] disabled:bg-transparent`
const BTN_GHOST = `${BTN_BASE} border-[var(--color-nes-white)] bg-transparent text-[var(--color-nes-white)] hover:bg-[var(--color-nes-white)] hover:text-[var(--color-nes-black)] disabled:bg-transparent`

const INPUT_UI = {
  base: 'font-pixel rounded-none w-full min-h-11 bg-[var(--color-nes-black)] text-[var(--color-nes-yellow)] ring-0 border-2 border-[var(--color-nes-cyan)] text-[10px] px-2 py-2 placeholder:text-[var(--color-nes-white)]/45 focus-visible:outline-2 focus-visible:outline-[var(--color-nes-yellow)]'
}

/** Palette swatch: fixed 30px square, the colour itself rides on style. */
const SWATCH_BASE = 'rounded-none p-0 w-[30px] h-[30px] min-w-[30px] min-h-[30px] border-2 border-[var(--color-nes-black)] bg-transparent hover:bg-transparent active:bg-transparent'
const SWATCH_ON_UI = `gg-pdlg__swatch--on ${SWATCH_BASE}`
const SWATCH_OFF_UI = `gg-pdlg__swatch ${SWATCH_BASE}`

const MODAL_UI = {
  overlay: 'bg-black/75',
  content: 'rounded-none border-4 border-[var(--color-nes-cyan)] bg-[var(--color-nes-black)] text-[var(--color-nes-white)]',
  header: 'p-4',
  body: 'p-4',
  footer: 'p-4',
  title: 'font-pixel text-[11px] uppercase tracking-[0.1em] text-[var(--color-nes-yellow)]',
  description: 'font-pixel text-[9px] leading-relaxed text-[var(--color-nes-white)]/80',
  close: 'text-[var(--color-nes-white)] hover:bg-[var(--color-nes-cyan)] hover:text-[var(--color-nes-black)] rounded-none'
}

/* -------------------------------------------------------------------------- */
/* Draft state                                                                 */
/* -------------------------------------------------------------------------- */

/** Seats on the table in the draft (1..MAX_PLAYERS). */
const count = ref(1)
/** Raw name per seat as typed (normalised when saved). */
const names = ref<string[]>(normalisePlayerNames([], MAX_PLAYERS))
/** Hex colour per seat. */
const colours = ref<string[]>(normalisePlayerColours([], MAX_PLAYERS))

/** Seed the draft from the settings the dialog was opened on. */
function seed() {
  const players = playerSettingsOf(props.settings)
  count.value = Math.min(MAX_PLAYERS, Math.max(1, players.playerCount))
  names.value = players.playerNames
  colours.value = players.playerColours
}

watch(open, (isOpen) => {
  if (isOpen) seed()
}, { immediate: true })

/** One row per seat on the table (0-based indexes). */
const rows = computed(() => Array.from({ length: count.value }, (_, index) => index))

const countText = computed(() => playerCountText(count.value))

function addPlayer() {
  if (count.value >= MAX_PLAYERS) return
  count.value += 1
}

function removePlayer() {
  if (count.value <= 1) return
  count.value -= 1
}

function nameAt(index: number): string {
  return names.value[index] ?? ''
}

function onNameInput(index: number, value: string | number) {
  const next = [...names.value]
  next[index] = String(value)
  names.value = next
}

/** The colour for a seat in the draft, falling back to the palette. */
function colourAt(index: number): string {
  return colours.value[index] ?? SLOT_PALETTE[index % SLOT_PALETTE.length]!.hex
}

function pickColour(index: number, hex: string) {
  if (!isHexColour(hex)) return
  const next = [...colours.value]
  next[index] = hex.trim().toUpperCase()
  colours.value = next
}

function onColourInput(index: number, event: Event) {
  pickColour(index, (event.target as HTMLInputElement).value)
}

/** SAVE: hand the normalised player half up; the page persists it on the deck. */
function save() {
  const players: PlayerSettings = {
    playerCount: count.value,
    playerMode: count.value > 1 ? 'group' : 'solo',
    playerNames: normalisePlayerNames(names.value, MAX_PLAYERS),
    playerColours: normalisePlayerColours(colours.value, MAX_PLAYERS)
  }
  emit('save', players)
  open.value = false
}

function cancel() {
  open.value = false
}
</script>

<template>
  <UModal v-model:open="open" :ui="MODAL_UI">
    <template #header>
      <h2 class="gg-pdlg__title font-pixel">
        PLAYERS{{ deckName ? ` — ${deckName.toUpperCase()}` : '' }}
      </h2>
    </template>

    <template #body>
      <div class="gg-pdlg__body">
        <p class="gg-pdlg__hint">
          WHO'S AT THE TABLE? COUNT, NAMES AND COLOURS SAVE WITH THIS DECK.
        </p>

        <div class="gg-pdlg__count" role="group" aria-label="Player count">
          <UButton
            class="gg-pdlg__minus font-pixel"
            :ui="{ base: BTN_OUTLINE }"
            label="−"
            aria-label="Fewer players"
            :disabled="count <= 1"
            @click="removePlayer"
          />
          <span class="gg-pdlg__count-value font-pixel" data-player-count>
            {{ countText }}
          </span>
          <UButton
            class="gg-pdlg__plus font-pixel"
            :ui="{ base: BTN_OUTLINE }"
            label="+"
            aria-label="More players"
            :disabled="count >= MAX_PLAYERS"
            @click="addPlayer"
          />
        </div>

        <ul class="gg-pdlg__players">
          <li
            v-for="index in rows"
            :key="index"
            class="gg-pdlg__player"
            :data-player="index + 1"
          >
            <div class="gg-pdlg__player-top">
              <span class="gg-pdlg__player-label font-pixel">PLAYER {{ index + 1 }}</span>
              <span
                class="gg-pdlg__preview"
                :style="{ background: colourAt(index) }"
                aria-hidden="true"
              />
              <UInput
                :id="`gg-pdlg-name-${index + 1}`"
                class="gg-pdlg__name"
                :ui="INPUT_UI"
                type="text"
                :model-value="nameAt(index)"
                :placeholder="`PLAYER ${index + 1}`"
                :aria-label="`Player ${index + 1} name`"
                :maxlength="MAX_PLAYER_NAME"
                autocomplete="off"
                @update:model-value="onNameInput(index, $event)"
              />
            </div>

            <div class="gg-pdlg__player-colour">
              <span
                class="gg-pdlg__palette"
                role="group"
                :aria-label="`Player ${index + 1} palette`"
              >
                <UButton
                  v-for="swatch in SLOT_PALETTE"
                  :key="swatch.hex"
                  class="gg-pdlg__swatch-button"
                  :ui="{ base: colourAt(index) === swatch.hex ? SWATCH_ON_UI : SWATCH_OFF_UI }"
                  :style="{ background: swatch.hex }"
                  :aria-label="`Player ${index + 1}: ${swatch.name}`"
                  :aria-pressed="colourAt(index) === swatch.hex"
                  @click="pickColour(index, swatch.hex)"
                />
              </span>
              <input
                class="gg-pdlg__colour-input"
                type="color"
                :value="colourAt(index)"
                :aria-label="`Custom colour for player ${index + 1}`"
                @input="onColourInput(index, $event)"
                @change="onColourInput(index, $event)"
              >
            </div>
          </li>
        </ul>
      </div>
    </template>

    <template #footer>
      <div class="gg-pdlg__actions">
        <UButton
          class="gg-pdlg__cancel font-pixel"
          :ui="{ base: BTN_GHOST }"
          label="CANCEL"
          aria-label="Cancel player settings"
          @click="cancel"
        />
        <UButton
          class="gg-pdlg__save font-pixel"
          :ui="{ base: BTN_PRIMARY }"
          label="SAVE"
          aria-label="Save players"
          @click="save"
        />
      </div>
    </template>
  </UModal>
</template>

<style scoped>
.gg-pdlg__body {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}

.gg-pdlg__title {
  font-size: 11px;
  letter-spacing: 0.1em;
  color: var(--color-nes-yellow);
}

.gg-pdlg__hint {
  font-size: 8px;
  line-height: 1.8;
  letter-spacing: 0.06em;
  color: color-mix(in srgb, var(--color-nes-white) 70%, transparent);
}

.gg-pdlg__count {
  display: flex;
  align-items: center;
  gap: 0.5rem;
}

.gg-pdlg__count-value {
  flex: 1 1 auto;
  text-align: center;
  font-size: 10px;
  letter-spacing: 0.08em;
  color: var(--color-nes-yellow);
}

/* ONE scroll area: the modal body scrolls, the player rows do not — two
   nested scrollers fight for the same thumb on mobile. */
.gg-pdlg__players {
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
  margin: 0;
  padding: 0;
  list-style: none;
  max-height: 24rem;
  overflow-y: auto;
}

.gg-pdlg__player {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
  padding: 0.45rem;
  border: 2px solid color-mix(in srgb, var(--color-nes-cyan) 30%, transparent);
}

.gg-pdlg__player-top {
  display: flex;
  align-items: center;
  gap: 0.4rem;
}

.gg-pdlg__player-label {
  min-width: 4.6rem;
  font-size: 8px;
  letter-spacing: 0.08em;
  color: var(--color-nes-cyan);
}

.gg-pdlg__preview {
  width: 22px;
  height: 22px;
  border: 2px solid var(--color-nes-white);
  flex: 0 0 auto;
}

.gg-pdlg__name {
  flex: 1 1 auto;
  min-width: 0;
}

.gg-pdlg__player-colour {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.35rem;
}

.gg-pdlg__palette {
  display: flex;
  flex-wrap: wrap;
  gap: 0.3rem;
}

.gg-pdlg__swatch-button {
  min-width: 30px;
}

.gg-pdlg__swatch--on {
  border-color: var(--color-nes-white);
  box-shadow: 0 0 0 2px var(--color-nes-yellow);
}

.gg-pdlg__colour-input {
  width: 38px;
  height: 32px;
  padding: 0;
  background: transparent;
  border: 2px solid var(--color-nes-cyan);
  cursor: pointer;
}

.gg-pdlg__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  justify-content: flex-end;
}
</style>
