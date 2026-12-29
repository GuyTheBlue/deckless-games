<script setup lang="ts">
import { safeAuthRedirect } from '~/utils/auth-guards'
import { authErrorMessage } from '~/utils/pb-auth'
import { BTN_GHOST, BTN_PRIMARY, CARD_UI, INPUT_UI } from '~/utils/nes-ui'

// Email + password sign-in against PocketBase (via POST /api/auth/login).
// A `?redirect=` query sends the player back to the page the guard bounced
// them from — same-origin paths only. `?reset=1` shows a post-reset notice.
usePageSeo({
  title: "Sign In — Deckless Card Bored Games",
  description: 'Sign in to your Deckless Card Bored Games account.',
  robots: 'noindex, nofollow'
})

const route = useRoute()
const { login } = useAuth()

const email = ref('')
const password = ref('')
const pending = ref(false)
const error = ref('')

const redirectTarget = computed(() => safeAuthRedirect(route.query.redirect, '/'))
const registerLink = computed(() => ({
  path: '/register',
  query: typeof route.query.redirect === 'string' && route.query.redirect
    ? { redirect: route.query.redirect }
    : {}
}))
const notice = computed(() => (route.query.reset ? 'PASSWORD UPDATED — SIGN IN WITH YOUR NEW PASSWORD.' : ''))

async function submit() {
  if (pending.value) return
  error.value = ''
  const cleanEmail = email.value.trim()
  if (!cleanEmail || !password.value) {
    error.value = 'Enter your email and password.'
    return
  }
  pending.value = true
  try {
    await login(cleanEmail, password.value)
    await navigateTo(redirectTarget.value)
  }
  catch (err) {
    error.value = authErrorMessage(err, 'Could not sign you in. Try again.')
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
          SIGN IN
        </h1>
      </template>

      <form class="gg-auth__form" data-login-form method="post" @submit.prevent="submit">
        <p v-if="notice" class="gg-auth__notice font-pixel" role="status" data-login-notice>
          {{ notice }}
        </p>

        <label class="gg-auth__label font-pixel" for="login-email">EMAIL</label>
        <UInput
          id="login-email"
          v-model="email"
          class="gg-auth__field"
          data-login-email
          type="email"
          name="email"
          autocomplete="email"
          placeholder="YOU@EXAMPLE.COM"
          aria-label="Email"
          :ui="INPUT_UI"
          :disabled="pending"
        />

        <label class="gg-auth__label font-pixel" for="login-password">PASSWORD</label>
        <PasswordInput
          id="login-password"
          v-model="password"
          data-login-password
          name="password"
          autocomplete="current-password"
          placeholder="PASSWORD"
          aria-label="Password"
          :disabled="pending"
        />

        <p v-if="error" class="gg-auth__error font-pixel" role="alert" data-auth-error>
          {{ error }}
        </p>

        <div class="gg-auth__actions">
          <UButton
            type="submit"
            class="gg-auth__submit font-pixel"
            data-login-submit
            :ui="{ base: BTN_PRIMARY }"
            :label="pending ? 'SIGNING IN…' : 'SIGN IN'"
            :loading="pending"
            :disabled="pending"
          />
        </div>

        <p class="gg-auth__switch font-pixel">
          NO ACCOUNT?
          <UButton
            class="font-pixel"
            data-register-link
            :to="registerLink"
            :ui="{ base: BTN_GHOST }"
            label="CREATE ONE"
          />
        </p>
        <p class="gg-auth__switch font-pixel">
          <UButton
            class="font-pixel"
            data-forgot-link
            to="/forgot-password"
            :ui="{ base: BTN_GHOST }"
            label="FORGOT PASSWORD?"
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

.gg-auth__form {
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
}

.gg-auth__label {
  font-size: 8px;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  color: var(--color-nes-cyan);
}

.gg-auth__notice {
  margin: 0;
  font-size: 8px;
  line-height: 1.8;
  letter-spacing: 0.06em;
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
