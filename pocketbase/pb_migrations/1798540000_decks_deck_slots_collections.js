/// <reference path="../pb_data/types.d.ts" />
//
// deckless-games PocketBase schema — decks + deck_slots (card 3 of the
// 7-collection design, kanban:t_d660ec1c@deckless-games)
//
//   decks       a saved deck configuration — everything that is one value per
//               deck: questions_per_card (X), turns (N), difficulty, mode,
//               game_type, player_mode / player_count / player_order, the
//               players seat snapshot, is_system and its owner.
//   deck_slots  one row per question slot — the per-slot colour, the optional
//               title label and the slot's tag filter as REAL tag relations
//               (never a JSON array). unique (deck, position) keeps the
//               drag-and-drop slot order honest.
//
// Relations:
//   decks.owner      -> users  cascade delete (a deleted account takes its decks)
//   deck_slots.deck  -> decks  required, cascade delete
//   deck_slots.tags  -> tags   multi, AND filter for the slot; empty = any
//
// Rules:
//   decks       list/view   is_system = true || (@request.auth.id != "" && owner = @request.auth.id)
//               create/update/delete   @request.auth.id != "" && owner = @request.auth.id
//   deck_slots  inherit from the deck: readable when the deck is a system deck
//               or the auth user owns it; writable only by the deck's owner.
//               System decks (is_system = true, owner = null) are read-only
//               for everyone but the superuser.
//
// The `deck` relation on game_sessions / game_results is attached by
// 1798545000_bind_game_deck_relations.js (those two were migrated before decks
// existed, so they attach it themselves only when decks is already there; when
// decks sorts after them this backstop binds it).
//
// Seed rows (4 system decks + their 23 slots) live in the next migration:
//   1798540010_decks_deck_slots_seed.js
//
// Generated from a running PocketBase 0.40.6 instance (collection + field ids
// are the real ones PocketBase assigns), then reviewed by hand.
//
// Apply with:  pocketbase migrate up
migrate((app) => {
  const decks = new Collection({
    "createRule": "@request.auth.id != \"\" && owner = @request.auth.id",
    "deleteRule": "@request.auth.id != \"\" && owner = @request.auth.id",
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
        "help": "Null for shipped system decks",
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
      {
        "autogeneratePattern": "",
        "help": "Legacy/localStorage id, e.g. friends-6 or custom-my-deck",
        "hidden": false,
        "id": "text2560465762",
        "max": 80,
        "min": 0,
        "name": "slug",
        "pattern": "",
        "presentable": false,
        "primaryKey": false,
        "required": false,
        "system": false,
        "type": "text"
      },
      {
        "autogeneratePattern": "",
        "help": "",
        "hidden": false,
        "id": "text1579384326",
        "max": 60,
        "min": 0,
        "name": "name",
        "pattern": "",
        "presentable": true,
        "primaryKey": false,
        "required": true,
        "system": false,
        "type": "text"
      },
      {
        "autogeneratePattern": "",
        "help": "",
        "hidden": false,
        "id": "text1843675174",
        "max": 200,
        "min": 0,
        "name": "description",
        "pattern": "",
        "presentable": false,
        "primaryKey": false,
        "required": false,
        "system": false,
        "type": "text"
      },
      {
        "help": "",
        "hidden": false,
        "id": "select2546616235",
        "maxSelect": 1,
        "name": "mode",
        "presentable": false,
        "required": true,
        "system": false,
        "type": "select",
        "values": [
          "card-reading",
          "multiple-choice"
        ]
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
        "values": [
          "one-for-one",
          "free-play"
        ]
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
        "id": "number4086709037",
        "max": null,
        "min": 1,
        "name": "turns",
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
        "values": [
          "all",
          "easy",
          "medium",
          "hard"
        ]
      },
      {
        "help": "",
        "hidden": false,
        "id": "select902829976",
        "maxSelect": 1,
        "name": "player_mode",
        "presentable": false,
        "required": true,
        "system": false,
        "type": "select",
        "values": [
          "solo",
          "group"
        ]
      },
      {
        "help": "",
        "hidden": false,
        "id": "number984301348",
        "max": 6,
        "min": 1,
        "name": "player_count",
        "onlyInt": true,
        "presentable": false,
        "required": true,
        "system": false,
        "type": "number"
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
        "values": [
          "default",
          "ascending",
          "descending"
        ]
      },
      {
        "help": "Seat snapshot: [{name, colour}]",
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
        "help": "Shipped default deck — readable by all, editable by none",
        "hidden": false,
        "id": "bool2567216212",
        "name": "is_system",
        "presentable": false,
        "required": false,
        "system": false,
        "type": "bool"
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
      },
    ],
    "id": "ggdecks00000000",
    "indexes": [
      "CREATE UNIQUE INDEX `idx_decks_slug` ON `decks` (`slug`) WHERE `slug` != ''",
      "CREATE INDEX `idx_decks_owner` ON `decks` (`owner`)"
    ],
    "listRule": "is_system = true || (@request.auth.id != \"\" && owner = @request.auth.id)",
    "name": "decks",
    "system": false,
    "type": "base",
    "updateRule": "@request.auth.id != \"\" && owner = @request.auth.id",
    "viewRule": "is_system = true || (@request.auth.id != \"\" && owner = @request.auth.id)"
  });


  const deckSlots = new Collection({
    "createRule": "@request.auth.id != \"\" && deck.owner = @request.auth.id",
    "deleteRule": "@request.auth.id != \"\" && deck.owner = @request.auth.id",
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
        "collectionId": "ggdecks00000000",
        "help": "",
        "hidden": false,
        "id": "relation1336686135",
        "maxSelect": 1,
        "minSelect": 0,
        "name": "deck",
        "presentable": false,
        "required": true,
        "system": false,
        "type": "relation"
      },
      {
        "help": "1-based slot number (slot 1 = Q1)",
        "hidden": false,
        "id": "number1177347317",
        "max": 50,
        "min": 1,
        "name": "position",
        "onlyInt": true,
        "presentable": true,
        "required": true,
        "system": false,
        "type": "number"
      },
      {
        "autogeneratePattern": "",
        "help": "",
        "hidden": false,
        "id": "text4210582990",
        "max": 9,
        "min": 0,
        "name": "colour",
        "pattern": "",
        "presentable": false,
        "primaryKey": false,
        "required": true,
        "system": false,
        "type": "text"
      },
      {
        "autogeneratePattern": "",
        "help": "Optional slot label (a label only, never a filter)",
        "hidden": false,
        "id": "text724990059",
        "max": 30,
        "min": 0,
        "name": "title",
        "pattern": "",
        "presentable": false,
        "primaryKey": false,
        "required": false,
        "system": false,
        "type": "text"
      },
      {
        "cascadeDelete": false,
        "collectionId": "ggtags000000000",
        "help": "AND filter for the slot; empty = any question",
        "hidden": false,
        "id": "relation1874629670",
        "maxSelect": 999,
        "minSelect": 0,
        "name": "tags",
        "presentable": false,
        "required": false,
        "system": false,
        "type": "relation"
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
      },
    ],
    "id": "ggdeckslots0000",
    "indexes": [
      "CREATE UNIQUE INDEX `idx_deck_slots_deck_position` ON `deck_slots` (`deck`, `position`)",
      "CREATE INDEX `idx_deck_slots_deck` ON `deck_slots` (`deck`)"
    ],
    "listRule": "deck.is_system = true || (@request.auth.id != \"\" && deck.owner = @request.auth.id)",
    "name": "deck_slots",
    "system": false,
    "type": "base",
    "updateRule": "@request.auth.id != \"\" && deck.owner = @request.auth.id",
    "viewRule": "deck.is_system = true || (@request.auth.id != \"\" && deck.owner = @request.auth.id)"
  });


  app.save(decks);
  return app.save(deckSlots);
}, (app) => {
  // game_sessions / game_results hold a `deck` relation bound by
  // 1798545000_bind_game_deck_relations.js — PocketBase refuses to delete a
  // collection that is still referenced, so unbind it first (only when the
  // field is still there; a fresh revert of the bind migration is a no-op).
  const sessionNames = ["game_sessions", "game_results"];
  for (const name of sessionNames) {
    let col = null;
    try { col = app.findCollectionByNameOrId(name); } catch (err) { col = null }
    if (!col) continue;
    if (!col.fields.getByName("deck")) continue;
    col.fields.removeByName("deck");
    app.save(col);
  }
  app.delete(app.findCollectionByNameOrId("deck_slots"));
  app.delete(app.findCollectionByNameOrId("decks"));
})
