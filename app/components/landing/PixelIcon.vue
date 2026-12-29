<script setup lang="ts">
/**
 * Category icon sprites — 12-wide bitmap art drawn as crisp SVG rects, the
 * same trick as PixelGlasses / PixelCoin: ASCII grids in the source, one
 * `rect` per painted cell, `shape-rendering="crispEdges"` so every square
 * stays hard-edged at any DPR.
 *
 * K = outline (NES black), A = body (NES cyan), B = detail (NES yellow).
 * Decorative only — the heading beside each icon owns the label.
 */
import type { LandingIconName } from '~/utils/landing'

const props = withDefaults(defineProps<{
  name?: LandingIconName
  /** Rendered edge length in CSS pixels (kept square). */
  size?: number
}>(), {
  name: 'brain',
  size: 40
})

const GRIDS: Record<LandingIconName, readonly string[]> = {
  brain: [
    '...KKKKKK...',
    '..KAAAAAAK..',
    '.KAAKAAKAAK.',
    '.KAAAAAAAAK.',
    'KAAKAAAAKAAK',
    'KAAAKKKKAAAK',
    'KAAKAAAAKAAK',
    '.KAAAAAAAAK.',
    '..KAAAAAAK..',
    '...KKKKKK...'
  ],
  cards: [
    '.KKKKKKKKKK.',
    '.KAAAAAAAAK.',
    '.KABBBBBBBAK',
    '.KAAAAAAAAK.',
    '.KABBBBBBBAK',
    '.KAAAAAAAAK.',
    '.KABBBBBBBAK',
    '.KAAAAAAAAK.',
    '.KKKKKKKKKK.',
    '............'
  ],
  odd: [
    'KKKKKKKKKKKK',
    'KAAAAAAAAAAK',
    'KAAKKAAAAAAK',
    'KAAKKAAAAAAK',
    'KAAAAAAKKAAK',
    'KAAAAAAKKAAK',
    'KAAKKAAAAAAK',
    'KAAKKAAAAAAK',
    'KAAAAAAAAAAK',
    'KKKKKKKKKKKK'
  ],
  fancy: [
    'K..K..K..K..',
    'KA.KA.AK.AK.',
    'KAAKAAAKAAAK',
    'KAAAAAAAAAAK',
    'KAKAKAKAKAAK',
    'KAAAAAAAAAAK',
    'KKKKKKKKKKKK'
  ],
  naughty: [
    'KKKKKKKKKKKK',
    'KAAAAAAAAAAK',
    '.KAAAAAAAAK.',
    '..KAAAAAAK..',
    '...KAAAAK...',
    '....KAAK....',
    '.....KK.....',
    '.....KK.....',
    '.....KK.....',
    '....KKKK....',
    '...KKKKKK...',
    '............'
  ]
}

const SHADE_CLASS: Record<'K' | 'A' | 'B', string> = {
  K: 'gg-px__px--outline',
  A: 'gg-px__px--body',
  B: 'gg-px__px--detail'
}

const pixels = computed(() => {
  const rows = GRIDS[props.name] ?? GRIDS.brain
  return rows.flatMap((row, y) =>
    [...row].flatMap((cell, x) => {
      if (cell === '.') return []
      return [{ key: `${x}-${y}`, x, y, class: SHADE_CLASS[cell as 'K' | 'A' | 'B'] }]
    })
  )
})

const width = computed(() => (GRIDS[props.name]?.[0] ?? '').length || 12)
const height = computed(() => (GRIDS[props.name] ?? GRIDS.brain).length)
</script>

<template>
  <svg
    class="gg-px"
    :width="size"
    :height="size"
    :viewBox="`0 0 ${width} ${height}`"
    shape-rendering="crispEdges"
    aria-hidden="true"
    focusable="false"
    :data-pixel-icon="name"
  >
    <rect
      v-for="pixel in pixels"
      :key="pixel.key"
      :class="pixel.class"
      :x="pixel.x"
      :y="pixel.y"
      width="1"
      height="1"
    />
  </svg>
</template>

<style scoped>
.gg-px {
  display: block;
  flex: 0 0 auto;
  image-rendering: pixelated;
  filter: drop-shadow(2px 2px 0 var(--color-nes-black));
}

.gg-px__px--outline {
  fill: var(--color-nes-black);
}

.gg-px__px--body {
  fill: var(--color-nes-cyan);
}

.gg-px__px--detail {
  fill: var(--color-nes-yellow);
}
</style>
