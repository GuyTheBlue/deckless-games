/// <reference path="../pb_data/types.d.ts" />
//
// deckless-games PocketBase — users password-reset email template + app URL default
// (card t_360eaacc, kanban:t_360eaacc@deckless-games)
//
// PocketBase's stock password-reset email links to
//   {APP_URL}/_/#/auth/confirm-password-reset/{TOKEN}
// (the PocketBase dashboard). This app's own reset screen is
//   /reset-password?token={TOKEN}
// so this migration pins the users collection's reset-password template to it.
// (Go/JS binding property: `resetPasswordTemplate`; the REST JSON key is
// `passwordResetTemplate`.)
//
// `{APP_URL}` is PocketBase's `meta.appURL` setting ("the base URL of your
// application"). It ships as the PB default http://localhost:8090, which is NOT
// the app — so when it is still the stock default this migration seeds it from
// NUXT_PUBLIC_SITE_URL (or APP_URL), falling back to the dev Nuxt origin
// http://localhost:3000. An operator-configured appURL is never overwritten.
//
// Sending the reset email needs PocketBase's SMTP settings (Settings → Mail
// settings). Without them PocketBase still answers request-password-reset with
// 204 and simply sends nothing.
//
// Apply with:  pocketbase migrate up
migrate((app) => {
  const users = app.findCollectionByNameOrId("users")

  users.resetPasswordTemplate = {
    subject: "Reset your {APP_NAME} password",
    body: "<p>Hello,</p>\n<p>Click on the button below to reset your password.</p>\n<p>\n  <a class=\"btn\" href=\"{APP_URL}/reset-password?token={TOKEN}\" target=\"_blank\" rel=\"noopener\">Reset password</a>\n</p>\n<p><i>If you didn't ask to reset your password, please ignore this email.</i></p>\n<p>\n  Thanks,<br/>\n  {APP_NAME} team\n</p>"
  }
  app.save(users)

  const settings = app.settings()
  let dirty = false
  const appName = String(settings.meta.appName || "").trim()
  if (!appName || appName === "Acme") {
    // PocketBase ships `Acme` — the reset email reads "Reset your {APP_NAME} password"
    settings.meta.appName = "Deckless Card Bored Games"
    dirty = true
  }
  const current = String(settings.meta.appURL || "").trim()
  if (!current || current === "http://localhost:8090") {
    let origin = "http://localhost:3000"
    try {
      const fromEnv = $os.getenv("NUXT_PUBLIC_SITE_URL") || $os.getenv("APP_URL") || ""
      if (fromEnv) origin = fromEnv
    } catch (e) {
      // $os unavailable — keep the dev fallback
    }
    settings.meta.appURL = origin.replace(/\/+$/, "")
    dirty = true
  }
  if (dirty) app.save(settings)
}, (app) => {
  // Restore PocketBase's stock reset-password template (it points back at the
  // PB dashboard's confirm screen). PB rejects an empty template on save.
  const users = app.findCollectionByNameOrId("users")
  users.resetPasswordTemplate = {
    subject: "Reset your {APP_NAME} password",
    body: "<p>Hello,</p>\n<p>Click on the button below to reset your password.</p>\n<p>\n  <a class=\"btn\" href=\"{APP_URL}/_/#/auth/confirm-password-reset/{TOKEN}\" target=\"_blank\" rel=\"noopener\">Reset password</a>\n</p>\n<p><i>If you didn't ask to reset your password, please ignore this email.</i></p>\n<p>\n  Thanks,<br/>\n  {APP_NAME} team\n</p>"
  }
  app.save(users)
})
