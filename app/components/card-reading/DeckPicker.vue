<script setup lang="ts">
import {
  deckSummary,
  deckTags,
  filterDecks
} from '~~/layers/trivia/app/utils/card-reading-settings'
import type { CardReadingDeck, DeckForm } from '~~/layers/trivia/app/utils/card-reading-settings'
import {
  BADGE_ACTIVE_UI,
  BADGE_CUSTOM_UI,
  BADGE_DEFAULT_UI,
  BADGE_TAG_UI,
  BTN_OUTLINE,
  BTN_PRIMARY,
  CARD_UI,
  INPUT_UI
} from '~/utils/nes-ui'

// Template selection — the first screen of the deck flow: one card per
// template (the hard defaults that ship with the game) and per saved deck,
// plus a MAKE YOUR OWN card that starts one from scratch. Tapping a card
// OPENS it (the setup screen flips to the deck card view); nothing is dealt
// from here. The list is narrowed by TAG and searched by name/description —
// never by a game type (there is one game).
const props = withDefaults(defineProps<{
  /** Templates: hard defaults first, then the player's saved decks. */
  decks?: CardReadingDeck[]
  /** Id of the deck the table is on (null = none yet). */
  activeDeckId?: string | null
}>(), {
  decks: () => [],
  activeDeckId: null
})

const emit = defineEmits<{
  /** A template card was tapped: open it as the deck card view. */
  pick: [id: string]
  /** MAKE YOUR OWN: save the game's defaults under this name, then edit. */
  'new-deck': [form: DeckForm]
}>()

/** Tag the list is narrowed to (null = every deck). */
const tagFilter = ref<string | null>(null)
const search = ref('')

/** Every tag a deck carries — the filter chips (never a game type). */
const tagOptions = computed(() => {
  const seen = new Set<string>()
  for (const deck of props.decks) for (const tag of deckTags(deck)) seen.add(tag)
  return [...seen].sort()
})

const visibleDecks = computed(() => filterDecks(props.decks, { tag: tagFilter.value, search: search.value }))

/**
 * The list in two clearly labelled groups: the SYSTEM decks (hard defaults
 * that ship with the game) and YOUR DECKS (the player's own saved decks).
 * An empty group is not rendered, so a filter that hides them all leaves no
 * orphan heading.
 */
const deckGroups = computed(() => [
  { key: 'system', label: 'SYSTEM DECKS', decks: visibleDecks.value.filter(deck => deck.isDefault) },
  { key: 'custom', label: 'YOUR DECKS', decks: visibleDecks.value.filter(deck => !deck.isDefault) }
].filter(group => group.decks.length > 0))

const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC']

/** "HARD DEFAULT · SHIPS WITH THE GAME" / "SAVED 27 DEC 2026" / "NOT SAVED YET". */
function deckMeta(deck: CardReadingDeck): string {
  if (deck.isDefault) return 'HARD DEFAULT · SHIPS WITH THE GAME'
  const stamp = deck.updatedAt ?? 0
  if (!stamp) return 'NOT SAVED YET'
  const date = new Date(stamp)
  return `SAVED ${date.getDate()} ${MONTHS[date.getMonth()]} ${date.getFullYear()}`
}

const newDialog = ref(false)

function openNew() {
  newDialog.value = true
}

function createDeck(form: DeckForm) {
  emit('new-deck', form)
}
</script>

