/// <reference path="../pb_data/types.d.ts" />
//
// deckless-games PocketBase schema — game_sessions.state (the resume snapshot)
//
// game_sessions carries the CONFIG + POINTERS of a game in play (see
// 1798458700_created_game_sessions.js). To pick a game back up the app also
// needs the DEAL: which cards were dealt, which question ids sit on them and
// the marks given so far. That is an opaque payload — never queried, filtered
// or joined — so it lives in one JSON column, `state`:
//
//   { "v": 1, "cards": [{ "id": "card-1", "pickedQuestionIndex": 2,
//     "questions": [{ "id": "friends-001", "revealed": true,
//                     "answerState": "correct", "answeredBy": "player-2" }] }] }
//
// `answeredBy` only exists for Free Play (a One for One card carries one mark,
// not per-question attribution).
//
// Size: the worst deal (every question of the bank, one per card) is ~70 KB of
// JSON — the column is capped at 256 KB so it cannot grow without bound while
// never clipping a real deck.
//
// Also re-words the slot_config help line: the slot strip stores the slot tag
// filters as tag NAMES (the app's vocabulary, e.g. "friends"), not tag ids —
// the relational tag ids live in deck_slots, slot_config is the frozen copy
// the resume reads.
//
// Apply with:  pocketbase migrate up
migrate((app) => {
  const collection = app.findCollectionByNameOrId("ggsessions00000")

  if (!collection.fields.getByName("state")) {
    collection.fields.add(new JSONField({
      "hidden": false,
      "id": "json7391026410",
      "maxSize": 262144,
      "name": "state",
      "help": "Resume snapshot: dealt cards, question ids + marks (opaque — never queried)",
      "presentable": false,
      "required": false,
      "system": false
    }))
  }

  const slotConfig = collection.fields.getByName("slot_config")
  if (slotConfig) {
    slotConfig.help = "Frozen slot strip at deal time: colours, titles, tag names"
  }

  return app.save(collection)
}, (app) => {
  const collection = app.findCollectionByNameOrId("ggsessions00000")
  if (collection.fields.getByName("state")) {
    collection.fields.removeByName("state")
  }

  const slotConfig = collection.fields.getByName("slot_config")
  if (slotConfig) {
    slotConfig.help = "Frozen slot colours/titles/tag ids at deal time"
  }

  return app.save(collection)
})
