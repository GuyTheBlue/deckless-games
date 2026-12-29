<script setup lang="ts">
// Password strength meter + requirement checklist + "suggest a strong
// password" button. Ported from tappdraw's SharedPasswordHelper.vue; the
// layout and copy stay, the skin uses the deckless-games NES tokens (no design
// tokens touched — component-local classes only).
import { usePasswordStrength } from '~/composables/usePasswordStrength'
import { BTN_OUTLINE } from '~/utils/nes-ui'

const props = defineProps<{
  modelValue: string
}>()

const emit = defineEmits<{
  (e: 'update:modelValue', value: string): void
}>()

const { requirements, getScore, suggestPassword } = usePasswordStrength()

const score = computed(() => getScore(props.modelValue))

const tone = computed(() => {
  if (score.value === 0) return 'empty'
  if (score.value <= 2) return 'weak'
  if (score.value <= 4) return 'moderate'
  return 'strong'
})

const labelText = computed(() => {
  if (score.value === 0) return 'ENTER A PASSWORD'
  if (score.value <= 2) return 'WEAK'
  if (score.value <= 4) return 'MODERATE'
  return 'STRONG'
})

function handleSuggest() {
  // If the password is already strong, pass an empty string to generate a fresh, random strong password
  const base = score.value >= requirements.length ? '' : props.modelValue
  emit('update:modelValue', suggestPassword(base))
}
</script>

<template>
  <div class="gg-pw" data-pw-helper>
    <div class="gg-pw__header font-pixel">
      <span class="gg-pw__caption">STRENGTH:</span>
      <span class="gg-pw__label" :class="`gg-pw__label--${tone}`" data-pw-label>{{ labelText }}</span>
    </div>

    <div
      class="gg-pw__meter"
      data-pw-meter
      role="meter"
      :aria-valuenow="score"
      :aria-valuemin="0"
      :aria-valuemax="requirements.length"
      :aria-label="`Password strength: ${labelText}`"
    >
      <span
        v-for="i in requirements.length"
        :key="i"
        class="gg-pw__bar"
        :class="i <= score ? `gg-pw__bar--${tone}` : 'gg-pw__bar--off'"
      />
    </div>

    <ul class="gg-pw__list">
      <li
        v-for="req in requirements"
        :key="req.id"
        class="gg-pw__req font-pixel"
        :class="req.test(modelValue) ? 'gg-pw__req--met' : 'gg-pw__req--unmet'"
        :data-pw-req="req.id"
        :data-met="req.test(modelValue) ? 'true' : 'false'"
      >
        <span class="gg-pw__mark" aria-hidden="true">{{ req.test(modelValue) ? '■' : '□' }}</span>
        <span>{{ req.label }}</span>
      </li>
    </ul>

    <div class="gg-pw__actions">
      <p class="gg-pw__hint font-pixel">
        STUCK? LET US BUILD A STRONG KEY:
      </p>
      <UButton
        type="button"
        class="gg-pw__suggest font-pixel"
        data-pw-suggest
        :ui="{ base: BTN_OUTLINE }"
        label="SUGGEST STRONG PASSWORD"
        @click="handleSuggest"
      />
    </div>
  </div>
</template>

<style scoped>
.gg-pw {
  margin-top: 0.5rem;
  padding: 0.6rem;
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  border: 2px solid color-mix(in srgb, var(--color-nes-cyan) 35%, transparent);
  background: color-mix(in srgb, var(--color-nes-black) 70%, transparent);
}

.gg-pw__header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: 8px;
  letter-spacing: 0.1em;
}

.gg-pw__caption {
  color: color-mix(in srgb, var(--color-nes-white) 65%, transparent);
}

.gg-pw__label--empty {
  color: color-mix(in srgb, var(--color-nes-white) 55%, transparent);
}

.gg-pw__label--weak {
  color: var(--color-nes-yellow);
}

.gg-pw__label--moderate {
  color: var(--color-nes-cyan);
}

.gg-pw__label--strong {
  color: var(--color-nes-white);
}

.gg-pw__meter {
  display: flex;
  gap: 2px;
  height: 8px;
  width: 100%;
  background: color-mix(in srgb, var(--color-nes-white) 12%, transparent);
}

.gg-pw__bar {
  flex: 1;
  height: 100%;
  transition: background-color 200ms linear;
}

.gg-pw__bar--off {
  background: transparent;
}

.gg-pw__bar--weak {
  background: var(--color-nes-yellow);
}

.gg-pw__bar--moderate {
  background: var(--color-nes-cyan);
}

.gg-pw__bar--strong {
  background: var(--color-nes-white);
}

.gg-pw__list {
  margin: 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
}

.gg-pw__req {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  font-size: 8px;
  line-height: 1.5;
  letter-spacing: 0.04em;
}

.gg-pw__req--met {
  color: var(--color-nes-cyan);
}

.gg-pw__req--unmet {
  color: color-mix(in srgb, var(--color-nes-white) 45%, transparent);
}

.gg-pw__mark {
  font-size: 8px;
  flex: 0 0 auto;
}

.gg-pw__actions {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
  padding-top: 0.5rem;
  border-top: 2px solid color-mix(in srgb, var(--color-nes-cyan) 20%, transparent);
}

.gg-pw__hint {
  margin: 0;
  font-size: 7px;
  line-height: 1.6;
  letter-spacing: 0.08em;
  text-align: center;
  color: color-mix(in srgb, var(--color-nes-white) 55%, transparent);
}

.gg-pw__suggest {
  width: 100%;
}
</style>