<template>
  <section class="gg-pick" aria-label="Deck templates">
    <div class="gg-pick__head">
      <h2 class="gg-pick__heading font-pixel">
        PICK A TEMPLATE
      </h2>
      <UInput
        id="gg-pick-search"
        v-model="search"
        class="gg-pick__search"
        placeholder="SEARCH DECKS"
        :ui="INPUT_UI"
        aria-label="Search decks"
        autocomplete="off"
      />
    </div>

    <div v-if="tagOptions.length > 1" class="gg-pick__tagfilter" role="group" aria-label="Filter decks by tag">
      <UButton
        class="gg-pick__chip font-pixel"
        data-deck-tag-filter="all"
        :ui="{ base: (tagFilter === null ? `gg-pick__chip--on ${BTN_PRIMARY}` : BTN_OUTLINE) }"
        label="ALL"
        :aria-pressed="tagFilter === null"
        @click="tagFilter = null"
      />
      <UButton
        v-for="tag in tagOptions"
        :key="tag"
        class="gg-pick__chip font-pixel"
        :data-deck-tag-filter="tag"
        :ui="{ base: tagFilter === tag ? `gg-pick__chip--on ${BTN_PRIMARY}` : BTN_OUTLINE }"
        :label="tag.toUpperCase()"
        :aria-pressed="tagFilter === tag"
        @click="tagFilter = tagFilter === tag ? null : tag"
      />
    </div>

    <template v-if="visibleDecks.length">
      <section
        v-for="group in deckGroups"
        :key="group.key"
        class="gg-pick__group"
        :data-deck-group="group.key"
      >
        <h3 class="gg-pick__group-heading font-pixel">
          {{ group.label }}
        </h3>
        <ul class="gg-pick__grid">
          <li v-for="deck in group.decks" :key="deck.id">
            <UCard
              :ui="CARD_UI"
              class="gg-pick__card"
              :class="{
                'gg-pick__card--active': deck.id === activeDeckId,
                'gg-pick__card--default': deck.isDefault,
                'gg-pick__card--custom': !deck.isDefault
              }"
              :data-deck="deck.id"
            >
              <button
                type="button"
                class="gg-pick__open"
                :aria-label="`Open ${deck.name}`"
                @click="emit('pick', deck.id)"
              >
                <span class="gg-pick__top">
                  <span class="gg-pick__name font-pixel">{{ deck.name.toUpperCase() }}</span>
                  <span class="gg-pick__badges">
                    <UBadge :ui="deck.isDefault ? BADGE_DEFAULT_UI : BADGE_CUSTOM_UI">
                      {{ deck.isDefault ? 'DEFAULT' : 'CUSTOM' }}
                    </UBadge>
                    <UBadge v-if="deck.id === activeDeckId" :ui="BADGE_ACTIVE_UI">
                      ACTIVE
                    </UBadge>
                  </span>
                </span>

                <span v-if="deck.description" class="gg-pick__desc font-pixel">{{ deck.description }}</span>

                <span class="gg-pick__tags">
                  <UBadge
                    v-for="tag in deckTags(deck)"
                    :key="tag"
                    class="gg-pick__tag"
                    :ui="BADGE_TAG_UI"
                  >
                    {{ tag }}
                  </UBadge>
                  <UBadge v-if="deck.mode === 'multiple-choice'" class="gg-pick__mode" :ui="BADGE_TAG_UI">
                    MULTIPLE CHOICE PAGE
                  </UBadge>
                </span>

                <span class="gg-pick__summary font-pixel">{{ deckSummary(deck) }}</span>
                <span class="gg-pick__meta font-pixel">{{ deckMeta(deck) }}</span>
                <span class="gg-pick__go font-pixel" aria-hidden="true">OPEN ›</span>
              </button>
            </UCard>
          </li>
        </ul>
      </section>
    </template>

    <p v-else class="gg-pick__empty font-pixel" data-decks-empty>
      NO TEMPLATES MATCH THIS SEARCH.
    </p>

    <UCard :ui="CARD_UI" class="gg-pick__card gg-pick__card--new">
      <button
        type="button"
        class="gg-pick__open"
        aria-label="Make your own deck"
        @click="openNew"
      >
        <span class="gg-pick__name font-pixel">MAKE YOUR OWN</span>
        <span class="gg-pick__desc font-pixel">
          START FROM SCRATCH — NAME IT, THEN SET THE QUESTIONS, PLAYERS AND GAME STYLE.
        </span>
        <span class="gg-pick__go font-pixel" aria-hidden="true">NEW DECK ›</span>
      </button>
    </UCard>

    <CardReadingDeckNameDialog
      v-model:open="newDialog"
      mode="new"
      :decks="decks"
      @save="createDeck"
    />
  </section>
