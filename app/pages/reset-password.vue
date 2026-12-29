<script setup lang="ts">
import { authErrorMessage } from '~/utils/pb-auth'
import { BTN_GHOST, BTN_PRIMARY, CARD_UI } from '~/utils/nes-ui'
import { usePasswordStrength } from '~/composables/usePasswordStrength'

// Reset password — reads ?token= from the emailed link, takes the new password
// (strength meter + show/hide toggle + confirm) and posts it to
// POST /api/auth/reset-password (PocketBase confirmPasswordReset). On success
// the local session is dropped (a password change rotates the PB token) and
// the player is sent to /login. Ported from tappdraw's reset-password page.
usePageSeo({
  title: "Reset Password — Deckless Card Bored Games",
  description: "Choose a new password for your Guy's Games account.",
  robots: 'noindex, nofollow'
})

const route = useRoute()
const { resetPassword, logout } = useAuth()
const { passwordIssue } = usePasswordStrength()

const token = computed(() => (typeof route.query.token === 'string' ? route.query.token.trim() : ''))

const password = ref('')
const passwordConfirm = ref('')
const pending = ref(false)
const error = ref('')

watch([password, passwordConfirm], () => {
  error.value = ''
})

async function submit() {
  if (pending.value) return
  error.value = ''

  if (!token.value) {
    error.value = 'This reset link is missing its token. Request a new one.'
    return
  }
  const issue = passwordIssue(password.value)
  if (issue) {
    error.value = issue
    return
  }
  if (password.value !== passwordConfirm.value) {
    error.value = 'Passwords do not match.'
    return
  }

  pending.value = true
  try {
    await resetPassword({
      token: token.value,
      password: password.value,
      passwordConfirm: passwordConfirm.value
    })
    // Password change kills the old PocketBase token — clear the local session
    // so no stale signed-in state survives the reset.
    await logout()
    await navigateTo({ path: '/login', query: { reset: '1' } })
  }
  catch (err) {
    error.value = authErrorMessage(err, 'Could not reset the password. Try again.')
  }
  finally {
    pending.value = false
  }
}
</script>

<template>
  <section class="gg-auth">
    <UCard class="gg-auth__card" :ui="CARD_UI">
      <template #header>
        <h1 class="gg-auth__title font-pixel">
          RESET PASSWORD
        </h1>
      </template>

      <!-- Missing token -->
      <div v-if="!token" class="gg-auth__done" data-reset-invalid>
        <p class="gg-auth__done-title font-pixel">
          INVALID LINK
        </p>
        <p class="gg-auth__hint font-pixel">
          YOUR RESET LINK IS MISSING ITS TOKEN OR IS BROKEN. REQUEST A NEW ONE.
        </p>
        <UButton
          to="/forgot-password"
          class="gg-auth__submit font-pixel"
          data-reset-request-link
          :ui="{ base: BTN_PRIMARY }"
          label="REQUEST NEW LINK"
        />
        <UButton
          to="/login"
          class="font-pixel"
          data-login-link
          :ui="{ base: BTN_GHOST }"
          label="BACK TO SIGN IN"
        />
      </div>

      <!-- New password form -->
      <form v-else class="gg-auth__form" data-reset-form method="post" @submit.prevent="submit">
        <p class="gg-auth__hint font-pixel">
          CHOOSE A NEW PASSWORD FOR YOUR ACCOUNT.
        </p>

        <label class="gg-auth__label font-pixel" for="reset-password">NEW PASSWORD</label>
        <PasswordInput
          id="reset-password"
          v-model="password"
          data-reset-password
          name="new-password"
          autocomplete="new-password"
          placeholder="PASSWORD"
          aria-label="New password"
          :disabled="pending"
        />
        <SharedPasswordHelper v-model="password" />

        <label class="gg-auth__label font-pixel" for="reset-confirm">CONFIRM PASSWORD</label>
        <PasswordInput
          id="reset-confirm"
          v-model="passwordConfirm"
          data-reset-confirm
          name="confirm-password"
          autocomplete="new-password"
          placeholder="PASSWORD AGAIN"
          aria-label="Confirm password"
          :disabled="pending"
        />

        <p v-if="error" class="gg-auth__error font-pixel" role="alert" data-auth-error>
          {{ error }}
        </p>

        <div class="gg-auth__actions">
          <UButton
            type="submit"
            class="gg-auth__submit font-pixel"
            data-reset-submit
            :ui="{ base: BTN_PRIMARY }"
            :label="pending ? 'SAVING…' : 'UPDATE PASSWORD'"
            :loading="pending"
            :disabled="pending"
          />
        </div>

        <p class="gg-auth__switch font-pixel">
          <UButton
            class="font-pixel"
            data-login-link
            to="/login"
            :ui="{ base: BTN_GHOST }"
            label="BACK TO SIGN IN"
          />
        </p>
      </form>
    </UCard>
  </section>
</template>

<style scoped>
.gg-auth {
  display: flex;
  justify-content: center;
  padding: 2rem 1rem;
}

.gg-auth__card {
  width: 100%;
  max-width: 26rem;
}

.gg-auth__title {
  font-size: 12px;
  letter-spacing: 0.12em;
  color: var(--color-nes-yellow);
}

.gg-auth__form,
.gg-auth__done {
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
}

.gg-auth__done {
  align-items: stretch;
  text-align: center;
}

.gg-auth__done-title {
  margin: 0;
  font-size: 10px;
  letter-spacing: 0.12em;
  color: var(--color-nes-yellow);
}

.gg-auth__hint {
  margin: 0;
  font-size: 8px;
  line-height: 1.9;
  letter-spacing: 0.06em;
  color: color-mix(in srgb, var(--color-nes-white) 70%, transparent);
}

.gg-auth__label {
  font-size: 8px;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  color: var(--color-nes-cyan);
}

.gg-auth__error {
  margin: 0;
  font-size: 8px;
  line-height: 1.8;
  letter-spacing: 0.06em;
  color: var(--color-nes-yellow);
}

.gg-auth__actions {
  display: flex;
  justify-content: flex-end;
  margin-top: 0.35rem;
}

.gg-auth__switch {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.25rem;
  margin: 0.35rem 0 0;
  font-size: 8px;
  letter-spacing: 0.08em;
  color: color-mix(in srgb, var(--color-nes-white) 70%, transparent);
}
</style>
