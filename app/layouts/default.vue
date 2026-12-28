<script setup lang="ts">
// App shell. `gg-scanlines` paints the CRT overlay over every page.
</script>

<template>
  <div class="gg-shell gg-scanlines">
    <NavBar />

    <main class="gg-shell__main">
      <slot />
    </main>

    <footer class="gg-shell__footer font-pixel">
      <a
        class="gg-shell__brand"
        href="https://g-squared.co.za"
        target="_blank"
        rel="noopener"
        aria-label="Gsquared — g-squared.co.za"
      >
        <!-- The real Gsquared logo from the portfolio site (166x51 PNG, black ink
             on transparent). `invert(1)` turns the ink light for the dark footer,
             the same way g-squared.co.za inverts it in dark mode. -->
        <img
          src="/brand/gsquared-logo.png"
          alt="Gsquared"
          width="166"
          height="51"
          class="gg-shell__logo"
          data-gsquared-logo
        >
        <span>Gsquared</span>
      </a>
      <span class="gg-shell__title">Deckless Card Bored Games</span>
      <span class="gg-shell__strapline">Can't see? No deck? No problem!</span>
      <span class="gg-shell__author">Guy Meaker</span>
      <span class="gg-shell__blink gg-blink">PRESS START</span>
    </footer>
  </div>
</template>

<style scoped>
.gg-shell {
  display: flex;
  flex-direction: column;
  min-height: 100dvh;
  background:
    radial-gradient(circle at 50% 0%, rgba(11, 31, 107, 0.85) 0%, var(--color-nes-black) 60%),
    var(--color-nes-black);
}

.gg-shell__main {
  flex: 1;
  width: 100%;
  max-width: 72rem;
  margin: 0 auto;
}

.gg-shell__footer {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  align-items: center;
  padding: 1.25rem 1rem 1.75rem;
  font-size: 8px;
  letter-spacing: 0.15em;
  text-transform: uppercase;
  color: var(--color-nes-white);
  opacity: 0.65;
}

.gg-shell__brand {
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
  color: inherit;
  text-decoration: none;
}

.gg-shell__logo {
  display: block;
  height: 1.75rem;
  width: auto;
  /* Logo art is black ink on transparent — flip to light for the dark shell. */
  filter: invert(1);
}

.gg-shell__title {
  color: var(--color-nes-yellow);
}

.gg-shell__strapline {
  color: var(--color-nes-cyan);
}

.gg-shell__blink {
  color: var(--color-nes-cyan);
}

@media (min-width: 768px) {
  .gg-shell__footer {
    flex-direction: row;
    justify-content: space-between;
    padding: 1.5rem 2.5rem 2rem;
  }
}
</style>
