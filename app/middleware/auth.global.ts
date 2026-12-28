/**
 * Auth route guard.
 *
 *   - Protected routes (/game/**, /account/**) → anonymous visitors land on
 *     /login with a ?redirect= back to where they were headed.
 *   - Guest routes (/login, /register) → a signed-in user is sent on to their
 *     ?redirect= target (same-origin only) or the home page.
 *
 * The session check is local (cookie token + expiry) — no PocketBase round
 * trip on every navigation. The /api/auth/* routes are the real authority.
 */
import { isGuestOnlyPath, isProtectedPath, safeAuthRedirect } from '~/utils/auth-guards'

export default defineNuxtRouteMiddleware((to) => {
  const { isSignedIn } = useAuth()

  if (isProtectedPath(to.path) && !isSignedIn.value) {
    return navigateTo({ path: '/login', query: { redirect: to.fullPath } })
  }

  if (isGuestOnlyPath(to.path) && isSignedIn.value) {
    return navigateTo(safeAuthRedirect(to.query.redirect, '/'))
  }
})
