/**
 * The email_queue outbox — ported from tappdraw (kanban:t_f6fe2119@deckless-games).
 *
 * PocketBase collection `email_queue` (pb_migrations/1798570000_created_email_queue.js)
 * holds one row per transactional email. The app only ever WRITES rows here
 * (PENDING); pb_hooks/email-queue.pb.js drains them through PocketBase's
 * built-in mailer and owns `attempts` / `lastAttemptAt` / `lastError`.
 *
 * The collection's API rules are locked (superuser only), so every call here
 * needs an admin/superuser PocketBase client.
 */
import type PocketBase from 'pocketbase'

export type EmailJobType = 'verification' | 'password_reset' | 'email_change' | 'test'

export const EMAIL_JOB_TYPES: readonly EmailJobType[] = ['verification', 'password_reset', 'email_change', 'test']

export interface EmailJob {
  to: string
  subject: string
  html: string
  emailType: EmailJobType
}

export type EmailQueueStatus = 'PENDING' | 'SENT' | 'FAILED'

/** A row as the app sees it. The worker owns `attempts` / `lastAttemptAt` / `lastError`. */
export interface EmailQueueRow {
  id: string
  to: string
  subject: string
  html: string
  emailType: string
  status: EmailQueueStatus
  attempts: number
  lastAttemptAt: number
  lastError: string
  created: string
}

export const EMAIL_QUEUE_COLLECTION = 'email_queue'

/**
 * Drop an email job into the `email_queue` collection. The PocketBase cron
 * worker (`email_queue_worker` in pb_hooks/email-queue.pb.js) picks it up and
 * sends it, so the calling handler answers the browser immediately instead of
 * waiting on the mail server.
 *
 * This is the queue primitive; app code goes through `emailService.sendEmail`
 * so there is one seam to change if the outbox ever moves.
 */
export const enqueueEmail = async (pb: PocketBase, job: EmailJob): Promise<EmailQueueRow> => {
  const row = await pb.collection(EMAIL_QUEUE_COLLECTION).create({
    to: job.to,
    subject: job.subject,
    html: job.html,
    emailType: job.emailType,
    status: 'PENDING'
  }, { requestKey: null })

  return row as unknown as EmailQueueRow
}

/**
 * Read one queue row.
 *
 * `requestKey: null` is deliberate: a poll loop on one client would otherwise
 * auto-cancel duplicate-keyed requests, so every poll after the first would
 * fail instead of returning the row.
 */
export const getEmailQueueRow = async (pb: PocketBase, id: string): Promise<EmailQueueRow> => {
  const row = await pb.collection(EMAIL_QUEUE_COLLECTION).getOne(id, { requestKey: null })
  return row as unknown as EmailQueueRow
}
