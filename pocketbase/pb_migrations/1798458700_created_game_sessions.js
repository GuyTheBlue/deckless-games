/// <reference path="../pb_data/types.d.ts" />
//
// deckless-games PocketBase schema — game_sessions
//
// One row per game run, in progress or finished.
//
// Resumable by design: the pointer fields (current_turn,
// current_question_index, reader_index, answerer_index) plus the frozen
// slot_config / players snapshots are enough to pick a game back up.
//
// Relations:
//   owner -> users  cascade delete (a deleted account takes its games with it)
//   deck  -> decks  no cascade (the deck row can go; the session snapshot and
//                   deck_name keep the game readable)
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
    "id": "ggsessions00000",
    "listRule": "@request.auth.id != \"\" && owner = @request.auth.id",
    "viewRule": "@request.auth.id != \"\" && owner = @request.auth.id",
    "createRule": "@request.auth.id != \"\" && owner = @request.auth.id",
    "updateRule": "@request.auth.id != \"\" && owner = @request.auth.id",
    "deleteRule": "@request.auth.id != \"\" && owner = @request.auth.id",
    "name": "game_sessions",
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
        "id": "select2063623452",
        "maxSelect": 1,
        "name": "status",
        "presentable": false,
        "required": true,
        "system": false,
        "type": "select",
        "values": ["playing", "finished", "abandoned"]
      },
      {
        "help": "",
        "hidden": false,
        "id": "number2842786817",
        "max": 50,
        "min": 1,
        "name": "questions_per_card",
        "onlyInt": true,
        "presentable": false,
        "required": true,
        "system": false,
        "type": "number"
      },
      {
        "help": "",
        "hidden": false,
        "id": "number426867377",
        "max": null,
        "min": 1,
        "name": "turns_planned",
        "onlyInt": true,
        "presentable": false,
        "required": true,
        "system": false,
        "type": "number"
      },
      {
        "help": "",
        "hidden": false,
        "id": "select3144380399",
        "maxSelect": 1,
        "name": "difficulty",
        "presentable": false,
        "required": true,
        "system": false,
        "type": "select",
        "values": ["all", "easy", "medium", "hard"]
      },
      {
        "help": "Frozen slot colours/titles/tag ids at deal time",
        "hidden": false,
        "id": "json3700008830",
        "maxSize": 5000,
        "name": "slot_config",
        "presentable": false,
        "required": false,
        "system": false,
        "type": "json"
      },
      {
        "help": "Seats snapshot: [{name, colour}]",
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
        "help": "",
        "hidden": false,
        "id": "select1247537374",
        "maxSelect": 1,
        "name": "player_order",
        "presentable": false,
        "required": true,
        "system": false,
        "type": "select",
        "values": ["default", "ascending", "descending"]
      },
      {
        "help": "",
        "hidden": false,
        "id": "select1981260137",
        "maxSelect": 1,
        "name": "reader_mode",
        "presentable": false,
        "required": true,
        "system": false,
        "type": "select",
        "values": ["rotate", "stay"]
      },
      {
        "help": "1-based seat of the current reader",
        "hidden": false,
        "id": "number4126677371",
        "max": 6,
        "min": 1,
        "name": "reader_index",
        "onlyInt": true,
        "presentable": false,
        "required": true,
        "system": false,
        "type": "number"
      },
      {
        "help": "1-based seat of the current answerer (Free Play)",
        "hidden": false,
        "id": "number23049350",
        "max": 6,
        "min": 1,
        "name": "answerer_index",
        "onlyInt": true,
        "presentable": false,
        "required": true,
        "system": false,
        "type": "number"
      },
      {
        "help": "Resume pointer: 1-based turn in play",
        "hidden": false,
        "id": "number4019420193",
        "max": null,
        "min": 1,
        "name": "current_turn",
        "onlyInt": true,
        "presentable": false,
        "required": true,
        "system": false,
        "type": "number"
      },
      {
        "help": "1-based question on the current card (Free Play)",
        "hidden": false,
        "id": "number4270656491",
        "max": 50,
        "min": 1,
        "name": "current_question_index",
        "onlyInt": true,
        "presentable": false,
        "required": true,
        "system": false,
        "type": "number"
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
        "required": false,
        "system": false,
        "type": "date"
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
      "CREATE INDEX `idx_game_sessions_owner_status` ON `game_sessions` (`owner`, `status`)"
    ],
    "system": false
  });

  return app.save(collection);
}, (app) => {
  const collection = app.findCollectionByNameOrId("ggsessions00000");

  return app.delete(collection);
})
