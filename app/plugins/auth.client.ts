/**
 * Session revalidation on a full page load.
 *
 * `useAuth` hydrates the user from the `pb_auth` cookie during SSR; this
 * fires one `/api/auth/me` refresh in the background when a session cookie is
 * present, so a token PocketBase has revoked (password change / rotated
 * tokenKey) clears itself instead of leaving a signed-in shell that 401s.
 * Fire-and-forget: a slow or down PocketBase never blocks the page.
 */
export default defineNuxtPlugin(() => {
  const { currentUser, refresh } = useAuth()
  if (!currentUser.value) return
  refresh().catch(() => {
    // PocketBase unreachable — keep the cookie-derived session, don't brick the page.
  })
})
