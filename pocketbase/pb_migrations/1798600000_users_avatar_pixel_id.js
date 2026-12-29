/// <reference path="../pb_data/types.d.ts" />
//
// deckless-games PocketBase — users.avatar becomes a PIXEL AVATAR ID
// (kanban:t_ab545d3b@deckless-games)
//
// Photo upload is gone: the app now ships pre-made retro pixel avatars and the
// player picks one. users.avatar therefore stops being an image file field and
// becomes a short text field holding the avatar id (e.g. "friends-monica"),
// validated against the catalogue in layers/core/app/utils/pixel-avatars.ts.
//
// What this migration does:
//   1. swaps the `avatar` FILE field (1798550000_users_avatar_field.js) for a
//      text field of the same name (same slot, so the dashboard order holds);
//   2. blanks any leftover value that is not a known avatar id — old uploaded
//      filenames cannot be painted by the picker, and the UI falls back to
//      the player's initials until they choose a character.
//
// users.avatar stays optional: an account with no avatar is valid.
//
// Apply with:  pocketbase migrate up
migrate((app) => {
  const users = app.findCollectionByNameOrId("users")

  // Keep these in sync with PIXEL_AVATARS in
  // layers/core/app/utils/pixel-avatars.ts (the catalogue is app data; this
  // list only cleans legacy rows during the swap).
  const KNOWN_AVATAR_IDS = [
    "friends-monica",
    "friends-rachel",
    "friends-ross",
    "friends-chandler",
    "friends-joey",
    "friends-phoebe"
  ]

  const existing = users.fields.getByName("avatar")
  const isText = !!existing && existing.type === "text"

  if (!isText) {
    const slot = existing ? users.fields.indexOf(existing) : 7
    if (existing) users.fields.removeByName("avatar")

    const field = new TextField({
      "autogeneratePattern": "",
      "help": "Pixel avatar id, e.g. friends-monica (empty = no avatar, show initials)",
      "hidden": false,
      "id": "text4155000001",
      "max": 40,
      "min": 0,
      "name": "avatar",
      "pattern": "",
      "presentable": false,
      "primaryKey": false,
      "required": false,
      "system": false
    })

    if (slot >= 0 && slot <= users.fields.length) {
      users.fields.addAt(slot, field)
    }
    else {
      users.fields.add(field)
    }

    app.save(users)
  }

  // Legacy uploaded filenames (and any junk) are not avatar ids — clear them.
  const rows = app.findAllRecords("users")
  for (const row of rows) {
    const value = String(row.get("avatar") || "").trim()
    if (value && KNOWN_AVATAR_IDS.indexOf(value) === -1) {
      row.set("avatar", "")
      app.save(row)
    }
  }
}, (app) => {
  // Rollback: back to the single-file image field (max 5 MB, jpeg/png/webp/gif).
  const users = app.findCollectionByNameOrId("users")
  const existing = users.fields.getByName("avatar")

  if (existing && existing.type !== "file") {
    const slot = users.fields.indexOf(existing)
    users.fields.removeByName("avatar")

    const field = new FileField({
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
    })

    if (slot >= 0 && slot <= users.fields.length) {
      users.fields.addAt(slot, field)
    }
    else {
      users.fields.add(field)
    }

    return app.save(users)
  }
})
