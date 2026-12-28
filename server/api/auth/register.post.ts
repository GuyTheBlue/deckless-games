/**
 * POST /api/auth/register — create a users account and sign it in.
 *
 * Privileged write: creating a user goes through the ADMIN PocketBase client
 * (nuxt-pocketbase-integration pattern), never the anonymous session client.
 * After creation a fresh client signs in with email + password so the session
 * token is issued by PocketBase's normal auth flow, then the `pb_auth` cookie
 * is written. Response never includes the password or tokenKey.
 */
import PocketBase from 'pocketbase'
import { toAuthUser } from '~~/app/utils/pb-auth'
import type { PbUserRecord } from '~~/app/utils/pb-auth'

const MIN_PASSWORD_LENGTH = 8
const MAX_NAME_LENGTH = 60
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

interface RegisterBody {
  email?: unknown
  password?: unknown
  passwordConfirm?: unknown
  name?: unknown
}

export default defineEventHandler(async (event) => {
  const body = await readBody<RegisterBody>(event).catch(() => ({} as RegisterBody))

  const email = typeof body.email === 'string' ? body.email.trim() : ''
  const password = typeof body.password === 'string' ? body.password : ''
  const passwordConfirm = typeof body.passwordConfirm === 'string' ? body.passwordConfirm : password
  const name = typeof body.name === 'string' ? body.name.trim() : ''

  if (!EMAIL_RE.test(email)) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid email', message: 'Enter a valid email address.' })
  }
  if (!name || name.length > MAX_NAME_LENGTH) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid name', message: `Enter your name (1-${MAX_NAME_LENGTH} characters).` })
  }
  if (password.length < MIN_PASSWORD_LENGTH) {
    throw createError({ statusCode: 400, statusMessage: 'Weak password', message: `Password must be at least ${MIN_PASSWORD_LENGTH} characters.` })
  }
  if (password !== passwordConfirm) {
    throw createError({ statusCode: 400, statusMessage: 'Password mismatch', message: 'Passwords do not match.' })
  }

  const config = useRuntimeConfig(event)
  const admin = await useServerPocketBaseAdmin(event)

  // Pre-check uniqueness for a friendly 409 instead of PocketBase's raw 400.
  const existing = await admin
    .collection('users')
    .getFirstListItem(admin.filter('email = {:email}', { email }))
    .catch(() => null)
  if (existing) {
    throw createError({ statusCode: 409, statusMessage: 'Email already registered', message: 'An account with that email already exists.' })
  }

  try {
    await admin.collection('users').create({
      email,
      emailVisibility: false,
      password,
      passwordConfirm: password,
      name,
      role: 'player'
    })
  }
  catch (err) {
    const status = pocketBaseErrorStatus(err)
    if (status === 400) {
      throw createError({ statusCode: 400, statusMessage: 'Registration failed', message: pocketBaseErrorMessage(err, 'Could not create the account.') })
    }
    throw createError({ statusCode: 502, statusMessage: 'PocketBase unavailable', message: 'Could not reach PocketBase to create the account.' })
  }

  // Sign in with a clean client so the session token comes from the normal
  // auth flow (same shape as /api/auth/login).
  const pb = new PocketBase(config.public.pocketBaseUrl)
  pb.autoCancellation(false)

  try {
    const auth = await pb.collection('users').authWithPassword(email, password)
    writePbAuthCookie(event, auth.token, auth.record)
    return { user: toAuthUser(auth.record as unknown as PbUserRecord, config.public.pocketBaseUrl) }
  }
  catch (err) {
    const status = pocketBaseErrorStatus(err)
    if (status !== null) {
      throw createError({ statusCode: 500, statusMessage: 'Sign-in failed', message: 'Account created, but signing in failed. Try logging in.' })
    }
    throw createError({ statusCode: 502, statusMessage: 'PocketBase unavailable', message: 'Account created, but PocketBase could not be reached to sign in.' })
  }
})
