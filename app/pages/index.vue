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
  warning: sessionsWarning,
  remove: removeSession,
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

/** The creator deleted one of their open games from the CONTINUE list. */
function onDeleteSession(id: string) {
  void removeSession(id)
}

useSeoMeta({
  title: "Deckless Card Bored Games — Can't see? No deck? No problem!",
  description: "Can't see? No deck? No problem! Retro 8-bit games by Gsquared. Pick a game and press start."
})
</script>

<template>
  <div class="gg-landing">
    <LandingHeroTitle />

    <LandingResumeGames v-if="resumable.length" :sessions="resumable" @delete="onDeleteSession" />

    <p v-if="sessionsWarning" class="gg-landing__warning font-pixel" data-sessions-warning>
      {{ sessionsWarning }}
    </p>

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

.gg-landing__warning {
  text-align: center;
  padding: 0.5rem 1rem 0;
  font-size: 8px;
  letter-spacing: 0.08em;
  color: var(--color-nes-yellow);
}

.gg-landing__coffee {
  display: flex;
  justify-content: center;
  margin-top: 1.5rem;
}
</style>
