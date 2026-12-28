/**
 * Route-guard vocabulary for the auth middleware + login/register pages.
 *
 * Game pages and the account page need a signed-in PocketBase user; the
 * login + register pages are for guests only (a signed-in user is sent on).
 * Keeping the path lists here makes them unit-testable without spinning up a
 * router, and keeps the middleware from hard-coding strings in two places.
 */

/** Route prefixes that require a signed-in user. */
export const AUTH_PROTECTED_PATHS = ['/game', '/account', '/admin'] as const

/** Route prefixes that only make sense for a signed-out visitor. */
export const AUTH_GUEST_PATHS = ['/login', '/register'] as const

/** Route prefixes that require an admin (`users.role = admin`) on top of a session. */
export const ADMIN_PATHS = ['/admin'] as const

function matchesPath(path: string, prefix: string): boolean {
  const clean = path.length > 1 ? path.replace(/\/+$/, '') : path
  return clean === prefix || clean.startsWith(`${prefix}/`)
}

/** True when `path` (a Nuxt route path) needs a signed-in user. */
export function isProtectedPath(path: string): boolean {
  return AUTH_PROTECTED_PATHS.some(prefix => matchesPath(path, prefix))
}

/** True when `path` is a guest-only page (login/register). */
export function isGuestOnlyPath(path: string): boolean {
  return AUTH_GUEST_PATHS.some(prefix => matchesPath(path, prefix))
}

/** True when `path` is behind-the-scenes (admin-only) — e.g. /admin. */
export function isAdminPath(path: string): boolean {
  return ADMIN_PATHS.some(prefix => matchesPath(path, prefix))
}

/**
 * Sanitises a `?redirect=` query value into a same-origin path. Anything
 * protocol-relative (`//evil`) or absolute is rejected so login can never be
 * turned into an open redirect.
 */
export function safeAuthRedirect(value: unknown, fallback = '/'): string {
  const raw = Array.isArray(value) ? value[0] : value
  if (typeof raw !== 'string') return fallback
  const trimmed = raw.trim()
  if (!trimmed || !trimmed.startsWith('/') || trimmed.startsWith('//') || trimmed.startsWith('/\\')) return fallback
  return trimmed
}
