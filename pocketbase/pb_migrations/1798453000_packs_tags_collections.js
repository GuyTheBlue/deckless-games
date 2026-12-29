/// <reference path="../pb_data/types.d.ts" />
//
// deckless-games PocketBase schema — card 1 of the 7-collection design:
//   packs   the quiz content units: a TV show, movie or book (friends, bbt, ...)
//   tags    the one filter vocabulary; hierarchy lives in tags.parent
//           (season -> pack, episode -> season)
//
// Generated from a running PocketBase 0.40.6 instance (collection + field ids
// are the real ones PocketBase assigns), then reviewed by hand.
// Seed rows for both collections live in the next migration:
//   1798453010_packs_tags_seed.js
//
// Rules on both: list/view public; create/update/delete superuser only.
//
// Apply with:  pocketbase migrate up
migrate((app) => {
  const snapshot = [
  {
    "id": "ggpacks00000000",
    "listRule": "",
    "viewRule": "",
    "createRule": null,
    "updateRule": null,
    "deleteRule": null,
    "name": "packs",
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
        "autogeneratePattern": "",
        "help": "Display name, e.g. Friends, Harry Potter and the Philosopher's Stone",
        "hidden": false,
        "id": "text1579384326",
        "max": 120,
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
        "help": "URL-safe id, e.g. friends / harry-potter-philosophers-stone",
        "hidden": false,
        "id": "text2560465762",
        "max": 80,
        "min": 0,
        "name": "slug",
        "pattern": "",
        "presentable": false,
        "primaryKey": false,
        "required": true,
        "system": false,
        "type": "text"
      },
      {
        "help": "",
        "hidden": false,
        "id": "select1102887660",
        "maxSelect": 1,
        "name": "content_type",
        "presentable": false,
        "required": true,
        "system": false,
        "type": "select",
        "values": [
          "tv",
          "movie",
          "book"
        ]
      },
      {
        "help": "",
        "hidden": false,
        "id": "number3145888567",
        "max": 2200,
        "min": 1800,
        "name": "year",
        "onlyInt": true,
        "presentable": false,
        "required": false,
        "system": false,
        "type": "number"
      },
      {
        "autogeneratePattern": "",
        "help": "",
        "hidden": false,
        "id": "text1843675174",
        "max": 2000,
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
      "CREATE UNIQUE INDEX `idx_packs_slug` ON `packs` (`slug`)"
    ],
    "system": false
  },
  {
    "id": "ggtags000000000",
    "listRule": "",
    "viewRule": "",
    "createRule": null,
    "updateRule": null,
    "deleteRule": null,
    "name": "tags",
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
        "autogeneratePattern": "",
        "help": "Lowercase slug, e.g. friends / friends-s1 / friends-s1e5 / relationships / hard / open",
        "hidden": false,
        "id": "text1579384326",
        "max": 64,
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
        "help": "Display label, e.g. Season 1, The One with the Thumb",
        "hidden": false,
        "id": "text245846248",
        "max": 80,
        "min": 0,
        "name": "label",
        "pattern": "",
        "presentable": false,
        "primaryKey": false,
        "required": false,
        "system": false,
        "type": "text"
      },
      {
        "help": "Filter axis the tag belongs to",
        "hidden": false,
        "id": "select105650625",
        "maxSelect": 1,
        "name": "category",
        "presentable": false,
        "required": true,
        "system": false,
        "type": "select",
        "values": [
          "pack",
          "season",
          "episode",
          "name",
          "topic",
          "genre",
          "theme",
          "difficulty",
          "format"
        ]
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
      {
        "cascadeDelete": false,
        "collectionId": "ggtags000000000",
        "help": "Hierarchy: season -> pack, episode -> season",
        "hidden": false,
        "id": "relation1032740943",
        "maxSelect": 1,
        "minSelect": 0,
        "name": "parent",
        "presentable": false,
        "required": false,
        "system": false,
        "type": "relation"
      }
    ],
    "indexes": [
      "CREATE UNIQUE INDEX `idx_tags_name` ON `tags` (`name`)",
      "CREATE INDEX `idx_tags_category` ON `tags` (`category`)",
      "CREATE INDEX `idx_tags_parent` ON `tags` (`parent`)"
    ],
    "system": false
  }
];

  return app.importCollections(snapshot, false);
}, (app) => {
  app.delete(app.findCollectionByNameOrId("tags"))
  app.delete(app.findCollectionByNameOrId("packs"))
})
