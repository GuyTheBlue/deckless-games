/**
 * PocketBase auth (core layer) — the single auth surface the UI talks to.
 *
 * The session is a `pb_auth` cookie written by the `/api/auth/*` server routes
 * and read by the PocketBase JS SDK's CookieAuthStore (app/plugins/pocketbase.client.ts).
 * On SSR the user is hydrated from that cookie (expired/malformed tokens count
 * as signed out); after any auth mutation the SDK store is re-synced from the
 * cookie so SDK calls carry the new token.
 *
 *   login(email, password)   → POST /api/auth/login
 *   register({...})          → POST /api/auth/register
 *   logout()                 → POST /api/auth/logout, clears SDK store + caches
 *   refresh()                → GET  /api/auth/me (revalidates + rotates cookie)
 *   setAvatar(id)            → POST /api/auth/avatar (pixel avatar id, JSON)
 */
import type { BaseAuthStore } from 'pocketbase'
import type { ComputedRef } from 'vue'
import {
  PB_AUTH_COOKIE,
  httpErrorStatus,
  parsePbAuthCookie,
  readPbAuthCookieFromDocument,
  syncPocketBaseAuthStore,
  userFromAuthCookie
} from '../../../../app/utils/pb-auth'
import type { AuthUser } from '../../../../app/utils/pb-auth'

export type { AuthUser }

export interface RegisterInput {
  email: string
  password: string
  name: string
  passwordConfirm?: string
}

export interface ResetPasswordInput {
  token: string
  password: string
  passwordConfirm?: string
}

export interface AuthMessage {
  success?: boolean
  message?: string
}

export interface AuthState {
  /** Reactive current user (null when signed out). */
  user: AuthUser | null
  /** Read-only alias of `user` — the signed-in user or null. */
  currentUser: ComputedRef<AuthUser | null>
  isSignedIn: ComputedRef<boolean>
  /** True when the signed-in user carries `role = admin` (behind-the-scenes access). */
  isAdmin: ComputedRef<boolean>
  login: (email: string, password: string) => Promise<AuthUser>
  register: (input: RegisterInput) => Promise<AuthUser>
  logout: () => Promise<void>
  refresh: () => Promise<AuthUser | null>
  /**
   * Saves a pixel avatar id (from layers/core/app/utils/pixel-avatars.ts) as
   * the caller's avatar. `''` clears it. There is no file upload any more.
   */
  setAvatar: (avatarId: string) => Promise<AuthUser>
  forgotPassword: (email: string) => Promise<AuthMessage>
  resetPassword: (input: ResetPasswordInput) => Promise<AuthMessage>
}

interface AuthResponse {
  user: AuthUser | null
}

type AuthStoreLike = Pick<BaseAuthStore, 'save' | 'clear'>

/** Cookie-derived user for the first render (SSR and client hydration). */
function initialAuthUser(): AuthUser | null {
  const raw = useCookie<unknown>(PB_AUTH_COOKIE, { default: () => null }).value
  const cookie = parsePbAuthCookie(raw)
  return userFromAuthCookie(cookie)
}

/** The client PocketBase SDK's auth store, when the plugin has provided one. */
function clientAuthStore(nuxtApp: ReturnType<typeof useNuxtApp>): AuthStoreLike | null {
  const pb = (nuxtApp as unknown as { $pb?: { authStore?: AuthStoreLike } }).$pb
  return pb?.authStore ?? null
}

export function useAuth(): AuthState {
  const user = useState<AuthUser | null>('gg-auth-user', initialAuthUser)
  const nuxtApp = useNuxtApp()

  /** Pull the freshly written `pb_auth` cookie into the SDK's auth store. */
  function syncClientStore(): void {
    if (import.meta.server) return
    const store = clientAuthStore(nuxtApp)
    if (store) syncPocketBaseAuthStore(store, readPbAuthCookieFromDocument())
  }

  function clearClientStore(): void {
    if (import.meta.server) return
    clientAuthStore(nuxtApp)?.clear()
  }

  async function login(email: string, password: string): Promise<AuthUser> {
    const res = await $fetch<AuthResponse>('/api/auth/login', {
      method: 'POST',
      body: { email, password }
    })
    if (!res?.user) throw new Error('Sign-in returned no user.')
    user.value = res.user
    syncClientStore()
    return res.user
  }

  async function register(input: RegisterInput): Promise<AuthUser> {
    const res = await $fetch<AuthResponse>('/api/auth/register', {
      method: 'POST',
      body: {
        email: input.email,
        password: input.password,
        passwordConfirm: input.passwordConfirm ?? input.password,
        name: input.name
      }
    })
    if (!res?.user) throw new Error('Registration returned no user.')
    user.value = res.user
    syncClientStore()
    return res.user
  }

  async function logout(): Promise<void> {
    try {
      await $fetch('/api/auth/logout', { method: 'POST' })
    }
    catch {
      // Even if the server is unreachable, drop the local session below.
    }
    user.value = null
    if (import.meta.client) {
      clearClientStore()
      // Shared-device safety net: the next user should not see cached assets.
      if (typeof caches !== 'undefined') {
        try {
          const names = await caches.keys()
          await Promise.all(names.map(name => caches.delete(name)))
        }
        catch {
          // Cache API unavailable (private mode / insecure context) — ignore.
        }
      }
    }
  }

  async function refresh(): Promise<AuthUser | null> {
    try {
      const res = await $fetch<AuthResponse>('/api/auth/me')
      user.value = res?.user ?? null
      syncClientStore()
      return user.value
    }
    catch (err) {
      if (httpErrorStatus(err) === 401) {
        user.value = null
        clearClientStore()
        return null
      }
      throw err
    }
  }

  async function setAvatar(avatarId: string): Promise<AuthUser> {
    const res = await $fetch<AuthResponse>('/api/auth/avatar', {
      method: 'POST',
      body: { avatar: avatarId }
    })
    if (!res?.user) throw new Error('Avatar update returned no user.')
    user.value = res.user
    syncClientStore()
    return res.user
  }

  /** Ask PocketBase to email a password reset link (POST /api/auth/forgot-password). */
  async function forgotPassword(email: string): Promise<AuthMessage> {
    return await $fetch<AuthMessage>('/api/auth/forgot-password', {
      method: 'POST',
      body: { email }
    })
  }

  /** Confirm a password reset with the emailed token (POST /api/auth/reset-password). */
  async function resetPassword(input: ResetPasswordInput): Promise<AuthMessage> {
    const res = await $fetch<AuthMessage>('/api/auth/reset-password', {
      method: 'POST',
      body: {
        token: input.token,
        password: input.password,
        passwordConfirm: input.passwordConfirm ?? input.password
      }
    })
    // The server drops the pb_auth cookie (a password change rotates the PB
    // token); clear the client store too so no stale session lingers.
    user.value = null
    clearClientStore()
    return res
  }

  const currentUser = computed(() => user.value)
  const isSignedIn = computed(() => user.value !== null)
  const isAdmin = computed(() => user.value?.role === 'admin')

  return {
    get user() { return user.value },
    currentUser,
    isSignedIn,
    isAdmin,
    login,
    register,
    logout,
    refresh,
    setAvatar,
    forgotPassword,
    resetPassword
  }
}
