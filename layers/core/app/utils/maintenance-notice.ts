/**
 * Deploy maintenance notice — pure parsing + countdown helpers
 * (kanban:t_367087d0@deckless-games).
 *
 * box-deploy's `notice` step (`box-deploy deploy` / `box-deploy notice`)
 * writes ONE record into PocketBase's `maintenance_notices` collection right
 * before a swap (collection: pocketbase/pb_migrations/1798660000_maintenance_notices_collection.js,
 * public listRule so every visitor can read it):
 *
 *   { message: string, graceSeconds: number, release: string, created: autodate }
 *
 * `useMaintenanceNotice()` polls that collection and this module holds the
 * maths (record parsing, grace countdown, freshness) so it can be tested
 * without a network or a wall clock. The field semantics mirror tappdraw's
 * `useMaintenanceNotice` — the contract box-deploy actually writes.
 */

/** PocketBase collection box-deploy broadcasts into. */
export const MAINTENANCE_NOTICES_COLLECTION = 'maintenance_notices'

/**
 * Poll cadence. box-deploy's shortest preset grace is 60 s, so a 10 s poll
 * still leaves the visitor ~50 s of visible countdown before the swap.
 */
export const MAINTENANCE_POLL_MS = 10_000

/**
 * A record older than this is a leftover from an earlier deploy — never show
 * it. The newest record is always the one polled, so without this every page
 * load for the next hour would replay yesterday's notice.
 */
export const MAINTENANCE_MAX_AGE_MS = 10 * 60_000

/**
 * How long the "restarting now" copy stays up once the grace hits zero. The
 * deploy swaps right after the grace; two minutes is comfortably past it.
 */
export const MAINTENANCE_DISMISS_WINDOW_MS = 120_000

/** Shown when the record carries no usable message. */
export const MAINTENANCE_FALLBACK_MESSAGE = 'App updating: services are about to restart'

/** Copy once the grace countdown reaches zero. */
export const MAINTENANCE_RESTARTING_COPY = 'Restarting now — this page will reconnect automatically'

export interface MaintenanceNoticeRecord {
  id?: unknown
  message?: unknown
  graceSeconds?: unknown
  release?: unknown
  created?: unknown
}

export interface MaintenanceNotice {
  /** PocketBase record id — the identity used to avoid re-showing a dismissed notice. */
  id: string
  message: string
  graceSeconds: number
  release: string | null
  /**
   * Local receipt time in ms — the countdown anchor. Deliberately NOT the
   * record's server `created` stamp: a client with a skewed clock would be
   * minutes off, while a poll that first sees the record anchors it now.
   */
  receivedAtMs: number
}

/** Normalise a raw PocketBase record into the fields the banner needs. */
export function parseMaintenanceNotice(
  record: MaintenanceNoticeRecord | null | undefined,
  receivedAtMs: number
): MaintenanceNotice {
  const rawMessage = typeof record?.message === 'string' ? record.message.trim() : ''
  const rawGrace = typeof record?.graceSeconds === 'number'
    ? record.graceSeconds
    : Number(record?.graceSeconds)
  const graceSeconds = Number.isFinite(rawGrace) && rawGrace > 0 ? Math.floor(rawGrace) : 0
  const release = typeof record?.release === 'string' && record.release.trim()
    ? record.release.trim()
    : null
  const id = typeof record?.id === 'string' ? record.id : ''

  return {
    id,
    message: rawMessage || MAINTENANCE_FALLBACK_MESSAGE,
    graceSeconds,
    release,
    receivedAtMs
  }
}

/** Seconds left on the grace countdown (never negative). */
export function remainingGraceSeconds(notice: MaintenanceNotice, nowMs: number): number {
  const elapsedMs = Math.max(0, nowMs - notice.receivedAtMs)
  return Math.max(0, notice.graceSeconds - Math.floor(elapsedMs / 1000))
}

/** `m:ss` for the countdown copy. */
export function formatMaintenanceCountdown(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds))
  const minutes = Math.floor(total / 60)
  const secs = total % 60
  return `${minutes}:${String(secs).padStart(2, '0')}`
}

/** Countdown line for a given remaining-seconds value. */
export function maintenanceDescription(seconds: number): string {
  return seconds > 0
    ? `Restarting in ${formatMaintenanceCountdown(seconds)}`
    : MAINTENANCE_RESTARTING_COPY
}

/**
 * Parse a PocketBase autodate (`2026-12-19 17:00:00.000Z` — space separator,
 * trailing Z) into epoch ms. Returns null for anything unparseable.
 */
export function parsePocketBaseDate(value: unknown): number | null {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  if (!trimmed) return null
  const iso = trimmed.replace(' ', 'T')
  const zoned = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(iso) ? iso : `${iso}Z`
  const ms = Date.parse(zoned)
  return Number.isFinite(ms) ? ms : null
}

/**
 * Whether a record is recent enough to be shown. A record with no usable
 * `created` stamp counts as fresh — the banner shows once and the dismiss
 * window clears it; a leftover record from an earlier deploy (older than
 * MAINTENANCE_MAX_AGE_MS) is skipped.
 */
export function isFreshMaintenanceNotice(
  record: MaintenanceNoticeRecord | null | undefined,
  nowMs: number
): boolean {
  const createdMs = parsePocketBaseDate(record?.created)
  if (createdMs === null) return true
  // Negative age = server clock ahead of ours — still fresh.
  return nowMs - createdMs <= MAINTENANCE_MAX_AGE_MS
}
