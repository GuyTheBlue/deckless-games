<script setup lang="ts">
// Retro top bar. The brand lives in HeroTitle; this is the persistent chrome.
import { readLastGame, writeLastGame } from '~/utils/last-game'

const route = useRoute()
const config = useRuntimeConfig()

// CONTINUE resumes the last game the player had open (localStorage), and hides
// itself until there is one — the landing menu already holds the game cards,
// so a fixed PLAY link was just redundant chrome.
const lastGame = ref<string | null>(null)

function syncLastGame() {
  lastGame.value = readLastGame(window.localStorage, config.public.features)
}

function rememberGame(path: string) {
  if (path.startsWith('/game/')) writeLastGame(window.localStorage, path, config.public.features)
}

onMounted(() => {
  rememberGame(route.path)
  syncLastGame()
})

watch(() => route.path, (path) => {
  if (!import.meta.client) return
  rememberGame(path)
  syncLastGame()
})
</script>

<template>
  <header class="gg-nav border-b-4 border-nes-cyan bg-nes-blue/60 px-4 py-3">
    <div class="mx-auto flex max-w-5xl items-center justify-between gap-3">
      <NuxtLink to="/" class="gg-nav__brand" aria-label="Guy's Games home">
        <span class="gg-nav__dot" aria-hidden="true" />
        <span class="font-pixel text-[10px] leading-none text-nes-yellow uppercase sm:text-xs">Guy's Games</span>
      </NuxtLink>

      <nav class="flex items-center gap-2">
        <NuxtLink
          to="/"
          class="gg-nav__link font-pixel text-[9px] uppercase sm:text-[10px]"
          :class="route.path === '/' ? 'gg-nav__link--active' : ''"
        >
          Menu
        </NuxtLink>
        <NuxtLink
          v-if="lastGame"
          :to="lastGame"
          class="gg-nav__link font-pixel text-[9px] uppercase sm:text-[10px]"
          :class="route.path.startsWith('/game') ? 'gg-nav__link--active' : ''"
        >
          Continue
        </NuxtLink>
      </nav>
    </div>
  </header>
</template>

<style scoped>
.gg-nav__brand {
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
  text-decoration: none;
}

.gg-nav__dot {
  width: 10px;
  height: 10px;
  background: var(--color-nes-cyan);
  box-shadow: 0 0 0 2px var(--color-nes-black), 0 0 8px var(--color-nes-cyan);
}

.gg-nav__link {
  color: var(--color-nes-white);
  text-decoration: none;
  padding: 0.35rem 0.5rem;
  border: 2px solid transparent;
}

.gg-nav__link:hover,
.gg-nav__link--active {
  color: var(--color-nes-black);
  background: var(--color-nes-cyan);
  border-color: var(--color-nes-yellow);
}
</style>
