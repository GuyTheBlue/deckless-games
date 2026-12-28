<script setup lang="ts">
/**
 * Retro pixel avatar — paints one character from the catalogue
 * (layers/core/app/utils/pixel-avatars.ts) as crisp SVG bars.
 *
 * Each of the 8 rows is a horizontal colour band (hair, skin, eyebrows, eyes,
 * jaw, clothing, legs, shoes) clipped to the character's base shape
 * (circle / square / rectangle / triangle). `shape-rendering="crispEdges"`
 * keeps the blocks hard-edged at every size, like PixelCoin.
 *
 * Renders nothing for an unknown or empty id — callers fall back to initials.
 * Pass `decorative` when a visible label already names the character (the
 * picker tiles), otherwise the SVG carries an accessible name of its own.
 */
import { PIXEL_AVATAR_WIDTH, findPixelAvatar, pixelAvatarBars } from '../utils/pixel-avatars'

const props = withDefaults(defineProps<{
  /** Avatar id stored on the user record (e.g. friends-monica). */
  id?: string
  /** Rendered edge length in CSS pixels (kept square). */
  size?: number
  /** Hide from assistive tech — the parent already labels the avatar. */
  decorative?: boolean
}>(), {
  id: '',
  size: 48,
  decorative: false
})

const avatar = computed(() => findPixelAvatar(props.id))
const bars = computed(() => (avatar.value ? pixelAvatarBars(avatar.value) : []))
const height = computed(() => avatar.value?.rows.length ?? PIXEL_AVATAR_WIDTH)
</script>

<template>
  <svg
    v-if="avatar"
    class="gg-pixel-avatar"
    :width="size"
    :height="size"
    :viewBox="`0 0 ${PIXEL_AVATAR_WIDTH} ${height}`"
    shape-rendering="crispEdges"
    :data-pixel-avatar="avatar.id"
    :role="decorative ? undefined : 'img'"
    :aria-hidden="decorative ? 'true' : undefined"
    :aria-label="decorative ? undefined : `${avatar.name} pixel avatar`"
    focusable="false"
  >
    <rect
      v-for="bar in bars"
      :key="bar.y"
      :x="bar.from"
      :y="bar.y"
      :width="bar.to - bar.from + 1"
      height="1"
      :fill="bar.color"
    />
  </svg>
</template>

<style scoped>
.gg-pixel-avatar {
  display: block;
  image-rendering: pixelated;
  flex: 0 0 auto;
}
</style>
