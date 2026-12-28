/**
 * POST /api/auth/login — email + password sign-in against the PocketBase
 * `users` collection. Writes the `pb_auth` session cookie and returns the
 * public user (no secrets).
 */
import PocketBase from 'pocketbase'
import { toAuthUser } from '~~/app/utils/pb-auth'
import type { PbUserRecord } from '~~/app/utils/pb-auth'

interface LoginBody {
  email?: unknown
  password?: unknown
}

export default defineEventHandler(async (event) => {
  const body = await readBody<LoginBody>(event).catch(() => ({} as LoginBody))
  const email = typeof body.email === 'string' ? body.email.trim() : ''
  const password = typeof body.password === 'string' ? body.password : ''

  if (!email || !password) {
    throw createError({ statusCode: 400, statusMessage: 'Missing credentials', message: 'Enter your email and password.' })
  }

  const config = useRuntimeConfig(event)
  const pb = new PocketBase(config.public.pocketBaseUrl)
  pb.autoCancellation(false)

  try {
    const auth = await pb.collection('users').authWithPassword(email, password)
    writePbAuthCookie(event, auth.token, auth.record)
    return { user: toAuthUser(auth.record as unknown as PbUserRecord, config.public.pocketBaseUrl) }
  }
  catch (err) {
    const status = pocketBaseErrorStatus(err)
    if (status === 400 || status === 401 || status === 403) {
      throw createError({ statusCode: 401, statusMessage: 'Invalid credentials', message: 'Invalid email or password.' })
    }
    throw createError({ statusCode: 502, statusMessage: 'PocketBase unavailable', message: 'Could not reach PocketBase to sign in.' })
  }
})
