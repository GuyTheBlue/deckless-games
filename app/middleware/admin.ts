/**
 * Admin route guard.
 *
 *   - Anonymous visitor on an /admin/* path → /login?redirect=<the admin page>
 *     (the global auth middleware also treats /admin as a protected path).
 *   - Signed-in player (role !== admin) → bounced to the home page with
 *     `?forbidden=admin`; the admin UI is never even mounted.
 *   - Signed-in admin → through.
 *
 * The session check is local (the `pb_auth` cookie carries the user's role).
 * The real authority is server-side: every /api/admin/* route re-reads the
 * caller's role from PocketBase (server/utils/admin.ts `requireAdmin`).
 */
import { isAdminPath } from '~/utils/auth-guards'

export default defineNuxtRouteMiddleware((to) => {
  const { isSignedIn, isAdmin } = useAuth()

  if (isAdminPath(to.path)) {
    if (!isSignedIn.value) {
      return navigateTo({ path: '/login', query: { redirect: to.fullPath } })
    }
    if (!isAdmin.value) {
      return navigateTo({ path: '/', query: { forbidden: 'admin' } })
    }
  }
})
