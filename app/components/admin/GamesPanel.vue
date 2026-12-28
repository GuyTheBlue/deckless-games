<script setup lang="ts">
import { authErrorMessage } from '~/utils/pb-auth'
import { apiAdminSessions, apiAdminResults } from '~/utils/admin-api'
import type { AdminResultSummary, AdminSessionSummary } from '~/utils/admin-api'
import { BADGE_CUSTOM_UI, BADGE_DEFAULT_UI, BTN_OUTLINE } from '~/utils/nes-ui'

// Admin → GAMES: every player's game sessions (the newest 200) and finished
// results (the newest 200), so the operator can see what is being played.
const sessions = ref<AdminSessionSummary[]>([])
const results = ref<AdminResultSummary[]>([])
const loading = ref(false)
const error = ref('')

async function load() {
  loading.value = true
  error.value = ''
  try {
    const [loadedSessions, loadedResults] = await Promise.all([apiAdminSessions(), apiAdminResults()])
    sessions.value = loadedSessions
    results.value = loadedResults
  }
  catch (err) {
    error.value = authErrorMessage(err, 'Could not load games.')
  }
  finally {
    loading.value = false
  }
}

function shortDate(value: string): string {
  if (!value) return '—'
  const time = Date.parse(value)
  if (!Number.isFinite(time)) return value
  return new Date(time).toISOString().slice(0, 16).replace('T', ' ')
}

function durationText(seconds: number): string {
  if (!seconds || seconds < 0) return '—'
  const mins = Math.floor(seconds / 60)
  const secs = Math.floor(seconds % 60)
  return `${mins}m ${String(secs).padStart(2, '0')}s`
}

onMounted(load)
</script>

<template>
  <div class="gg-admin-games">
    <div class="gg-admin-games__bar">
      <span class="gg-admin-games__count font-pixel">{{ sessions.length }} SESSION{{ sessions.length === 1 ? '' : 'S' }} · {{ results.length }} RESULT{{ results.length === 1 ? '' : 'S' }}</span>
      <UButton
        class="font-pixel"
        :ui="{ base: BTN_OUTLINE }"
        :label="loading ? 'LOADING…' : 'REFRESH'"
        :loading="loading"
        data-admin-games-refresh
        @click="load"
      />
    </div>

    <p v-if="error" class="gg-admin-games__error font-pixel" role="alert" data-admin-games-error>
      {{ error }}
    </p>

    <h2 class="gg-admin-games__heading font-pixel">
      &gt; GAME SESSIONS
    </h2>
    <p v-if="!loading && !sessions.length" class="gg-admin-games__empty font-pixel">
      NO GAME SESSIONS YET.
    </p>
    <ul class="gg-admin-games__list">
      <li v-for="session in sessions" :key="session.id" class="gg-admin-games__row" :data-admin-session="session.id">
        <div class="gg-admin-games__line">
          <UBadge :ui="session.status === 'finished' ? BADGE_CUSTOM_UI : BADGE_DEFAULT_UI" :label="session.status.toUpperCase()" />
          <span class="gg-admin-games__deck font-pixel">{{ session.deckName }}</span>
          <span class="gg-admin-games__muted font-pixel">{{ session.gameType === 'free-play' ? 'FREE PLAY' : 'ONE FOR ONE' }}</span>
        </div>
        <p class="gg-admin-games__meta font-pixel">
          {{ session.ownerEmail || session.ownerName || 'unknown player' }} · TURN {{ session.currentTurn }}/{{ session.turnsPlanned }}
          · {{ session.questionsPerCard }} PER CARD · {{ shortDate(session.startedAt) }}
        </p>
      </li>
    </ul>

    <h2 class="gg-admin-games__heading font-pixel">
      &gt; FINISHED GAMES
    </h2>
    <p v-if="!loading && !results.length" class="gg-admin-games__empty font-pixel">
      NO FINISHED GAMES YET.
    </p>
    <ul class="gg-admin-games__list">
      <li v-for="result in results" :key="result.id" class="gg-admin-games__row" :data-admin-result="result.id">
        <div class="gg-admin-games__line">
          <UBadge :ui="BADGE_CUSTOM_UI" label="FINISHED" />
          <span class="gg-admin-games__deck font-pixel">{{ result.deckName }}</span>
          <span class="gg-admin-games__muted font-pixel">{{ result.gameType === 'free-play' ? 'FREE PLAY' : 'ONE FOR ONE' }}</span>
        </div>
        <p class="gg-admin-games__meta font-pixel">
          {{ result.ownerEmail || 'unknown player' }} · ✓ {{ result.correct }} · ✗ {{ result.wrong }} · — {{ result.unanswered }}
          · {{ result.turnsPlayed }} TURN{{ result.turnsPlayed === 1 ? '' : 'S' }} · {{ durationText(result.durationSeconds) }}
          · {{ shortDate(result.finishedAt) }}
        </p>
        <p v-if="result.players.length" class="gg-admin-games__seats font-pixel">
          {{ result.players.map(seat => `${seat.name} (${seat.correct}/${seat.asked})`).join(' · ') }}
        </p>
      </li>
    </ul>
  </div>
</template>

<style scoped>
.gg-admin-games {
  display: flex;
  flex-direction: column;
  gap: 0.65rem;
}

.gg-admin-games__bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
}

.gg-admin-games__count {
  font-size: 9px;
  letter-spacing: 0.08em;
  color: var(--color-nes-cyan);
}

.gg-admin-games__error {
  margin: 0;
  font-size: 9px;
  line-height: 1.7;
  color: var(--color-nes-yellow);
}

.gg-admin-games__heading {
  margin: 0.5rem 0 0;
  font-size: 9px;
  letter-spacing: 0.15em;
  color: var(--color-nes-yellow);
}

.gg-admin-games__empty {
  margin: 0;
  font-size: 8px;
  letter-spacing: 0.1em;
  color: color-mix(in srgb, var(--color-nes-white) 60%, transparent);
}

.gg-admin-games__list {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.gg-admin-games__row {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
  padding: 0.65rem;
  border: 2px solid color-mix(in srgb, var(--color-nes-cyan) 30%, transparent);
}

.gg-admin-games__line {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.4rem;
}

.gg-admin-games__deck {
  font-size: 9px;
  letter-spacing: 0.06em;
  color: var(--color-nes-white);
}

.gg-admin-games__muted {
  font-size: 8px;
  letter-spacing: 0.05em;
  color: color-mix(in srgb, var(--color-nes-white) 60%, transparent);
}

.gg-admin-games__meta {
  margin: 0;
  font-size: 8px;
  line-height: 1.8;
  letter-spacing: 0.04em;
  color: color-mix(in srgb, var(--color-nes-white) 78%, transparent);
  overflow-wrap: anywhere;
}

.gg-admin-games__seats {
  margin: 0;
  font-size: 8px;
  line-height: 1.8;
  letter-spacing: 0.04em;
  color: var(--color-nes-cyan);
  overflow-wrap: anywhere;
}
</style>
