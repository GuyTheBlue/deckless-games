<script setup lang="ts">
import { gameTypeLabel } from '~~/layers/trivia/app/utils/card-reading-settings'
import type { SessionSummary } from '~~/layers/trivia/app/utils/session-records'
import { gameCategoryIcon, gameCategoryLabel, playerCountLabel } from '~/utils/landing'
import { BTN_GHOST, BTN_PRIMARY, MODAL_UI } from '~/utils/nes-ui'

// The CONTINUE list: the player's OPEN games, one row per `playing`
// game_sessions record (owner-only, so it only ever shows the signed-in
// player's own games). A deck may hold several open games — each is its own
// row. RESUME re-opens the game page with ?session=<id>, which rebuilds the
// deal from the record's snapshot. DELETE lets the creator drop an open game
// (after a confirm).
//
// Each card reads: [category icon] CATEGORY — TEMPLATE (deck) — CUSTOM NAME,
// then the status badge, game type, seat count and TURN X OF Y.
const props = defineProps<{
  sessions: SessionSummary[]
}>()

const emit = defineEmits<{
  /** The creator confirmed deleting an open game. */
  delete: [id: string]
}>()

/** A custom game name different from the deck name gets its own clause in the heading. */
function hasCustomName(session: SessionSummary): boolean {
  return Boolean(session.name) && session.name !== session.deckName
}

/** The open game waiting on the delete confirm (null = no dialog). */
const confirmId = ref<string | null>(null)
const confirmSession = computed(() => props.sessions.find(session => session.id === confirmId.value) ?? null)
const deleteOpen = computed<boolean>({
  get: () => confirmId.value !== null,
  set: (open) => {
    if (!open) confirmId.value = null
  }
})

function askDelete(id: string) {
  confirmId.value = id
}

function confirmDelete() {
  const id = confirmId.value
  confirmId.value = null
  if (id) emit('delete', id)
}
</script>

<template>
  <section v-if="sessions.length" class="gg-resume" aria-label="Continue game" data-resume-games>
    <h2 class="gg-resume__heading font-pixel text-[10px] text-nes-cyan sm:text-xs">
      &gt; CONTINUE GAME
    </h2>

    <ul class="gg-resume__list">
      <li
        v-for="session in sessions"
        :key="session.id"
        class="gg-resume__card"
        :data-session="session.id"
      >
        <div class="gg-resume__body">
          <p class="gg-resume__deck font-pixel" data-resume-heading>
            <span class="gg-resume__category" data-resume-category-block>
              <LandingPixelIcon
                :name="gameCategoryIcon(session.category)"
                :size="16"
                data-resume-category-icon
              />
              <span class="gg-resume__category-name" data-resume-category>{{ gameCategoryLabel(session.category) }}</span>
            </span>
            <template v-if="hasCustomName(session)">
              <span class="gg-resume__sep" aria-hidden="true">—</span>
              <span class="gg-resume__template" data-resume-deck>{{ session.deckName }}</span>
              <span class="gg-resume__sep" aria-hidden="true">—</span>
              <span class="gg-resume__name" data-resume-name>{{ session.name }}</span>
            </template>
            <template v-else>
              <span class="gg-resume__sep" aria-hidden="true">—</span>
              <span class="gg-resume__name" data-resume-name>{{ session.deckName }}</span>
            </template>
          </p>
          <p class="gg-resume__meta font-pixel">
            <span
              class="gg-resume__status font-pixel"
              data-session-status="playing"
              aria-label="Open game"
            >● OPEN</span>
            {{ gameTypeLabel(session.gameType) }} ·
            {{ playerCountLabel(session.players.length) }} ·
            TURN {{ session.currentTurn }} OF {{ session.turnsPlanned }}
          </p>
        </div>

        <div class="gg-resume__actions">
          <NuxtLink
            :to="{ path: '/game/clever-decks', query: { session: session.id } }"
            class="gg-resume__cta font-pixel"
          >
            RESUME &gt;
          </NuxtLink>
          <button
            type="button"
            class="gg-resume__delete font-pixel"
            :data-delete-session="session.id"
            :aria-label="`Delete open game: ${session.name || session.deckName}`"
            @click="askDelete(session.id)"
          >
            DELETE
          </button>
        </div>
      </li>
    </ul>

    <!-- DELETE — confirm before an open game is gone -->
    <UModal v-model:open="deleteOpen" :ui="MODAL_UI">
      <template #header>
        <h2 class="gg-resume__modal-title font-pixel">
          DELETE GAME?
        </h2>
      </template>
      <template #body>
        <p class="gg-resume__hint font-pixel" data-delete-confirm-text>
          DELETE THE OPEN GAME ON "{{ (confirmSession?.name || confirmSession?.deckName || '').toUpperCase() }}"? THIS CANNOT BE UNDONE.
        </p>
      </template>
      <template #footer>
        <div class="gg-resume__confirm-actions">
          <UButton
            class="gg-resume__confirm-cancel font-pixel"
            :ui="{ base: BTN_GHOST }"
            label="CANCEL"
            @click="confirmId = null"
          />
          <UButton
            class="gg-resume__confirm-yes font-pixel"
            :ui="{ base: BTN_PRIMARY }"
            label="DELETE"
            data-confirm-delete
            @click="confirmDelete"
          />
        </div>
      </template>
    </UModal>
  </section>
