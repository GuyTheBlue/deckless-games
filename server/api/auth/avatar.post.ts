/**
 * POST /api/auth/avatar — save the caller's pixel avatar choice.
 *
 * Body: `{ avatar: string }` — an avatar id from the catalogue
 * (layers/core/app/utils/pixel-avatars.ts, e.g. "friends-monica") or `""` to
 * clear it. There is no file upload any more: `users.avatar` is a text field
 * holding the id (migration 1798600000_users_avatar_pixel_id.js).
 *
 * Uses the SESSION client (nuxt-pocketbase-integration pattern), so
 * PocketBase's users update rule (`id = @request.auth.id`) still enforces that
 * a player can only change their own record. The refreshed user record is
 * written back into the `pb_auth` cookie so the browser sees the new avatar
 * immediately.
 */
import { toAuthUser } from '~~/app/utils/pb-auth'
import type { PbUserRecord } from '~~/app/utils/pb-auth'
import { normalisePixelAvatarId } from '~~/layers/core/app/utils/pixel-avatars'

interface AvatarBody {
  avatar?: unknown
}

export default defineEventHandler(async (event) => {
  const { pb, record, token } = requireSessionPocketBase(event)

  const body = await readBody<AvatarBody>(event).catch(() => ({} as AvatarBody))
  const raw = typeof body?.avatar === 'string' ? body.avatar.trim() : ''
  const avatarId = normalisePixelAvatarId(raw)

  if (raw && !avatarId) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Unknown avatar',
      message: 'Pick one of the pixel avatars.'
    })
  }

  try {
    const updated = await pb.collection('users').update(record.id, { avatar: avatarId })
    const userRecord = updated as unknown as PbUserRecord
    writePbAuthCookie(event, pb.authStore.token || token, updated)
    return { user: toAuthUser(userRecord) }
  }
  catch (err) {
    const status = pocketBaseErrorStatus(err)
    if (status === 400 || status === 403) {
      throw createError({ statusCode: 400, statusMessage: 'Avatar update failed', message: pocketBaseErrorMessage(err, 'PocketBase rejected the avatar.') })
    }
    throw createError({ statusCode: 502, statusMessage: 'PocketBase unavailable', message: 'Could not reach PocketBase to save the avatar.' })
  }
})
