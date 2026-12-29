/// <reference path="../pb_data/types.d.ts" />
//
// deckless-games PocketBase schema — game_sessions.category + game_results.category
// (kanban:t_24394864@deckless-games)
//
// Resume / history cards show the landing-page shelf a game sits on: the
// category icon + name beside the deck (template) and the custom game name.
// Every game in this build is a Clever Decks game, so the column is a one-value
// select today:
//
//   game_sessions.category  select [clever-decks], single, optional
//   game_results.category   select [clever-decks], single, optional
//
// Existing rows are backfilled with 'clever-decks' (they all predate the
// column and all belong to the one category). The field is OPTIONAL on the
// schema so a record written by an older cached client (which does not send
// the column) never fails validation — the app derives the category from
// game_type when the column is empty
// (layers/trivia/app/utils/game-category.ts `sessionCategory`).
//
// Apply with:  pocketbase migrate up
migrate((app) => {
  const sessions = app.findCollectionByNameOrId("ggsessions00000")
  if (!sessions.fields.getByName("category")) {
    sessions.fields.add(new SelectField({
      "id": "select8600000001",
      "name": "category",
      "help": "Landing-page shelf the game sits on (clever-decks)",
      "hidden": false,
      "presentable": false,
      "system": false,
      "required": false,
      "maxSelect": 1,
      "values": ["clever-decks"]
    }))
    app.save(sessions)
  }

  const results = app.findCollectionByNameOrId("ggresults000000")
  if (!results.fields.getByName("category")) {
    results.fields.add(new SelectField({
      "id": "select8600000002",
      "name": "category",
      "help": "Landing-page shelf the game sits on (copied from the session)",
      "hidden": false,
      "presentable": false,
      "system": false,
      "required": false,
      "maxSelect": 1,
      "values": ["clever-decks"]
    }))
    app.save(results)
  }

  // Backfill every existing row: all current games are Clever Decks games.
  const sessionRows = app.findAllRecords("ggsessions00000")
  for (const row of sessionRows) {
    if (!String(row.get("category") || "").trim()) {
      row.set("category", "clever-decks")
      app.save(row)
    }
  }

  const resultRows = app.findAllRecords("ggresults000000")
  for (const row of resultRows) {
    if (!String(row.get("category") || "").trim()) {
      row.set("category", "clever-decks")
      app.save(row)
    }
  }
}, (app) => {
  const sessions = app.findCollectionByNameOrId("ggsessions00000")
  if (sessions.fields.getByName("category")) {
    sessions.fields.removeByName("category")
    app.save(sessions)
  }

  const results = app.findCollectionByNameOrId("ggresults000000")
  if (results.fields.getByName("category")) {
    results.fields.removeByName("category")
    app.save(results)
  }
})