</template>

<style scoped>
.gg-resume {
  display: flex;
  flex-direction: column;
  gap: 0.9rem;
  padding: 1rem 1rem 0;
  max-width: 56rem;
  margin: 0 auto;
  width: 100%;
}

.gg-resume__heading {
  text-align: center;
  letter-spacing: 0.2em;
}

.gg-resume__list {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  list-style: none;
  margin: 0;
  padding: 0;
}

.gg-resume__card {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  padding: 0.9rem 1rem;
  background: color-mix(in srgb, var(--color-nes-blue) 65%, var(--color-nes-black));
  border: 3px solid var(--color-nes-cyan);
  box-shadow: 6px 6px 0 0 color-mix(in srgb, var(--color-nes-cyan) 35%, transparent);
}

.gg-resume__body {
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
  min-width: 0;
}

.gg-resume__deck {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.4rem;
  font-size: 10px;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--color-nes-yellow);
}

.gg-resume__category {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
}

.gg-resume__category-name {
  color: var(--color-nes-cyan);
}

.gg-resume__sep {
  color: color-mix(in srgb, var(--color-nes-white) 45%, transparent);
}

.gg-resume__template {
  color: color-mix(in srgb, var(--color-nes-white) 75%, transparent);
}

.gg-resume__meta {
  font-size: 8px;
  letter-spacing: 0.08em;
  color: var(--color-nes-white);
}

.gg-resume__status {
  color: var(--color-nes-yellow);
}

.gg-resume__actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.6rem;
}

.gg-resume__cta {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 44px;
  padding: 0.6rem 0.9rem;
  font-size: 10px;
  letter-spacing: 0.1em;
  text-decoration: none;
  color: var(--color-nes-black);
  background: var(--color-nes-cyan);
  border: 3px solid var(--color-nes-black);
  box-shadow: 4px 4px 0 0 color-mix(in srgb, var(--color-nes-cyan) 40%, transparent);
}

.gg-resume__cta:hover,
.gg-resume__cta:focus-visible {
  transform: translate(-2px, -2px);
  outline: none;
  box-shadow: 6px 6px 0 0 var(--color-nes-cyan);
}

.gg-resume__delete {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 44px;
  padding: 0.6rem 0.9rem;
  font-size: 10px;
  letter-spacing: 0.1em;
  cursor: pointer;
  color: var(--color-nes-white);
  background: transparent;
  border: 3px solid var(--color-nes-yellow);
  box-shadow: 4px 4px 0 0 color-mix(in srgb, var(--color-nes-yellow) 30%, transparent);
}

.gg-resume__delete:hover,
.gg-resume__delete:focus-visible {
  transform: translate(-2px, -2px);
  outline: none;
  box-shadow: 6px 6px 0 0 var(--color-nes-yellow);
}

.gg-resume__modal-title {
  font-size: 10px;
  letter-spacing: 0.12em;
  color: var(--color-nes-yellow);
}

.gg-resume__hint {
  font-size: 8px;
  line-height: 1.8;
  letter-spacing: 0.08em;
  color: var(--color-nes-white);
}

.gg-resume__confirm-actions {
  display: flex;
  justify-content: flex-end;
  gap: 0.75rem;
  width: 100%;
}
</style>
