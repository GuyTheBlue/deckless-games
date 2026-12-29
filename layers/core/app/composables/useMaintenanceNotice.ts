/**
 * Deploy maintenance notice driver (kanban:t_367087d0@deckless-games).
 *
 * box-deploy's `notice` step creates ONE record in PocketBase's
 * `maintenance_notices` collection before every swap (the collection has a
 * public listRule — see the 1798660000 migration). This composable polls the
 * newest record every MAINTENANCE_POLL_MS, and when a fresh, unseen notice
 * appears it exposes it with a live grace countdown so the banner can render
 * it. It is mounted once in app.vue via <MaintenanceNoticeBanner />.
 *
 * Why polling, not realtime: the SSE stream dies with the PocketBase restart
 * it is announcing (and the SDK's reconnect is silent), while a plain list
 * poll simply retries and also survives a cold page load mid-notice. The
 * collection is anonymous-read, so no auth token is involved.
 *
 * Dismissal: a notice the visitor closed (or that expired) is remembered by
 * record id, so the next poll cannot resurrect it. A NEWER record supersedes
 * whatever is on screen.
 */
import {
  MAINTENANCE_DISMISS_WINDOW_MS,
  MAINTENANCE_NOTICES_COLLECTION,
  MAINTENANCE_POLL_MS,
  isFreshMaintenanceNotice,
  parseMaintenanceNotice,
  remainingGraceSeconds
} from '~~/layers/core/app/utils/maintenance-notice'
import type { MaintenanceNotice, MaintenanceNoticeRecord } from '~~/layers/core/app/utils/maintenance-notice'

interface MaintenanceNoticeListResponse {
  items?: MaintenanceNoticeRecord[]
}

export const useMaintenanceNotice = () => {
  const config = useRuntimeConfig()
  const baseUrl = String(config.public.pocketbaseUrl || 'http://127.0.0.1:8090').replace(/\/+$/, '')

  const notice = ref<MaintenanceNotice | null>(null)
  const remainingSeconds = ref(0)

  /** Record ids already closed/expired — never shown again by a later poll. */
  const dismissedIds = new Set<string>()
  let pollTimer: ReturnType<typeof setInterval> | null = null
  let tickTimer: ReturnType<typeof setInterval> | null = null
  let dismissTimer: ReturnType<typeof setTimeout> | null = null
  let stopped = false

  const stopTick = () => {
    if (tickTimer !== null) {
      clearInterval(tickTimer)
      tickTimer = null
    }
  }

  const stopDismissTimer = () => {
    if (dismissTimer !== null) {
      clearTimeout(dismissTimer)
      dismissTimer = null
    }
  }

  /** Close the notice (visitor pressed OK, or its display window ran out). */
  const dismiss = () => {
    const current = notice.value
    if (current?.id) dismissedIds.add(current.id)
    stopTick()
    stopDismissTimer()
    notice.value = null
    remainingSeconds.value = 0
  }

  const scheduleDismiss = () => {
    if (dismissTimer !== null) return
    dismissTimer = setTimeout(dismiss, MAINTENANCE_DISMISS_WINDOW_MS)
  }

  const tick = () => {
    const current = notice.value
    if (!current) {
      stopTick()
      return
    }
    const remaining = remainingGraceSeconds(current, Date.now())
    remainingSeconds.value = remaining
    if (remaining <= 0) {
      stopTick()
      scheduleDismiss()
    }
  }

  const startTick = () => {
    stopTick()
    tickTimer = setInterval(tick, 1000)
  }

  const showNotice = (record: MaintenanceNoticeRecord) => {
    // A newer broadcast supersedes whatever is still on screen.
    stopTick()
    stopDismissTimer()
    const current = parseMaintenanceNotice(record, Date.now())
    notice.value = current
    remainingSeconds.value = remainingGraceSeconds(current, current.receivedAtMs)
    if (current.graceSeconds > 0) startTick()
    else scheduleDismiss()
  }

  /** One list poll for the newest maintenance_notices record. */
  const poll = async () => {
    if (stopped) return
    try {
      const response = await $fetch<MaintenanceNoticeListResponse>(
        `${baseUrl}/api/collections/${MAINTENANCE_NOTICES_COLLECTION}/records`,
        { query: { perPage: 1, sort: '-created' }, timeout: 5000 }
      )
      const record = response?.items?.[0]
      if (!record || typeof record.id !== 'string' || !record.id) return
      if (record.id === notice.value?.id || dismissedIds.has(record.id)) return
      if (!isFreshMaintenanceNotice(record, Date.now())) return
      showNotice(record)
    }
    catch {
      // PocketBase is restarting mid-swap — expected. The next poll retries.
    }
  }

  const start = () => {
    if (pollTimer !== null) return
    stopped = false
    void poll()
    pollTimer = setInterval(() => { void poll() }, MAINTENANCE_POLL_MS)
  }

  onMounted(start)

  onBeforeUnmount(() => {
    stopped = true
    if (pollTimer !== null) {
      clearInterval(pollTimer)
      pollTimer = null
    }
    dismiss()
  })

  return { notice, remainingSeconds, dismiss }
}
