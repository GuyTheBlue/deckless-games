/**
 * Auth helpers unit tests — the pure, framework-free pieces behind
 * useAuth() / the auth middleware / the server routes:
 *   app/utils/pb-auth.ts     cookie parsing, token validity, record mapping
 *   app/utils/auth-guards.ts protected / guest path matching + redirect safety
 */
import { describe, expect, it, vi } from 'vitest'
import {
  PB_AUTH_COOKIE,
  authErrorMessage,
  httpErrorStatus,
  isPbTokenValid,
  parsePbAuthCookie,
  pbFileUrl,
  readPbAuthCookieFromDocument,
  syncPocketBaseAuthStore,
  toAuthUser,
  userFromAuthCookie,
  userRole
} from '../../app/utils/pb-auth'
import {
  AUTH_GUEST_PATHS,
  AUTH_PROTECTED_PATHS,
  isAdminPath,
  isGuestOnlyPath,
  isProtectedPath,
  safeAuthRedirect
} from '../../app/utils/auth-guards'

/** Builds an unsigned JWT-shaped token whose payload carries `exp`. */
function tokenWithExp(expSecondsFromNow: number): string {
  const payload = { id: 'user1', type: 'auth', exp: Math.floor(Date.now() / 1000) + expSecondsFromNow }
  const b64 = Buffer.from(JSON.stringify(payload)).toString('base64url')
  return `header.${b64}.signature`
}

const record = {
  id: 'user1',
  collectionId: 'pbc_users',
  collectionName: 'users',
  email: 'player@example.com',
  name: 'Player One',
  avatar: 'friends-monica',
  verified: true
}

describe('parsePbAuthCookie', () => {
  it('returns null for missing / malformed values', () => {
    expect(parsePbAuthCookie(null)).toBeNull()
    expect(parsePbAuthCookie(undefined)).toBeNull()
    expect(parsePbAuthCookie('')).toBeNull()
    expect(parsePbAuthCookie('not json')).toBeNull()
    expect(parsePbAuthCookie('{"record":{}}')).toBeNull()
    expect(parsePbAuthCookie({ token: 123 })).toBeNull()
    expect(parsePbAuthCookie([])).toBeNull()
  })

  it('parses raw JSON and URI-encoded JSON cookie values', () => {
    const token = tokenWithExp(600)
    const raw = JSON.stringify({ token, record })
    const fromRaw = parsePbAuthCookie(raw)
    const fromEncoded = parsePbAuthCookie(encodeURIComponent(raw))
    expect(fromRaw?.token).toBe(token)
    expect(fromRaw?.record?.id).toBe('user1')
    expect(fromEncoded?.token).toBe(token)
    expect(fromEncoded?.record?.email).toBe('player@example.com')
  })

  it('treats a non-object record as absent but keeps the token', () => {
    const parsed = parsePbAuthCookie({ token: 'abc', record: 'nope' })
    expect(parsed).toEqual({ token: 'abc', record: null })
  })
})

describe('isPbTokenValid', () => {
  it('accepts a token whose exp is in the future', () => {
    expect(isPbTokenValid(tokenWithExp(600))).toBe(true)
  })

  it('rejects expired, empty and garbage tokens', () => {
    expect(isPbTokenValid(tokenWithExp(-60))).toBe(false)
    expect(isPbTokenValid('')).toBe(false)
    expect(isPbTokenValid(null)).toBe(false)
    expect(isPbTokenValid('not-a-jwt')).toBe(false)
  })
})

describe('pbFileUrl / toAuthUser / userFromAuthCookie', () => {
  it('builds the PocketBase file URL from collectionId, collectionName or users', () => {
    expect(pbFileUrl('http://127.0.0.1:8090/', record, 'avatar_abc.png'))
      .toBe('http://127.0.0.1:8090/api/files/pbc_users/user1/avatar_abc.png')
    expect(pbFileUrl('http://pb.local', { id: 'u2', collectionName: 'users' }, 'a.png'))
      .toBe('http://pb.local/api/files/users/u2/a.png')
    expect(pbFileUrl('http://pb.local', { id: 'u3' }, 'a.png'))
      .toBe('http://pb.local/api/files/users/u3/a.png')
    expect(pbFileUrl('http://pb.local', record, '')).toBe('')
  })

  it('maps a PocketBase record to the public AuthUser shape (avatar = pixel avatar id)', () => {
    expect(toAuthUser(record)).toEqual({
      id: 'user1',
      email: 'player@example.com',
      name: 'Player One',
      avatar: 'friends-monica',
      role: 'player',
      verified: true
    })
    expect(toAuthUser(null)).toBeNull()
    expect(toAuthUser({ name: 'no id' } as never)).toBeNull()
  })

  it('drops anything that is not a known pixel avatar id (legacy uploads, junk, empty)', () => {
    expect(toAuthUser({ ...record, avatar: 'avatar_abc.png' })?.avatar).toBe('')
    expect(toAuthUser({ ...record, avatar: 'friends-nobody' })?.avatar).toBe('')
    expect(toAuthUser({ ...record, avatar: '' })?.avatar).toBe('')
    expect(toAuthUser({ id: 'user2', email: 'x@example.com' })?.avatar).toBe('')
    expect(toAuthUser({ ...record, avatar: '  friends-joey  ' })?.avatar).toBe('friends-joey')
  })

  it('carries an admin role through toAuthUser', () => {
    const admin = toAuthUser({ ...record, role: 'admin' })
    expect(admin?.role).toBe('admin')
    const unknownRole = toAuthUser({ ...record, role: 'superuser' })
    expect(unknownRole?.role).toBe('player')
  })

  it('normalises any stored role value to player|admin', () => {
    expect(userRole('admin')).toBe('admin')
    expect(userRole(' ADMIN ')).toBe('admin')
    expect(userRole('player')).toBe('player')
    expect(userRole('')).toBe('player')
    expect(userRole(undefined)).toBe('player')
    expect(userRole(null)).toBe('player')
    expect(userRole('superuser')).toBe('player')
  })

  it('derives the signed-in user from a valid cookie only', () => {
    const valid = { token: tokenWithExp(600), record }
    expect(userFromAuthCookie(valid)?.id).toBe('user1')
    expect(userFromAuthCookie({ token: tokenWithExp(-10), record })).toBeNull()
    expect(userFromAuthCookie(null)).toBeNull()
  })
})

