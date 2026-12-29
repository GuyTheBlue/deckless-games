/**
 * Browser E2E helpers (kanban:t_44072903@deckless-games).
 *
 * The Playwright specs drive the REAL app against the dedicated test
 * PocketBase started by `scripts/e2e-stack.mjs` (fresh data dir per run,
 * 1180 Friends + 1395 Big Bang Theory questions imported, 7 system decks +
 * packs + tags seeded by
 * the migrations). Nothing is mocked.
 *
 * Every helper here either:
 *  - drives the browser the way a player would (register / login / logout), or
 *  - reads/writes PocketBase through its superuser REST API to SEED or VERIFY
 *    the persisted record (the "real data" half of the assertion), or
 *  - cleans the suite's own users up afterwards (`TEST-E2E-` prefix).
 */
import { expect, type Page } from '@playwright/test'

export const E2E_APP_PORT = process.env.E2E_PORT || '3100'
export const E2E_PB_PORT = process.env.E2E_PB_PORT || '8190'

export const BASE_URL = (process.env.E2E_BASE_URL || `http://127.0.0.1:${E2E_APP_PORT}`).replace(/\/+$/, '')
export const PB_URL = (process.env.E2E_PB_URL || `http://127.0.0.1:${E2E_PB_PORT}`).replace(/\/+$/, '')
export const PB_ADMIN_EMAIL = process.env.E2E_PB_EMAIL || 'admin@example.com'
export const PB_ADMIN_PASSWORD = process.env.E2E_PB_PASSWORD || 'admin123'

/** Known password for every E2E player (passes the strength meter). */
export const TEST_USER_PASSWORD = 'GgTestUser123!'

/** Reserved `.test` TLD (RFC 6761) — test-only addresses, can never receive real mail. */
export const TEST_EMAIL_DOMAIN = 'deckless-games.test'

/** Cleanup prefix for every user/deck the browser specs create. */
export const TEST_PREFIX = 'TEST-E2E-'

export interface TestIdentity {
  name: string
  email: string
  password: string
}

let identitySeq = 0

/** A fresh suite-scoped player (email starts with `test-e2e-<suite>-`). */
export function makeIdentity(suite: string): TestIdentity {
  identitySeq += 1
  const salt = `${Date.now().toString(36)}${identitySeq}`
  return {
    name: `${TEST_PREFIX}${suite.toUpperCase()} ${salt}`,
    email: `test-e2e-${suite.toLowerCase()}-${salt}@${TEST_EMAIL_DOMAIN}`,
    password: TEST_USER_PASSWORD
  }
}

/** Wait until Vue has hydrated the Nuxt root (SSR paints before handlers attach). */
export async function waitForHydration(page: Page): Promise<void> {
  await page.waitForFunction(() => Boolean((document.querySelector('#__nuxt') as (HTMLElement & { __vue_app__?: unknown }) | null)?.__vue_app__))
}

/**
 * Fill a field once hydration has settled. On a cold dev-server load hydration
 * can still be replacing the SSR DOM while Playwright fills the form, which
 * wipes the value and leaves the submit button clicking an empty form (the
 * first E2E spec in a run used to sit on /register forever). Fill, confirm the
 * value stuck, give hydration a beat, confirm again — retry until it holds.
 */
export async function fillStable(page: Page, selector: string, value: string): Promise<void> {
  for (let attempt = 0; attempt < 20; attempt++) {
    await page.fill(selector, value)
    if (await page.inputValue(selector) !== value) {
      await page.waitForTimeout(150)
      continue
    }
    await page.waitForTimeout(150)
    if (await page.inputValue(selector) === value) return
  }
  throw new Error(`Field ${selector} kept losing its value — hydration never settled`)
}

/* -------------------------------------------------------------------------- */
/* Browser flows                                                              */
/* -------------------------------------------------------------------------- */

/** Register through the real /register form and wait for the post-auth page. */
export async function registerViaUi(page: Page, user: TestIdentity, options: { url?: string } = {}): Promise<void> {
  await page.goto(options.url || '/register')
  await waitForHydration(page)
  await fillStable(page, '#register-name', user.name)
  await fillStable(page, '#register-email', user.email)
  await fillStable(page, '#register-password', user.password)
  await fillStable(page, '#register-confirm', user.password)
  await page.click('[data-register-submit]')
  await page.waitForURL(url => new URL(url).pathname !== '/register')
  await waitForHydration(page)
}

/** Sign in through the real /login form and wait for the post-auth page. */
export async function loginViaUi(page: Page, user: Pick<TestIdentity, 'email' | 'password'>): Promise<void> {
  await page.goto('/login')
  await waitForHydration(page)
  await fillStable(page, '#login-email', user.email)
  await fillStable(page, '#login-password', user.password)
  await page.click('[data-login-submit]')
  await page.waitForURL(url => new URL(url).pathname !== '/login')
  await waitForHydration(page)
}

