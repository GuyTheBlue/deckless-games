/// <reference path="../pb_data/types.d.ts" />
//
// deckless-games PocketBase — email queue plumbing (kanban:t_f6fe2119@deckless-games)
//
// Ported from tappdraw's email queue (collection + enqueue flow), but the
// worker lives IN PocketBase instead of a separate Node process:
//
//   1. onMailerRecordPasswordResetSend — PocketBase renders its own password
//      reset email (users.resetPasswordTemplate →
//      {APP_URL}/reset-password?token={TOKEN}), and this hook parks that exact
//      message in `email_queue` (status PENDING) instead of sending it inline.
//      Not calling e.next() is what skips PocketBase's direct send.
//   2. cronAdd("email_queue_worker") — every minute the worker drains PENDING
//      rows through PocketBase's built-in mailer (Settings → Mail settings),
//      with the same retry/backoff rules as tappdraw (server/utils/emailQueueState.ts:
//      3 attempts max, 60s * attempts between attempts). It does nothing at all
//      while SMTP is disabled, so dev/test rows stay PENDING and nothing is
//      marked SENT without a real delivery.
//   3. The worker also applies the NUXT_SMTP_* env vars to PocketBase's SMTP
//      settings (Settings → Mail settings) before draining, whenever they are
//      set and differ from what is stored. Credentials live in the environment,
//      never in a migration file. (Deliberately NOT done in onBootstrap —
//      saving settings there panics PB v0.40's bootstrap; at cron time the app
//      is fully booted.)
//
// JSVM rule this file has to respect: every hook handler runs in its own
// isolated runtime — it cannot see file-level constants or helpers, so the
// literals are declared inside each handler (same lesson as questions.pb.js).
//
// Adding a new auth-email flow later (verification, email change) is one more
// onMailerRecord*Send hook: same shape, different emailType.

// ── 1. Password-reset emails go into the queue, not out of PocketBase ───────
onMailerRecordPasswordResetSend((e) => {
  const app = e.app
  const message = e.message
  const recipient = message && message.to && message.to.length ? message.to[0].address : ""

  if (!recipient || !message.subject || !message.html) {
    // Undefined message shape — let PocketBase do its own thing rather than
    // swallowing the mail.
    return e.next()
  }

  try {
    const collection = app.findCollectionByNameOrId("email_queue")
    const row = new Record(collection)
    row.set("to", recipient)
    row.set("subject", message.subject)
    row.set("html", message.html)
    row.set("emailType", "password_reset")
    row.set("status", "PENDING")
    app.save(row)
    console.log("[email-queue] queued password_reset email to " + recipient + " (" + row.id + ")")
    // Deliberately NO e.next(): PocketBase must not send this email directly.
  } catch (err) {
    // Queue unavailable (e.g. migration not applied yet): fall back to the
    // direct send so a password reset is never silently lost.
    console.log("[email-queue] could not queue password_reset email (" + err + ") — falling back to direct send")
    e.next()
  }
})