describe('syncPocketBaseAuthStore', () => {
  it('saves token + record when the cookie is present, clears otherwise', () => {
    const store = { save: vi.fn(), clear: vi.fn() }
    syncPocketBaseAuthStore(store, { token: 'tok', record })
    expect(store.save).toHaveBeenCalledWith('tok', record)
    expect(store.clear).not.toHaveBeenCalled()

    syncPocketBaseAuthStore(store, null)
    expect(store.clear).toHaveBeenCalledTimes(1)
  })
})

describe('httpErrorStatus / authErrorMessage', () => {
  it('reads status from ofetch / PocketBase error shapes', () => {
    expect(httpErrorStatus({ statusCode: 401 })).toBe(401)
    expect(httpErrorStatus({ status: 409 })).toBe(409)
    expect(httpErrorStatus({ response: { status: 502 } })).toBe(502)
    expect(httpErrorStatus(new Error('boom'))).toBeNull()
    expect(httpErrorStatus(null)).toBeNull()
  })

  it('prefers the server message, then a nested field message, then fallback', () => {
    expect(authErrorMessage({ data: { message: 'Invalid email or password.' } })).toBe('Invalid email or password.')
    expect(authErrorMessage({ response: { message: 'Nope' } })).toBe('Nope')
    expect(authErrorMessage({ data: { data: { email: { message: 'Already used' } } } })).toBe('Already used')
    expect(authErrorMessage(new Error('[POST] /api/auth/login: 401'), 'Fallback')).toBe('Fallback')
    expect(authErrorMessage(null)).toBe('Something went wrong. Please try again.')
  })
})

describe('readPbAuthCookieFromDocument', () => {
  it('returns null when there is no pb_auth cookie', () => {
    document.cookie = `${PB_AUTH_COOKIE}=; path=/; max-age=0`
    expect(readPbAuthCookieFromDocument()).toBeNull()
  })

  it('reads and parses the pb_auth cookie the SDK would write', () => {
    const token = tokenWithExp(600)
    document.cookie = `${PB_AUTH_COOKIE}=${encodeURIComponent(JSON.stringify({ token, record }))}; path=/`
    const parsed = readPbAuthCookieFromDocument()
    expect(parsed?.token).toBe(token)
    expect(parsed?.record?.id).toBe('user1')
  })
})

describe('auth-guards', () => {
  it('lists the protected prefixes and matches exact + child paths only', () => {
    expect(AUTH_PROTECTED_PATHS).toEqual(['/game', '/account', '/admin'])
    expect(AUTH_GUEST_PATHS).toEqual(['/login', '/register'])

    expect(isProtectedPath('/game')).toBe(true)
    expect(isProtectedPath('/game/clever-decks')).toBe(true)
    expect(isProtectedPath('/game/clever-decks/')).toBe(true)
    expect(isProtectedPath('/account')).toBe(true)
    expect(isProtectedPath('/account/settings')).toBe(true)
    expect(isProtectedPath('/admin')).toBe(true)
    expect(isProtectedPath('/admin/users')).toBe(true)
    expect(isProtectedPath('/gamer')).toBe(false)
    expect(isProtectedPath('/accounting')).toBe(false)
    expect(isProtectedPath('/')).toBe(false)
    expect(isProtectedPath('/login')).toBe(false)
  })

  it('marks /admin and its children as admin-only paths', () => {
    expect(isAdminPath('/admin')).toBe(true)
    expect(isAdminPath('/admin/')).toBe(true)
    expect(isAdminPath('/admin/users')).toBe(true)
    expect(isAdminPath('/administrator')).toBe(false)
    expect(isAdminPath('/game/admin')).toBe(false)
    expect(isAdminPath('/account')).toBe(false)
    expect(isAdminPath('/')).toBe(false)
  })

  it('marks login + register as guest-only', () => {
    expect(isGuestOnlyPath('/login')).toBe(true)
    expect(isGuestOnlyPath('/register')).toBe(true)
    expect(isGuestOnlyPath('/login/x')).toBe(true)
    expect(isGuestOnlyPath('/loginx')).toBe(false)
    expect(isGuestOnlyPath('/account')).toBe(false)
  })

  it('sanitises ?redirect= to same-origin paths only', () => {
    expect(safeAuthRedirect('/game/clever-decks')).toBe('/game/clever-decks')
    expect(safeAuthRedirect(['/account', '/other'])).toBe('/account')
    expect(safeAuthRedirect('//evil.example/phish')).toBe('/')
    expect(safeAuthRedirect('https://evil.example')).toBe('/')
    expect(safeAuthRedirect('/\\evil.example')).toBe('/')
    expect(safeAuthRedirect('')).toBe('/')
    expect(safeAuthRedirect(undefined)).toBe('/')
    expect(safeAuthRedirect(null, '/home')).toBe('/home')
  })
})
