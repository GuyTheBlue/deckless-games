<script setup lang="ts">
// Retro top bar. Auth-aware: ACCOUNT + SIGN OUT when signed in, LOGIN when
// not. The brand always links home. No MENU button (deliberately removed).
const { isSignedIn, logout } = useAuth()
const signingOut = ref(false)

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
      <NuxtLink to="/" class="gg-nav__brand" aria-label="Guy's Games home">
        <span class="gg-nav__dot" aria-hidden="true" />
        <span class="font-pixel text-[10px] leading-none text-nes-yellow uppercase sm:text-xs">Guy's Games</span>
      </NuxtLink>

      <nav class="gg-nav__actions" aria-label="Account">
        <template v-if="isSignedIn">
          <NuxtLink to="/account" class="gg-nav__link font-pixel" data-nav-account>
            ACCOUNT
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

.gg-nav__dot {
  width: 10px;
  height: 10px;
  background: var(--color-nes-cyan);
  box-shadow: 0 0 0 2px var(--color-nes-black), 0 0 8px var(--color-nes-cyan);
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

.gg-nav__signout:disabled {
  opacity: 0.5;
  cursor: default;
}
</style>
