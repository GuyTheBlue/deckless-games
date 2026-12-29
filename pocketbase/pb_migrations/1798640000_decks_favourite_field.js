/// <reference path="../pb_data/types.d.ts" />
//
// deckless-games PocketBase — decks.favourite (kanban:t_f6304e3f@deckless-games)
//
// A custom deck can be starred as a FAVOURITE ("golden deck") by its owner.
// The landing page shows up to two golden decks as quick-access cards inside
// the Clever Decks category. The flag is per deck and per user: it lives on
// the owned `decks` row (never a JSON array), so PocketBase's owner rules
// already keep everyone's stars to their own decks.
//
//   favourite  bool, optional (missing / false = not starred)
//
// System decks (is_system = true) are never starred — the flag stays false.
// Existing rows default to false.
//
// Apply with:  pocketbase migrate up
migrate((app) => {
  const decks = app.findCollectionByNameOrId("decks")

  if (!decks.fields.getByName("favourite")) {
    decks.fields.add(new BoolField({
      "id": "bool9107342861",
      "name": "favourite",
      "help": "Starred (golden) deck — the landing page quick-access list",
      "hidden": false,
      "presentable": false,
      "required": false,
      "system": false
    }))
    app.save(decks)
  }
}, (app) => {
  const decks = app.findCollectionByNameOrId("decks")
  if (decks.fields.getByName("favourite")) {
    decks.fields.removeByName("favourite")
    app.save(decks)
  }
})
