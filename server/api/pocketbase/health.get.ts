/**
 * PocketBase proxy stub — reports whether the configured PocketBase instance
 * answers /api/health. Real collection proxies (games, questions, sessions)
 * go here later; nothing in the app depends on this yet.
 */
export default defineEventHandler(async (event) => {
  const config = useRuntimeConfig(event)
  const url = config.public.pocketBaseUrl
  const startedAt = Date.now()

  try {
    const health = await $fetch<{ code?: number, message?: string }>(`${url}/api/health`, { timeout: 2000 })
    return {
      ok: true,
      url,
      pocketbase: health,
      latencyMs: Date.now() - startedAt
    }
  }
  catch (err) {
    return {
      ok: false,
      url,
      error: err instanceof Error ? err.message : 'unreachable',
      latencyMs: Date.now() - startedAt
    }
  }
})
