/**
 * POST /api/auth/logout — drop the `pb_auth` cookie and ask the browser to
 * purge cache + storage for the origin (shared-device safety net from the
 * nuxt-pocketbase-integration skill). The client composable additionally
 * clears the SDK store and CacheStorage.
 */
export default defineEventHandler((event) => {
  clearPbAuthCookie(event)
  setHeader(event, 'Clear-Site-Data', '"cache", "storage"')
  return { ok: true }
})
