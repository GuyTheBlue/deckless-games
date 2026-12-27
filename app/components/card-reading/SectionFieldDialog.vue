<script setup lang="ts">
import { BTN_GHOST, BTN_PRIMARY, INPUT_UI, MODAL_UI } from '~/utils/nes-ui'

// One-field section dialog for the deck card: the TITLE card (deck name) and
// the DESCRIPTION card both open one of these. The value is a model owned by
// the deck card (it also holds the validation error), so the dialog stays a
// dumb field + SAVE. UModal teleports to body — tests reach the field through
// the document.
const open = defineModel<boolean>('open', { default: false })
const value = defineModel<string>('value', { default: '' })

withDefaults(defineProps<{
  /** Dialog heading, e.g. "DECK TITLE". */
  heading: string
  /** Field label above the input. */
  label: string
  placeholder?: string
  maxlength?: number
  /** One-line explanation under the field. */
  hint?: string
  /** Where the input sits in the document (tests + <label for>). */
  inputId?: string
  /** Blocking validation message — SAVE is disabled while it is set. */
  error?: string
  /** Accessible name for the field. */
  ariaLabel?: string
}>(), {
  placeholder: '',
  maxlength: 60,
  hint: '',
  inputId: 'gg-section-input',
  error: '',
  ariaLabel: ''
})

const emit = defineEmits<{
  /** SAVE was pressed and the field passes validation. */
  save: []
}>()

function save() {
  emit('save')
}

function cancel() {
  open.value = false
}
</script>

<template>
  <UModal v-model:open="open" :ui="MODAL_UI">
    <template #header>
      <h2 class="gg-fldlg__title font-pixel">
        {{ heading }}
      </h2>
    </template>

    <template #body>
      <div class="gg-fldlg__body">
        <label class="gg-fldlg__label font-pixel" :for="inputId">{{ label }}</label>
        <UInput
          :id="inputId"
          v-model="value"
          class="gg-fldlg__input"
          :ui="INPUT_UI"
          :placeholder="placeholder"
          :maxlength="maxlength"
          :aria-label="ariaLabel || label"
          autocomplete="off"
          @keyup.enter="save"
        />
        <p v-if="hint" class="gg-fldlg__hint font-pixel">
          {{ hint }}
        </p>
        <p v-if="error" class="gg-fldlg__error font-pixel" data-field-error>
          {{ error }}
        </p>
      </div>
    </template>

    <template #footer>
      <div class="gg-fldlg__actions">
        <UButton
          class="gg-fldlg__cancel font-pixel"
          :ui="{ base: BTN_GHOST }"
          label="CANCEL"
          @click="cancel"
        />
        <UButton
          class="gg-fldlg__save font-pixel"
          :ui="{ base: BTN_PRIMARY }"
          label="SAVE"
          :disabled="Boolean(error)"
          @click="save"
        />
      </div>
    </template>
  </UModal>
</template>

<style scoped>
.gg-fldlg__body {
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
}

.gg-fldlg__title {
  font-size: 11px;
  letter-spacing: 0.1em;
  color: var(--color-nes-yellow);
}

.gg-fldlg__label {
  font-size: 8px;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  color: var(--color-nes-cyan);
}

.gg-fldlg__hint {
  font-size: 8px;
  line-height: 1.8;
  letter-spacing: 0.06em;
  color: color-mix(in srgb, var(--color-nes-white) 70%, transparent);
}

.gg-fldlg__error {
  font-size: 8px;
  line-height: 1.8;
  letter-spacing: 0.08em;
  color: var(--color-nes-yellow);
}

.gg-fldlg__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  justify-content: flex-end;
}
</style>
