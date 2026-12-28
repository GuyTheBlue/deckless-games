<script setup lang="ts">
/**
 * Pixel-art specs sprite — a 14×7 bitmap drawn as crisp SVG rects.
 *
 * The inside joke: trivia cards are too small to read in the dark around the
 * braai, and nobody wants to switch the lights on. Glasses it is.
 *
 * Authored as ASCII so the art is readable in the source: K = frame
 * (NES yellow), B = lens (NES blue), W = lens shine (NES white). '.' is
 * transparent. `shape-rendering="crispEdges"` keeps every square hard-edged
 * on every DPR so it stays bitmap-looking instead of blurring.
 * Decorative only: the parent link/dialog owns the labelling.
 */
withDefaults(defineProps<{
  /** Rendered height in CSS pixels; width follows the 2:1 art aspect. */
  size?: number
}>(), {
  size: 14
})

/** 14 wide × 7 tall — every row must be exactly 14 characters. */
const GLASSES_ROWS = [
  'KKKKKK..KKKKKK',
  'KBBBBK..KBBBBK',
  'KBBBBK..KBBBBK',
  'KBWBBKKKKBWBBK',
  'KBBBBK..KBBBBK',
  'KBBBBK..KBBBBK',
  '.KKKK....KKKK.'
] as const

type GlassesShade = 'K' | 'B' | 'W'

const GLASSES_SHADE_CLASS: Record<GlassesShade, string> = {
  K: 'gg-glasses__px--frame',
  B: 'gg-glasses__px--lens',
  W: 'gg-glasses__px--shine'
}

/** Painted cells only — '.' is transparent, so no rect is emitted for it. */
const pixels = GLASSES_ROWS.flatMap((row, y) =>
  [...row].flatMap((cell, x) => {
    if (cell === '.') return []
    return [{ key: `${x}-${y}`, x, y, class: GLASSES_SHADE_CLASS[cell as GlassesShade] }]
  })
)
</script>

<template>
  <svg
    class="gg-glasses"
    :width="size * 2"
    :height="size"
    viewBox="0 0 14 7"
    shape-rendering="crispEdges"
    aria-hidden="true"
    focusable="false"
    data-pixel-glasses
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
.gg-glasses {
  display: block;
  image-rendering: pixelated;
  flex: 0 0 auto;
}

/* Palette rides on the shared NES tokens — never hardcoded hex. */
.gg-glasses__px--frame {
  fill: var(--color-nes-yellow);
}

.gg-glasses__px--lens {
  fill: var(--color-nes-blue);
}

.gg-glasses__px--shine {
  fill: var(--color-nes-white);
}
</style>
