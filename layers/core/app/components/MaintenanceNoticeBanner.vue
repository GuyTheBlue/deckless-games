<script setup lang="ts">
/**
 * Deploy maintenance-notice banner (kanban:t_367087d0@deckless-games).
 *
 * Mounted once in app.vue. `useMaintenanceNotice()` polls PocketBase's
 * `maintenance_notices` collection — box-deploy's `notice` step writes one
 * record before every swap — and this fixed 8-bit banner shows the message +
 * a live grace countdown ("Restarting in m:ss", flipping to "Restarting now…"
 * at zero) for every visitor, signed in or not.
 *
 * Component-local skin built from the existing NES tokens; the shared theme
 * is untouched.
 */
import { maintenanceDescription } from '~~/layers/core/app/utils/maintenance-notice'

const { notice, remainingSeconds, dismiss } = useMaintenanceNotice()

const countdown = computed(() => maintenanceDescription(remainingSeconds.value))
const restarting = computed(() => remainingSeconds.value <= 0)
</script>

<template>
  <div
    v-if="notice"
    class="gg-maint"
    :class="{ 'gg-maint--restarting': restarting }"
    role="alert"
    aria-live="assertive"
    data-maintenance-notice
  >
    <div class="gg-maint__inner">
      <span class="gg-maint__glyph font-pixel gg-blink" aria-hidden="true">!</span>
      <p class="gg-maint__message font-pixel" data-maintenance-message>{{ notice.message }}</p>
      <p class="gg-maint__countdown font-pixel" data-maintenance-countdown>{{ countdown }}</p>
      <button
        type="button"
        class="gg-maint__dismiss font-pixel"
        data-maintenance-dismiss
        aria-label="Dismiss maintenance notice"
        @click="dismiss"
      >
        OK
      </button>
    </div>
  </div>
</template>

<style scoped>
.gg-maint {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  z-index: 100;
  padding: 0.6rem 0.9rem;
  background: var(--color-nes-black);
  border-bottom: 4px solid var(--color-nes-yellow);
  color: var(--color-nes-white);
  box-shadow: 0 6px 0 0 rgba(11, 11, 26, 0.75);
}

.gg-maint--restarting {
  border-bottom-color: var(--color-nes-cyan);
}

.gg-maint__inner {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem 0.9rem;
  max-width: 72rem;
  margin: 0 auto;
}

.gg-maint__glyph {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: 0 0 auto;
  width: 1.5rem;
  height: 1.5rem;
  background: var(--color-nes-yellow);
  border: 2px solid var(--color-nes-black);
  color: var(--color-nes-black);
  font-size: 10px;
  line-height: 1;
}

.gg-maint--restarting .gg-maint__glyph {
  background: var(--color-nes-cyan);
}

.gg-maint__message {
  flex: 1 1 14rem;
  margin: 0;
  font-size: 9px;
  line-height: 1.6;
  letter-spacing: 0.06em;
  text-transform: uppercase;
}

.gg-maint__countdown {
  flex: 0 1 auto;
  margin: 0;
  font-size: 8px;
  line-height: 1.6;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--color-nes-yellow);
}

.gg-maint--restarting .gg-maint__countdown {
  color: var(--color-nes-cyan);
}

.gg-maint__dismiss {
  flex: 0 0 auto;
  padding: 0.35rem 0.6rem;
  background: transparent;
  border: 2px solid var(--color-nes-yellow);
  color: var(--color-nes-yellow);
  font-size: 9px;
  line-height: 1;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  cursor: pointer;
}

.gg-maint__dismiss:hover,
.gg-maint__dismiss:focus-visible {
  background: var(--color-nes-yellow);
  color: var(--color-nes-black);
}

.gg-maint--restarting .gg-maint__dismiss {
  border-color: var(--color-nes-cyan);
  color: var(--color-nes-cyan);
}

.gg-maint--restarting .gg-maint__dismiss:hover,
.gg-maint--restarting .gg-maint__dismiss:focus-visible {
  background: var(--color-nes-cyan);
  color: var(--color-nes-black);
}
</style>
