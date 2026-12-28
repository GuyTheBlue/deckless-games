<script setup lang="ts">
withDefaults(defineProps<{
  title?: string
  subtitle?: string
}>(), {
  title: 'CARD BORED GAMES',
  subtitle: 'Making light of card bored'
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

.gg-hero__kicker {
  letter-spacing: 0.2em;
  opacity: 0.9;
}
</style>
