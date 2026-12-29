/**
 * Integration — email queue flow through the REAL route handlers and REAL
 * PocketBase (kanban:t_f6fe2119@deckless-games).
 *
 *   POST /api/email/enqueue       (superuser only) → PENDING row in email_queue
 *   POST /api/auth/forgot-password → PocketBase renders the reset mail, the
 *                                    pb_hooks mailer hook parks it in
 *                                    email_queue (PENDING) instead of sending
 *
 * The actual SMTP send is done later by the PocketBase cron worker
 * (`email_queue_worker`, pb_hooks/email-queue.pb.js). With SMTP disabled (the
 * dev/test default) the worker does nothing, so rows stay PENDING and nothing
 * is marked SENT without a real delivery — which is what these tests assert.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type PocketBase from 'pocketbase'
import type { RecordModel } from 'pocketbase'
import {
  ADMIN_EMAIL,
  ADMIN_PASSWORD,
  cleanTestRecordsByPrefix,
  createTestUser,
  ensurePocketBase,
  newPocketBaseClient,
  runPrefix,
  sessionCookieFor,
  testPrefix,
  TEST_EMAIL_DOMAIN
} from './helpers'
import { installNitroShims, request, type Handler } from './nitro-shim'

const CLEANUP_PREFIX = testPrefix('EMAIL')
const prefix = runPrefix('EMAIL')

let admin: PocketBase
let enqueueHandler: Handler
let forgotPasswordHandler: Handler

const recipient = (tag: string) => `${prefix.toLowerCase()}-${tag}@${TEST_EMAIL_DOMAIN}`

async function superuserCookie(): Promise<Record<string, string>> {
  const pb = await newPocketBaseClient()
  const auth = await pb.collection('_superusers').authWithPassword(ADMIN_EMAIL, ADMIN_PASSWORD)
  return { pb_auth: JSON.stringify({ token: auth.token, record: auth.record }) }
}

/** Queue rows owned by this run (recipient carries the run prefix). */
async function queueRows(): Promise<RecordModel[]> {
  return admin.collection('email_queue').getFullList({
    filter: `to ~ "${prefix.toLowerCase()}"`,
    sort: 'created',
    requestKey: null
  }).catch(() => [] as RecordModel[])
}

async function clearQueue(): Promise<void> {
  for (const row of await queueRows()) {
    await admin.collection('email_queue').delete(row.id).catch(() => {})
  }
}

beforeAll(async () => {
  installNitroShims()
  admin = await ensurePocketBase()
  await cleanTestRecordsByPrefix(admin, CLEANUP_PREFIX)

  enqueueHandler = (await import('../../server/api/email/enqueue.post')).default as Handler
  forgotPasswordHandler = (await import('../../server/api/auth/forgot-password.post')).default as Handler
})

beforeEach(async () => {
  await clearQueue()
})

afterAll(async () => {
  try {
    await clearQueue()
  } finally {
    await cleanTestRecordsByPrefix(admin, CLEANUP_PREFIX)
  }
})

describe('POST /api/email/enqueue', () => {
  it('rejects an anonymous caller with 401 and writes nothing', async () => {
    const res = await request({}, enqueueHandler, {
      body: { to: recipient('anon'), subject: 'S', html: '<p>h</p>', emailType: 'test' }
    })

    expect(res.status).toBe(401)
    expect(await queueRows()).toHaveLength(0)
  })

  it('rejects a normal player session with 403 (no spam relay for users)', async () => {
    const player = await createTestUser(admin, prefix)
    const cookie = await sessionCookieFor(player)

    const res = await request(cookie, enqueueHandler, {
      body: { to: recipient('player'), subject: 'S', html: '<p>h</p>', emailType: 'test' }
    })

    expect(res.status).toBe(403)
    expect(await queueRows()).toHaveLength(0)
  })

  it('rejects invalid input from a superuser with 400', async () => {
    const cookie = await superuserCookie()

    const badEmail = await request(cookie, enqueueHandler, {
      body: { to: 'not-an-email', subject: 'S', html: '<p>h</p>', emailType: 'test' }
    })
    expect(badEmail.status).toBe(400)

    const badType = await request(cookie, enqueueHandler, {
      body: { to: recipient('badtype'), subject: 'S', html: '<p>h</p>', emailType: 'spam' }
    })
    expect(badType.status).toBe(400)

    const missingHtml = await request(cookie, enqueueHandler, {
      body: { to: recipient('nohtml'), subject: 'S', emailType: 'test' }
    })
    expect(missingHtml.status).toBe(400)

    expect(await queueRows()).toHaveLength(0)
  })

  it('queues a PENDING row for a superuser and returns its id', async () => {
    const cookie = await superuserCookie()
    const to = recipient('super')

    const res = await request(cookie, enqueueHandler, {
      body: { to, subject: "Guy's Games email test", html: '<p>hello</p>', emailType: 'test' }
    })

    expect(res.status).toBe(200)
    expect(res.body?.success).toBe(true)
    expect(res.body?.status).toBe('PENDING')
    expect(typeof res.body?.id).toBe('string')

    const row = await admin.collection('email_queue').getOne(String(res.body?.id))
    expect(row.to).toBe(to)
    expect(row.subject).toBe("Guy's Games email test")
    expect(row.html).toBe('<p>hello</p>')
    expect(row.emailType).toBe('test')
    expect(row.status).toBe('PENDING')
    expect((row.attempts ?? 0)).toBe(0)
  })
})

describe('POST /api/auth/forgot-password → email_queue', () => {
  it('parks the PocketBase reset email in the queue instead of sending it inline', async () => {
    const user = await createTestUser(admin, prefix)

    const res = await request({}, forgotPasswordHandler, { body: { email: user.email } })
    expect(res.status).toBe(200)
    expect(res.body?.success).toBe(true)

    const rows = await queueRows()
    expect(rows).toHaveLength(1)

    const row = rows[0]!
    expect(row.to).toBe(user.email)
    expect(row.emailType).toBe('password_reset')
    expect(row.status).toBe('PENDING')
    expect((row.attempts ?? 0)).toBe(0)
    expect(String(row.subject)).toMatch(/password/i)
    // The reset link points at the app's own /reset-password page with a PB token.
    expect(String(row.html)).toContain('/reset-password?token=')
  })

  it('answers the same generic success for an unknown address and queues nothing', async () => {
    const unknown = recipient('nobody')

    const res = await request({}, forgotPasswordHandler, { body: { email: unknown } })
    expect(res.status).toBe(200)
    expect(res.body?.success).toBe(true)
    expect(String(res.body?.message)).toContain('If the email matches an active account')

    expect(await queueRows()).toHaveLength(0)
  })

  it('rejects a malformed email with 400', async () => {
    const res = await request({}, forgotPasswordHandler, { body: { email: 'nope' } })
    expect(res.status).toBe(400)
    expect(await queueRows()).toHaveLength(0)
  })
})
