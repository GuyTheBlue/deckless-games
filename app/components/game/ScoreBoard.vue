<script setup lang="ts">
// Running score + card counter.
defineProps<{
  score: number
  answered: number
  total: number
  index: number
}>()
</script>

<template>
  <PixelPanel as="section" accent="cyan" class="gg-score">
    <div class="gg-score__row">
      <span class="gg-score__label font-pixel">SCORE</span>
      <span class="gg-score__value font-pixel">{{ score }}</span>
    </div>
    <div class="gg-score__row">
      <span class="gg-score__label font-pixel">CARD</span>
      <span class="gg-score__value gg-score__value--small font-pixel">
        {{ Math.min(index + 1, total) }} / {{ total }}
      </span>
    </div>
    <div class="gg-score__row">
      <span class="gg-score__label font-pixel">ANSWERED</span>
      <span class="gg-score__value gg-score__value--small font-pixel">{{ answered }}</span>
    </div>
  </PixelPanel>
</template>

<style scoped>
.gg-score {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0.5rem;
  padding: 0.9rem 0.75rem;
}

.gg-score__row {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
  text-align: center;
}

.gg-score__label {
  font-size: 7px;
  letter-spacing: 0.12em;
  color: var(--color-nes-cyan);
}

.gg-score__value {
  font-size: 1.1rem;
  color: var(--color-nes-yellow);
}

.gg-score__value--small {
  font-size: 0.7rem;
  color: var(--color-nes-white);
}
</style>
