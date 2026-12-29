<script setup lang="ts">
// Site-wide structured data (kanban:t_9a32987c@deckless-games): every page carries
// the WebApplication JSON-LD block; pages add their own on top (the Clever
// Decks page adds the Game schema). Meta tags / OG / Twitter / canonical are
// set per page by usePageSeo().
const origin = useSiteOrigin()

useHead({
  script: [
    {
      key: 'jsonld-web-application',
      type: 'application/ld+json',
      innerHTML: serializeJsonLd(buildWebApplicationJsonLd(origin))
    }
  ]
})
</script>

<template>
  <UApp>
    <!-- injects <link rel="manifest"> from the active skin's theme.json -->
    <VitePwaManifest />
    <!-- Deploy maintenance notice: polls PocketBase maintenance_notices and
         shows the box-deploy broadcast as a countdown banner (t_367087d0). -->
    <MaintenanceNoticeBanner />
    <NuxtLayout>
      <NuxtPage />
    </NuxtLayout>
  </UApp>
</template>
