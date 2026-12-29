/**
 * Nitro auto-import shims for integration tests.
 *
 * Vitest runs handler modules as plain TypeScript, not inside the Nuxt
 * build — so the bare identifiers Nitro normally provides (`defineEventHandler`,
 * `readBody`, `createError`, `useRuntimeConfig`, `getCookie`, `setCookie`,
 * the `server/utils/*` helpers) are absent. Installing them on `globalThis`
 * before the handler modules are imported lets the REAL handlers run with
 * their REAL stores (deck-store / game-session-store) against the REAL
 * PocketBase instance — the exact pattern tappdraw's handler-level
 * integration suites use.
 *
 * Handler files must therefore be loaded with a dynamic `import()` AFTER
 * `installNitroShims()` (a static import is hoisted and evaluates
 * `defineEventHandler(...)` before the globals exist).
 */
import { vi } from 'vitest'
import * as pocketbaseServer from '~~/server/utils/pocketbase'
import * as deckStore from '~~/server/utils/deck-store'
import * as gameSessionStore from '~~/server/utils/game-session-store'
import * as adminGate from '~~/server/utils/admin'
import * as adminStore from '~~/server/utils/admin-store'
import { ADMIN_EMAIL, ADMIN_PASSWORD, PB_URL } from './helpers'

/**
 * Nuxt's auto-import transform rewrites `useRuntimeConfig(...)` in server files
 * into an import from `#app/nuxt`, which needs a live Nuxt app instance
 * (`useNuxtApp()` throws NUXT_E1001 in a node vitest worker). The transform
 * only targets Nuxt app auto-imports — Nitro helpers (`defineEventHandler`,
 * `readBody`, `createError`, …) and `server/utils/*` stay bare and resolve
 * through the globalThis shims installed below. So mocking this ONE module to
 * return the same runtime config the app's nuxt.config builds lets the REAL
 * handlers run against the REAL PocketBase.
 */
vi.mock('#app/nuxt', async (importOriginal) => {
  const mod = await importOriginal<Record<string, unknown>>()
  return {
    ...mod,
    useRuntimeConfig: () => ({
      public: {
        pocketbaseUrl: PB_URL,
        features: { core: true, trivia: true }
      },
      pocketbaseAdminEmail: ADMIN_EMAIL,
      pocketbaseAdminPassword: ADMIN_PASSWORD
    })
  }
})

export interface CookieWrite {
  value: string
  options?: Record<string, unknown>
}

export interface TestEvent {
  cookies: Record<string, string>
  setCookies: Record<string, CookieWrite>
  headers: Record<string, string>
  responseHeaders: Record<string, string>
  body?: unknown
  params: Record<string, string>
  query: Record<string, string>
}

export type Handler = (event: TestEvent) => Promise<unknown> | unknown

export interface CreateEventOptions {
  cookies?: Record<string, string>
  headers?: Record<string, string>
  body?: unknown
  params?: Record<string, string>
  query?: Record<string, string>
}

export function createEvent(options: CreateEventOptions = {}): TestEvent {
  return {
    cookies: { ...(options.cookies ?? {}) },
    setCookies: {},
    headers: { ...(options.headers ?? {}) },
    responseHeaders: {},
    body: options.body,
    params: { ...(options.params ?? {}) },
    query: { ...(options.query ?? {}) }
  }
}

/** Fold a handler's `setCookie` writes into the caller's cookie jar. */
export function applyResponseCookies(jar: Record<string, string>, event: TestEvent): void {
  for (const [name, write] of Object.entries(event.setCookies)) {
    const maxAge = typeof write.options?.maxAge === 'number' ? write.options.maxAge : null
    if (!write.value || maxAge === 0) Reflect.deleteProperty(jar, name)
    else jar[name] = write.value
  }
}

/** h3's `createError` shape — carries statusCode/statusMessage/message. */
export function createTestError(input: string | {
  statusCode?: number
  statusMessage?: string
  message?: string
}): Error {
  const options = typeof input === 'string' ? { message: input } : input
  const error = new Error(options.message || options.statusMessage || 'Error') as Error & {
    statusCode?: number
    statusMessage?: string
  }
  error.statusCode = options.statusCode ?? 500
  if (options.statusMessage) error.statusMessage = options.statusMessage
  return error
}

export interface HandlerResult {
  status: number
  body: Record<string, unknown> | null
  statusMessage?: string
  error?: Error
  headers: Record<string, string>
}

/** Call one handler with a test event; never throws — returns status + body. */
export async function callHandler(handler: Handler, event: TestEvent): Promise<HandlerResult> {
  try {
    const result = await handler(event)
    return {
      status: 200,
      body: (result ?? null) as Record<string, unknown> | null,
      headers: event.responseHeaders
    }
  }
  catch (err) {
    const failure = err as Error & { statusCode?: number; statusMessage?: string }
    return {
      status: typeof failure.statusCode === 'number' ? failure.statusCode : 500,
      body: null,
      statusMessage: failure.statusMessage ?? failure.message,
      error: failure,
      headers: event.responseHeaders
    }
  }
}

/**
 * Run a handler as a request: build the event from the jar, call it, then fold
 * any `Set-Cookie` writes back into the jar (like a browser session would).
 */
export async function request(
  jar: Record<string, string>,
  handler: Handler,
  options: Omit<CreateEventOptions, 'cookies'> = {}
): Promise<HandlerResult> {
  const event = createEvent({ ...options, cookies: { ...jar } })
  const result = await callHandler(handler, event)
  applyResponseCookies(jar, event)
  return result
}

let installed = false

/**
 * Install the Nitro auto-imports on globalThis. Idempotent. Must be called
 * before dynamically importing any handler module.
 */
export function installNitroShims(): void {
  if (installed) return
  installed = true

  const g = globalThis as unknown as Record<string, unknown>

  g.defineEventHandler = (handler: unknown) => handler
  g.createError = createTestError
  g.readBody = async (event: TestEvent) => (event as TestEvent).body
  g.getCookie = (event: TestEvent, name: string) => event.cookies[name]
  g.setCookie = (event: TestEvent, name: string, value: string, options?: Record<string, unknown>) => {
    event.setCookies[name] = { value: String(value ?? ''), options }
  }
  g.getRequestProtocol = (event: TestEvent) => event.headers['x-forwarded-proto'] ?? 'http'
  g.getRouterParam = (event: TestEvent, name: string) => event.params[name]
  g.getQuery = (event: TestEvent) => event.query
  g.setHeader = (event: TestEvent, name: string, value: string) => {
    event.responseHeaders[name.toLowerCase()] = String(value)
  }
  g.useRuntimeConfig = () => ({
    public: {
      pocketbaseUrl: PB_URL,
      features: { core: true, trivia: true }
    },
    pocketbaseAdminEmail: ADMIN_EMAIL,
    pocketbaseAdminPassword: ADMIN_PASSWORD
  })

  // Every server/utils export is a Nitro auto-import in the real app.
  for (const mod of [pocketbaseServer, deckStore, gameSessionStore, adminGate, adminStore]) {
    for (const [name, value] of Object.entries(mod as Record<string, unknown>)) {
      if (typeof value === 'function') g[name] = value
    }
  }
}
