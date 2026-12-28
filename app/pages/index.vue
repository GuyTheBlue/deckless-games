<script setup lang="ts">
import { availableGames } from '~/utils/games'

// Landing page: retro title block + the game menu. A signed-in player also
// gets their unfinished games (CONTINUE GAME) and finished-game history
// (GAME HISTORY) — both come from PocketBase and only render when there is
// something to show.
const config = useRuntimeConfig()
const games = computed(() => availableGames(config.public.features))

const { isSignedIn } = useAuth()
const {
  playing: resumable,
  results: history,
  loadPlaying,
  loadResults
} = useGameSessions()

// The lists need the session cookie, and the page must paint for guests too —
// so they are read after hydration (SSR renders the menu alone, as before).
onMounted(() => {
  if (!isSignedIn.value) return
  void loadPlaying(true)
  void loadResults(true)
})

useSeoMeta({
  title: "Deckless Card Bored Games — Can't see? No deck? No problem!",
  description: "Can't see? No deck? No problem! Retro 8-bit games by Gsquared. Pick a game and press start."
})
</script>

<template>
  <div class="gg-landing">
    <LandingHeroTitle />

    <LandingResumeGames v-if="resumable.length" :sessions="resumable" />

    <LandingGameMenu :games="games" />

    <LandingGameHistory v-if="history.length" :results="history" />

    <div class="gg-landing__coffee">
      <BuyMeACoffee />
    </div>
  </div>
</template>

<style scoped>
.gg-landing {
  display: flex;
  flex-direction: column;
  padding-bottom: 2rem;
}

.gg-landing__coffee {
  display: flex;
  justify-content: center;
  margin-top: 1.5rem;
}
</style>
