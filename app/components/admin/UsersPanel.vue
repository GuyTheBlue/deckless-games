<script setup lang="ts">
import { authErrorMessage } from '~/utils/pb-auth'
import { apiAdminUsers, apiSetUserRole, apiDeleteUser } from '~/utils/admin-api'
import type { AdminUser } from '~/utils/admin-api'
import { BADGE_DEFAULT_UI, BTN_OUTLINE, BTN_PRIMARY, BTN_GHOST } from '~/utils/nes-ui'

// Admin → USERS: every account, promote/demote between player and admin,
// remove an account. The admin cannot demote or delete THEMSELVES (the server
// refuses it too, so the buttons are hidden for the signed-in admin).
const { currentUser } = useAuth()

const users = ref<AdminUser[]>([])
const loading = ref(false)
const busyId = ref('')
const error = ref('')
const notice = ref('')

function isSelf(user: AdminUser): boolean {
  return user.id === currentUser.value?.id
}

async function load() {
  loading.value = true
  error.value = ''
  try {
    users.value = await apiAdminUsers()
  }
  catch (err) {
    error.value = authErrorMessage(err, 'Could not load users.')
  }
  finally {
    loading.value = false
  }
}

async function toggleRole(user: AdminUser) {
  if (busyId.value) return
  busyId.value = user.id
  error.value = ''
  notice.value = ''
  const next = user.role === 'admin' ? 'player' : 'admin'
  try {
    const updated = await apiSetUserRole(user.id, next)
    replaceUser(updated)
    notice.value = `${updated.email} is now ${updated.role.toUpperCase()}.`
  }
  catch (err) {
    error.value = authErrorMessage(err, 'Could not change the role.')
  }
  finally {
    busyId.value = ''
  }
}

async function removeUser(user: AdminUser) {
  if (busyId.value) return
  const ok = typeof window !== 'undefined' && typeof window.confirm === 'function'
    ? window.confirm(`Delete ${user.email}? Their decks and games are deleted too.`)
    : true
  if (!ok) return
  busyId.value = user.id
  error.value = ''
  notice.value = ''
  try {
    await apiDeleteUser(user.id)
    users.value = users.value.filter(row => row.id !== user.id)
    notice.value = `${user.email} deleted.`
  }
  catch (err) {
    error.value = authErrorMessage(err, 'Could not delete the user.')
  }
  finally {
    busyId.value = ''
  }
}

function replaceUser(updated: AdminUser) {
  const index = users.value.findIndex(row => row.id === updated.id)
  if (index >= 0) users.value[index] = updated
}

onMounted(load)
</script>

<template>
  <div class="gg-admin-users">
    <div class="gg-admin-users__bar">
      <span class="gg-admin-users__count font-pixel">{{ users.length }} ACCOUNT{{ users.length === 1 ? '' : 'S' }}</span>
      <UButton
        class="font-pixel"
        :ui="{ base: BTN_OUTLINE }"
        :label="loading ? 'LOADING…' : 'REFRESH'"
        :loading="loading"
        data-admin-users-refresh
        @click="load"
      />
    </div>

    <p v-if="error" class="gg-admin-users__error font-pixel" role="alert" data-admin-users-error>
      {{ error }}
    </p>
    <p v-if="notice" class="gg-admin-users__notice font-pixel" role="status" data-admin-users-notice>
      {{ notice }}
    </p>

    <ul class="gg-admin-users__list">
      <li v-for="user in users" :key="user.id" class="gg-admin-users__row" :data-admin-user="user.id">
        <div class="gg-admin-users__who">
          <p class="gg-admin-users__email font-pixel">
            {{ user.email }}
          </p>
          <p class="gg-admin-users__name font-pixel">
            {{ user.name || '(no name)' }} · {{ user.verified ? 'VERIFIED' : 'UNVERIFIED' }}
          </p>
        </div>
        <div class="gg-admin-users__actions">
          <UBadge :ui="BADGE_DEFAULT_UI" :label="user.role === 'admin' ? 'ADMIN' : 'PLAYER'" />
          <template v-if="!isSelf(user)">
            <UButton
              class="font-pixel"
              :ui="{ base: user.role === 'admin' ? BTN_GHOST : BTN_PRIMARY }"
              :label="user.role === 'admin' ? 'MAKE PLAYER' : 'MAKE ADMIN'"
              :loading="busyId === user.id"
              :disabled="Boolean(busyId)"
              :data-admin-role-toggle="user.id"
              @click="toggleRole(user)"
            />
            <UButton
              class="font-pixel"
              :ui="{ base: BTN_GHOST }"
              label="DELETE"
              :disabled="Boolean(busyId)"
              :data-admin-user-delete="user.id"
              @click="removeUser(user)"
            />
          </template>
          <span v-else class="gg-admin-users__self font-pixel">YOU</span>
        </div>
      </li>
    </ul>
  </div>
</template>

<style scoped>
.gg-admin-users {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}

.gg-admin-users__bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
}

.gg-admin-users__count {
  font-size: 9px;
  letter-spacing: 0.1em;
  color: var(--color-nes-cyan);
}

.gg-admin-users__error {
  margin: 0;
  font-size: 9px;
  line-height: 1.7;
  color: var(--color-nes-yellow);
}

.gg-admin-users__notice {
  margin: 0;
  font-size: 9px;
  line-height: 1.7;
  color: var(--color-nes-cyan);
}

.gg-admin-users__list {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.gg-admin-users__row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.6rem;
  padding: 0.65rem;
  border: 2px solid color-mix(in srgb, var(--color-nes-cyan) 30%, transparent);
}

.gg-admin-users__who {
  min-width: 0;
}

.gg-admin-users__email {
  margin: 0;
  font-size: 9px;
  letter-spacing: 0.05em;
  color: var(--color-nes-white);
  overflow-wrap: anywhere;
}

.gg-admin-users__name {
  margin: 0.35rem 0 0;
  font-size: 8px;
  letter-spacing: 0.06em;
  color: color-mix(in srgb, var(--color-nes-white) 65%, transparent);
}

.gg-admin-users__actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.4rem;
}

.gg-admin-users__self {
  font-size: 8px;
  letter-spacing: 0.1em;
  color: var(--color-nes-cyan);
}
</style>
