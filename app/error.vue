<script setup lang="ts">
import type { NuxtError } from '#app'

/**
 * Retro 8-bit error page (404 / 500).
 *
 * `error.vue` renders in place of the app root, so nothing from the default
 * shell arrives for free: no NavBar, no layout, no footer. This file is
 * self-contained — it wraps itself in `UApp`, paints its own CRT shell from
 * the shared NES tokens (assets/css/main.css) and never touches the theme.
 *
 * Recovery goes through `clearError({ redirect: '/' })` — a plain <a href="/">
 * would navigate while the error state is still live and bounce the reader
 * straight back into the failure.
 */
const props = defineProps<{ error: NuxtError }>()

const route = useRoute()

const statusCode = computed(() => Number(props.error?.statusCode) || 500)
const isNotFound = computed(() => statusCode.value === 404)
const isServerError = computed(() => statusCode.value >= 500)

const code = computed(() => String(statusCode.value))
const label = computed(() => {
  if (isNotFound.value) return 'NOT FOUND'
  if (isServerError.value) return 'SERVER ERROR'
  return 'ERROR'
})
const message = computed(() => {
  if (isNotFound.value) return 'THIS PAGE IS NOT IN THE CARTRIDGE. IT MAY HAVE BEEN MOVED, RENAMED, OR NEVER EXISTED.'
  if (isServerError.value) return 'THE CARTRIDGE JAMMED. SOMETHING BROKE ON OUR SIDE — PRESS START AND TRY AGAIN.'
  return 'SOMETHING WENT WRONG. PRESS START TO HEAD BACK TO THE TITLE SCREEN.'
})

// `error.url` is not on NuxtError — useRoute() keeps pointing at the URL that failed.
const failedPath = computed(() => route.fullPath)
const accentClass = computed(() => (isServerError.value ? 'gg-error--server' : 'gg-error--missing'))

/** 16 wide × 12 tall sample; every row must be exactly 16 characters. */
const SKULL_ROWS = [
  '................',
  '....KKKKKKKK....',
  '...KWWWWWWWWK...',
  '..KWWWWWWWWWWK..',
  '..KWWWWWWWWWWK..',
  '..KWAAWWWWAAWK..',
  '..KWAAWWWWAAWK..',
  '..KWWWWWWWWWWK..',
  '..KWWWKKKKWWWK..',
  '...KWWWWWWWWK...',
  '....KWKWWKWK....',
  '.....KKKKKK.....'
] as const

type SkullShade = 'K' | 'W' | 'A'

const SKULL_SHADE_CLASS: Record<SkullShade, string> = {
  K: 'gg-skull__px--outline',
  W: 'gg-skull__px--body',
  A: 'gg-skull__px--eye'
}

/** Painted cells only — '.' is transparent, so no rect is emitted for it. */
const skullPixels = SKULL_ROWS.flatMap((row, y) =>
  [...row].flatMap((cell, x) => {
    if (cell === '.') return []
    return [{ key: `${x}-${y}`, x, y, class: SKULL_SHADE_CLASS[cell as SkullShade] }]
  })
)

useHead({
  title: computed(() => `${code.value} ${label.value} — Deckless Card Bored Games`),
  meta: [{ name: 'robots', content: 'noindex' }]
})

function goHome() {
  void clearError({ redirect: '/' })
}
</script>

<template>
  <UApp>
    <div class="gg-error gg-scanlines" :class="accentClass" data-error-page>
      <main class="gg-error__stage" role="alert">
        <p class="gg-error__kicker font-pixel" data-error-kicker>
          &gt; ERROR {{ code }}
        </p>

        <h1 class="gg-error__code font-pixel" data-error-code>
          {{ code }}
        </h1>

        <p class="gg-error__label font-pixel" data-error-label>
          {{ label }}
        </p>

        <svg
          class="gg-error__sprite"
          viewBox="0 0 16 12"
          role="img"
          aria-label="Pixel skull — game over"
          shape-rendering="crispEdges"
          data-error-sprite
        >
          <rect
            v-for="pixel in skullPixels"
            :key="pixel.key"
            :class="pixel.class"
            :x="pixel.x"
            :y="pixel.y"
            width="1"
            height="1"
          />
        </svg>

        <p class="gg-error__gameover font-pixel gg-blink" data-error-gameover>
          GAME OVER
        </p>

        <p class="gg-error__message font-pixel" data-error-message>
          {{ message }}
        </p>

        <p v-if="failedPath" class="gg-error__path font-pixel" data-error-path>
          &gt; {{ failedPath }}
        </p>

        <div class="gg-error__actions">
          <button
            type="button"
            class="gg-error__btn gg-error__btn--primary font-pixel"
            data-error-start
            @click="goHome"
          >
            PRESS START
          </button>

          <a
            href="/"
            class="gg-error__btn gg-error__btn--ghost font-pixel"
            data-error-home
            @click.prevent="goHome"
          >
            GO HOME
          </a>
        </div>
      </main>

      <footer class="gg-error__footer font-pixel">
        <span>Deckless Card Bored Games</span>
        <span class="gg-error__footer-brand">Gsquared · Guy Meaker</span>
      </footer>
    </div>
  </UApp>
