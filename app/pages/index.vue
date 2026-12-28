<script setup lang="ts">
import { availableGames } from '~/utils/games'

// Landing page: retro title block + the game menu.
const config = useRuntimeConfig()
const games = computed(() => availableGames(config.public.features))

useSeoMeta({
  title: "Guy's Games — Gsquared Productions",
  description: 'Retro 8-bit games by Gsquared Productions. Pick a game and press start.'
})
</script>

<template>
  <div class="gg-landing">
    <LandingHeroTitle />

    <LandingGameMenu :games="games" />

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