</template>

<style scoped>
.gg-pick {
  display: flex;
  flex-direction: column;
  gap: 0.9rem;
  width: 100%;
  max-width: 48rem;
  margin: 0 auto;
}

.gg-pick__head {
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
}

.gg-pick__heading {
  font-size: clamp(0.7rem, 3.2vw, 0.85rem);
  letter-spacing: 0.14em;
  color: var(--color-nes-yellow);
}

.gg-pick__tagfilter {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
}

.gg-pick__grid {
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.gg-pick__group {
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
}

.gg-pick__group-heading {
  padding-bottom: 0.35rem;
  font-size: 9px;
  letter-spacing: 0.14em;
  color: var(--color-nes-cyan);
  border-bottom: 2px solid color-mix(in srgb, var(--color-nes-cyan) 35%, transparent);
}

/* A SYSTEM deck (the game's own templates): dashed, muted cyan. */
.gg-pick__card--default {
  border-style: dashed;
  border-color: color-mix(in srgb, var(--color-nes-cyan) 55%, transparent);
}

/* One of YOUR OWN decks: solid, bright white border — drops off the system list. */
.gg-pick__card--custom {
  border-style: solid;
  border-color: var(--color-nes-white);
  background: color-mix(in srgb, var(--color-nes-blue) 35%, var(--color-nes-black));
}

/* The active deck wins on top of either group's border. */
.gg-pick__card--active {
  border-style: solid;
  border-color: var(--color-nes-yellow);
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--color-nes-yellow) 55%, transparent);
}

.gg-pick__card--new {
  border-style: dashed;
  border-color: var(--color-nes-yellow);
}

/* The whole card is the tap target: one button, no nested controls. */
.gg-pick__open {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.4rem;
  width: 100%;
  padding: 0;
  text-align: left;
  color: inherit;
  background: transparent;
  border: 0;
  cursor: pointer;
}

.gg-pick__open:hover .gg-pick__name,
.gg-pick__open:focus-visible .gg-pick__name {
  color: var(--color-nes-cyan);
}

.gg-pick__open:focus-visible {
  outline: 2px solid var(--color-nes-yellow);
  outline-offset: 3px;
}

.gg-pick__top {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.4rem;
  width: 100%;
}

.gg-pick__name {
  font-size: 9px;
  letter-spacing: 0.06em;
  color: var(--color-nes-yellow);
}

.gg-pick__badges {
  display: inline-flex;
  flex-wrap: wrap;
  gap: 0.25rem;
}

.gg-pick__desc {
  font-size: 8px;
  line-height: 1.7;
  letter-spacing: 0.05em;
  color: var(--color-nes-white);
}

.gg-pick__tags {
  display: flex;
  flex-wrap: wrap;
  gap: 0.25rem;
}

.gg-pick__summary {
  font-size: 8px;
  letter-spacing: 0.06em;
  color: var(--color-nes-white);
}

.gg-pick__meta {
  font-size: 8px;
  letter-spacing: 0.06em;
  color: color-mix(in srgb, var(--color-nes-cyan) 75%, transparent);
}

.gg-pick__go {
  align-self: flex-end;
  font-size: 8px;
  letter-spacing: 0.1em;
  color: var(--color-nes-cyan);
}

.gg-pick__empty {
  font-size: 8px;
  letter-spacing: 0.08em;
  color: var(--color-nes-yellow);
}

@media (min-width: 768px) {
  .gg-pick__head {
    flex-direction: row;
    align-items: center;
    justify-content: space-between;
  }

  .gg-pick__search {
    max-width: 16rem;
  }

  .gg-pick__grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    align-items: stretch;
  }
}
</style>
