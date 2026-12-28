/**
 * POST /api/auth/avatar — upload/replace the caller's own avatar.
 *
 * Multipart form-data, field `avatar`. Uses the SESSION client
 * (nuxt-pocketbase-integration pattern), so PocketBase's users update rule
 * (`id = @request.auth.id`) enforces that a user can only change their own
 * record. The refreshed user record is written back into the `pb_auth`
 * cookie so the browser sees the new avatar filename immediately.
 */
import { toAuthUser } from '~~/app/utils/pb-auth'
import type { PbUserRecord } from '~~/app/utils/pb-auth'

const MAX_AVATAR_BYTES = 5 * 1024 * 1024
const AVATAR_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif']

export default defineEventHandler(async (event) => {
  const config = useRuntimeConfig(event)
  const { pb, record, token } = requireSessionPocketBase(event)

  const parts = await readMultipartFormData(event)
  const part = parts?.find(entry => entry.name === 'avatar' && entry.filename)
    ?? parts?.find(entry => entry.filename)

  if (!part || !part.filename || !part.data?.length) {
    throw createError({ statusCode: 400, statusMessage: 'No avatar supplied', message: 'Choose an image to upload (multipart field "avatar").' })
  }

  const type = (part.type || '').toLowerCase()
  if (!AVATAR_MIME_TYPES.includes(type)) {
    throw createError({ statusCode: 400, statusMessage: 'Unsupported image type', message: 'Avatar must be a JPEG, PNG, WebP or GIF image.' })
  }
  if (part.data.length > MAX_AVATAR_BYTES) {
    throw createError({ statusCode: 400, statusMessage: 'Image too large', message: 'Avatar must be 5 MB or smaller.' })
  }

  const bytes = new Uint8Array(part.data.byteLength)
  bytes.set(part.data)
  const file = new File([bytes], part.filename, { type })

  try {
    const updated = await pb.collection('users').update(record.id, { avatar: file })
    const userRecord = updated as unknown as PbUserRecord
    writePbAuthCookie(event, pb.authStore.token || token, updated)
    return { user: toAuthUser(userRecord, config.public.pocketBaseUrl) }
  }
  catch (err) {
    const status = pocketBaseErrorStatus(err)
    if (status === 400) {
      throw createError({ statusCode: 400, statusMessage: 'Avatar upload failed', message: pocketBaseErrorMessage(err, 'PocketBase rejected the avatar image.') })
    }
    throw createError({ statusCode: 502, statusMessage: 'PocketBase unavailable', message: 'Could not reach PocketBase to save the avatar.' })
  }
})
