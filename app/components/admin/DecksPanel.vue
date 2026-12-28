<script setup lang="ts">
import { authErrorMessage } from '~/utils/pb-auth'
import { apiAdminDecks, apiSaveDeck, apiDeleteDeck } from '~/utils/admin-api'
import type { AdminDeck, DeckWriteDraft } from '~/utils/admin-api'
import { BADGE_CUSTOM_UI, BADGE_DEFAULT_UI, BTN_GHOST, BTN_OUTLINE, BTN_PRIMARY, INPUT_UI } from '~/utils/nes-ui'

// Admin → DECKS: every deck (system + players' custom decks). A system deck
// can be edited (name, description, questions per card, turns, difficulty,
// game type) or removed — the edit goes through PATCH /api/admin/decks/:id
// which keeps is_system / owner / slug untouched.
const DIFFICULTIES = ['all', 'easy', 'medium', 'hard'] as const
const GAME_TYPES = [
  { value: 'one-for-one', label: 'ONE FOR ONE' },
  { value: 'free-play', label: 'FREE PLAY' }
] as const

const decks = ref<AdminDeck[]>([])
const loading = ref(false)
const busyId = ref('')
const error = ref('')
const notice = ref('')
const editingId = ref('')

const form = reactive({
  name: '',
  description: '',
  questionsPerCard: 6,
  turns: 1,
  difficulty: 'all' as typeof DIFFICULTIES[number],
  gameType: 'one-for-one' as 'one-for-one' | 'free-play'
})

async function load() {
  loading.value = true
  error.value = ''
  try {
    decks.value = await apiAdminDecks()
  }
  catch (err) {
    error.value = authErrorMessage(err, 'Could not load decks.')
  }
  finally {
    loading.value = false
  }
}

function startEdit(deck: AdminDeck) {
  editingId.value = deck.recordId
  error.value = ''
  notice.value = ''
  form.name = deck.name
  form.description = deck.description
  form.questionsPerCard = deck.settings.questionsPerCard
  form.turns = deck.settings.turns
  form.difficulty = deck.settings.difficulty
  form.gameType = deck.settings.gameType
}

function cancelEdit() {
  editingId.value = ''
}

async function saveEdit(deck: AdminDeck) {
  if (busyId.value) return
  busyId.value = deck.recordId
  error.value = ''
  notice.value = ''
  try {
    const draft: DeckWriteDraft = {
      name: form.name,
      description: form.description,
      mode: deck.mode,
      settings: {
        ...deck.settings,
        questionsPerCard: Math.max(1, Math.round(Number(form.questionsPerCard) || 1)),
        turns: Math.max(1, Math.round(Number(form.turns) || 1)),
        difficulty: form.difficulty,
        gameType: form.gameType
      }
    }
    const updated = await apiSaveDeck(deck.recordId, draft)
    const index = decks.value.findIndex(row => row.recordId === deck.recordId)
    if (index >= 0) decks.value[index] = updated
    editingId.value = ''
    notice.value = `Deck "${updated.name}" saved.`
  }
  catch (err) {
    error.value = authErrorMessage(err, 'Could not save the deck.')
  }
  finally {
    busyId.value = ''
  }
}

async function removeDeck(deck: AdminDeck) {
  if (busyId.value) return
  const ok = typeof window !== 'undefined' && typeof window.confirm === 'function'
    ? window.confirm(`Delete deck "${deck.name}"? Its slots are deleted too.`)
    : true
  if (!ok) return
  busyId.value = deck.recordId
  error.value = ''
  notice.value = ''
  try {
    await apiDeleteDeck(deck.recordId)
    decks.value = decks.value.filter(row => row.recordId !== deck.recordId)
    if (editingId.value === deck.recordId) editingId.value = ''
    notice.value = `Deck "${deck.name}" deleted.`
  }
  catch (err) {
    error.value = authErrorMessage(err, 'Could not delete the deck.')
  }
  finally {
    busyId.value = ''
  }
}

onMounted(load)
</script>

