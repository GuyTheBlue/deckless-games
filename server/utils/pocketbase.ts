/**
 * Server-side PocketBase helpers (nuxt-pocketbase-integration pattern).
 *
 * Two clients, chosen by who the write belongs to:
 *   useServerPocketBase(event)      session client — carries the caller's
 *                                   `pb_auth` token, so PocketBase API rules
 *                                   (owner = @request.auth.id) apply to every
 *                                   read/write. Use for user-scoped work.
 *   useServerPocketBaseAdmin(event) system admin client — signs in as the
 *                                   `_superusers` account from runtimeConfig.
 *                                   Only for privileged writes (creating a
 *                                   user at registration).
 *
 * The session cookie `pb_auth` holds URI-encoded JSON `{ token, record }` —
 * the exact shape the PocketBase JS SDK exports/loads, so the browser SDK and
 * these routes stay in sync on one cookie.
 */
import PocketBase, { getTokenPayload } from 'pocketbase'
import type { RecordModel } from 'pocketbase'
import { PB_AUTH_COOKIE, isPbTokenValid, parsePbAuthCookie } from '~~/app/utils/pb-auth'
import type { PbAuthCookie, PbUserRecord } from '~~/app/utils/pb-auth'

type ServerEvent = Parameters<typeof getCookie>[0]

/** Reads and parses the `pb_auth` cookie from an incoming request. */
export function readPbAuthCookie(event: ServerEvent): PbAuthCookie | null {
  const raw = getCookie(event, PB_AUTH_COOKIE)
  if (!raw) return null
  return parsePbAuthCookie(raw)
}

function isHttpsRequest(event: ServerEvent): boolean {
  try {
    return getRequestProtocol(event, { xForwardedProto: true }) === 'https'
  }
  catch {
    return false
  }
}

/**
 * Writes the session cookie. Not httpOnly on purpose (the skill's logout flow
 * clears it client-side and the SDK reads it from document.cookie); expiry
 * follows the JWT's own `exp` claim.
 */
export function writePbAuthCookie(event: ServerEvent, token: string, record: RecordModel | PbUserRecord | null): void {
  const payload = getTokenPayload(token)
  const exp = typeof payload.exp === 'number' ? payload.exp : 0
  const now = Math.floor(Date.now() / 1000)
  const maxAge = exp ? Math.max(1, exp - now) : undefined

  setCookie(event, PB_AUTH_COOKIE, JSON.stringify({ token, record }), {
    httpOnly: false,
    sameSite: 'lax',
    secure: isHttpsRequest(event),
    path: '/',
    maxAge
  })
}

/** Drops the session cookie (logout). */
export function clearPbAuthCookie(event: ServerEvent): void {
  setCookie(event, PB_AUTH_COOKIE, '', {
    httpOnly: false,
    sameSite: 'lax',
    secure: isHttpsRequest(event),
    path: '/',
    maxAge: 0
  })
}

/**
 * Request-scoped PocketBase client carrying the caller's session token.
 * Calls are made with the caller's identity; PocketBase rules do the access
 * control (owner-only records, self-only user updates).
 */
export function useServerPocketBase(event: ServerEvent): PocketBase {
  const config = useRuntimeConfig(event)
  const pb = new PocketBase(config.public.pocketbaseUrl)
  pb.autoCancellation(false)

  const auth = readPbAuthCookie(event)
  if (auth?.token) {
    pb.authStore.save(auth.token, (auth.record as unknown as RecordModel) ?? null)
  }

  return pb
}

/**
 * System admin client (`_superusers`). Privileged writes only — creating
 * users at registration. Throws 503 when the admin credentials are missing or
 * rejected so the caller never silently falls back to an unauthenticated
 * write.
 */
export async function useServerPocketBaseAdmin(event: ServerEvent): Promise<PocketBase> {
  const config = useRuntimeConfig(event)
  const email = String(config.pocketbaseAdminEmail || '')
  const password = String(config.pocketbaseAdminPassword || '')

  if (!email || !password) {
    throw createError({
      statusCode: 503,
      statusMessage: 'Admin credentials missing',
      message: 'PocketBase admin credentials are not configured (NUXT_POCKETBASE_ADMIN_EMAIL / NUXT_POCKETBASE_ADMIN_PASSWORD).'
    })
  }

  const pb = new PocketBase(config.public.pocketbaseUrl)
  pb.autoCancellation(false)

  try {
    await pb.collection('_superusers').authWithPassword(email, password)
  }
  catch {
    throw createError({
      statusCode: 503,
      statusMessage: 'Admin sign-in failed',
      message: 'PocketBase admin credentials were rejected.'
    })
  }

  return pb
}

/**
 * Session guard for API routes: returns the session client + the caller's
 * user record, or throws 401. Expired tokens are rejected before any round-trip.
 */
export function requireSessionPocketBase(event: ServerEvent): { pb: PocketBase, record: PbUserRecord, token: string } {
  const pb = useServerPocketBase(event)
  const token = pb.authStore.token
  const record = pb.authStore.record as unknown as PbUserRecord | null

  if (!token || !isPbTokenValid(token) || !record?.id) {
    throw createError({ statusCode: 401, statusMessage: 'Unauthorized', message: 'Sign in to continue.' })
  }

  return { pb, record, token }
}

/** HTTP status of a PocketBase SDK error, or null when it was not one. */
export function pocketBaseErrorStatus(err: unknown): number | null {
  if (err && typeof err === 'object' && 'status' in err) {
    const status = (err as { status?: unknown }).status
    if (typeof status === 'number' && status >= 400 && status < 600) return status
  }
  return null
}

/**
 * Human message from a PocketBase SDK error: the response message, else the
 * first field validation message, else the fallback.
 */
export function pocketBaseErrorMessage(err: unknown, fallback: string): string {
  if (err && typeof err === 'object') {
    const candidate = err as { response?: { message?: unknown, data?: Record<string, { message?: unknown }> }, data?: { message?: unknown, data?: Record<string, { message?: unknown }> } }
    const response = candidate.response ?? candidate.data
    if (response) {
      if (typeof response.message === 'string' && response.message && response.message !== 'Failed to authenticate.') {
        return response.message
      }
      const fields = (response as { data?: Record<string, { message?: unknown }> }).data
      if (fields && typeof fields === 'object') {
        for (const value of Object.values(fields)) {
          if (value && typeof value.message === 'string' && value.message) return value.message
        }
      }
    }
  }
  return fallback
}
