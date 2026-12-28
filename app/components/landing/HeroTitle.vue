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

    <div class="gg-hero__row">
      <PixelGlasses class="gg-hero__glasses" :size="56" />

      <div class="gg-hero__text">
        <h1 class="gg-hero__title font-pixel">
          {{ title }}
        </h1>

        <p class="gg-hero__subtitle font-pixel text-[10px] text-nes-yellow sm:text-sm">
          {{ subtitle }}
        </p>
      </div>
    </div>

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

/* Mobile: logo stacked above the title. Desktop (sm+): logo left, text right. */
.gg-hero__row {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 1rem;
  width: 100%;
}

.gg-hero__glasses {
  width: clamp(120px, 40vw, 180px);
  height: auto;
  filter: drop-shadow(0 0 0.5rem rgba(255, 217, 61, 0.35));
}

.gg-hero__text {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.75rem;
  min-width: 0;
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

@media (min-width: 640px) {
  .gg-hero__row {
    flex-direction: row;
    justify-content: center;
    align-items: center;
    gap: 2rem;
  }

  .gg-hero__glasses {
    width: clamp(180px, 22vw, 260px);
  }

  .gg-hero__text {
    align-items: flex-start;
    text-align: left;
  }

  .gg-hero__title {
    font-size: clamp(1.75rem, 4.2vw, 3.25rem);
    line-height: 1.15;
  }
}
</style>