</template>

<style scoped>
.gg-error {
  position: relative;
  display: flex;
  flex-direction: column;
  min-height: 100dvh;
  background:
    radial-gradient(circle at 50% 0%, color-mix(in srgb, var(--color-nes-blue) 85%, transparent) 0%, var(--color-nes-black) 60%),
    var(--color-nes-black);
}

/* Accent per failure class: cyan when the page is missing, yellow when the
   cart jammed. Child elements only ever read --err-accent. */
.gg-error--missing {
  --err-accent: var(--color-nes-cyan);
}

.gg-error--server {
  --err-accent: var(--color-nes-yellow);
}

.gg-error__stage {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 1.1rem;
  width: 100%;
  max-width: 44rem;
  margin: 0 auto;
  padding: 2.5rem 1rem 1.5rem;
  text-align: center;
}

.gg-error__kicker {
  font-size: 9px;
  letter-spacing: 0.22em;
  color: var(--err-accent);
}

.gg-error__code {
  font-size: clamp(4rem, 22vw, 9rem);
  line-height: 1;
  letter-spacing: 0.06em;
  color: var(--color-nes-white);
  text-shadow:
    6px 6px 0 var(--err-accent),
    12px 12px 0 var(--color-nes-blue);
}

.gg-error__label {
  font-size: clamp(0.75rem, 3.5vw, 1.15rem);
  letter-spacing: 0.24em;
  color: var(--err-accent);
  text-transform: uppercase;
}

.gg-error__sprite {
  display: block;
  width: clamp(96px, 30vw, 144px);
  height: auto;
  image-rendering: pixelated;
  filter: drop-shadow(5px 5px 0 color-mix(in srgb, var(--err-accent) 45%, transparent));
}

.gg-error__gameover {
  font-size: clamp(0.85rem, 4vw, 1.25rem);
  letter-spacing: 0.18em;
  color: var(--err-accent);
  text-shadow: 3px 3px 0 var(--color-nes-black);
}

.gg-error__message {
  max-width: 32rem;
  font-size: 0.62rem;
  line-height: 1.9;
  letter-spacing: 0.06em;
  color: var(--color-nes-white);
  opacity: 0.92;
}

.gg-error__path {
  max-width: 100%;
  font-size: 0.55rem;
  letter-spacing: 0.06em;
  color: var(--color-nes-white);
  opacity: 0.55;
  overflow-wrap: anywhere;
}

.gg-error__actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 1rem;
  margin-top: 0.75rem;
}

.gg-error__btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 2.75rem;
  padding: 0.85rem 1.25rem;
  font-size: 10px;
  letter-spacing: 0.1em;
  text-transform: uppercase;
  text-decoration: none;
  border: 3px solid var(--color-nes-black);
  border-radius: 0;
  cursor: pointer;
  transition: transform 0.08s steps(2, end), box-shadow 0.08s steps(2, end);
}

.gg-error__btn--primary {
  color: var(--color-nes-black);
  background: var(--err-accent);
  border-color: var(--color-nes-black);
  box-shadow: 4px 4px 0 0 color-mix(in srgb, var(--err-accent) 40%, transparent);
}

.gg-error__btn--primary:hover,
.gg-error__btn--primary:focus-visible {
  background: var(--color-nes-white);
}

.gg-error__btn--ghost {
  color: var(--color-nes-white);
  background: transparent;
  border-color: var(--err-accent);
}

.gg-error__btn--ghost:hover,
.gg-error__btn--ghost:focus-visible {
  color: var(--color-nes-black);
  background: var(--err-accent);
}

.gg-error__btn:hover,
.gg-error__btn:focus-visible {
  transform: translate(-2px, -2px);
  outline: none;
}

.gg-error__footer {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  align-items: center;
  padding: 1.25rem 1rem 1.75rem;
  font-size: 8px;
  letter-spacing: 0.15em;
  text-transform: uppercase;
  color: var(--color-nes-white);
  opacity: 0.6;
}

.gg-error__footer-brand {
  color: var(--err-accent);
}

/* Skull sprite palette — shared NES tokens, the eyes carry the accent. */
.gg-skull__px--outline {
  fill: var(--color-nes-black);
}

.gg-skull__px--body {
  fill: var(--color-nes-white);
}

.gg-skull__px--eye {
  fill: var(--err-accent);
}

@media (prefers-reduced-motion: no-preference) {
  .gg-error__sprite {
    animation: gg-error-jolt 2.6s steps(1, end) infinite;
  }
}

@keyframes gg-error-jolt {
  0%,
  92%,
  100% {
    transform: translate(0, 0);
  }
  93% {
    transform: translate(-2px, 1px);
  }
  95% {
    transform: translate(2px, -1px);
  }
  97% {
    transform: translate(-1px, 0);
  }
}

@media (min-width: 768px) {
  .gg-error__stage {
    padding: 4rem 2rem 2rem;
    gap: 1.25rem;
  }

  .gg-error__footer {
    flex-direction: row;
    justify-content: space-between;
    padding: 1.5rem 2.5rem 2rem;
  }
}
</style>
