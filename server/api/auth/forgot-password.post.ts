/**
 * POST /api/auth/forgot-password — ask PocketBase to generate a password reset
 * link for the given address (built-in `requestPasswordReset`).
 *
 * The link itself is produced by PocketBase from the users collection's
 * `passwordResetTemplate` (see pb_migrations/1798560100_users_password_reset.js):
 *   {APP_URL}/reset-password?token={TOKEN}
 * so the player lands on this app's own reset screen, not the PB dashboard.
 *
 * The email is NOT sent inline by PocketBase: pb_hooks/email-queue.pb.js
 * intercepts the password-reset mailer event, parks the rendered message in
 * the `email_queue` collection (status PENDING), and PocketBase's cron worker
 * delivers it through the g-squared mailbox SMTP settings. So this route
 * answers immediately and the queue owns delivery/retries
 * (see docs/email-queue.md).
 *
 * Always answers with the same generic success (whether or not the email is
 * registered) so the endpoint cannot be used to enumerate accounts. PocketBase
 * returns 204 for unknown addresses too.
 */
import PocketBase from 'pocketbase'

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const GENERIC_MESSAGE = 'If the email matches an active account, a password reset link has been sent.'

interface ForgotPasswordBody {
  email?: unknown
}

export default defineEventHandler(async (event) => {
  const body = await readBody<ForgotPasswordBody>(event).catch(() => ({} as ForgotPasswordBody))
  const email = typeof body.email === 'string' ? body.email.trim() : ''

  if (!EMAIL_RE.test(email)) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid email', message: 'Enter a valid email address.' })
  }

  const config = useRuntimeConfig(event)
  const pb = new PocketBase(config.public.pocketBaseUrl)
  pb.autoCancellation(false)

  try {
    await pb.collection('users').requestPasswordReset(email)
  }
  catch (err) {
    const status = pocketBaseErrorStatus(err)
    // PocketBase's own 4xx (rate limit / already requested) stays silent about
    // whether the address exists — report the same generic outcome.
    if (status !== null && status >= 400 && status < 500) {
      return { success: true, message: GENERIC_MESSAGE }
    }
    throw createError({
      statusCode: 502,
      statusMessage: 'PocketBase unavailable',
      message: 'Could not reach PocketBase to send the reset link.'
    })
  }

  return { success: true, message: GENERIC_MESSAGE }
})
