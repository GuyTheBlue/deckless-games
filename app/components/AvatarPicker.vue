<script setup lang="ts">
/**
 * Pixel avatar picker (kanban:t_ab545d3b@deckless-games) — the grid of retro
 * characters that replaces the photo upload on the account page.
 *
 * Controlled component: `v-model` holds the chosen avatar id, the parent owns
 * the POST /api/auth/avatar save. Every tile is a plain toggle button
 * (aria-pressed) so keyboard + screen readers get the selected state without
 * a radiogroup's arrow-key contract.
 */
import { PIXEL_AVATARS } from '../../layers/core/app/utils/pixel-avatars'

const props = withDefaults(defineProps<{
  /** Chosen avatar id, or '' for none. */
  modelValue?: string
  /** Disable the tiles while a save is in flight. */
  disabled?: boolean
}>(), {
  modelValue: '',
  disabled: false
})

const emit = defineEmits<{
  'update:modelValue': [id: string]
}>()

const avatars = PIXEL_AVATARS

function choose(id: string): void {
  if (props.disabled) return
  emit('update:modelValue', id)
}
</script>

<template>
  <div class="gg-avatar-picker" role="group" aria-label="Choose your pixel avatar" data-avatar-picker>
    <button
      v-for="avatar in avatars"
      :key="avatar.id"
      type="button"
      class="gg-avatar-picker__tile font-pixel"
      :class="{ 'gg-avatar-picker__tile--on': avatar.id === modelValue }"
      :aria-pressed="avatar.id === modelValue"
      :disabled="disabled"
      :data-avatar-option="avatar.id"
      :data-selected="avatar.id === modelValue ? 'true' : 'false'"
      @click="choose(avatar.id)"
    >
      <PixelAvatar :id="avatar.id" :size="56" decorative />
      <span class="gg-avatar-picker__name">{{ avatar.name }}</span>
    </button>
  </div>
</template>

<style scoped>
.gg-avatar-picker {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0.5rem;
}

.gg-avatar-picker__tile {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: flex-end;
  gap: 0.4rem;
  padding: 0.6rem 0.25rem 0.45rem;
  background: color-mix(in srgb, var(--color-nes-blue) 30%, var(--color-nes-black));
  border: 3px solid color-mix(in srgb, var(--color-nes-cyan) 35%, transparent);
  color: var(--color-nes-white);
  cursor: pointer;
  line-height: 1;
}

.gg-avatar-picker__tile:hover,
.gg-avatar-picker__tile:focus-visible {
  border-color: var(--color-nes-cyan);
  background: color-mix(in srgb, var(--color-nes-cyan) 18%, var(--color-nes-black));
  outline: none;
}

.gg-avatar-picker__tile--on {
  border-color: var(--color-nes-yellow);
  background: color-mix(in srgb, var(--color-nes-yellow) 16%, var(--color-nes-black));
  box-shadow: 0 0 0 2px var(--color-nes-black), 0 0 10px color-mix(in srgb, var(--color-nes-yellow) 55%, transparent);
}

.gg-avatar-picker__tile:disabled {
  opacity: 0.5;
  cursor: default;
}

.gg-avatar-picker__name {
  font-size: 8px;
  letter-spacing: 0.1em;
  text-transform: uppercase;
  color: var(--color-nes-white);
}

.gg-avatar-picker__tile--on .gg-avatar-picker__name {
  color: var(--color-nes-yellow);
}
</style>
