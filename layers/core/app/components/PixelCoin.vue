<script setup lang="ts">
/**
 * Pixel-art coin sprite — a 12×12 bitmap drawn as crisp SVG rects.
 *
 * The grid is deliberately authored as ASCII so the art is readable in the
 * source: K = outline (NES black), Y = coin body (NES yellow) and W = shine
 * (NES white). `shape-rendering="crispEdges"` keeps every square hard-edged
 * on every DPR, so the coin stays bitmap-looking instead of anti-aliasing
 * into a blur. Decorative only: the parent button/dialog owns the labelling.
 */
withDefaults(defineProps<{
  /** Rendered edge length in CSS pixels (kept square). */
  size?: number
}>(), {
  size: 28
})

/** 12 wide × 12 tall — every row must be exactly 12 characters. */
const COIN_ROWS = [
  '....KKKK....',
  '..KKYYYYKK..',
  '.KYYWWWWYYK.',
  '.KYWWYYYYYK.',
  'KYYWYYYYYYYK',
  'KYYWYYYYYYYK',
  'KYYWYYYYYYYK',
  'KYYWYYYYYYYK',
  'KYYYYYYYYYYK',
  '.KYYYYYYYYK.',
  '..KKYYYYKK..',
  '....KKKK....'
] as const

type CoinShade = 'K' | 'Y' | 'W'

const COIN_SHADE_CLASS: Record<CoinShade, string> = {
  K: 'gg-coin__px--outline',
  Y: 'gg-coin__px--body',
  W: 'gg-coin__px--shine'
}

/** Painted cells only — '.' is transparent, so no rect is emitted for it. */
const pixels = COIN_ROWS.flatMap((row, y) =>
  [...row].flatMap((cell, x) => {
    if (cell === '.') return []
    return [{ key: `${x}-${y}`, x, y, class: COIN_SHADE_CLASS[cell as CoinShade] }]
  })
)
</script>

<template>
  <svg
    class="gg-coin"
    :width="size"
    :height="size"
    viewBox="0 0 12 12"
    shape-rendering="crispEdges"
    aria-hidden="true"
    focusable="false"
    data-pixel-coin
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
.gg-coin {
  display: block;
  image-rendering: pixelated;
  flex: 0 0 auto;
}

/* Palette rides on the shared NES tokens — never hardcoded hex. */
.gg-coin__px--outline {
  fill: var(--color-nes-black);
}

.gg-coin__px--body {
  fill: var(--color-nes-yellow);
}

.gg-coin__px--shine {
  fill: var(--color-nes-white);
}
</style>
