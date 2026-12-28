/**
 * GET /api/auth/me — validate + refresh the session behind the `pb_auth`
 * cookie (session client, authRefresh against the users collection). Returns
 * the public user and re-issues the cookie; an expired/invalid token clears
 * the cookie and answers 401.
 */
import { isPbTokenValid, toAuthUser } from '~~/app/utils/pb-auth'
import type { PbUserRecord } from '~~/app/utils/pb-auth'

export default defineEventHandler(async (event) => {
  const config = useRuntimeConfig(event)
  const pb = useServerPocketBase(event)
  const token = pb.authStore.token

  if (!token || !isPbTokenValid(token)) {
    clearPbAuthCookie(event)
    throw createError({ statusCode: 401, statusMessage: 'Unauthorized', message: 'Sign in to continue.' })
  }

  try {
    const auth = await pb.collection('users').authRefresh()
    writePbAuthCookie(event, auth.token, auth.record)
    return { user: toAuthUser(auth.record as unknown as PbUserRecord, config.public.pocketBaseUrl) }
  }
  catch (err) {
    const status = pocketBaseErrorStatus(err)
    if (status !== null && status < 500) {
      clearPbAuthCookie(event)
      throw createError({ statusCode: 401, statusMessage: 'Session expired', message: 'Session expired. Sign in again.' })
    }
    throw createError({ statusCode: 502, statusMessage: 'PocketBase unavailable', message: 'Could not reach PocketBase to verify the session.' })
  }
})
