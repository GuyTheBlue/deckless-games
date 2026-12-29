<script setup lang="ts">
import { authErrorMessage } from '~/utils/pb-auth'
import { BTN_GHOST, BTN_OUTLINE, BTN_PRIMARY, CARD_UI } from '~/utils/nes-ui'

// Account page (auth-guarded): who you are, pixel avatar picker, sign out.
// Avatars are pre-made retro sprites (no photo upload): the picker emits an
// avatar id and POST /api/auth/avatar (session client, PocketBase users
// update rule) stores that id on the user record.
usePageSeo({
  title: 'Account — Deckless Card Bored Games',
  description: 'Your Deckless Card Bored Games account and pixel avatar.',
  robots: 'noindex, nofollow'
})

const { currentUser, isAdmin, setAvatar, logout } = useAuth()

const selectedAvatar = ref(currentUser.value?.avatar ?? '')
const savePending = ref(false)
const saveError = ref('')
const saveSuccess = ref('')
const logoutPending = ref(false)

const displayName = computed(() => currentUser.value?.name || currentUser.value?.email || 'Player')
const initials = computed(() => displayName.value.trim().slice(0, 2).toUpperCase() || 'GG')
const savedAvatar = computed(() => currentUser.value?.avatar ?? '')
const avatarDirty = computed(() => selectedAvatar.value !== savedAvatar.value)

async function saveAvatar() {
  if (savePending.value || !selectedAvatar.value) return
  savePending.value = true
  saveError.value = ''
  saveSuccess.value = ''
  try {
    await setAvatar(selectedAvatar.value)
    saveSuccess.value = 'Avatar saved.'
  }
  catch (err) {
    saveError.value = authErrorMessage(err, 'Could not save the avatar. Try again.')
  }
  finally {
    savePending.value = false
  }
}

// A refreshed user record re-seeds the picker selection.
watch(savedAvatar, (value) => {
  selectedAvatar.value = value
})

async function signOut() {
  if (logoutPending.value) return
  logoutPending.value = true
  try {
    await logout()
    await navigateTo('/login')
  }
  finally {
    logoutPending.value = false
  }
}
</script>

<template>
  <section class="gg-account">
    <UCard class="gg-account__card" :ui="CARD_UI">
      <template #header>
        <h1 class="gg-account__title font-pixel">
          YOUR ACCOUNT
        </h1>
      </template>

      <div v-if="currentUser" class="gg-account__body">
        <div class="gg-account__identity">
          <div class="gg-account__avatar" data-account-avatar>
            <PixelAvatar
              v-if="selectedAvatar"
              :id="selectedAvatar"
              :size="72"
              :data-account-avatar-pixel="selectedAvatar"
            />
            <span v-else class="gg-account__initials font-pixel" aria-hidden="true">
              {{ initials }}
            </span>
          </div>
          <div class="gg-account__who">
            <p class="gg-account__name font-pixel" data-account-name>
              {{ displayName }}
            </p>
            <p class="gg-account__email font-pixel" data-account-email>
              {{ currentUser.email }}
            </p>
          </div>
        </div>

        <div class="gg-account__picker">
          <p class="gg-account__label font-pixel">
            PICK YOUR PIXEL AVATAR
          </p>
          <AvatarPicker v-model="selectedAvatar" :disabled="savePending" />
          <div class="gg-account__picker-actions">
            <UButton
              class="font-pixel"
              data-avatar-save
              :ui="{ base: BTN_PRIMARY }"
              :label="savePending ? 'SAVING…' : 'SAVE AVATAR'"
              :loading="savePending"
              :disabled="!selectedAvatar || !avatarDirty || savePending"
              @click="saveAvatar"
            />
          </div>

          <p v-if="saveError" class="gg-account__error font-pixel" role="alert" data-avatar-error>
            {{ saveError }}
          </p>
          <p v-if="saveSuccess" class="gg-account__success font-pixel" role="status" data-avatar-success>
            {{ saveSuccess }}
          </p>
        </div>

        <div class="gg-account__footer-actions">
          <UButton
            class="font-pixel"
            :ui="{ base: BTN_OUTLINE }"
            label="BACK TO GAMES"
            to="/"
            data-account-home
          />
          <UButton
            v-if="isAdmin"
            class="font-pixel"
            :ui="{ base: BTN_PRIMARY }"
            label="ADMIN"
            to="/admin"
            data-account-admin
          />
          <UButton
            class="font-pixel"
            data-account-logout
            :ui="{ base: BTN_GHOST }"
            :label="logoutPending ? 'SIGNING OUT…' : 'SIGN OUT'"
            :loading="logoutPending"
            :disabled="logoutPending"
            @click="signOut"
          />
        </div>
      </div>
    </UCard>
  </section>
</template>

<style scoped>
.gg-account {
  display: flex;
  justify-content: center;
  padding: 2rem 1rem;
}

.gg-account__card {
  width: 100%;
  max-width: 30rem;
}

.gg-account__title {
  font-size: 12px;
  letter-spacing: 0.12em;
  color: var(--color-nes-yellow);
}

.gg-account__body {
  display: flex;
  flex-direction: column;
  gap: 1.1rem;
}

.gg-account__identity {
  display: flex;
  align-items: center;
  gap: 0.85rem;
}

.gg-account__avatar {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 72px;
  height: 72px;
  flex: 0 0 72px;
  overflow: hidden;
  border: 3px solid var(--color-nes-cyan);
  background: var(--color-nes-black);
}

.gg-account__initials {
  font-size: 18px;
  color: var(--color-nes-yellow);
}

.gg-account__who {
  min-width: 0;
}

.gg-account__name {
  margin: 0;
  font-size: 11px;
  letter-spacing: 0.08em;
  color: var(--color-nes-white);
  overflow-wrap: anywhere;
}

.gg-account__email {
  margin: 0.35rem 0 0;
  font-size: 8px;
  letter-spacing: 0.06em;
  color: color-mix(in srgb, var(--color-nes-white) 70%, transparent);
  overflow-wrap: anywhere;
}

.gg-account__picker {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.gg-account__label {
  margin: 0;
  font-size: 8px;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  color: var(--color-nes-cyan);
}

.gg-account__picker-actions {
  display: flex;
  justify-content: flex-end;
}

.gg-account__error {
  margin: 0;
  font-size: 8px;
  line-height: 1.8;
  letter-spacing: 0.06em;
  color: var(--color-nes-yellow);
}

.gg-account__success {
  margin: 0;
  font-size: 8px;
  line-height: 1.8;
  letter-spacing: 0.06em;
  color: var(--color-nes-cyan);
}

.gg-account__footer-actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 0.5rem;
  padding-top: 0.5rem;
  border-top: 2px solid color-mix(in srgb, var(--color-nes-cyan) 25%, transparent);
}
</style>
