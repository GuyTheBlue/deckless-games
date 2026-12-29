<script setup lang="ts">
// Retro top bar. Responsive:
//   - mobile: the glasses logo (home) top-left + a MENU button top-right that
//     opens a Nuxt UI slideover holding the nav links and the account actions.
//   - desktop (sm+): the links sit inline, same horizontal bar as before.
// Auth-aware: ACCOUNT (with the player's pixel avatar preview) + SIGN OUT when
// signed in, LOGIN when not. The brand always links home. The strapline lives
// in the hero and the footer — never here.
const { isSignedIn, currentUser, logout } = useAuth()
const signingOut = ref(false)
const menuOpen = ref(false)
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
    menuOpen.value = false
  }
}

function closeMenu() {
  menuOpen.value = false
}

// Component-local 8-bit skin for the slideover — built from the existing NES
// tokens, the shared theme is not touched.
const SLIDEOVER_UI = {
  overlay: 'bg-black/75',
  content: 'rounded-none border-l-4 border-[var(--color-nes-cyan)] bg-[var(--color-nes-black)] text-[var(--color-nes-white)]',
  header: 'p-4 border-b-2 border-[var(--color-nes-cyan)]/40',
  body: 'p-4',
  title: 'font-pixel text-[11px] uppercase tracking-[0.1em] text-[var(--color-nes-yellow)]',
  close: 'text-[var(--color-nes-white)] hover:bg-[var(--color-nes-cyan)] hover:text-[var(--color-nes-black)] rounded-none'
}
</script>

<template>
  <header class="gg-nav border-b-4 border-nes-cyan bg-nes-blue/60 px-4 py-3">
    <div class="mx-auto flex max-w-5xl items-center justify-between gap-3">
      <NuxtLink to="/" class="gg-nav__brand" aria-label="Deckless Card Bored Games home">
        <span class="gg-nav__logo">
          <PixelGlasses class="gg-nav__glasses" :size="16" />
        </span>
        <span class="gg-nav__brand-name font-pixel text-[10px] leading-none text-nes-cyan uppercase sm:text-xs">Deckless Card Bored Games</span>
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

      <button
        type="button"
        class="gg-nav__menu font-pixel"
        data-nav-menu
        aria-controls="gg-nav-drawer"
        :aria-expanded="menuOpen"
        @click="menuOpen = true"
      >
        MENU
      </button>
    </div>

    <USlideover
      v-model:open="menuOpen"
      side="right"
      title="MENU"
      :ui="SLIDEOVER_UI"
    >
      <template #body>
        <nav id="gg-nav-drawer" class="gg-nav__drawer" aria-label="Mobile navigation">
          <NuxtLink to="/" class="gg-nav__drawer-link font-pixel" data-drawer-home @click="closeMenu">
            HOME
          </NuxtLink>
          <NuxtLink to="/game/clever-decks" class="gg-nav__drawer-link font-pixel" data-drawer-play @click="closeMenu">
            PLAY
          </NuxtLink>

          <template v-if="isSignedIn">
            <NuxtLink to="/account" class="gg-nav__drawer-link gg-nav__account font-pixel" data-drawer-account @click="closeMenu">
              <PixelAvatar v-if="avatarId" :id="avatarId" :size="22" decorative class="gg-nav__avatar" data-drawer-avatar />
              <span>ACCOUNT</span>
            </NuxtLink>
            <button
              type="button"
              class="gg-nav__drawer-link gg-nav__signout font-pixel"
              data-drawer-signout
              :disabled="signingOut"
              @click="signOut"
            >
              {{ signingOut ? 'SIGNING OUT…' : 'SIGN OUT' }}
            </button>
          </template>
          <NuxtLink v-else to="/login" class="gg-nav__drawer-link font-pixel" data-drawer-login @click="closeMenu">
            LOGIN
          </NuxtLink>
        </nav>
      </template>
    </USlideover>
  </header>
</template>

<style scoped>
.gg-nav__brand {
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
  text-decoration: none;
}

/* The glasses ride in a dark 8-bit badge so the yellow frames never blur
   into the wordmark beside them. Colour comes from the NES tokens. */
.gg-nav__logo {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 0.25rem;
  background: var(--color-nes-black);
  border: 2px solid var(--color-nes-cyan);
  line-height: 0;
}

.gg-nav__brand:focus-visible .gg-nav__logo {
  border-color: var(--color-nes-white);
}

/* Mobile: glasses only — the wordmark is the hero's job. */
.gg-nav__brand-name {
  display: none;
}

.gg-nav__actions {
  display: none;
  align-items: center;
  gap: 0.4rem;
  font-size: 10px;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

.gg-nav__menu {
  display: inline-block;
  color: var(--color-nes-yellow);
  background: transparent;
  cursor: pointer;
  font-size: 10px;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  line-height: 1;
  padding: 0.45rem 0.6rem;
  border: 2px solid var(--color-nes-yellow);
}

.gg-nav__menu:hover,
.gg-nav__menu:focus-visible {
  color: var(--color-nes-black);
  background: var(--color-nes-yellow);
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

.gg-nav__drawer {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.gg-nav__drawer-link {
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
  width: 100%;
  text-align: left;
  color: var(--color-nes-white);
  text-decoration: none;
  background: transparent;
  cursor: pointer;
  font-size: 10px;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  line-height: 1;
  padding: 0.75rem 0.6rem;
  border: 2px solid var(--color-nes-cyan)/50;
}

.gg-nav__drawer-link:hover,
.gg-nav__drawer-link:focus-visible {
  color: var(--color-nes-black);
  background: var(--color-nes-cyan);
  border-color: var(--color-nes-yellow);
}

.gg-nav__drawer-link:disabled {
  opacity: 0.5;
  cursor: default;
}

@media (min-width: 640px) {
  .gg-nav__brand-name {
    display: inline;
  }

  .gg-nav__actions {
    display: flex;
  }

  .gg-nav__menu {
    display: none;
  }
}
</style>
