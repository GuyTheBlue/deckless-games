<script setup lang="ts">
import { COFFEE_BANNER_COPY, COFFEE_URL } from '~/utils/landing'

// Buy Me a Coffee banner — shown just after the Clever Decks section (before
// the coming-soon categories), only when the page has more rows than fit on
// screen (the page owns the scrollable check).
// Retro 8-bit strip: steaming cup sprite, the ask, and a link out to
// buymeacoffee.com/guymeaker.
</script>

<template>
  <aside class="gg-coffee-banner" data-coffee-banner aria-label="Buy me a coffee">
    <PixelCoffeeCup :size="40" class="gg-coffee-banner__cup" />

    <p class="gg-coffee-banner__copy font-pixel" data-coffee-banner-copy>
      {{ COFFEE_BANNER_COPY }}
    </p>

    <a
      class="gg-coffee-banner__link font-pixel"
      :href="COFFEE_URL"
      target="_blank"
      rel="noopener noreferrer"
      data-coffee-banner-link
    >
      <PixelCoin :size="16" />
      <span>BUY HIM A COFFEE</span>
    </a>
  </aside>
</template>

<style scoped>
.gg-coffee-banner {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.65rem;
  margin: 1.5rem 1rem 0;
  padding: 0.9rem 1rem;
  text-align: center;
  background: color-mix(in srgb, var(--color-nes-blue) 30%, var(--color-nes-black));
  border: 3px solid var(--color-nes-yellow);
  box-shadow:
    0 0 0 3px var(--color-nes-black),
    6px 6px 0 0 color-mix(in srgb, var(--color-nes-yellow) 40%, transparent);
}

.gg-coffee-banner__cup {
  filter: drop-shadow(0 0 6px color-mix(in srgb, var(--color-nes-cyan) 45%, transparent));
}

.gg-coffee-banner__copy {
  max-width: 36rem;
  font-size: 8px;
  line-height: 1.9;
  letter-spacing: 0.05em;
  color: var(--color-nes-white);
}

.gg-coffee-banner__link {
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.55rem 0.75rem;
  font-size: 9px;
  letter-spacing: 0.08em;
  text-decoration: none;
  color: var(--color-nes-black);
  background: var(--color-nes-yellow);
  border: 3px solid var(--color-nes-black);
  transition: transform 0.08s steps(2, end);
}

.gg-coffee-banner__link:hover,
.gg-coffee-banner__link:focus-visible {
  background: var(--color-nes-cyan);
  transform: translate(-2px, -2px);
  outline: none;
}

@media (min-width: 768px) {
  .gg-coffee-banner {
    flex-direction: row;
    justify-content: center;
    margin-inline: auto;
    max-width: 56rem;
    text-align: left;
  }

  .gg-coffee-banner__copy {
    flex: 1 1 auto;
  }
}
</style>