<template>
  <div class="gg-admin-decks">
    <div class="gg-admin-decks__bar">
      <span class="gg-admin-decks__count font-pixel">{{ decks.length }} DECK{{ decks.length === 1 ? '' : 'S' }}</span>
      <UButton
        class="font-pixel"
        :ui="{ base: BTN_OUTLINE }"
        :label="loading ? 'LOADING…' : 'REFRESH'"
        :loading="loading"
        data-admin-decks-refresh
        @click="load"
      />
    </div>

    <p v-if="error" class="gg-admin-decks__error font-pixel" role="alert" data-admin-decks-error>
      {{ error }}
    </p>
    <p v-if="notice" class="gg-admin-decks__notice font-pixel" role="status" data-admin-decks-notice>
      {{ notice }}
    </p>

    <ul class="gg-admin-decks__list">
      <li v-for="deck in decks" :key="deck.recordId" class="gg-admin-decks__row" :data-admin-deck="deck.recordId">
        <div class="gg-admin-decks__head">
          <div class="gg-admin-decks__title-wrap">
            <p class="gg-admin-decks__name font-pixel">
              {{ deck.name }}
            </p>
            <div class="gg-admin-decks__badges">
              <UBadge
                :ui="deck.isSystem ? BADGE_DEFAULT_UI : BADGE_CUSTOM_UI"
                :label="deck.isSystem ? 'SYSTEM' : 'CUSTOM'"
              />
              <span class="gg-admin-decks__meta font-pixel">
                {{ deck.settings.questionsPerCard }} PER CARD · {{ deck.settings.turns }} TURN{{ deck.settings.turns === 1 ? '' : 'S' }}
                · {{ deck.settings.difficulty.toUpperCase() }} · {{ deck.settings.gameType === 'free-play' ? 'FREE PLAY' : 'ONE FOR ONE' }}
                <template v-if="deck.ownerEmail">
                  · {{ deck.ownerEmail }}
                </template>
              </span>
            </div>
            <p v-if="deck.description" class="gg-admin-decks__desc font-pixel">
              {{ deck.description }}
            </p>
          </div>
          <div class="gg-admin-decks__actions">
            <UButton
              class="font-pixel"
              :ui="{ base: BTN_PRIMARY }"
              :label="editingId === deck.recordId ? 'CLOSE' : 'EDIT'"
              :disabled="Boolean(busyId)"
              :data-admin-deck-edit="deck.recordId"
              @click="editingId === deck.recordId ? cancelEdit() : startEdit(deck)"
            />
            <UButton
              class="font-pixel"
              :ui="{ base: BTN_GHOST }"
              label="DELETE"
              :disabled="Boolean(busyId)"
              :data-admin-deck-delete="deck.recordId"
              @click="removeDeck(deck)"
            />
          </div>
        </div>

        <form v-if="editingId === deck.recordId" class="gg-admin-decks__form" @submit.prevent="saveEdit(deck)">
          <label class="gg-admin-decks__label font-pixel">
            NAME
            <UInput v-model="form.name" :ui="INPUT_UI" data-admin-deck-name />
          </label>
          <label class="gg-admin-decks__label font-pixel">
            DESCRIPTION
            <UInput v-model="form.description" :ui="INPUT_UI" data-admin-deck-description />
          </label>
          <div class="gg-admin-decks__form-row">
            <label class="gg-admin-decks__label font-pixel">
              QUESTIONS PER CARD
              <UInput v-model="form.questionsPerCard" type="number" min="1" :ui="INPUT_UI" data-admin-deck-per-card />
            </label>
            <label class="gg-admin-decks__label font-pixel">
              TURNS
              <UInput v-model="form.turns" type="number" min="1" :ui="INPUT_UI" data-admin-deck-turns />
            </label>
            <label class="gg-admin-decks__label font-pixel">
              DIFFICULTY
              <select v-model="form.difficulty" class="gg-admin-select font-pixel" data-admin-deck-difficulty>
                <option v-for="level in DIFFICULTIES" :key="level" :value="level">
                  {{ level.toUpperCase() }}
                </option>
              </select>
            </label>
            <label class="gg-admin-decks__label font-pixel">
              GAME TYPE
              <select v-model="form.gameType" class="gg-admin-select font-pixel" data-admin-deck-game-type>
                <option v-for="option in GAME_TYPES" :key="option.value" :value="option.value">
                  {{ option.label }}
                </option>
              </select>
            </label>
          </div>
          <div class="gg-admin-decks__form-actions">
            <UButton
              class="font-pixel"
              type="submit"
              :ui="{ base: BTN_PRIMARY }"
              :label="busyId === deck.recordId ? 'SAVING…' : 'SAVE DECK'"
              :loading="busyId === deck.recordId"
              :disabled="Boolean(busyId)"
              data-admin-deck-save
            />
            <UButton
              class="font-pixel"
              :ui="{ base: BTN_OUTLINE }"
              label="CANCEL"
              :disabled="Boolean(busyId)"
              data-admin-deck-cancel
              @click="cancelEdit"
            />
          </div>
        </form>
      </li>
    </ul>
  </div>
</template>

<style scoped>
.gg-admin-decks {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}

.gg-admin-decks__bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
}

.gg-admin-decks__count {
  font-size: 9px;
  letter-spacing: 0.1em;
  color: var(--color-nes-cyan);
}

.gg-admin-decks__error {
  margin: 0;
  font-size: 9px;
  line-height: 1.7;
  color: var(--color-nes-yellow);
}

.gg-admin-decks__notice {
  margin: 0;
  font-size: 9px;
  line-height: 1.7;
  color: var(--color-nes-cyan);
}

.gg-admin-decks__list {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.gg-admin-decks__row {
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
  padding: 0.65rem;
  border: 2px solid color-mix(in srgb, var(--color-nes-cyan) 30%, transparent);
}

.gg-admin-decks__head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.6rem;
}

.gg-admin-decks__title-wrap {
  min-width: 0;
}

.gg-admin-decks__name {
  margin: 0;
  font-size: 9px;
  letter-spacing: 0.06em;
  color: var(--color-nes-white);
  overflow-wrap: anywhere;
}

.gg-admin-decks__badges {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.4rem;
  margin-top: 0.4rem;
}

.gg-admin-decks__meta {
  font-size: 8px;
  letter-spacing: 0.05em;
  color: color-mix(in srgb, var(--color-nes-white) 65%, transparent);
}

.gg-admin-decks__desc {
  margin: 0.4rem 0 0;
  font-size: 8px;
  line-height: 1.8;
  color: color-mix(in srgb, var(--color-nes-white) 75%, transparent);
  overflow-wrap: anywhere;
}

.gg-admin-decks__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
}

.gg-admin-decks__form {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  padding-top: 0.5rem;
  border-top: 2px solid color-mix(in srgb, var(--color-nes-cyan) 25%, transparent);
}

.gg-admin-decks__form-row {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}

.gg-admin-decks__label {
  display: flex;
  flex: 1 1 8rem;
  flex-direction: column;
  gap: 0.35rem;
  font-size: 8px;
  letter-spacing: 0.1em;
  color: var(--color-nes-cyan);
}

.gg-admin-decks__form-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
}

.gg-admin-select {
  font-family: inherit;
  font-size: 9px;
  padding: 0.5rem;
  min-height: 2.75rem;
  border-radius: 0;
  border: 2px solid var(--color-nes-cyan);
  background: var(--color-nes-black);
  color: var(--color-nes-yellow);
}
</style>