/** Sign out from the account page and wait for the /login redirect. */
export async function logoutViaUi(page: Page): Promise<void> {
  await page.goto('/account')
  await waitForHydration(page)
  await page.click('[data-account-logout]')
  await page.waitForURL(url => new URL(url).pathname === '/login')
}

/* -------------------------------------------------------------------------- */
/* PocketBase superuser REST access (seed + verify)                           */
/* -------------------------------------------------------------------------- */

let adminToken: string | null = null

/** Superuser auth token for the dedicated test PocketBase. */
export async function pbAdminToken(): Promise<string> {
  if (adminToken) return adminToken
  const res = await fetch(`${PB_URL}/api/collections/_superusers/auth-with-password`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ identity: PB_ADMIN_EMAIL, password: PB_ADMIN_PASSWORD })
  })
  if (!res.ok) {
    throw new Error(`PocketBase superuser auth failed (${res.status}) at ${PB_URL} — is scripts/e2e-stack.mjs running?`)
  }
  const body = await res.json() as { token?: string }
  if (!body.token) throw new Error('PocketBase superuser auth returned no token')
  adminToken = body.token
  return adminToken
}

/** Admin-authenticated GET/POST/DELETE against the PocketBase REST API. */
export async function pbAdmin<T = unknown>(
  path: string,
  init: { method?: string, body?: unknown } = {}
): Promise<{ status: number, data: T }> {
  const token = await pbAdminToken()
  const res = await fetch(`${PB_URL}${path}`, {
    method: init.method || 'GET',
    headers: {
      authorization: token,
      ...(init.body === undefined ? {} : { 'content-type': 'application/json' })
    },
    body: init.body === undefined ? undefined : JSON.stringify(init.body)
  })
  const text = await res.text()
  let data: T
  try {
    data = (text ? JSON.parse(text) : undefined) as T
  }
  catch {
    data = text as unknown as T
  }
  return { status: res.status, data }
}

export interface PbList<T> {
  items: T[]
  totalItems: number
}

/** Full list (up to 200) of PocketBase records matching `filter`. */
export async function pbAdminList<T = Record<string, unknown>>(collection: string, filter: string): Promise<T[]> {
  const query = new URLSearchParams({ filter, perPage: '200' })
  const { status, data } = await pbAdmin<List<T>>(`/api/collections/${collection}/records?${query}`)
  if (status !== 200) throw new Error(`PocketBase list ${collection} failed (${status})`)
  return data.items
}

/** The user row the app registered, read straight from PocketBase. */
export async function findPbUserByEmail(email: string): Promise<Record<string, unknown> | null> {
  const safe = email.replace(/\\/g, '\\\\').replace(/"/g, '\\"')
  const rows = await pbAdminList('users', `email = "${safe}"`)
  return rows[0] ?? null
}

/** Delete every user (and cascaded data) plus custom decks created by one suite. */
export async function cleanupE2ESuite(suite: string): Promise<void> {
  const userPrefix = `test-e2e-${suite.toLowerCase()}-`
  const token = await pbAdminToken()
  const safe = (value: string) => value.replace(/\\/g, '\\\\').replace(/"/g, '\\"')

  const users = await pbAdminList<{ id: string }>('users', `email ~ "${safe(userPrefix)}"`).catch(() => [])
  for (const user of users) {
    await fetch(`${PB_URL}/api/collections/users/records/${user.id}`, {
      method: 'DELETE',
      headers: { authorization: token }
    }).catch(() => {})
  }

  // Custom decks carry the TEST-E2E- name prefix; delete any left behind.
  const decks = await pbAdminList<{ id: string }>('decks', `name ~ "${safe(TEST_PREFIX)}"`).catch(() => [])
  for (const deck of decks) {
    await fetch(`${PB_URL}/api/collections/decks/records/${deck.id}`, {
      method: 'DELETE',
      headers: { authorization: token }
    }).catch(() => {})
  }
}

/* -------------------------------------------------------------------------- */
/* Polling helpers (writes are optimistic/async in the app)                   */
/* -------------------------------------------------------------------------- */

/** Poll `probe` until it returns a truthy value (or fail the test). */
export async function waitForValue<T>(
  probe: () => Promise<T | null | undefined | false>,
  label: string,
  timeoutMs = 15000
): Promise<T> {
  const start = Date.now()
  while (Date.now() - start < timeoutMs) {
    const value = await probe()
    if (value) return value
    await new Promise(resolve => setTimeout(resolve, 250))
  }
  throw new Error(`Timed out waiting for ${label} after ${timeoutMs}ms`)
}

/** Assert a value converges — used for PocketBase-persisted state. */
export async function expectEventually<T>(
  probe: () => Promise<T>,
  expected: T,
  label: string,
  timeoutMs = 15000
): Promise<void> {
  await expect.poll(probe, { message: label, timeout: timeoutMs, intervals: [250, 500, 1000] }).toEqual(expected)
}

export { expect }
