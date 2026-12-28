<script setup lang="ts">
/**
 * Buy Me a Coffee — the INSERT COIN button (placed on the landing page, NOT
 * in the nav bar) plus the retro banner overlay it opens.
 *
 * The coin and the steaming cup are their own bitmap sprites (PixelCoin,
 * PixelCoffeeCup) so they stay sharp at any size; clicking INSERT COIN drops a
 * UModal "banner" with the ask and a link out to buymeacoffee.com/guymeaker.
 * No state is persisted — the overlay is purely local, which keeps the core
 * layer storage-free.
 */
const COFFEE_URL = 'https://buymeacoffee.com/guymeaker'

/** Where the banner sends people. Also rendered as plain text so nobody has to tap blind. */
const COFFEE_HANDLE = 'buymeacoffee.com/guymeaker'

const open = ref(false)

/* -------------------------------------------------------------------------- */
/* Retro 8-bit skin for the Nuxt UI components (component-local)               */
/* Same NES tokens as the other overlays — never the shared theme.             */
/* -------------------------------------------------------------------------- */

const BTN_BASE = 'font-pixel uppercase rounded-none border-3 min-h-11 px-3 py-2 text-[10px] leading-tight tracking-[0.08em]'
const BTN_PRIMARY = `${BTN_BASE} border-[var(--color-nes-black)] bg-[var(--color-nes-yellow)] text-[var(--color-nes-black)] hover:bg-[var(--color-nes-cyan)] active:bg-[var(--color-nes-cyan)]`
const BTN_GHOST = `${BTN_BASE} border-[var(--color-nes-white)] bg-transparent text-[var(--color-nes-white)] hover:bg-[var(--color-nes-white)] hover:text-[var(--color-nes-black)]`

/** Pixel CTA: coin sprite + INSERT COIN label, fixed 44px tap target. */
const INSERT_COIN_BTN = `${BTN_PRIMARY} gg-coffee__insert-btn inline-flex items-center justify-center gap-2`

const MODAL_UI = {
  overlay: 'bg-black/75',
  content: 'rounded-none border-4 border-[var(--color-nes-yellow)] bg-[var(--color-nes-black)] text-[var(--color-nes-white)]',
  header: 'p-4',
  body: 'p-4',
  footer: 'p-4',
  title: 'font-pixel text-[11px] uppercase tracking-[0.1em] text-[var(--color-nes-yellow)]',
  description: 'font-pixel text-[9px] leading-relaxed text-[var(--color-nes-white)]/80',
  close: 'text-[var(--color-nes-white)] hover:bg-[var(--color-nes-cyan)] hover:text-[var(--color-nes-black)] rounded-none'
}
</script>

<template>
  <div class="gg-coffee">
    <UButton
      class="gg-coffee__coin font-pixel"
      :ui="{ base: INSERT_COIN_BTN }"
      aria-label="Buy me a coffee"
      data-coffee-coin
      @click="open = true"
    >
      <PixelCoin :size="20" />
      <span>INSERT COIN</span>
    </UButton>

    <UModal v-model:open="open" :ui="MODAL_UI">
      <template #header>
        <h2 class="gg-coffee__title font-pixel">
          Buy Me a Coffee
        </h2>
      </template>

      <template #body>
        <div class="gg-coffee__body">
          <PixelCoffeeCup :size="96" class="gg-coffee__hero-cup" />

          <p class="gg-coffee__copy font-pixel" data-coffee-copy>
            help a fellow guy out — every bit helps. thanks!
          </p>

          <p class="gg-coffee__handle font-pixel" data-coffee-handle>
            {{ COFFEE_HANDLE }}
          </p>

          <UButton
            class="gg-coffee__link font-pixel"
            :ui="{ base: BTN_PRIMARY }"
            label="BUY ME A COFFEE"
            :to="COFFEE_URL"
            target="_blank"
            rel="noopener noreferrer"
            data-coffee-link
          />
        </div>
      </template>

      <template #footer>
        <div class="gg-coffee__actions">
          <UButton
            class="gg-coffee__close font-pixel"
            :ui="{ base: BTN_GHOST }"
            label="CLOSE"
            aria-label="Close coffee banner"
            data-coffee-close
            @click="open = false"
          />
        </div>
      </template>
    </UModal>
  </div>
</template>

<style scoped>
.gg-coffee {
  display: flex;
  align-items: center;
}

/* Classic 8-bit button nudge: the button pops down-right on press. */
.gg-coffee__insert-btn {
  image-rendering: pixelated;
  transition: transform 80ms steps(2, end);
}

.gg-coffee__insert-btn:hover {
  transform: translate(-1px, -1px);
}

.gg-coffee__insert-btn:active {
  transform: translate(1px, 1px);
}

@media (prefers-reduced-motion: reduce) {
  .gg-coffee__insert-btn {
    transition: none;
  }

  .gg-coffee__insert-btn:hover,
  .gg-coffee__insert-btn:active {
    transform: none;
  }
}

.gg-coffee__body {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.9rem;
  text-align: center;
}

.gg-coffee__hero-cup {
  filter: drop-shadow(0 0 10px color-mix(in srgb, var(--color-nes-cyan) 45%, transparent));
}

.gg-coffee__copy {
  margin: 0;
  font-size: 10px;
  line-height: 1.9;
  letter-spacing: 0.06em;
  color: var(--color-nes-white);
}

.gg-coffee__handle {
  margin: 0;
  font-size: 9px;
  line-height: 1.6;
  letter-spacing: 0.08em;
  color: var(--color-nes-cyan);
  word-break: break-all;
}

.gg-coffee__actions {
  display: flex;
  justify-content: flex-end;
}
</style>