// ── 2. Worker: drain PENDING rows through PocketBase's built-in mailer ──────
cronAdd("email_queue_worker", "* * * * *", () => {
  const MAX_EMAIL_ATTEMPTS = 3
  const WORKER_BATCH = 50

  const app = $app

  // Apply NUXT_SMTP_* env to PocketBase's mail settings when present (and only
  // save when something actually differs — the cron fires every minute).
  const envHost = ($os.getenv("NUXT_SMTP_HOST") || "").trim()
  const envUser = ($os.getenv("NUXT_SMTP_USER") || "").trim()
  const envPass = $os.getenv("NUXT_SMTP_PASS") || ""
  if (envHost && envUser && envPass) {
    const portRaw = parseInt(($os.getenv("NUXT_SMTP_PORT") || "").trim(), 10)
    const envPort = portRaw > 0 ? portRaw : 465
    // NUXT_SMTP_FROM must be a BARE address: PocketBase puts senderAddress
    // straight into the From header, so a "Name <addr>" string there produces
    // a malformed From and an SMTP 501 ("@ or . expected after ...") — seen on
    // the xneelo box 2026-12-29. Tolerate the mailbox form anyway by pulling
    // the address out of <angle brackets>, and fall back to the leading text
    // as the display name when NUXT_SMTP_FROM_NAME is unset.
    const rawFrom = ($os.getenv("NUXT_SMTP_FROM") || envUser).trim()
    let envFrom = rawFrom
    let embeddedName = ""
    const lt = rawFrom.indexOf("<")
    const gt = rawFrom.indexOf(">", lt + 1)
    if (lt >= 0 && gt > lt) {
      envFrom = rawFrom.slice(lt + 1, gt).trim()
      embeddedName = rawFrom.slice(0, lt).trim().replace(/^"|"$/g, "").trim()
    }
    const envFromName = ($os.getenv("NUXT_SMTP_FROM_NAME") || "").trim()
      || embeddedName
      || "Deckless Card Bored Games"
    const envTls = envPort === 465

    const current = app.settings()
    const differs = !current.smtp.enabled
      || current.smtp.host !== envHost
      || current.smtp.port !== envPort
      || current.smtp.username !== envUser
      || current.smtp.password !== envPass
      || current.smtp.authMethod !== "PLAIN"
      || current.smtp.tls !== envTls
      || String(current.meta.senderAddress || "") !== envFrom
      || String(current.meta.senderName || "") !== envFromName

    if (differs) {
      current.smtp.enabled = true
      current.smtp.host = envHost
      current.smtp.port = envPort
      current.smtp.username = envUser
      current.smtp.password = envPass
      current.smtp.authMethod = "PLAIN"
      current.smtp.tls = envTls
      current.meta.senderAddress = envFrom
      current.meta.senderName = envFromName
      app.save(current)
      console.log("[email-queue] SMTP settings applied from NUXT_SMTP_* env: " + envHost + ":" + envPort + " (from " + envFrom + ")")
    }
  }

  const settings = app.settings()

  // No SMTP → no worker. Rows wait in PENDING (this is what dev/test rely on).
  if (!settings.smtp.enabled) return

  const rows = app.findRecordsByFilter(
    "email_queue",
    'status = "PENDING"',
    "created",
    WORKER_BATCH,
    0
  )
  if (!rows || !rows.length) return

  const now = Date.now()
  const fromAddress = String(settings.meta.senderAddress || "").trim()
  const fromName = String(settings.meta.senderName || "").trim()

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i]
    const attempts = row.getInt("attempts")
    const lastAttemptAt = row.getInt("lastAttemptAt")

    if (attempts >= MAX_EMAIL_ATTEMPTS) continue
    // Same backoff as tappdraw: wait 60s * attempts before the next try.
    if (lastAttemptAt > 0 && now - lastAttemptAt < 60 * attempts * 1000) continue

    const nextAttempt = attempts + 1
    const recipient = row.getString("to")
    const emailType = row.getString("emailType")

    try {
      const message = new MailerMessage({
        from: { address: fromAddress, name: fromName },
        to: [{ address: recipient }],
        subject: row.getString("subject"),
        html: row.getString("html")
      })
      app.newMailClient().send(message)

      row.set("status", "SENT")
      row.set("attempts", nextAttempt)
      row.set("lastAttemptAt", now)
      row.set("lastError", "")
      app.save(row)
      console.log("[email-queue] sent " + emailType + " email to " + recipient + " (" + row.id + ")")
    } catch (err) {
      const detail = String((err && err.message) || err)
      row.set("attempts", nextAttempt)
      row.set("lastAttemptAt", now)
      row.set("lastError", detail)
      row.set("status", nextAttempt >= MAX_EMAIL_ATTEMPTS ? "FAILED" : "PENDING")
      app.save(row)
      console.log("[email-queue] attempt " + nextAttempt + " failed for " + recipient + ": " + detail)
    }
  }
})
