<script setup lang="ts">
// Retro top bar. Auth-aware: ACCOUNT (with the player's pixel avatar preview)
// + SIGN OUT when signed in, LOGIN when not. The brand always links home. No
// MENU button (deliberately removed).
const { isSignedIn, currentUser, logout } = useAuth()
const signingOut = ref(false)
const avatarId = computed(() => currentUser.value?.avatar ?? '')

async function signOut() {
  if (signingOut.value) return
  signingOut.value = true
  try {
    await logout()
    await navigateTo('/')
  }
  finally {
    signingOut.value = false
  }
}
</script>

<template>
  <header class="gg-nav border-b-4 border-nes-cyan bg-nes-blue/60 px-4 py-3">
    <div class="mx-auto flex max-w-5xl items-center justify-between gap-3">
      <NuxtLink to="/" class="gg-nav__brand" aria-label="Deckless Card Bored Games home">
        <PixelGlasses class="gg-nav__glasses" :size="14" />
        <span class="gg-nav__brand-text">
          <span class="gg-nav__brand-name font-pixel text-[10px] leading-none text-nes-yellow uppercase sm:text-xs">Deckless Card Bored Games</span>
          <span class="gg-nav__strapline font-pixel">Can't see? No deck? No problem!</span>
        </span>
      </NuxtLink>

      <nav class="gg-nav__actions" aria-label="Account">
        <template v-if="isSignedIn">
          <NuxtLink to="/account" class="gg-nav__link gg-nav__account font-pixel" data-nav-account>
            <PixelAvatar v-if="avatarId" :id="avatarId" :size="22" decorative class="gg-nav__avatar" data-nav-avatar />
            <span>ACCOUNT</span>
          </NuxtLink>
          <button
            type="button"
            class="gg-nav__link gg-nav__signout font-pixel"
            data-nav-signout
            :disabled="signingOut"
            @click="signOut"
          >
            {{ signingOut ? 'SIGNING OUT…' : 'SIGN OUT' }}
          </button>
        </template>
        <NuxtLink v-else to="/login" class="gg-nav__link font-pixel" data-nav-login>
          LOGIN
        </NuxtLink>
      </nav>
    </div>
  </header>
</template>

<style scoped>
.gg-nav__brand {
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
  text-decoration: none;
}

.gg-nav__brand-text {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
}

.gg-nav__strapline {
  font-size: 6px;
  line-height: 1;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--color-nes-cyan);
  white-space: nowrap;
}

.gg-nav__actions {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  font-size: 10px;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

.gg-nav__link {
  color: var(--color-nes-white);
  text-decoration: none;
  padding: 0.35rem 0.5rem;
  border: 2px solid transparent;
  line-height: 1;
}

.gg-nav__link:hover,
.gg-nav__link--active {
  color: var(--color-nes-black);
  background: var(--color-nes-cyan);
  border-color: var(--color-nes-yellow);
}

.gg-nav__signout {
  background: transparent;
  cursor: pointer;
}

.gg-nav__account {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
}

.gg-nav__avatar {
  box-shadow: 0 0 0 2px var(--color-nes-black);
}

.gg-nav__signout:disabled {
  opacity: 0.5;
  cursor: default;
}
</style>
