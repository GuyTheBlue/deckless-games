import type PocketBase from 'pocketbase'
import { enqueueEmail, getEmailQueueRow } from './emailQueue'
import type { EmailJob, EmailQueueRow, EmailQueueStatus } from './emailQueue'

/**
 * The app's single entry point for outgoing mail. Ported from tappdraw.
 *
 * Layering, so nothing in `server/` ever touches a transport:
 *
 *   handler/composable  →  sendEmail()            (this module: enqueue)
 *                       →  email_queue collection  (the outbox)
 *                       →  email_queue_worker      (pb_hooks, PocketBase mailer)
 *
 * Everything here is transport-agnostic. PocketBase holds the SMTP settings
 * and retries; the app only writes a job and — where it needs an answer —
 * reads the row back.
 */

/** Monotonic clock + sleep are injectable so the poll loop is unit-testable. */
export interface WaitForOutcomeOptions {
  timeoutMs?: number
  intervalMs?: number
  now?: () => number
  sleep?: (ms: number) => Promise<void>
}

export interface EmailOutcome {
  row: EmailQueueRow
  status: EmailQueueStatus
  /** True when the wait ended while the row was still PENDING. */
  timedOut: boolean
  waitedMs: number
}

/** 15s is long enough for a warm worker, short enough for an HTTP request. */
export const EMAIL_OUTCOME_TIMEOUT_MS = 15_000
export const EMAIL_OUTCOME_POLL_MS = 750

const defaultSleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms))

/** Enqueue one email job and hand back the queue row. */
export const sendEmail = async (pb: PocketBase, job: EmailJob): Promise<EmailQueueRow> => {
  return enqueueEmail(pb, job)
}

/** Read one queue row back (status, attempts, lastError). */
export const getEmail = async (pb: PocketBase, id: string): Promise<EmailQueueRow> => {
  return getEmailQueueRow(pb, id)
}

/**
 * Poll one queue row until it leaves PENDING (SENT or FAILED) or the timeout
 * runs out. A still-PENDING row is reported as `timedOut`, never as an error:
 * "the worker has not drained us" and "the worker gave up" are different
 * problems and the caller needs to tell them apart.
 */
export async function waitForEmailOutcome(
  pb: PocketBase,
  id: string,
  options: WaitForOutcomeOptions = {}
): Promise<EmailOutcome> {
  const timeoutMs = options.timeoutMs ?? EMAIL_OUTCOME_TIMEOUT_MS
  const intervalMs = options.intervalMs ?? EMAIL_OUTCOME_POLL_MS
  const now = options.now ?? Date.now
  const sleep = options.sleep ?? defaultSleep

  const startedAt = now()
  let row = await getEmailQueueRow(pb, id)

  while (row.status === 'PENDING') {
    const waited = now() - startedAt
    if (waited >= timeoutMs) break
    await sleep(Math.min(intervalMs, Math.max(0, timeoutMs - waited)))
    row = await getEmailQueueRow(pb, id)
  }

  return {
    row,
    status: row.status,
    timedOut: row.status === 'PENDING',
    waitedMs: now() - startedAt
  }
}

export type EmailOutcomeKind = 'sent' | 'failed' | 'not_drained' | 'retrying'

export interface EmailOutcomeReport {
  success: boolean
  kind: EmailOutcomeKind
  message: string
}

/**
 * Turn a queue outcome into the sentence an admin reads.
 *
 * The three failure shapes are named explicitly because they need different
 * fixes: nothing is listening on the queue (`not_drained`), the mail server
 * refused the message (`failed`), or the worker is mid-retry (`retrying`).
 */
export function describeEmailOutcome(
  outcome: EmailOutcome,
  to: string,
  timeoutSeconds: number = Math.round((outcome.waitedMs || EMAIL_OUTCOME_TIMEOUT_MS) / 1000)
): EmailOutcomeReport {
  const { row, status } = outcome
  const attempts = row.attempts || 0

  if (status === 'SENT') {
    const at = row.lastAttemptAt ? new Date(row.lastAttemptAt).toLocaleTimeString() : 'just now'
    return {
      success: true,
      kind: 'sent',
      message: `The email worker sent the email to ${to} at ${at}. Check the inbox (and the spam folder).`
    }
  }

  if (status === 'FAILED') {
    const detail = row.lastError || 'the mail server gave no reason'
    return {
      success: false,
      kind: 'failed',
      message: `The email worker gave up after ${attempts} attempt(s): ${detail}`
    }
  }

  if (attempts === 0) {
    return {
      success: false,
      kind: 'not_drained',
      message: `Worker not draining — the email is queued for ${to} but no worker picked it up within ${timeoutSeconds}s. Check the email worker (SMTP settings / cron).`
    }
  }

  const detail = row.lastError ? ` Last error: ${row.lastError}` : ''
  return {
    success: false,
    kind: 'retrying',
    message: `Queued but not sent yet — the worker tried ${attempts} time(s) and is retrying.${detail}`
  }
}

/** Grouped form for callers that prefer an object over loose functions. */
export const emailService = {
  sendEmail,
  getEmail,
  waitForEmailOutcome,
  describeEmailOutcome
}
