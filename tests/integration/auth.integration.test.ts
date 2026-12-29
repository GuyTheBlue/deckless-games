/**
 * Integration — auth flow through the REAL route handlers and REAL PocketBase.
 *
 * Scripted exactly as a browser walks it:
 *   register (POST /api/auth/register) → login → me → guard → logout → me
 *
 * The handlers run untouched; only the Nitro auto-imports are shimmed
 * (tests/integration/nitro-shim.ts) and the PocketBase instance is real.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type PocketBase from 'pocketbase'
import {
  cleanTestRecordsByPrefix,
  ensurePocketBase,
  runPrefix,
  testPrefix,
  TEST_USER_PASSWORD
} from './helpers'
import { installNitroShims, request, type Handler } from './nitro-shim'

const CLEANUP_PREFIX = testPrefix('AUTH')
const prefix = runPrefix('AUTH')
const PASSWORD = TEST_USER_PASSWORD

let admin: PocketBase
let registerHandler: Handler
let loginHandler: Handler
let meHandler: Handler
let logoutHandler: Handler
let sessionsListHandler: Handler

let userSeq = 0
function nextEmail(): string {
  userSeq++
  return `${prefix.toLowerCase()}-flow-${userSeq}@deckless-games.test`
}

beforeAll(async () => {
  installNitroShims()
  admin = await ensurePocketBase()
  await cleanTestRecordsByPrefix(admin, CLEANUP_PREFIX)

  registerHandler = (await import('../../server/api/auth/register.post')).default as Handler
  loginHandler = (await import('../../server/api/auth/login.post')).default as Handler
  meHandler = (await import('../../server/api/auth/me.get')).default as Handler
  logoutHandler = (await import('../../server/api/auth/logout.post')).default as Handler
  sessionsListHandler = (await import('../../server/api/sessions/index.get')).default as Handler
})

afterAll(async () => {
  await cleanTestRecordsByPrefix(admin, CLEANUP_PREFIX)
})

describe('auth flow — register → login → me → logout → guard', () => {
  it('registers a new user, sets the pb_auth cookie and stores a real users row', async () => {
    const jar: Record<string, string> = {}
    const email = nextEmail()

    const res = await request(jar, registerHandler, {
      body: { email, password: PASSWORD, passwordConfirm: PASSWORD, name: `${prefix} Registered` }
    })

    expect(res.status).toBe(200)
    const user = res.body?.user as Record<string, unknown>
    expect(user).toMatchObject({ email, name: `${prefix} Registered`, verified: false })
    expect(typeof user.id).toBe('string')
    // No secrets leak back to the client.
    expect(JSON.stringify(res.body)).not.toContain(PASSWORD)
    expect(JSON.stringify(res.body)).not.toContain('password')
    // The session cookie was issued.
    expect(jar.pb_auth).toBeTruthy()

    // …and the row really exists in PocketBase.
    const stored = await admin.collection('users').getOne(String(user.id))
    expect(stored.email).toBe(email)
    expect(stored.name).toBe(`${prefix} Registered`)
    expect((stored as Record<string, unknown>).password).toBeUndefined()
  })

  it('rejects a duplicate email with 409', async () => {
    const email = nextEmail()
    const body = { email, password: PASSWORD, passwordConfirm: PASSWORD, name: `${prefix} Dup` }

    const first = await request({}, registerHandler, { body })
    expect(first.status).toBe(200)

    const second = await request({}, registerHandler, { body })
    expect(second.status).toBe(409)
    expect(second.statusMessage).toMatch(/already/i)
  })

  it('rejects invalid registration input with 400', async () => {
    const badEmail = await request({}, registerHandler, {
      body: { email: 'not-an-email', password: PASSWORD, passwordConfirm: PASSWORD, name: 'Bad' }
    })
    expect(badEmail.status).toBe(400)

    const shortPassword = await request({}, registerHandler, {
      body: { email: nextEmail(), password: 'short', passwordConfirm: 'short', name: 'Short' }
    })
    expect(shortPassword.status).toBe(400)

    const mismatch = await request({}, registerHandler, {
      body: { email: nextEmail(), password: PASSWORD, passwordConfirm: `${PASSWORD}x`, name: 'Mismatch' }
    })
    expect(mismatch.status).toBe(400)

    const nameless = await request({}, registerHandler, {
      body: { email: nextEmail(), password: PASSWORD, passwordConfirm: PASSWORD, name: '   ' }
    })
    expect(nameless.status).toBe(400)
  })

  it('rejects a wrong password on login with 401', async () => {
    const email = nextEmail()
    const registered = await request({}, registerHandler, {
      body: { email, password: PASSWORD, passwordConfirm: PASSWORD, name: `${prefix} WrongPass` }
    })
    expect(registered.status).toBe(200)

    const res = await request({}, loginHandler, { body: { email, password: 'definitely-wrong' } })
    expect(res.status).toBe(401)
  })

  it('logs in with email + password, sets the cookie, and /me returns the same user', async () => {
    const email = nextEmail()
    const registered = await request({}, registerHandler, {
      body: { email, password: PASSWORD, passwordConfirm: PASSWORD, name: `${prefix} Login` }
    })
    const userId = (registered.body?.user as { id: string }).id

    const jar: Record<string, string> = {}
    const login = await request(jar, loginHandler, { body: { email, password: PASSWORD } })
    expect(login.status).toBe(200)
    expect((login.body?.user as { id: string }).id).toBe(userId)
    expect(jar.pb_auth).toBeTruthy()

    const me = await request(jar, meHandler)
    expect(me.status).toBe(200)
    expect(me.body?.user).toMatchObject({ id: userId, email, name: `${prefix} Login` })
  })

  it('answers 401 on /me without a session cookie and clears the cookie', async () => {
    const jar: Record<string, string> = { pb_auth: 'not-a-token' }
    const me = await request(jar, meHandler)
    expect(me.status).toBe(401)
    // The stale cookie is dropped from the jar.
    expect(jar.pb_auth).toBeUndefined()
  })

  it('guards the sessions route: 401 without a cookie, 200 with one', async () => {
    const email = nextEmail()
    await request({}, registerHandler, {
      body: { email, password: PASSWORD, passwordConfirm: PASSWORD, name: `${prefix} Guard` }
    })

    const anonymous = await request({}, sessionsListHandler)
    expect(anonymous.status).toBe(401)

    const jar: Record<string, string> = {}
    await request(jar, loginHandler, { body: { email, password: PASSWORD } })
    const authed = await request(jar, sessionsListHandler)
    expect(authed.status).toBe(200)
    expect(authed.body?.status).toBe('playing')
    expect(Array.isArray(authed.body?.sessions)).toBe(true)
  })

  it('logs out (clears the cookie, sends Clear-Site-Data) and /me then answers 401', async () => {
    const email = nextEmail()
    await request({}, registerHandler, {
      body: { email, password: PASSWORD, passwordConfirm: PASSWORD, name: `${prefix} Logout` }
    })

    const jar: Record<string, string> = {}
    await request(jar, loginHandler, { body: { email, password: PASSWORD } })
    expect(jar.pb_auth).toBeTruthy()

    const logout = await request(jar, logoutHandler)
    expect(logout.status).toBe(200)
    expect(logout.body?.ok).toBe(true)
    expect(logout.headers['clear-site-data']).toContain('cache')
    expect(jar.pb_auth).toBeUndefined()

    const me = await request(jar, meHandler)
    expect(me.status).toBe(401)
  })
})
