/// <reference path="../pb_data/types.d.ts" />
//
// deckless-games PocketBase — decks.answers_per_card (kanban:t_7ab0a4ec@deckless-games)
//
// "Answers per card" (single vs multiple) is a DECK setting, independent of
// the game type: a One for One deck can answer one question per card or every
// question on the card.
//
//   answers_per_card  select [single | multiple], single value, optional
//
// Existing rows are backfilled from the game type they shipped with:
// game_type = 'free-play' -> 'multiple' (Free Play already marks every
// question), everything else -> 'single' (the classic one mark per card).
//
// The field is OPTIONAL on the schema so a record written by an older cached
// client (which does not send the column) never fails validation — the app
// (layers/trivia/app/utils/card-reading-settings.ts `resolveAnswersPerCard`)
// falls back to the game type's default when the value is empty.
//
// Apply with:  pocketbase migrate up
migrate((app) => {
  const decks = app.findCollectionByNameOrId("decks")

  if (!decks.fields.getByName("answers_per_card")) {
    decks.fields.add(new SelectField({
      "id": "select8164273905",
      "name": "answers_per_card",
      "help": "How many answers a card takes: single (one question per card) or multiple (every question on the card)",
      "hidden": false,
      "presentable": false,
      "system": false,
      "required": false,
      "maxSelect": 1,
      "values": ["single", "multiple"]
    }))
    app.save(decks)
  }

  // Backfill every existing deck: Free Play ships multiple, One for One single.
  const rows = app.findAllRecords("decks")
  for (const row of rows) {
    if (!String(row.get("answers_per_card") || "").trim()) {
      const gameType = String(row.get("game_type") || "").trim()
      row.set("answers_per_card", gameType === "free-play" ? "multiple" : "single")
      app.save(row)
    }
  }
}, (app) => {
  const decks = app.findCollectionByNameOrId("decks")
  if (decks.fields.getByName("answers_per_card")) {
    decks.fields.removeByName("answers_per_card")
    app.save(decks)
  }
})
