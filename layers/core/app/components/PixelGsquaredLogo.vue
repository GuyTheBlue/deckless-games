<script setup lang="ts">
/**
 * Pixel-art "G²" (Gsquared) logo badge — a 16×16 bitmap drawn as crisp SVG
 * rects. Authored as ASCII so the art stays readable in source: K = ink
 * (NES black), Y = badge fill (NES yellow). Decorative only — the footer
 * renders the "Gsquared" wordmark next to it.
 */
withDefaults(defineProps<{
  /** Rendered edge length in CSS pixels (kept square). */
  size?: number
}>(), {
  size: 32
})

/** 16 wide × 16 tall — every row must be exactly 16 characters. */
const LOGO_ROWS = [
  'KKKKKKKKKKKKKKKK',
  'KYYYYYYYYYYYYYYK',
  'KYYYYYYYYYYKKYYK',
  'KYYKKKKKYYKYYKYK',
  'KYKKYYYKKYYYYKYK',
  'KYKKYYYYYYYYKYYK',
  'KYKKYYYYYYYKYYYK',
  'KYKKYKKKKYKKKKYK',
  'KYKKYYYKKYYYYYYK',
  'KYKKYYYKKYYYYYYK',
  'KYKKYYYKKYYYYYYK',
  'KYYKKKKKYYYYYYYK',
  'KYYYYYYYYYYYYYYK',
  'KYYYYYYYYYYYYYYK',
  'KYYYYYYYYYYYYYYK',
  'KKKKKKKKKKKKKKKK'
] as const

type LogoShade = 'K' | 'Y'

const LOGO_SHADE_CLASS: Record<LogoShade, string> = {
  K: 'gg-logo__px--ink',
  Y: 'gg-logo__px--fill'
}

/** Painted cells only — only painted shades exist here, so every cell emits a rect. */
const pixels = LOGO_ROWS.flatMap((row, y) =>
  [...row].map((cell, x) => ({
    key: `${x}-${y}`,
    x,
    y,
    class: LOGO_SHADE_CLASS[cell as LogoShade]
  }))
)
</script>

<template>
  <svg
    class="gg-logo"
    :width="size"
    :height="size"
    viewBox="0 0 16 16"
    shape-rendering="crispEdges"
    aria-hidden="true"
    focusable="false"
    data-pixel-gsquared-logo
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
.gg-logo {
  display: block;
  image-rendering: pixelated;
  flex: 0 0 auto;
}

/* Palette rides on the shared NES tokens — never hardcoded hex. */
.gg-logo__px--ink {
  fill: var(--color-nes-black);
}

.gg-logo__px--fill {
  fill: var(--color-nes-yellow);
}
</style>
