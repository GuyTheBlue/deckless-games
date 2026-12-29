<script setup lang="ts">
import { authErrorMessage } from '~/utils/pb-auth'
import { BTN_GHOST, BTN_PRIMARY, CARD_UI, INPUT_UI } from '~/utils/nes-ui'

// Forgot password — email in, PocketBase password-reset link out
// (POST /api/auth/forgot-password → PocketBase requestPasswordReset).
// Ported from tappdraw's forgot-password page.
usePageSeo({
  title: "Forgot Password — Deckless Card Bored Games",
  description: "Request a password reset link for your Guy's Games account.",
  robots: 'noindex, nofollow'
})

const { forgotPassword } = useAuth()

const email = ref('')
const pending = ref(false)
const error = ref('')
const sent = ref(false)
const sentMessage = ref('')

async function submit() {
  if (pending.value) return
  error.value = ''
  const cleanEmail = email.value.trim()
  if (!cleanEmail) {
    error.value = 'Enter your email address.'
    return
  }

  pending.value = true
  try {
    const res = await forgotPassword(cleanEmail)
    sentMessage.value = res.message || 'If the email matches an active account, a password reset link has been sent.'
    sent.value = true
  }
  catch (err) {
    error.value = authErrorMessage(err, 'Could not send the reset link. Try again.')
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
          FORGOT PASSWORD
        </h1>
      </template>

      <!-- Success screen -->
      <div v-if="sent" class="gg-auth__done" data-forgot-sent>
        <p class="gg-auth__done-title font-pixel">
          REQUEST SENT
        </p>
        <p class="gg-auth__hint font-pixel" data-forgot-message>
          {{ sentMessage }}
        </p>
        <UButton
          to="/login"
          class="gg-auth__submit font-pixel"
          data-forgot-back
          :ui="{ base: BTN_PRIMARY }"
          label="RETURN TO SIGN IN"
        />
      </div>

      <!-- Form screen -->
      <form v-else class="gg-auth__form" data-forgot-form method="post" @submit.prevent="submit">
        <p class="gg-auth__hint font-pixel">
          ENTER YOUR EMAIL AND WE WILL SEND A RESET LINK.
        </p>

        <label class="gg-auth__label font-pixel" for="forgot-email">EMAIL</label>
        <UInput
          id="forgot-email"
          v-model="email"
          class="gg-auth__field"
          data-forgot-email
          type="email"
          name="email"
          autocomplete="email"
          placeholder="YOU@EXAMPLE.COM"
          aria-label="Email"
          :ui="INPUT_UI"
          :disabled="pending"
        />

        <p v-if="error" class="gg-auth__error font-pixel" role="alert" data-auth-error>
          {{ error }}
        </p>

        <div class="gg-auth__actions">
          <UButton
            type="submit"
            class="gg-auth__submit font-pixel"
            data-forgot-submit
            :ui="{ base: BTN_PRIMARY }"
            :label="pending ? 'SENDING…' : 'SEND RESET LINK'"
            :loading="pending"
            :disabled="!email || pending"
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
  color: var(--color-nes-cyan);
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
