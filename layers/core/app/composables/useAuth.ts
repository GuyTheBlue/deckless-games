/**
 * Auth stub (core layer).
 *
 * Real auth lands with the PocketBase integration: a sign-in against the
 * PocketBase `users` collection, with the session token kept in the PB SDK's
 * auth store. Until then this reports signed-out and refuses sign-in so no
 * caller can mistake a stub for a working login.
 */
export interface AuthUser {
  id: string
  name: string
  email: string
}

export interface AuthState {
  user: AuthUser | null
  isSignedIn: boolean
  signIn: (email: string, password: string) => Promise<{ ok: boolean, reason?: string }>
  signOut: () => void
}

export function useAuth(): AuthState {
  const user = useState<AuthUser | null>('gg-auth-user', () => null)

  async function signIn(_email: string, _password: string) {
    return { ok: false, reason: 'auth-not-implemented' }
  }

  function signOut() {
    user.value = null
  }

  return {
    get user() { return user.value },
    get isSignedIn() { return user.value !== null },
    signIn,
    signOut
  }
}
