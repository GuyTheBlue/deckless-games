<script setup lang="ts">
// UInput + a show/hide password toggle (eye icon in the #trailing slot).
// Ported from tappdraw's login/register pages: the field type flips between
// 'password' and 'text'. Wrapping it here keeps the four password fields on
// /login, /register and /reset-password identical.
import { INPUT_UI } from '~/utils/nes-ui'

// Attributes (id, name, placeholder, data-* …) go straight to the inner
// <input>, exactly as they did when these pages used UInput directly.
defineOptions({ inheritAttrs: false })

const props = defineProps<{
  modelValue: string
  disabled?: boolean
}>()

const emit = defineEmits<{
  (e: 'update:modelValue', value: string): void
}>()

const shown = ref(false)
</script>

<template>
  <UInput
    :model-value="props.modelValue"
    :type="shown ? 'text' : 'password'"
    :disabled="props.disabled"
    :ui="INPUT_UI"
    class="gg-auth__field"
    v-bind="$attrs"
    @update:model-value="emit('update:modelValue', $event)"
  >
    <template #trailing>
      <button
        type="button"
        class="gg-pw-toggle font-pixel"
        data-password-toggle
        :data-shown="shown ? 'true' : 'false'"
        :aria-label="shown ? 'Hide password' : 'Show password'"
        :aria-pressed="shown"
        :disabled="props.disabled"
        @click="shown = !shown"
      >
        <!-- Eye (shown = hidden) -->
        <svg
          v-if="!shown"
          class="gg-pw-toggle__icon"
          viewBox="0 0 24 24"
          width="16"
          height="16"
          aria-hidden="true"
          focusable="false"
        >
          <path
            fill="currentColor"
            d="M12 5C6.5 5 2.7 8.6 1 12c1.7 3.4 5.5 7 11 7s9.3-3.6 11-7c-1.7-3.4-5.5-7-11-7Zm0 11a4 4 0 1 1 0-8 4 4 0 0 1 0 8Zm0-2.2a1.8 1.8 0 1 0 0-3.6 1.8 1.8 0 0 0 0 3.6Z"
          />
        </svg>
        <!-- Eye with slash (shown = visible) -->
        <svg
          v-else
          class="gg-pw-toggle__icon"
          viewBox="0 0 24 24"
          width="16"
          height="16"
          aria-hidden="true"
          focusable="false"
        >
          <path
            fill="currentColor"
            d="M3.3 2 2 3.3l3.1 3.1C2.9 8 1.6 10 1 12c1.7 3.4 5.5 7 11 7 1.8 0 3.4-.4 4.9-1.1L20 21l1.3-1.3L3.3 2ZM12 16a4 4 0 0 1-3.9-4.9l1.6 1.6a1.8 1.8 0 0 0 2.4 2.4l1.6 1.6c-.5.2-1.1.3-1.7.3Zm0-11c5.5 0 9.3 3.6 11 7-.6 1.3-1.6 2.6-2.8 3.7l-2-2c.3-.3.6-.6.8-1a4 4 0 0 0-5.3-5.3L12.5 5c-.2 0-.3 0-.5 0Z"
          />
        </svg>
      </button>
    </template>
  </UInput>
</template>

<style scoped>
.gg-pw-toggle {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  padding: 0;
  background: transparent;
  border: 0;
  color: var(--color-nes-cyan);
  cursor: pointer;
}

.gg-pw-toggle:hover,
.gg-pw-toggle:focus-visible {
  color: var(--color-nes-yellow);
  outline: none;
}

.gg-pw-toggle:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

.gg-pw-toggle__icon {
  display: block;
}
</style>
