/// <reference path="../pb_data/types.d.ts" />
//
// deckless-games PocketBase schema — game_sessions.deck / game_results.deck backstop
//
// `game_sessions` and `game_results` are created by their own migrations
// (1798458700 / 1798458701), which attach the `deck` relation when the `decks`
// collection already exists. When the decks migration sorts *after* them, both
// collections come up without the relation, so this migration binds it once
// `decks` is there.
//
// It is a no-op whenever the relation was already attached. Deliberately
// timestamped a day after the rest of the schema so it applies at the tail of
// the chain regardless of where the decks migration lands.
//
// Apply with:  pocketbase migrate up
migrate((app) => {
  let decks = null;
  try { decks = app.findCollectionByNameOrId("decks"); } catch (err) { decks = null }
  if (!decks) return;

  // field position so the deck relation lands where the schema doc lists it:
  // game_sessions: id, owner, deck ...      game_results: id, session, owner, deck ...
  const deckAt = { game_sessions: 2, game_results: 3 };

  for (const name of Object.keys(deckAt)) {
    const collection = app.findCollectionByNameOrId(name);
    if (collection.fields.getByName("deck")) continue;

    collection.fields.addAt(deckAt[name], new RelationField({
      "cascadeDelete": false,
      "collectionId": decks.id,
      "help": "",
      "hidden": false,
      "id": "relation1336686135",
      "maxSelect": 1,
      "minSelect": 0,
      "name": "deck",
      "presentable": false,
      "required": false,
      "system": false
    }));

    app.save(collection);
  }
}, (app) => {
  // Nothing to undo: the deck field belongs to whichever migration created it.
})
