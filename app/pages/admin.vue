<script setup lang="ts">
import { BTN_OUTLINE, CARD_UI } from '~/utils/nes-ui'
import AdminUsersPanel from '~/components/admin/UsersPanel.vue'
import AdminDecksPanel from '~/components/admin/DecksPanel.vue'
import AdminQuestionsPanel from '~/components/admin/QuestionsPanel.vue'
import AdminGamesPanel from '~/components/admin/GamesPanel.vue'

// Behind-the-scenes admin page (/admin). Route middleware `admin` bounces
// anonymous visitors to /login and non-admins to /; every /api/admin/* route
// re-checks the role against PocketBase server-side.
definePageMeta({
  middleware: 'admin'
})

usePageSeo({
  title: 'Admin — Guy\'s Games',
  description: 'Behind-the-scenes admin: users, decks, questions, games.',
  robots: 'noindex, nofollow'
})

type AdminTab = 'users' | 'decks' | 'questions' | 'games'

const TABS: { id: AdminTab, label: string }[] = [
  { id: 'users', label: 'USERS' },
  { id: 'decks', label: 'DECKS' },
  { id: 'questions', label: 'QUESTIONS' },
  { id: 'games', label: 'GAMES' }
]

const { currentUser } = useAuth()
const tab = ref<AdminTab>('users')
</script>

<template>
  <section class="gg-admin">
    <UCard class="gg-admin__card" :ui="CARD_UI">
      <template #header>
        <div class="gg-admin__head">
          <h1 class="gg-admin__title font-pixel">
            ADMIN
          </h1>
          <p class="gg-admin__who font-pixel" data-admin-who>
            {{ currentUser?.email }}
          </p>
        </div>
      </template>

      <div class="gg-admin__tabs font-pixel" role="tablist" aria-label="Admin sections">
        <button
          v-for="entry in TABS"
          :key="entry.id"
          type="button"
          role="tab"
          class="gg-admin__tab"
          :class="{ 'gg-admin__tab--on': tab === entry.id }"
          :aria-selected="tab === entry.id"
          :data-admin-tab="entry.id"
          @click="tab = entry.id"
        >
          {{ entry.label }}
        </button>
      </div>

      <div class="gg-admin__body">
        <AdminUsersPanel v-if="tab === 'users'" />
        <AdminDecksPanel v-else-if="tab === 'decks'" />
        <AdminQuestionsPanel v-else-if="tab === 'questions'" />
        <AdminGamesPanel v-else />
      </div>

      <template #footer>
        <div class="gg-admin__footer">
          <UButton
            class="font-pixel"
            :ui="{ base: BTN_OUTLINE }"
            label="BACK TO GAMES"
            to="/"
            data-admin-home
          />
        </div>
      </template>
    </UCard>
  </section>
</template>

<style scoped>
.gg-admin {
  display: flex;
  justify-content: center;
  padding: 2rem 1rem;
}

.gg-admin__card {
  width: 100%;
  max-width: 56rem;
}

.gg-admin__head {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 0.5rem;
}

.gg-admin__title {
  margin: 0;
  font-size: 12px;
  letter-spacing: 0.12em;
  color: var(--color-nes-yellow);
}

.gg-admin__who {
  margin: 0;
  font-size: 8px;
  letter-spacing: 0.06em;
  color: color-mix(in srgb, var(--color-nes-white) 65%, transparent);
  overflow-wrap: anywhere;
}

.gg-admin__tabs {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
  margin-bottom: 0.85rem;
  padding-bottom: 0.65rem;
  border-bottom: 2px solid color-mix(in srgb, var(--color-nes-cyan) 25%, transparent);
}

.gg-admin__tab {
  padding: 0.45rem 0.6rem;
  font-family: inherit;
  font-size: 9px;
  letter-spacing: 0.1em;
  cursor: pointer;
  border: 2px solid var(--color-nes-cyan);
  border-radius: 0;
  background: transparent;
  color: var(--color-nes-white);
}

.gg-admin__tab--on {
  border-color: var(--color-nes-yellow);
  background: var(--color-nes-yellow);
  color: var(--color-nes-black);
}

.gg-admin__body {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}

.gg-admin__footer {
  display: flex;
  justify-content: flex-start;
}
</style>
