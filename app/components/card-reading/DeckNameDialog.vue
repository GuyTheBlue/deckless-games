<script setup lang="ts">
import {
  MAX_DECK_DESCRIPTION,
  MAX_DECK_NAME,
  customDeckNameTaken,
  defaultDeckNameTaken,
  normaliseDeckDescription,
  normaliseDeckName
} from '~~/layers/trivia/app/utils/card-reading-settings'
import type { CardReadingDeck, DeckForm } from '~~/layers/trivia/app/utils/card-reading-settings'
import { BTN_GHOST, BTN_PRIMARY, INPUT_UI, MODAL_UI } from '~/utils/nes-ui'

// Name + description dialog for the deck flow:
//   new  — "MAKE YOUR OWN" template card: start from the game's defaults.
//   copy — duplicate a template (or a saved deck): starts from ITS settings.
// Both emit the cleaned form; the setup screen owns saving. UModal renders
// through a Teleport, so in tests the fields are reached through document.body.
const open = defineModel<boolean>('open', { default: false })

const props = withDefaults(defineProps<{
  mode?: 'new' | 'copy'
  /** The deck list — used to catch name clashes before a deck is saved. */
  decks?: CardReadingDeck[]
  /** Seed name (copy: "<source> COPY"). */
  name?: string
  /** Seed description (copy: the source's description). */
  description?: string
}>(), {
  mode: 'new',
  decks: () => [],
  name: '',
  description: ''
})

const emit = defineEmits<{
  /** SAVE/COPY was pressed: the cleaned name + description to save under. */
  save: [form: DeckForm]
}>()

const draftName = ref('')
const draftDescription = ref('')

// A fresh dialog every time it opens — the draft never survives a close.
watch(open, (isOpen) => {
  if (!isOpen) return
  draftName.value = props.name
  draftDescription.value = props.description
}, { immediate: true })

const cleanName = computed(() => normaliseDeckName(draftName.value))
const cleanDescription = computed(() => normaliseDeckDescription(draftDescription.value))
/** A custom deck may not shadow a hard default's name. */
const shadowsDefault = computed(() => defaultDeckNameTaken(props.decks, cleanName.value))
/** Saving this name replaces an existing custom deck (custom ids come from the name). */
const replacesCustom = computed(() => customDeckNameTaken(props.decks, cleanName.value))
/**
 * A COPY must be a NEW deck: copying onto an existing custom deck's name is
 * not "a copy", it is an overwrite — refuse the name so the copy can never
 * replace the player's existing deck.
 */
const copyClash = computed(() => props.mode === 'copy' && replacesCustom.value)
const valid = computed(() => cleanName.value.length > 0 && !shadowsDefault.value && !copyClash.value)

function save() {
  if (!valid.value) return
  emit('save', { name: cleanName.value, description: cleanDescription.value })
  open.value = false
}

function cancel() {
  open.value = false
}
</script>

<template>
  <UModal v-model:open="open" :ui="MODAL_UI">
    <template #header>
      <h2 class="gg-name__title font-pixel">
        {{ mode === 'copy' ? 'COPY DECK' : 'NEW DECK' }}
      </h2>
    </template>

    <template #body>
      <div class="gg-name__body">
        <p class="gg-name__hint font-pixel">
          {{ mode === 'copy'
            ? 'A HARD DEFAULT CANNOT BE ALTERED. YOUR COPY STARTS FROM ITS SETTINGS AND IS FULLY EDITABLE.'
            : 'START FROM SCRATCH WITH THE GAME\'S DEFAULT SETTINGS.' }}
        </p>

        <label class="gg-name__label font-pixel" for="gg-name-input">DECK NAME</label>
        <UInput
          id="gg-name-input"
          v-model="draftName"
          class="gg-name__field"
          :ui="INPUT_UI"
          :maxlength="MAX_DECK_NAME"
          placeholder="DECK NAME"
          aria-label="Deck name (new)"
          autocomplete="off"
          @keyup.enter="save"
        />

        <label class="gg-name__label font-pixel" for="gg-name-desc-input">DESCRIPTION (OPTIONAL)</label>
        <UInput
          id="gg-name-desc-input"
          v-model="draftDescription"
          class="gg-name__field"
          :ui="INPUT_UI"
          :maxlength="MAX_DECK_DESCRIPTION"
          placeholder="E.G. SEASON 1-3, HARD QUESTIONS"
          aria-label="Deck description (new)"
          autocomplete="off"
          @keyup.enter="save"
        />

        <p v-if="shadowsDefault" class="gg-name__warn font-pixel" data-name-clash>
          THAT NAME BELONGS TO A HARD DEFAULT DECK — PICK ANOTHER.
        </p>
        <p v-else-if="copyClash" class="gg-name__warn font-pixel" data-name-replace>
          A DECK WITH THAT NAME ALREADY EXISTS — PICK ANOTHER. A COPY IS A NEW DECK.
        </p>
        <p v-else-if="replacesCustom" class="gg-name__warn font-pixel" data-name-replace>
          A DECK WITH THAT NAME ALREADY EXISTS — SAVING REPLACES IT.
        </p>
      </div>
    </template>

    <template #footer>
      <div class="gg-name__actions">
        <UButton
          class="gg-name__cancel font-pixel"
          :ui="{ base: BTN_GHOST }"
          label="CANCEL"
          @click="cancel"
        />
        <UButton
          class="gg-name__save font-pixel"
          :ui="{ base: BTN_PRIMARY }"
          :label="mode === 'copy' ? 'COPY' : 'SAVE'"
          :disabled="!valid"
          @click="save"
        />
      </div>
    </template>
  </UModal>
</template>

<style scoped>
.gg-name__body {
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
}

.gg-name__title {
  font-size: 11px;
  letter-spacing: 0.1em;
  color: var(--color-nes-yellow);
}

.gg-name__label {
  font-size: 8px;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  color: var(--color-nes-cyan);
}

.gg-name__hint {
  font-size: 8px;
  line-height: 1.8;
  letter-spacing: 0.06em;
  color: color-mix(in srgb, var(--color-nes-white) 70%, transparent);
}

.gg-name__warn {
  font-size: 8px;
  line-height: 1.8;
  letter-spacing: 0.08em;
  color: var(--color-nes-yellow);
}

.gg-name__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  justify-content: flex-end;
}
</style>
