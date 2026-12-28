/**
 * Email-queue retry policy — ported verbatim from tappdraw.
 *
 * Mirrored in pb_hooks/email-queue.pb.js (the PocketBase cron worker cannot
 * import TypeScript); keep the three constants in step: 3 attempts max, and
 * `60 * attempts` seconds of backoff before the next try.
 */
export const MAX_EMAIL_ATTEMPTS = 3

/**
 * How long the worker waits before trying a failed row again, in seconds.
 * A row that has failed `attempts` times waits `60 * attempts` seconds.
 */
export const retryDelaySeconds = (attempts: number): number => {
  if (attempts <= 0) return 0
  return 60 * attempts
}

/**
 * A row is due for a send attempt if it is under the attempt cap and its
 * previous attempt happened at least one retry window ago.
 */
export const isDueToAttempt = (row: { attempts: number, lastAttemptAt: number }, now: number): boolean => {
  const attempts = row.attempts || 0
  if (attempts >= MAX_EMAIL_ATTEMPTS) return false
  if (!row.lastAttemptAt) return true
  return now - row.lastAttemptAt >= retryDelaySeconds(attempts) * 1000
}

export const hasExceededAttempts = (attempts: number): boolean => attempts >= MAX_EMAIL_ATTEMPTS
