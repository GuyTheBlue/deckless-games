/**
 * PocketBase auth helpers shared by the Nuxt app and the server routes.
 *
 * The session lives in ONE cookie, `pb_auth` — the same name the PocketBase JS
 * SDK uses — holding the URI-encoded JSON `{ token, record }` the SDK's own
 * `exportToCookie()` / `loadFromCookie()` speak. Keeping the SDK shape means
 * the server routes (which read/write the cookie with h3) and the client SDK
 * (`CookieAuthStore`, below) always agree on what is in the jar.
 *
 * The cookie is deliberately NOT httpOnly: the skill's logout pattern clears
 * it client-side (`useAuth().logout()`), and the SDK reads it from
 * `document.cookie`. CSRF exposure is bounded because PocketBase auth tokens
 * travel in the Authorization header, not in the cookie automatically.
 */
import { BaseAuthStore, cookieParse, getTokenPayload } from 'pocketbase'
import type { AuthRecord, SerializeOptions } from 'pocketbase'
import { normalisePixelAvatarId } from '../../layers/core/app/utils/pixel-avatars'

export const PB_AUTH_COOKIE = 'pb_auth'

/** Shape stored inside the `pb_auth` cookie (matches the PB SDK export). */
export interface PbAuthCookie {
  token: string
  record: PbUserRecord | null
}

/**
 * App-level role on the `users` collection (migration
 * 1798580000_users_role_field.js). `admin` unlocks the /admin area; anything
 * else — including a legacy row with no role at all — is a plain `player`.
 */
export type UserRole = 'player' | 'admin'

export const USER_ROLES: readonly UserRole[] = ['player', 'admin']

/** Normalise any stored/unknown role value to a UserRole (default `player`). */
export function userRole(value: unknown): UserRole {
  return String(value ?? '').trim().toLowerCase() === 'admin' ? 'admin' : 'player'
}

/** The subset of a PocketBase `users` record the UI needs. */
export interface PbUserRecord {
  [key: string]: unknown
  id: string
  email?: string
  name?: string
  avatar?: string
  role?: string
  collectionId?: string
  collectionName?: string
  verified?: boolean
}

/** Public auth user exposed by `useAuth()` — never carries the password/tokenKey. */
export interface AuthUser {
  id: string
  email: string
  name: string
  /**
   * Pixel avatar id from the catalogue (e.g. `friends-monica`), or `''` when
   * the player has not picked one. Never a file name — the avatar renders from
   * `PixelAvatar.vue`, so there is no avatar URL any more.
   */
  avatar: string
  role: UserRole
  verified: boolean
}

/** Parses a raw/URI-encoded `pb_auth` cookie value into `{ token, record }`. */
export function parsePbAuthCookie(raw: unknown): PbAuthCookie | null {
  if (raw === null || raw === undefined) return null

  let value: unknown = raw
  if (typeof raw === 'string') {
    const trimmed = raw.trim()
    if (!trimmed) return null
    try {
      value = JSON.parse(trimmed)
    }
    catch {
      try {
        value = JSON.parse(decodeURIComponent(trimmed))
      }
      catch {
        return null
      }
    }
  }

  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const obj = value as Record<string, unknown>
  const token = typeof obj.token === 'string' ? obj.token : ''
  if (!token) return null

  const record = obj.record && typeof obj.record === 'object' && !Array.isArray(obj.record)
    ? obj.record as PbUserRecord
    : null

  return { token, record }
}

/**
 * True when the JWT is structurally sound and its `exp` claim is in the
 * future. The server still verifies the signature on every request; this is
 * only the cheap client/SSR gate so an expired cookie redirects to /login
 * instead of painting a signed-in shell that 401s on first use.
 */
export function isPbTokenValid(token: string | null | undefined, nowMs: number = Date.now()): boolean {
  if (!token) return false
  const payload = getTokenPayload(token)
  const exp = typeof payload.exp === 'number' ? payload.exp : 0
  if (!exp) return false
  return exp * 1000 > nowMs
}

/** Absolute PocketBase file URL for a record's stored file field (avatar is a pixel id now, not a file). */
export function pbFileUrl(baseUrl: string, record: Pick<PbUserRecord, 'id' | 'collectionId' | 'collectionName'>, filename: string): string {
  if (!filename) return ''
  const owner = record.collectionId || record.collectionName || 'users'
  const base = baseUrl.replace(/\/+$/, '')
  return `${base}/api/files/${owner}/${record.id}/${filename}`
}

/**
 * Maps a PocketBase user record to the public `AuthUser` shape.
 * `avatar` is normalised to a known pixel avatar id (`''` for anything else).
 */
export function toAuthUser(record: PbUserRecord | null | undefined): AuthUser | null {
  if (!record || typeof record.id !== 'string' || !record.id) return null
  return {
    id: record.id,
    email: typeof record.email === 'string' ? record.email : '',
    name: typeof record.name === 'string' ? record.name : '',
    avatar: normalisePixelAvatarId(record.avatar),
    role: userRole(record.role),
    verified: record.verified === true
  }
}

