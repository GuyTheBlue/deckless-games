<script setup lang="ts">
// Legacy route — the game page was renamed to /game/clever-decks.
// Keep this as a permanent redirect so old bookmarks / shared links
// (?deck=…, ?session=…) still land on the game with their query intact.
definePageMeta({
  redirect: to => ({ path: '/game/clever-decks', query: to.query })
})
</script>

<template>
  <div />
</template>
