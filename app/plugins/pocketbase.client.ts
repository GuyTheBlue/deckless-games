import PocketBase from 'pocketbase'
import { CookieAuthStore } from '~/utils/pb-auth'

/**
 * PocketBase client. One instance per app, provided as `$pb` (useNuxtApp().$pb).
 *
 * Client-only: the SDK's auth store is backed by the `pb_auth` cookie
 * (CookieAuthStore), NOT localStorage — the same cookie the Nuxt route
 * middleware reads during SSR and the /api/auth/* server routes write, so the
 * browser SDK and the server always see one session. User-scoped server work
 * still goes through server/api/* with the session client.
 */
export default defineNuxtPlugin(() => {
  const config = useRuntimeConfig()
  const pb = new PocketBase(config.public.pocketbaseUrl, new CookieAuthStore())
  pb.autoCancellation(false)

  return { provide: { pb } }
})
