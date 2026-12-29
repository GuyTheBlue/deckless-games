<script setup lang="ts">
import { availableGames } from '~/utils/games'
import { goldenDecksFor } from '~/utils/landing'

// Landing page: retro title block, the category menu (golden decks + Clever
// Decks + coming-soon categories), the player's unfinished games and finished
// history (both come from PocketBase and only render when there is something
// to show), and the Buy Me a Coffee banner once the page scrolls (slotted
// mid-menu, just after Clever Decks and before the coming-soon categories).
const config = useRuntimeConfig()
const games = computed(() => availableGames(config.public.features))

const { isSignedIn } = useAuth()
const { customDecks, loadDecks } = useDecks()
const {
  playing: resumable,
  results: history,
  warning: sessionsWarning,
  remove: removeSession,
  loadPlaying,
  loadResults
} = useGameSessions()

/** The signed-in player's starred custom decks — at most two, inside the category box. */
const goldenDecks = computed(() => goldenDecksFor(customDecks.value, isSignedIn.value))

/** The Buy Me a Coffee banner only appears when the page has more rows than the viewport. */
const scrollable = usePageScrollable()

// The lists need the session cookie, and the page must paint for guests too —
// so they are read after hydration (SSR renders the menu alone, as before).
onMounted(() => {
  if (!isSignedIn.value) return
  void loadDecks()
  void loadPlaying(true)
  void loadResults(true)
})

/** The creator deleted one of their open games from the CONTINUE list. */
function onDeleteSession(id: string) {
  void removeSession(id)
}

usePageSeo({
  title: "Deckless Card Bored Games — Can't see? No deck? No problem!",
  description: DEFAULT_DESCRIPTION
})

// Game JSON-LD for Clever Decks on the public landing page too (the game
// route itself redirects anonymous visitors to /login, so this is the copy
// crawlers can always read). The game page carries the same block.
const origin = useSiteOrigin()
useHead({
  script: [
    {
      key: 'jsonld-game-clever-decks',
      type: 'application/ld+json',
      innerHTML: serializeJsonLd(buildCleverDecksGameJsonLd(origin))
    }
  ]
})
</script>

<template>
  <div class="gg-landing">
    <LandingHeroTitle />

    <LandingResumeGames v-if="resumable.length" :sessions="resumable" @delete="onDeleteSession" />

    <p v-if="sessionsWarning" class="gg-landing__warning font-pixel" data-sessions-warning>
      {{ sessionsWarning }}
    </p>

    <LandingCategories :games="games" :golden-decks="goldenDecks">
      <!-- Coffee banner sits right after Clever Decks, before Coming Soon. -->
      <template #after-clever>
        <LandingCoffeeBanner v-if="scrollable" />
      </template>
    </LandingCategories>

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
