# Email queue — transactional mail for Guy's Games

Ported from tappdraw's email queue (`kanban:t_f6fe2119@deckless-games`). Every
transactional email goes through one outbox collection (`email_queue`) and
PocketBase's built-in mailer sends it in the background, so no HTTP handler
ever waits on an SMTP server.

```
handler / PocketBase auth flow
        │
        ▼
  email_queue collection     (PENDING → SENT | FAILED, retries)
        │
        ▼
  email_queue_worker cron    (pb_hooks/email-queue.pb.js, every minute)
        │
        ▼
  PocketBase mailer → SMTP   (g-squared mailbox, Settings → Mail settings)
```

## Pieces

| File | Role |
|---|---|
| `pocketbase/pb_migrations/1798570000_created_email_queue.js` | The `email_queue` collection. Fields: `to`, `subject`, `html`, `emailType`, `status` (`PENDING`/`SENT`/`FAILED`), `attempts`, `lastAttemptAt` (unix ms), `lastError`. API rules are **locked** (`null` = superuser only) — the queue holds arbitrary recipients and HTML. |
| `pocketbase/pb_hooks/email-queue.pb.js` | 1) `onMailerRecordPasswordResetSend` parks PocketBase's rendered password-reset mail in `email_queue` instead of sending it directly (no `e.next()`). 2) `cronAdd("email_queue_worker", "* * * * *")` drains PENDING rows through PocketBase's mailer. 3) The worker also applies `NUXT_SMTP_*` env vars to PocketBase's mail settings before draining. |
| `server/utils/emailQueue.ts` | `enqueueEmail(pb, job)` / `getEmailQueueRow(pb, id)` — the queue primitive (needs an admin/superuser client). |
| `server/utils/emailQueueState.ts` | Retry policy: max 3 attempts, `60 * attempts` seconds backoff. Mirrored in the hook. |
| `server/utils/emailService.ts` | `sendEmail`, `getEmail`, `waitForEmailOutcome`, `describeEmailOutcome` — the app's single door to outgoing mail (ported from tappdraw). |
| `server/utils/emailTemplates.ts` | Guy's Games branded templates for app-enqueued mail (verification, password reset, email change). |
| `server/api/email/enqueue.post.ts` | `POST /api/email/enqueue` — superuser-only HTTP way to enqueue a job. |
| `server/api/auth/forgot-password.post.ts` | Unchanged contract; PocketBase's reset email now lands in `email_queue` via the hook. |

## Flows

**Forgot password** — `POST /api/auth/forgot-password { email }` calls
PocketBase `requestPasswordReset(email)`. PocketBase renders the email from the
users collection's `resetPasswordTemplate`
(`{APP_URL}/reset-password?token={TOKEN}`, see
`1798560100_users_password_reset.js`). The mailer hook copies that exact
message into `email_queue` (emailType `password_reset`, status `PENDING`) and
does **not** call `e.next()`, so PocketBase doesn't send it inline. The next
`email_queue_worker` tick sends it.

**App-enqueued mail** — anything in the Nuxt server can call
`sendEmail(adminPb, { to, subject, html, emailType })` from a handler, or an
operator/tool can hit `POST /api/email/enqueue`:

```http
POST /api/email/enqueue
Cookie: pb_auth={"token":"<_superusers token>","record":{...}}

{ "to": "guy@example.com", "subject": "Test", "html": "<p>hi</p>", "emailType": "test" }
```

`emailType` ∈ `verification | password_reset | email_change | test`.
The route is superuser-only (401 without a superuser cookie, 403 for a normal
player token) — an open enqueue endpoint would be a spam relay.

## Worker behaviour

- Runs every minute; **does nothing when PocketBase SMTP is disabled**. Rows
  stay `PENDING` — this is what dev and the integration suite rely on, so
  nothing is ever marked `SENT` without a real delivery.
- Per row: `attempts += 1`; on success `status = SENT`, `lastAttemptAt = now`;
  on failure `lastError` is stored, `status` stays `PENDING` and the next try
  waits `60 * attempts` seconds; after 3 attempts `status = FAILED`.
- The batch is 50 rows, oldest first (`created`).
- The worker reads/writes the collection directly (PocketBase hooks bypass API
  rules) and sends with `app.newMailClient().send(new MailerMessage(...))`.

## SMTP configuration (g-squared mailbox)

Credentials are never committed. Set these env vars on the PocketBase process:

| Env var | Meaning |
|---|---|
| `NUXT_SMTP_HOST` | SMTP host (required to enable SMTP) |
| `NUXT_SMTP_PORT` | 465 (implicit TLS, default) or 587 (STARTTLS) |
| `NUXT_SMTP_USER` | mailbox username |
| `NUXT_SMTP_PASS` | mailbox password |
| `NUXT_SMTP_FROM` | From **email address** (default: `NUXT_SMTP_USER`). Keep it bare — PocketBase's `meta.senderAddress` goes straight into the `From` header, so a `Name <addr>` string there gets rejected with SMTP 501. The worker tolerates the mailbox form by pulling the address out of `<...>`, but don't rely on that. |
| `NUXT_SMTP_FROM_NAME` | From name (default: `NUXT_SMTP_FROM`'s leading text if given as `Name <addr>`, else `Deckless Card Bored Games`) |

On the next `email_queue_worker` tick (within a minute of boot) the worker
writes them into PocketBase's Mail settings (`smtp.enabled=true`,
`authMethod=PLAIN`, `tls = port === 465`, `meta.senderAddress/senderName`) —
only saving when something differs, so it is a no-op once applied. They can
also be entered by hand in Settings → Mail settings; the env block then simply
wins on the next tick if it disagrees.

> Why not `onBootstrap`? Saving settings during PocketBase v0.40's bootstrap
> panics (`runtime error: invalid memory address`). The cron tick runs on a
> fully booted app.

## Tests

- Unit: `tests/unit/email-queue-state.test.ts`, `tests/unit/email-service.test.ts`,
  `tests/unit/email-templates.test.ts` (`pnpm test:unit`).
- Integration (real PocketBase): `tests/integration/email-queue.integration.test.ts`
  (`pnpm test:integration`) — proves the superuser gate on
  `POST /api/email/enqueue`, that a PENDING row is written, and that
  `forgot-password` enqueues a `password_reset` row whose HTML carries
  `/reset-password?token=`.
- End-to-end drain (manual, verified on a scratch PocketBase with a local SMTP
  sink): env SMTP applied by the worker → row PENDING → SENT, `attempts=1`, and
  the sink received the message with the configured From address.
