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
      <div class="gg-shell__brand">
        <PixelGsquaredLogo :size="28" class="gg-shell__logo" />
        <span>Gsquared</span>
      </div>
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
}

.gg-shell__logo {
  opacity: 1;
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
