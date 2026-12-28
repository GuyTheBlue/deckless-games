<script setup lang="ts">
/**
 * Pixel-art coffee cup sprite — a 16×16 bitmap drawn as crisp SVG rects,
 * steam wisps included. Authored as ASCII so the art stays readable in source:
 * K = outline (NES black), W = cup body (NES white), Y = coffee band
 * (NES yellow), C = steam (NES cyan). Decorative only — the parent dialog
 * owns the labelling.
 */
withDefaults(defineProps<{
  /** Rendered edge length in CSS pixels (kept square). */
  size?: number
}>(), {
  size: 96
})

/** 16 wide × 16 tall — every row must be exactly 16 characters. */
const CUP_ROWS = [
  '................',
  '....C.....C.....',
  '...C.....C......',
  '....C.....C.....',
  '...C.....C......',
  '................',
  '..KKKKKKKKKKK...',
  '..KWWWWWWWWWK...',
  '..KWYYYYYYYWK.KK',
  '..KWWWWWWWWWKKWK',
  '..KWYYYYYYYWKWK.',
  '..KWWWWWWWWWKK..',
  '...KWWWWWWWK....',
  '..KKKKKKKKKKK...',
  '...KKKKKKKKK....',
  '................'
] as const

type CupShade = 'K' | 'W' | 'Y' | 'C'

const CUP_SHADE_CLASS: Record<CupShade, string> = {
  K: 'gg-cup__px--outline',
  W: 'gg-cup__px--body',
  Y: 'gg-cup__px--coffee',
  C: 'gg-cup__px--steam'
}

/** Painted cells only — '.' is transparent, so no rect is emitted for it. */
const pixels = CUP_ROWS.flatMap((row, y) =>
  [...row].flatMap((cell, x) => {
    if (cell === '.') return []
    return [{ key: `${x}-${y}`, x, y, class: CUP_SHADE_CLASS[cell as CupShade] }]
  })
)
</script>

<template>
  <svg
    class="gg-cup"
    :width="size"
    :height="size"
    viewBox="0 0 16 16"
    shape-rendering="crispEdges"
    aria-hidden="true"
    focusable="false"
    data-pixel-coffee-cup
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
.gg-cup {
  display: block;
  image-rendering: pixelated;
  flex: 0 0 auto;
}

/* Palette rides on the shared NES tokens — never hardcoded hex. */
.gg-cup__px--outline {
  fill: var(--color-nes-black);
}

.gg-cup__px--body {
  fill: var(--color-nes-white);
}

.gg-cup__px--coffee {
  fill: var(--color-nes-yellow);
}

.gg-cup__px--steam {
  fill: var(--color-nes-cyan);
}
</style>
