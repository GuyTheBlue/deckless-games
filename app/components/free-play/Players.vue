<script setup lang="ts">
import type { FreePlayPlayer } from '~~/layers/trivia/app/utils/free-play'

// The table roster for Free Play. Tapping a player's tile makes them the
// ANSWERER (manual turn switching — no forced rotation); the READ button on a
// tile makes that player the READER (any player can read). The player who will
// answer next when END TURN is pressed carries a NEXT tag so the table can see
// who is up. Colours are the players' own (from the deck's player settings).
const props = defineProps<{
  players: FreePlayPlayer[]
  /** Seat index of the player reading right now. */
  readerIndex: number
  /** Seat index of the player answering right now. */
  answererIndex: number
  /** Seat index of who answers next on END TURN (highlighted), null = none. */
  nextIndex?: number | null
}>()

const emit = defineEmits<{
  answerer: [index: number]
  reader: [index: number]
}>()

function isReader(index: number): boolean {
  return index === props.readerIndex
}

function isAnswerer(index: number): boolean {
  return index === props.answererIndex
}

function isNext(index: number): boolean {
  return props.nextIndex !== null && props.nextIndex !== undefined && index === props.nextIndex
}

function pickClasses(index: number): Record<string, boolean> {
  return {
    'gg-fpplayer__pick--answering': isAnswerer(index),
    'gg-fpplayer__pick--next': isNext(index) && !isAnswerer(index)
  }
}
</script>

<template>
  <ul class="gg-fpplayers" aria-label="Players — tap a player to switch the answerer">
    <li
      v-for="(player, index) in players"
      :key="player.id"
      class="gg-fpplayer"
      :style="{ '--player-colour': player.colour }"
    >
      <button
        type="button"
        class="gg-fpplayer__pick font-pixel"
        :class="pickClasses(index)"
        :aria-label="`${player.name} answers`"
        :aria-pressed="isAnswerer(index)"
        :data-player-answerer="index"
        @click="emit('answerer', index)"
      >
        <span class="gg-fpplayer__dot" aria-hidden="true" />
        <span class="gg-fpplayer__name font-pixel">{{ player.name }}</span>
        <span v-if="isReader(index)" class="gg-fpplayer__tag gg-fpplayer__tag--reader font-pixel">READING</span>
        <span v-if="isAnswerer(index)" class="gg-fpplayer__tag gg-fpplayer__tag--answering font-pixel">ANSWERING</span>
        <span v-if="isNext(index)" class="gg-fpplayer__tag gg-fpplayer__tag--next font-pixel">NEXT</span>
      </button>

      <button
        type="button"
        class="gg-fpplayer__read font-pixel"
        :class="{ 'gg-fpplayer__read--on': isReader(index) }"
        :aria-label="`${player.name} reads`"
        :aria-pressed="isReader(index)"
        :data-player-reader="index"
        @click="emit('reader', index)"
      >
        {{ isReader(index) ? 'READING' : 'READ' }}
      </button>
    </li>
  </ul>
</template>

<style scoped>
.gg-fpplayers {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(8.5rem, 1fr));
  gap: 0.6rem;
  margin: 0;
  padding: 0;
  list-style: none;
  width: 100%;
}

.gg-fpplayer {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  min-width: 0;
}

.gg-fpplayer__pick {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.4rem;
  min-height: 52px;
  width: 100%;
  padding: 0.5rem 0.6rem;
  font-size: 9px;
  letter-spacing: 0.06em;
  text-align: left;
  color: var(--color-nes-white);
  background: color-mix(in srgb, var(--player-colour, var(--color-nes-cyan)) 14%, var(--color-nes-black));
  border: 3px solid var(--player-colour, var(--color-nes-cyan));
  cursor: pointer;
}

.gg-fpplayer__pick:hover,
.gg-fpplayer__pick:focus-visible {
  outline: 2px solid var(--color-nes-white);
  outline-offset: 1px;
}

.gg-fpplayer__pick--answering {
  color: var(--color-nes-black);
  background: var(--player-colour, var(--color-nes-yellow));
}

.gg-fpplayer__pick--next {
  box-shadow: inset 0 0 0 2px color-mix(in srgb, var(--color-nes-white) 60%, transparent);
}

.gg-fpplayer__dot {
  flex: 0 0 auto;
  width: 16px;
  height: 16px;
  background: var(--player-colour, var(--color-nes-cyan));
  border: 2px solid var(--color-nes-black);
}

.gg-fpplayer__name {
  font-size: 9px;
  overflow-wrap: anywhere;
}

.gg-fpplayer__tag {
  font-size: 7px;
  letter-spacing: 0.08em;
  padding: 0.15rem 0.3rem;
}

.gg-fpplayer__tag--reader {
  color: var(--color-nes-black);
  background: var(--color-nes-cyan);
}

.gg-fpplayer__tag--answering {
  color: var(--color-nes-white);
  background: var(--color-nes-black);
}

.gg-fpplayer__tag--next {
  color: var(--color-nes-black);
  background: var(--color-nes-white);
}

.gg-fpplayer__read {
  min-height: 36px;
  font-size: 7px;
  letter-spacing: 0.1em;
  padding: 0.35rem 0.4rem;
  color: var(--color-nes-cyan);
  background: transparent;
  border: 2px dashed var(--color-nes-cyan);
  cursor: pointer;
}

.gg-fpplayer__read--on {
  color: var(--color-nes-black);
  background: var(--color-nes-cyan);
  border-style: solid;
}

.gg-fpplayer__read:hover,
.gg-fpplayer__read:focus-visible {
  outline: 2px solid var(--color-nes-white);
  outline-offset: 1px;
}
</style>
