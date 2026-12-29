/// <reference path="../pb_data/types.d.ts" />
//
// deckless-games PocketBase schema — game_results
//
// Finished-game summary row — the history list is one query, no joins.
//
// Relations:
//   session -> game_sessions  cascade delete (deleting a session drops its result)
//   owner   -> users          cascade delete
//   deck    -> decks          no cascade (the deck row may be deleted later)
//
// Rules: list / view / create / update / delete are all
//   @request.auth.id != "" && owner = @request.auth.id
// (owner-only player data; content collections stay public-read).
//
// The `deck` relation is attached here when the `decks` collection already
// exists; when decks is migrated after this file, bind_game_deck_relations
// adds the field once decks is there.
//
// Apply with:  pocketbase migrate up
migrate((app) => {
  const deckCollectionId = (() => {
    try { return app.findCollectionByNameOrId("decks").id } catch (err) { return "" }
  })();

  const collection = new Collection({
    "id": "ggresults000000",
    "listRule": "@request.auth.id != \"\" && owner = @request.auth.id",
    "viewRule": "@request.auth.id != \"\" && owner = @request.auth.id",
    "createRule": "@request.auth.id != \"\" && owner = @request.auth.id",
    "updateRule": "@request.auth.id != \"\" && owner = @request.auth.id",
    "deleteRule": "@request.auth.id != \"\" && owner = @request.auth.id",
    "name": "game_results",
    "type": "base",
    "fields": [
      {
        "autogeneratePattern": "[a-z0-9]{15}",
        "help": "",
        "hidden": false,
        "id": "text3208210256",
        "max": 15,
        "min": 15,
        "name": "id",
        "pattern": "^[a-z0-9]+$",
        "presentable": false,
        "primaryKey": true,
        "required": true,
        "system": true,
        "type": "text"
      },
      {
        "cascadeDelete": true,
        "collectionId": "ggsessions00000",
        "help": "",
        "hidden": false,
        "id": "relation3494172116",
        "maxSelect": 1,
        "minSelect": 0,
        "name": "session",
        "presentable": false,
        "required": true,
        "system": false,
        "type": "relation"
      },
      {
        "cascadeDelete": true,
        "collectionId": "_pb_users_auth_",
        "help": "",
        "hidden": false,
        "id": "relation3479234172",
        "maxSelect": 1,
        "minSelect": 0,
        "name": "owner",
        "presentable": false,
        "required": false,
        "system": false,
        "type": "relation"
      },
      // the relation only exists once `decks` has been migrated

      ...(deckCollectionId ? [
{
            "cascadeDelete": false,
            "help": "",
            "hidden": false,
            "id": "relation1336686135",
            "maxSelect": 1,
            "minSelect": 0,
            "name": "deck",
            "collectionId": deckCollectionId,
            "presentable": false,
            "required": false,
            "system": false,
            "type": "relation"
          }
      ] : []),
      {
        "autogeneratePattern": "",
        "help": "",
        "hidden": false,
        "id": "text1657027128",
        "max": 60,
        "min": 0,
        "name": "deck_name",
        "pattern": "",
        "presentable": true,
        "primaryKey": false,
        "required": false,
        "system": false,
        "type": "text"
      },
      {
        "help": "",
        "hidden": false,
        "id": "select1741372165",
        "maxSelect": 1,
        "name": "game_type",
        "presentable": false,
        "required": true,
        "system": false,
        "type": "select",
        "values": ["one-for-one", "free-play"]
      },
      {
        "help": "",
        "hidden": false,
        "id": "date222754019",
        "max": "",
        "min": "",
        "name": "started_at",
        "presentable": false,
        "required": true,
        "system": false,
        "type": "date"
      },
      {
        "help": "",
        "hidden": false,
        "id": "date902724141",
        "max": "",
        "min": "",
        "name": "finished_at",
        "presentable": false,
        "required": true,
        "system": false,
        "type": "date"
      },
      {
        "help": "",
        "hidden": false,
        "id": "number1783675470",
        "max": null,
        "min": 0,
        "name": "duration_seconds",
        "onlyInt": true,
        "presentable": false,
        "required": false,
        "system": false,
        "type": "number"
      },
      {
        "help": "",
        "hidden": false,
        "id": "number2679958652",
        "max": null,
        "min": 0,
        "name": "turns_played",
        "onlyInt": true,
        "presentable": false,
        "required": false,
        "system": false,
        "type": "number"
      },
      {
        "help": "",
        "hidden": false,
        "id": "number905677491",
        "max": null,
        "min": 0,
        "name": "questions_played",
        "onlyInt": true,
        "presentable": false,
        "required": false,
        "system": false,
        "type": "number"
      },
      {
        "help": "",
        "hidden": false,
        "id": "number3406851003",
        "max": null,
        "min": 0,
        "name": "correct",
        "onlyInt": true,
        "presentable": false,
        "required": false,
        "system": false,
        "type": "number"
      },
      {
        "help": "",
        "hidden": false,
        "id": "number667262234",
        "max": null,
        "min": 0,
        "name": "wrong",
        "onlyInt": true,
        "presentable": false,
        "required": false,
        "system": false,
        "type": "number"
      },
      {
        "help": "",
        "hidden": false,
        "id": "number1864313117",
        "max": null,
        "min": 0,
        "name": "unanswered",
        "onlyInt": true,
        "presentable": false,
        "required": false,
        "system": false,
        "type": "number"
      },
      {
        "help": "Per-seat tally snapshot: [{name, colour, asked, correct, wrong}]",
        "hidden": false,
        "id": "json642663334",
        "maxSize": 2000,
        "name": "players",
        "presentable": false,
        "required": false,
        "system": false,
        "type": "json"
      },
      {
        "hidden": false,
        "id": "autodate2990389176",
        "name": "created",
        "onCreate": true,
        "onUpdate": false,
        "presentable": false,
        "system": false,
        "type": "autodate"
      },
      {
        "hidden": false,
        "id": "autodate3332085495",
        "name": "updated",
        "onCreate": true,
        "onUpdate": true,
        "presentable": false,
        "system": false,
        "type": "autodate"
      }
    ],
    "indexes": [
      "CREATE UNIQUE INDEX `idx_game_results_session` ON `game_results` (`session`)",
      "CREATE INDEX `idx_game_results_owner` ON `game_results` (`owner`)"
    ],
    "system": false
  });

  return app.save(collection);
}, (app) => {
  const collection = app.findCollectionByNameOrId("ggresults000000");

  return app.delete(collection);
})
