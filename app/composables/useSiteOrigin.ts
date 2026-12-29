/**
 * The public origin of the app, used for canonical URLs and absolute
 * og:image / og:url values (kanban:t_9a32987c@deckless-games).
 *
 * Priority: NUXT_PUBLIC_SITE_URL (runtimeConfig.public.siteUrl — the deploy
 * sets it to the real domain) → the current request's origin (works in dev
 * and on any host without configuration). Trailing slashes are stripped so
 * callers can always append a leading-slash path.
 */
export function useSiteOrigin(): string {
  const config = useRuntimeConfig()
  const configured = String(config.public.siteUrl ?? '').trim()
  if (configured) return configured.replace(/\/+$/, '')
  return useRequestURL().origin.replace(/\/+$/, '')
}
