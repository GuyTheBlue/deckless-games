/**
 * Admin gate for /api/admin/* routes (kanban:t_06b92687@deckless-games).
 *
 * `requireAdmin(event)` is the single authority for the behind-the-scenes
 * area. It:
 *   1. requires a valid signed-in session cookie (requireSessionPocketBase → 401),
 *   2. RE-READS the caller's users record from PocketBase and checks
 *      `role === 'admin'` — the cookie's copy of `role` is never trusted for
 *      authorisation (it could be stale after a demotion, and it is
 *      client-side data),
 *   3. hands back a superuser PocketBase client for the actual work — the
 *      admin area lists every user, edits system decks and writes content,
 *      which PocketBase's API rules restrict to superusers.
 *
 *   not signed in   → 401
 *   signed in, not admin → 403
 *   admin creds missing / PocketBase down → 502/503
 */
import type PocketBase from 'pocketbase'
import { userRole } from '~~/app/utils/pb-auth'
import type { PbUserRecord } from '~~/app/utils/pb-auth'

type ServerEvent = Parameters<typeof getCookie>[0]

export interface AdminContext {
  /** Superuser client for the admin reads/writes. */
  admin: PocketBase
  /** The caller's own users record, freshly read from PocketBase. */
  user: PbUserRecord
}

export async function requireAdmin(event: ServerEvent): Promise<AdminContext> {
  const { pb: sessionPb, record } = requireSessionPocketBase(event)

  let profile: PbUserRecord
  try {
    profile = await sessionPb.collection('users').getOne<PbUserRecord>(record.id)
  }
  catch (err) {
    const status = pocketBaseErrorStatus(err)
    if (status === 404 || status === 403 || status === 400) {
      throw createError({ statusCode: 403, statusMessage: 'Forbidden', message: 'Admin access required.' })
    }
    throw createError({ statusCode: 502, statusMessage: 'PocketBase unavailable', message: 'Could not reach PocketBase to verify your role.' })
  }

  if (userRole(profile.role) !== 'admin') {
    throw createError({ statusCode: 403, statusMessage: 'Forbidden', message: 'Admin access required.' })
  }

  const admin = await useServerPocketBaseAdmin(event)
  return { admin, user: profile }
}
