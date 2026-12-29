/// <reference path="../pb_data/types.d.ts" />
//
// deckless-games PocketBase — users.role guard (kanban:t_06b92687@deckless-games)
//
// `role` is the app-level admin flag on the users auth collection
// ("player" | "admin", see pb_migrations/1798580000_users_role_field.js).
// The stock users API rules are:
//
//   createRule = ""                      → anyone may create an account
//   updateRule = id = @request.auth.id   → a signed-in user may edit their own record
//
// Without this hook, a player could PATCH /api/collections/users/records/<own id>
// with { "role": "admin" } (or POST a new account with role=admin) and grant
// themselves the admin area. Both paths are closed here:
//
//   create request, not superuser  → role is forced to "player"
//   update request, not superuser  → a changed role is rejected with 403
//
// Superuser requests (e.hasSuperuserAuth() — the admin client used by
// server/api/admin/*, migrations, seeds, the PocketBase dashboard) are left
// alone, so promoting a user to admin works through those and only those.
//
// JSVM rule: each handler runs in its own isolated runtime — no file-scope
// helpers/constants, everything is declared inside the handler.

onRecordCreateRequest((e) => {
  if (!e.hasSuperuserAuth()) {
    e.record.set("role", "player")
  }
  return e.next()
}, "users")

onRecordUpdateRequest((e) => {
  if (!e.hasSuperuserAuth()) {
    const original = e.record.original()
    const before = original ? String(original.get("role") || "").trim() : ""
    const after = String(e.record.get("role") || "").trim()
    if (after !== before) {
      throw new ForbiddenError("role: only an admin can change a user's role.")
    }
  }
  return e.next()
}, "users")
