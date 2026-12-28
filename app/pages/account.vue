<script setup lang="ts">
import { authErrorMessage } from '~/utils/pb-auth'
import { BTN_GHOST, BTN_OUTLINE, BTN_PRIMARY, CARD_UI } from '~/utils/nes-ui'

// Account page (auth-guarded): who you are, avatar upload, sign out.
// The avatar goes through POST /api/auth/avatar (session client, PocketBase
// users update rule), which writes the refreshed record back into `pb_auth`.
useSeoMeta({
  title: "Account — Card Bored Games",
  description: 'Your Guy\'s Games account and avatar.'
})

const MAX_AVATAR_BYTES = 5 * 1024 * 1024
const AVATAR_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif']

const { currentUser, isAdmin, uploadAvatar, logout } = useAuth()

const fileInput = ref<HTMLInputElement | null>(null)
const selectedFile = ref<File | null>(null)
const previewUrl = ref('')
const uploadPending = ref(false)
const uploadError = ref('')
const uploadSuccess = ref('')
const logoutPending = ref(false)

const displayName = computed(() => currentUser.value?.name || currentUser.value?.email || 'Player')
const initials = computed(() => displayName.value.trim().slice(0, 2).toUpperCase() || 'GG')
const avatarSrc = computed(() => previewUrl.value || currentUser.value?.avatarUrl || '')

function clearPreview() {
  if (previewUrl.value) URL.revokeObjectURL(previewUrl.value)
  previewUrl.value = ''
}

function onFileChange(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0] ?? null
  uploadError.value = ''
  uploadSuccess.value = ''
  clearPreview()
  selectedFile.value = null

  if (!file) return

  if (!AVATAR_MIME_TYPES.includes(file.type)) {
    input.value = ''
    uploadError.value = 'Avatar must be a JPEG, PNG, WebP or GIF image.'
    return
  }
  if (file.size > MAX_AVATAR_BYTES) {
    input.value = ''
    uploadError.value = 'Avatar must be 5 MB or smaller.'
    return
  }

  selectedFile.value = file
  previewUrl.value = URL.createObjectURL(file)
}

async function submitAvatar() {
  if (!selectedFile.value || uploadPending.value) return
  uploadPending.value = true
  uploadError.value = ''
  uploadSuccess.value = ''
  try {
    await uploadAvatar(selectedFile.value)
    selectedFile.value = null
    clearPreview()
    if (fileInput.value) fileInput.value.value = ''
    uploadSuccess.value = 'Avatar updated.'
  }
  catch (err) {
    uploadError.value = authErrorMessage(err, 'Could not upload the avatar. Try again.')
  }
  finally {
    uploadPending.value = false
  }
}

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

onBeforeUnmount(clearPreview)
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
            <img
              v-if="avatarSrc"
              :src="avatarSrc"
              :alt="`${displayName} avatar`"
              class="gg-account__avatar-img"
            >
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

        <div class="gg-account__upload">
          <label class="gg-account__label font-pixel" for="account-avatar-input">AVATAR IMAGE (JPEG / PNG / WEBP / GIF, MAX 5 MB)</label>
          <input
            id="account-avatar-input"
            ref="fileInput"
            class="gg-account__file font-pixel"
            data-avatar-input
            type="file"
            accept="image/jpeg,image/png,image/webp,image/gif"
            :disabled="uploadPending"
            @change="onFileChange"
          >
          <div class="gg-account__upload-actions">
            <UButton
              class="font-pixel"
              data-avatar-submit
              :ui="{ base: BTN_PRIMARY }"
              :label="uploadPending ? 'UPLOADING…' : 'UPLOAD AVATAR'"
              :loading="uploadPending"
              :disabled="!selectedFile || uploadPending"
              @click="submitAvatar"
            />
          </div>

          <p v-if="uploadError" class="gg-account__error font-pixel" role="alert" data-avatar-error>
            {{ uploadError }}
          </p>
          <p v-if="uploadSuccess" class="gg-account__success font-pixel" role="status" data-avatar-success>
            {{ uploadSuccess }}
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

.gg-account__avatar-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  image-rendering: pixelated;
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

.gg-account__upload {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.gg-account__label {
  font-size: 8px;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  color: var(--color-nes-cyan);
}

.gg-account__file {
  font-size: 9px;
  color: var(--color-nes-white);
}

.gg-account__upload-actions {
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
