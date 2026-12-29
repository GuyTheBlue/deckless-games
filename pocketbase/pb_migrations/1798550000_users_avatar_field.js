/// <reference path="../pb_data/types.d.ts" />
//
// deckless-games PocketBase schema — users auth rules + users.avatar
// (card t_4484d2bd, kanban:t_4484d2bd@deckless-games; redo of t_3a19d3f6)
//
// The users auth collection ships with PocketBase; this migration guarantees
// the optional avatar file field exists and is configured as an image upload:
//   avatar  file, optional, single file, max 5 MB,
//           image/jpeg, image/png, image/webp, image/gif
//
// It also pins the users collection's API rules to self-only (a signed-in user
// can list/view/update only their own record) so /api/auth/avatar's session
// client (PocketBase users update rule = id = @request.auth.id) is explicit
// rather than relying on whatever defaults the binary shipped with.
//
// PocketBase 0.40 already seeds a bare `avatar` field on the default `users`
// collection (maxSize 0, SVG allowed, no thumbnail), so the common path here
// normalises that field to the avatar rules above. On an older users
// collection without the field the migration adds it. Idempotent either way.
//
// The app uploads through PATCH /api/auth/avatar (session PocketBase client,
// users.updateRule = id = @request.auth.id) — see server/api/auth/avatar.post.ts.
//
// Apply with:  pocketbase migrate up
migrate((app) => {
  const users = app.findCollectionByNameOrId("users")

  // Self-only account access (avatar upload + profile reads use the session
  // client). createRule is left as the binary's default (registration happens
  // through the superuser client in server/api/auth/register.post.ts).
  users.listRule = "id = @request.auth.id"
  users.viewRule = "id = @request.auth.id"
  users.updateRule = "id = @request.auth.id"
  users.deleteRule = "id = @request.auth.id"

  const existing = users.fields.getByName("avatar")

  const avatarProps = {
    "id": "file376926767",
    "name": "avatar",
    "help": "Profile avatar image (optional, max 5 MB: jpeg / png / webp / gif)",
    "hidden": false,
    "presentable": false,
    "system": false,
    "required": false,
    "maxSelect": 1,
    "maxSize": 5242880,
    "mimeTypes": [
      "image/jpeg",
      "image/png",
      "image/webp",
      "image/gif"
    ],
    "thumbs": []
  }

  if (existing && existing.type === "file") {
    // Normalise the field in place (keeps its position + id).
    existing.help = avatarProps.help
    existing.required = avatarProps.required
    existing.maxSelect = avatarProps.maxSelect
    existing.maxSize = avatarProps.maxSize
    existing.mimeTypes = avatarProps.mimeTypes
    existing.thumbs = avatarProps.thumbs
    return app.save(users)
  }

  if (existing) {
    // A non-file field with the same name is not a usable avatar — replace it.
    users.fields.removeByName("avatar")
  }

  // Default users field order: id, password, tokenKey, email, emailVisibility,
  // verified, name, [avatar], created, updated -> slot 7 keeps that layout.
  users.fields.addAt(7, new FileField({
    "type": "file",
    ...avatarProps
  }))

  return app.save(users)
}, (app) => {
  const users = app.findCollectionByNameOrId("users")
  if (users.fields.getByName("avatar")) {
    users.fields.removeByName("avatar")
    return app.save(users)
  }
})
