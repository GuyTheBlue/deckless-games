/// <reference path="../pb_data/types.d.ts" />
//
// deckless-games PocketBase schema — game_sessions.name + game_results.name
// (kanban:t_59282425@deckless-games)
//
// The game-name dialog lets a table name a game when it deals ("Sunday Night
// Trivia"). The optional custom name is stored on the session row and copied
// onto the result row so the CONTINUE list, GAME HISTORY and the in-game title
// can show it. Empty = no custom name — every reader falls back to deck_name.
//
//   game_sessions.name  text(60)  optional
//   game_results.name   text(60)  optional
//
// Optional on the schema so an older cached client (which does not send the
// column) never fails validation. Max 60 matches MAX_GAME_NAME in
// layers/trivia/app/utils/game-name.ts.
//
// Apply with:  pocketbase migrate up
migrate((app) => {
  const sessions = app.findCollectionByNameOrId("ggsessions00000")
  if (!sessions.fields.getByName("name")) {
    sessions.fields.add(new TextField({
      "autogeneratePattern": "",
      "help": "Optional custom game name given at deal time (empty = use deck_name)",
      "hidden": false,
      "id": "text9200000001",
      "max": 60,
      "min": 0,
      "name": "name",
      "pattern": "",
      "presentable": true,
      "primaryKey": false,
      "required": false,
      "system": false
    }))
    app.save(sessions)
  }

  const results = app.findCollectionByNameOrId("ggresults000000")
  if (!results.fields.getByName("name")) {
    results.fields.add(new TextField({
      "autogeneratePattern": "",
      "help": "Optional custom game name copied from the session (empty = use deck_name)",
      "hidden": false,
      "id": "text9200000002",
      "max": 60,
      "min": 0,
      "name": "name",
      "pattern": "",
      "presentable": true,
      "primaryKey": false,
      "required": false,
      "system": false
    }))
    app.save(results)
  }
}, (app) => {
  const sessions = app.findCollectionByNameOrId("ggsessions00000")
  if (sessions.fields.getByName("name")) {
    sessions.fields.removeByName("name")
    app.save(sessions)
  }

  const results = app.findCollectionByNameOrId("ggresults000000")
  if (results.fields.getByName("name")) {
    results.fields.removeByName("name")
    app.save(results)
  }
})
