<script setup lang="ts">
withDefaults(defineProps<{
  title?: string
  subtitle?: string
  blurb?: string
}>(), {
  title: 'DECKLESS CARD BORED GAMES',
  subtitle: "Can't see? No deck? No problem!",
  blurb: "Welcome to Deckless Card Bored Games—where having a deck doesn't matter. Make a deck, choose a deck, and show off your deck with giant text built for bad light and zero squinting. Can't see? No deck? No problem!"
})
</script>

<template>
  <section class="gg-hero">
    <p class="gg-hero__kicker font-pixel text-[9px] text-nes-cyan sm:text-[10px]">
      &gt; PRESS START
    </p>

    <PixelGlasses class="gg-hero__glasses" :size="28" />

    <h1 class="gg-hero__title font-pixel">
      {{ title }}
    </h1>

    <p class="gg-hero__subtitle font-pixel text-[10px] text-nes-yellow sm:text-sm">
      {{ subtitle }}
    </p>

    <p class="gg-hero__blurb">
      {{ blurb }}
    </p>
  </section>
</template>

<style scoped>
.gg-hero {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 1rem;
  text-align: center;
  padding: 1.5rem 1rem 0.5rem;
}

.gg-hero__glasses {
  margin-bottom: 0.25rem;
}

.gg-hero__title {
  font-size: clamp(1.5rem, 9vw, 3.5rem);
  line-height: 1.25;
  color: var(--color-nes-white);
  text-shadow:
    4px 4px 0 var(--color-nes-cyan),
    8px 8px 0 var(--color-nes-blue);
  letter-spacing: 0.04em;
}

.gg-hero__subtitle {
  letter-spacing: 0.12em;
  text-transform: uppercase;
}

.gg-hero__blurb {
  max-width: 42rem;
  font-size: clamp(0.55rem, 2.6vw, 0.7rem);
  line-height: 1.9;
  color: var(--color-nes-white);
  opacity: 0.85;
}

.gg-hero__kicker {
  letter-spacing: 0.2em;
  opacity: 0.9;
}
</style>
