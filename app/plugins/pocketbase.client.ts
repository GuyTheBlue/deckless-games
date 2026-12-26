import PocketBase from 'pocketbase'

/**
 * PocketBase client. One instance per app, provided as `$pb` (useNuxtApp().$pb).
 *
 * Client-only: the SDK keeps its auth token in localStorage, and during SSR the
 * unauthenticated instance would just leak into the payload. Server routes that
 * need PocketBase talk to it through server/api/pocketbase/* instead.
 */
export default defineNuxtPlugin(() => {
  const config = useRuntimeConfig()
  const pb = new PocketBase(config.public.pocketBaseUrl)
  pb.autoCancellation(false)

  return { provide: { pb } }
})