/** The signed-in user a `pb_auth` cookie represents, or null if absent/expired. */
export function userFromAuthCookie(cookie: PbAuthCookie | null | undefined): AuthUser | null {
  if (!cookie || !isPbTokenValid(cookie.token)) return null
  return toAuthUser(cookie.record)
}

/** `document.cookie` when running in a browser, else null (SSR/Node safe). */
function browserCookieString(): string | null {
  const doc = (globalThis as { document?: { cookie?: string } }).document
  return typeof doc?.cookie === 'string' ? doc.cookie : null
}

function writeBrowserCookie(value: string): void {
  const doc = (globalThis as { document?: { cookie?: string } }).document
  if (doc) doc.cookie = value
}

function isBrowserHttps(): boolean {
  const loc = (globalThis as { location?: { protocol?: string } }).location
  return loc?.protocol === 'https:'
}

/** Reads the `pb_auth` cookie out of `document.cookie` (client only). */
export function readPbAuthCookieFromDocument(): PbAuthCookie | null {
  const cookieString = browserCookieString()
  if (!cookieString) return null
  const raw = cookieParse(cookieString)[PB_AUTH_COOKIE]
  if (!raw) return null
  return parsePbAuthCookie(raw)
}

/**
 * Mirrors a `pb_auth` cookie into the PocketBase SDK auth store so SDK calls
 * made after a server-route login/logout/avatar change carry the right token.
 * Works with any BaseAuthStore (CookieAuthStore, LocalAuthStore, a stub).
 */
export function syncPocketBaseAuthStore(
  store: Pick<BaseAuthStore, 'save' | 'clear'>,
  cookie: PbAuthCookie | null
): void {
  if (cookie?.token) {
    store.save(cookie.token, (cookie.record as unknown as AuthRecord) ?? null)
  }
  else {
    store.clear()
  }
}

/** HTTP status carried by an ofetch/FetchError (or a plain `{ status }`), else null. */
export function httpErrorStatus(err: unknown): number | null {
  if (!err || typeof err !== 'object') return null
  const record = err as { statusCode?: unknown, status?: unknown, response?: { status?: unknown } }
  for (const candidate of [record.statusCode, record.status, record.response?.status]) {
    if (typeof candidate === 'number' && candidate >= 400 && candidate < 600) return candidate
  }
  return null
}

/**
 * Human-facing message from a failed `/api/auth/*` call. Prefers the server's
 * own `message` (or a PocketBase field validation message), never the raw
 * ofetch "[POST] /api/..." text.
 */
export function authErrorMessage(err: unknown, fallback = 'Something went wrong. Please try again.'): string {
  if (err && typeof err === 'object') {
    const record = err as { data?: unknown, response?: unknown }
    for (const source of [record.data, record.response]) {
      if (!source || typeof source !== 'object') continue
      const message = (source as { message?: unknown }).message
      if (typeof message === 'string' && message.trim()) return message.trim()
      const fields = (source as { data?: unknown }).data
      if (!fields || typeof fields !== 'object') continue
      const inner = fields as Record<string, unknown>
      // PocketBase field validation: { data: { field: { message } } }. A
      // FetchError wraps that response one level deeper, so check both.
      const candidates = [
        ...Object.values(inner),
        ...(inner.data && typeof inner.data === 'object'
          ? Object.values(inner.data as Record<string, unknown>)
          : [])
      ]
      for (const value of candidates) {
        if (value && typeof value === 'object' && typeof (value as { message?: unknown }).message === 'string') {
          const fieldMessage = (value as { message: string }).message.trim()
          if (fieldMessage) return fieldMessage
        }
      }
    }
  }
  return fallback
}

/**
 * PocketBase auth store backed by the `pb_auth` cookie.
 *
 * Swap this in for the SDK's default LocalAuthStore (localStorage) so the
 * session token travels in the cookie the Nuxt middleware/SSR can read.
 * `exportToCookie()` keeps the SDK's `{ token, record }` JSON + expiry; we
 * override the flags to a JS-readable, Lax, SameSite cookie.
 */
export class CookieAuthStore extends BaseAuthStore {
  readonly name: string
  private readonly secure: boolean

  constructor(options: { name?: string, secure?: boolean } = {}) {
    super()
    this.name = options.name ?? PB_AUTH_COOKIE
    this.secure = options.secure ?? isBrowserHttps()

    const cookieString = browserCookieString()
    if (cookieString) {
      const raw = cookieParse(cookieString)[this.name]
      if (raw) this.loadFromCookie(cookieString, this.name)
    }
  }

  override save(token: string, record?: AuthRecord): void {
    super.save(token, record)
    this.persist()
  }

  override clear(): void {
    super.clear()
    this.persist()
  }

  private persist(): void {
    if (!browserCookieString()) return
    const options: SerializeOptions = {
      httpOnly: false,
      sameSite: 'lax',
      secure: this.secure,
      path: '/'
    }
    writeBrowserCookie(this.exportToCookie(options, this.name))
  }
}
