/// <reference path="../pb_data/types.d.ts" />
//
// deckless-games PocketBase — settings.meta.appName for the Deckless rebrand
// (kanban:t_bcb330ca@deckless-games)
//
// PocketBase's auth emails use {APP_NAME} (reset password subject/body), and
// the dashboard header shows it. The earlier migration only wrote appName when
// it was blank or "Acme", so an existing data dir keeps the old brand. This
// bumps the stored name from "Card Bored Games" (or the older "Guy's Games")
// to "Deckless Card Bored Games"; any custom admin-set name is left alone.
//
// Apply with:  pocketbase migrate up
migrate((app) => {
  const settings = app.settings()
  const current = String(settings.meta.appName || "").trim()
  const stale = ["", "Acme", "Guy's Games", "Card Bored Games"]
  if (stale.includes(current)) {
    settings.meta.appName = "Deckless Card Bored Games"
    app.save(settings)
  }
}, (app) => {
  const settings = app.settings()
  if (String(settings.meta.appName || "").trim() === "Deckless Card Bored Games") {
    settings.meta.appName = "Card Bored Games"
    app.save(settings)
  }
})
