<script setup lang="ts">
import { safeAuthRedirect } from '~/utils/auth-guards'
import { authErrorMessage } from '~/utils/pb-auth'
import { BTN_GHOST, BTN_PRIMARY, CARD_UI, INPUT_UI } from '~/utils/nes-ui'
import { usePasswordStrength } from '~/composables/usePasswordStrength'

// Name + email + password registration against PocketBase (via
// POST /api/auth/register — admin creates the user, then signs it in and
// writes the session cookie). The password rules match the strength meter
// (ported from tappdraw): 8+ chars, upper, lower, number, symbol, no spaces.
usePageSeo({
  title: "Create Account — Deckless Card Bored Games",
  description: "Create a Guy's Games account.",
  robots: 'noindex, nofollow'
})

const route = useRoute()
const { register } = useAuth()
const { passwordIssue } = usePasswordStrength()

const name = ref('')
const email = ref('')
const password = ref('')
const passwordConfirm = ref('')
const pending = ref(false)
const error = ref('')

const redirectTarget = computed(() => safeAuthRedirect(route.query.redirect, '/'))
const loginLink = computed(() => ({
  path: '/login',
  query: typeof route.query.redirect === 'string' && route.query.redirect
    ? { redirect: route.query.redirect }
    : {}
}))

// A suggestion applied from the helper (or any typing) clears the stale error.
watch([name, email, password, passwordConfirm], () => {
  error.value = ''
})

async function submit() {
  if (pending.value) return
  error.value = ''
  const cleanName = name.value.trim()
  const cleanEmail = email.value.trim()

  if (!cleanName) {
    error.value = 'Enter your name.'
    return
  }
  if (!cleanEmail) {
    error.value = 'Enter your email address.'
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
    await register({
      name: cleanName,
      email: cleanEmail,
      password: password.value,
      passwordConfirm: passwordConfirm.value
    })
    await navigateTo(redirectTarget.value)
  }
  catch (err) {
    error.value = authErrorMessage(err, 'Could not create the account. Try again.')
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
          CREATE ACCOUNT
        </h1>
      </template>

      <form class="gg-auth__form" data-register-form method="post" @submit.prevent="submit">
        <label class="gg-auth__label font-pixel" for="register-name">NAME</label>
        <UInput
          id="register-name"
          v-model="name"
          class="gg-auth__field"
          data-register-name
          type="text"
          name="name"
          autocomplete="name"
          placeholder="YOUR NAME"
          aria-label="Name"
          :maxlength="60"
          :ui="INPUT_UI"
          :disabled="pending"
        />

        <label class="gg-auth__label font-pixel" for="register-email">EMAIL</label>
        <UInput
          id="register-email"
          v-model="email"
          class="gg-auth__field"
          data-register-email
          type="email"
          name="email"
          autocomplete="email"
          placeholder="YOU@EXAMPLE.COM"
          aria-label="Email"
          :ui="INPUT_UI"
          :disabled="pending"
        />

        <label class="gg-auth__label font-pixel" for="register-password">PASSWORD</label>
        <PasswordInput
          id="register-password"
          v-model="password"
          data-register-password
          name="new-password"
          autocomplete="new-password"
          placeholder="PASSWORD"
          aria-label="Password"
          :disabled="pending"
        />
        <SharedPasswordHelper v-model="password" />

        <label class="gg-auth__label font-pixel" for="register-confirm">CONFIRM PASSWORD</label>
        <PasswordInput
          id="register-confirm"
          v-model="passwordConfirm"
          data-register-confirm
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
            data-register-submit
            :ui="{ base: BTN_PRIMARY }"
            :label="pending ? 'CREATING…' : 'CREATE ACCOUNT'"
            :loading="pending"
            :disabled="pending"
          />
        </div>

        <p class="gg-auth__switch font-pixel">
          ALREADY HAVE AN ACCOUNT?
          <UButton
            class="font-pixel"
            data-login-link
            :to="loginLink"
            :ui="{ base: BTN_GHOST }"
            label="SIGN IN"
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
