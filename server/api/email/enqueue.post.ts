/**
 * POST /api/email/enqueue — put one transactional email into `email_queue`.
 *
 * Body: { to, subject, html, emailType }
 *   emailType ∈ verification | password_reset | email_change | test
 *
 * Answers as soon as the row exists (status PENDING); the PocketBase cron
 * worker (`email_queue_worker`, pb_hooks/email-queue.pb.js) sends it through
 * PocketBase's mail settings. See docs/email-queue.md.
 *
 * Guard — superuser only. This route accepts an arbitrary recipient and an
 * arbitrary HTML body, so it must never be open to players: an unauthenticated
 * relay is a spam cannon. The caller proves superuser identity with a
 * PocketBase `_superusers` session token in the `pb_auth` cookie (the same
 * cookie shape the app uses), verified against PocketBase on every request —
 * a normal `users` token is rejected.
 */
import PocketBase from 'pocketbase'
import { pocketBaseErrorStatus, readPbAuthCookie, useServerPocketBaseAdmin } from '../../utils/pocketbase'
import { EMAIL_JOB_TYPES, enqueueEmail } from '../../utils/emailQueue'
import type { EmailJobType } from '../../utils/emailQueue'

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const MAX_SUBJECT_LENGTH = 500
const MAX_HTML_LENGTH = 100_000

interface EnqueueBody {
  to?: unknown
  subject?: unknown
  html?: unknown
  emailType?: unknown
}

/** 401 without a superuser cookie, 403 when the cookie is not a valid superuser session. */
async function requireSuperuser(event: Parameters<typeof readPbAuthCookie>[0]): Promise<void> {
  const auth = readPbAuthCookie(event)
  if (!auth?.token) {
    throw createError({ statusCode: 401, statusMessage: 'Unauthorized', message: 'Superuser authentication required.' })
  }

  const config = useRuntimeConfig(event)
  const pb = new PocketBase(config.public.pocketBaseUrl)
  pb.autoCancellation(false)
  pb.authStore.save(auth.token, null)

  try {
    await pb.collection('_superusers').authRefresh()
  }
  catch {
    throw createError({ statusCode: 403, statusMessage: 'Forbidden', message: 'Superuser authentication required.' })
  }
}

export default defineEventHandler(async (event) => {
  await requireSuperuser(event)

  const body = await readBody<EnqueueBody>(event).catch(() => ({} as EnqueueBody))

  const to = typeof body.to === 'string' ? body.to.trim() : ''
  const subject = typeof body.subject === 'string' ? body.subject.trim() : ''
  const html = typeof body.html === 'string' ? body.html : ''
  const emailType = typeof body.emailType === 'string' ? body.emailType.trim() : ''

  if (!EMAIL_RE.test(to) || to.length > 320) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid recipient', message: 'A valid recipient email address is required.' })
  }
  if (!subject || subject.length > MAX_SUBJECT_LENGTH) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid subject', message: `A subject is required (max ${MAX_SUBJECT_LENGTH} characters).` })
  }
  if (!html.trim() || html.length > MAX_HTML_LENGTH) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid body', message: `An HTML body is required (max ${MAX_HTML_LENGTH} characters).` })
  }
  if (!EMAIL_JOB_TYPES.includes(emailType as EmailJobType)) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Invalid emailType',
      message: `emailType must be one of: ${EMAIL_JOB_TYPES.join(', ')}.`
    })
  }

  try {
    const admin = await useServerPocketBaseAdmin(event)
    const row = await enqueueEmail(admin, { to, subject, html, emailType: emailType as EmailJobType })
    return {
      success: true,
      id: row.id,
      status: row.status,
      emailType: row.emailType,
      queuedAt: row.created
    }
  }
  catch (err) {
    const status = pocketBaseErrorStatus(err)
    if (status !== null && status >= 400 && status < 500) {
      throw createError({ statusCode: 400, statusMessage: 'Could not queue the email', message: 'PocketBase rejected the queue row.' })
    }
    throw createError({ statusCode: 502, statusMessage: 'PocketBase unavailable', message: 'Could not reach PocketBase to queue the email.' })
  }
})
