/**
 * POST /api/auth/reset-password — confirm a PocketBase password reset.
 *
 * Body: { token, password, passwordConfirm? }. Calls PocketBase's built-in
 * `confirmPasswordReset(token, password, passwordConfirm)` — PocketBase
 * validates the token (expiry + signature) and stores the new password.
 *
 * A password change rotates the account's auth token, so the local `pb_auth`
 * session cookie is dropped as well: a stale signed-in state must not survive
 * the reset (the player signs in again with the new password).
 */
import PocketBase from 'pocketbase'

const MIN_PASSWORD_LENGTH = 8

interface ResetPasswordBody {
  token?: unknown
  password?: unknown
  passwordConfirm?: unknown
}

export default defineEventHandler(async (event) => {
  const body = await readBody<ResetPasswordBody>(event).catch(() => ({} as ResetPasswordBody))
  const token = typeof body.token === 'string' ? body.token.trim() : ''
  const password = typeof body.password === 'string' ? body.password : ''
  const passwordConfirm = typeof body.passwordConfirm === 'string' ? body.passwordConfirm : password

  if (!token) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Missing reset token',
      message: 'This reset link is missing its token. Request a new one.'
    })
  }
  if (password.length < MIN_PASSWORD_LENGTH) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Weak password',
      message: `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`
    })
  }
  if (password !== passwordConfirm) {
    throw createError({ statusCode: 400, statusMessage: 'Password mismatch', message: 'Passwords do not match.' })
  }

  const config = useRuntimeConfig(event)
  const pb = new PocketBase(config.public.pocketBaseUrl)
  pb.autoCancellation(false)

  try {
    await pb.collection('users').confirmPasswordReset(token, password, passwordConfirm)
  }
  catch (err) {
    const status = pocketBaseErrorStatus(err)
    if (status !== null && status >= 400 && status < 500) {
      throw createError({
        statusCode: 400,
        statusMessage: 'Reset failed',
        message: 'This reset link is invalid or has expired. Request a new one.'
      })
    }
    throw createError({
      statusCode: 502,
      statusMessage: 'PocketBase unavailable',
      message: 'Could not reach PocketBase to reset the password.'
    })
  }

  clearPbAuthCookie(event)

  return { success: true, message: 'Password updated. Sign in with your new password.' }
})
