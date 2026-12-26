<script setup lang="ts">
// Shared pixel-art panel: stepped border plus a hard offset shadow.
withDefaults(defineProps<{
  as?: string
  accent?: 'cyan' | 'yellow' | 'white'
}>(), {
  as: 'div',
  accent: 'cyan'
})
</script>

<template>
  <component :is="as" class="gg-panel" :class="`gg-panel--${accent}`">
    <slot />
  </component>
</template>

<style scoped>
.gg-panel {
  position: relative;
  background: color-mix(in srgb, var(--color-nes-blue) 55%, var(--color-nes-black));
  border: 4px solid var(--color-nes-cyan);
  box-shadow:
    0 0 0 4px var(--color-nes-black),
    8px 8px 0 0 rgba(53, 224, 255, 0.35);
}

.gg-panel--yellow {
  border-color: var(--color-nes-yellow);
  box-shadow:
    0 0 0 4px var(--color-nes-black),
    8px 8px 0 0 rgba(255, 217, 61, 0.35);
}

.gg-panel--white {
  border-color: var(--color-nes-white);
  box-shadow:
    0 0 0 4px var(--color-nes-black),
    8px 8px 0 0 rgba(244, 244, 244, 0.3);
}
</style>
