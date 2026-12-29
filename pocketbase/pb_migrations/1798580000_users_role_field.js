/// <reference path="../pb_data/types.d.ts" />
//
// deckless-games PocketBase — users.role (kanban:t_06b92687@deckless-games)
//
// Adds the app-level role to the stock `users` auth collection:
//
//   role  select [player | admin], single value, optional (empty = player)
//
// `player` is the default for every account; `admin` unlocks the
// behind-the-scenes /admin area (user management, system decks, questions,
// every player's game sessions/results).
//
// Existing rows are backfilled with `player`. The field is optional on the
// schema so a record written by an older client never fails validation — the
// app (app/utils/pb-auth.ts `userRole`) treats an empty value as `player`.
//
// Privilege escalation guard: users.updateRule is `id = @request.auth.id` and
// users.createRule is public, so without a hook a signed-in player could PATCH
// their own record with role=admin (or self-register as admin). That guard
// lives in pocketbase/pb_hooks/users.pb.js — only superuser requests (admin
// client, migrations, seeds, PB dashboard) may set/change `role`.
//
// Apply with:  pocketbase migrate up
migrate((app) => {
  const users = app.findCollectionByNameOrId("users")

  if (!users.fields.getByName("role")) {
    // Slot 8 keeps the stock field order: ... name, avatar, [role], created, updated
    users.fields.addAt(8, new SelectField({
      "id": "select4155000001",
      "name": "role",
      "help": "App role: player (default) or admin (behind-the-scenes access)",
      "hidden": false,
      "presentable": false,
      "system": false,
      "required": false,
      "maxSelect": 1,
      "values": ["player", "admin"]
    }))
    app.save(users)
  }

  // Backfill every existing account with the default role.
  const rows = app.findAllRecords("users")
  for (const row of rows) {
    if (!String(row.get("role") || "").trim()) {
      row.set("role", "player")
      app.save(row)
    }
  }
}, (app) => {
  const users = app.findCollectionByNameOrId("users")
  if (users.fields.getByName("role")) {
    users.fields.removeByName("role")
    app.save(users)
  }
})
