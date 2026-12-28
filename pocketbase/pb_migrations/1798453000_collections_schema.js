/// <reference path="../pb_data/types.d.ts" />
//
// guy-games PocketBase schema — the one migration that builds every
// application collection from an empty instance.
//
// Generated from a running PocketBase 0.40.6 instance (collection ids and
// field ids are the real ones PocketBase assigns), then reviewed by hand.
// Shape decisions and the reason for every collection live in
// docs/pocketbase-schema.md.
//
//   tags              filter vocabulary — EVERY filterable value is a row here
//   titles            the source works: TV shows, movies, books
//   seasons           TV seasons (one shows row -> N seasons)
//   episodes          TV episodes (one season -> N episodes)
//   questions         the question bank; tags is a MANY-TO-MANY RELATION
//   decks             saved deck configurations (system + per user)
//   deck_slots        one row per question slot: colour, label, tag relations
//   game_sessions     a game run, in progress or finished (resumable)
//   game_turns        one card = one turn (reader rotation, picked question)
//   game_turn_questions  the X questions on a turn's card + their marks
//   game_results      finished-game summary row for the history list
//
// Apply with:  pocketbase migrate up
migrate((app) => {
  const snapshot = [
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
        "help": "Canonical filter key (lowercase slug), e.g. friends / friends-season-1 / hard",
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
        "help": "Display label, e.g. Season 1",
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
        "help": "",
        "hidden": false,
        "id": "select105650625",
        "maxSelect": 1,
        "name": "category",
        "presentable": false,
        "required": true,
        "system": false,
        "type": "select",
        "values": [
          "series",
          "season",
          "episode",
          "difficulty",
          "format",
          "genre",
          "theme",
          "topic"
        ]
      },
      {
        "help": "Which kind of content the tag applies to",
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
          "book",
          "any"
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
        "help": "Hierarchy: season -> series, episode -> season",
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
      "CREATE UNIQUE INDEX `idx_tags_name` ON `tags` (`name`)"
    ],
    "system": false
  },
  {
    "id": "ggtitles0000000",
    "listRule": "",
    "viewRule": "",
    "createRule": null,
    "updateRule": null,
    "deleteRule": null,
    "name": "titles",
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
        "help": "",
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
        "help": "",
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
        "cascadeDelete": false,
        "collectionId": "ggtags000000000",
        "help": "The filter tag that identifies this title, e.g. friends",
        "hidden": false,
        "id": "relation3831314001",
        "maxSelect": 1,
        "minSelect": 0,
        "name": "filter_tag",
        "presentable": false,
        "required": false,
        "system": false,
        "type": "relation"
      },
      {
        "cascadeDelete": false,
        "collectionId": "ggtags000000000",
        "help": "",
        "hidden": false,
        "id": "relation2834031894",
        "maxSelect": 999,
        "minSelect": 0,
        "name": "genres",
        "presentable": false,
        "required": false,
        "system": false,
        "type": "relation"
      },
      {
        "cascadeDelete": false,
        "collectionId": "ggtags000000000",
        "help": "",
        "hidden": false,
        "id": "relation356659934",
        "maxSelect": 999,
        "minSelect": 0,
        "name": "themes",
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
      }
    ],
    "indexes": [
      "CREATE UNIQUE INDEX `idx_titles_slug` ON `titles` (`slug`)"
    ],
    "system": false
  },
  {
    "id": "ggseasons000000",
    "listRule": "",
    "viewRule": "",
    "createRule": null,
    "updateRule": null,
    "deleteRule": null,
    "name": "seasons",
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
        "collectionId": "ggtitles0000000",
        "help": "",
        "hidden": false,
        "id": "relation724990059",
        "maxSelect": 1,
        "minSelect": 0,
        "name": "title",
        "presentable": false,
        "required": true,
        "system": false,
        "type": "relation"
      },
      {
        "help": "",
        "hidden": false,
        "id": "number2526027604",
        "max": null,
        "min": 1,
        "name": "number",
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
        "id": "text1579384326",
        "max": 120,
        "min": 0,
        "name": "name",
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
        "help": "The filter tag for this season, e.g. friends-season-1",
        "hidden": false,
        "id": "relation3831314001",
        "maxSelect": 1,
        "minSelect": 0,
        "name": "filter_tag",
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
      }
    ],
    "indexes": [
      "CREATE UNIQUE INDEX `idx_seasons_title_number` ON `seasons` (`title`, `number`)"
    ],
    "system": false
  },
  {
    "id": "ggepisodes00000",
    "listRule": "",
    "viewRule": "",
    "createRule": null,
    "updateRule": null,
    "deleteRule": null,
    "name": "episodes",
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
        "collectionId": "ggtitles0000000",
        "help": "",
        "hidden": false,
        "id": "relation724990059",
        "maxSelect": 1,
        "minSelect": 0,
        "name": "title",
        "presentable": false,
        "required": true,
        "system": false,
        "type": "relation"
      },
      {
        "cascadeDelete": true,
        "collectionId": "ggseasons000000",
        "help": "",
        "hidden": false,
        "id": "relation4041497513",
        "maxSelect": 1,
        "minSelect": 0,
        "name": "season",
        "presentable": false,
        "required": true,
        "system": false,
        "type": "relation"
      },
      {
        "help": "",
        "hidden": false,
        "id": "number2526027604",
        "max": null,
        "min": 1,
        "name": "number",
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
        "id": "text1579384326",
        "max": 200,
        "min": 0,
        "name": "name",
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
        "id": "date272526028",
        "max": "",
        "min": "",
        "name": "air_date",
        "presentable": false,
        "required": false,
        "system": false,
        "type": "date"
      },
      {
        "cascadeDelete": false,
        "collectionId": "ggtags000000000",
        "help": "The filter tag for this episode, e.g. friends-s01e05",
        "hidden": false,
        "id": "relation3831314001",
        "maxSelect": 1,
        "minSelect": 0,
        "name": "filter_tag",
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
      }
    ],
    "indexes": [
      "CREATE UNIQUE INDEX `idx_episodes_season_number` ON `episodes` (`season`, `number`)"
    ],
    "system": false
  },
  {
    "id": "ggquestions0000",
    "listRule": "",
    "viewRule": "",
    "createRule": null,
    "updateRule": null,
    "deleteRule": null,
    "name": "questions",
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
        "help": "Source id from the JSON bank (friends-001) — import upsert key",
        "hidden": false,
        "id": "text2675300272",
        "max": 64,
        "min": 0,
        "name": "external_id",
        "pattern": "",
        "presentable": false,
        "primaryKey": false,
        "required": true,
        "system": false,
        "type": "text"
      },
      {
        "autogeneratePattern": "",
        "help": "",
        "hidden": false,
        "id": "text3069659470",
        "max": 500,
        "min": 0,
        "name": "question",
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
        "id": "text3671935525",
        "max": 500,
        "min": 0,
        "name": "answer",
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
        "id": "select3144380399",
        "maxSelect": 1,
        "name": "difficulty",
        "presentable": false,
        "required": true,
        "system": false,
        "type": "select",
        "values": [
          "easy",
          "medium",
          "hard"
        ]
      },
      {
        "help": "",
        "hidden": false,
        "id": "select2363381545",
        "maxSelect": 1,
        "name": "type",
        "presentable": false,
        "required": true,
        "system": false,
        "type": "select",
        "values": [
          "open",
          "multiple-choice"
        ]
      },
      {
        "help": "Multiple-choice answer options, ordered; null for open questions",
        "hidden": false,
        "id": "json3493198471",
        "maxSize": 2000,
        "name": "options",
        "presentable": false,
        "required": false,
        "system": false,
        "type": "json"
      },
      {
        "cascadeDelete": false,
        "collectionId": "ggtitles0000000",
        "help": "",
        "hidden": false,
        "id": "relation724990059",
        "maxSelect": 1,
        "minSelect": 0,
        "name": "title",
        "presentable": false,
        "required": true,
        "system": false,
        "type": "relation"
      },
      {
        "cascadeDelete": false,
        "collectionId": "ggseasons000000",
        "help": "",
        "hidden": false,
        "id": "relation4041497513",
        "maxSelect": 1,
        "minSelect": 0,
        "name": "season",
        "presentable": false,
        "required": false,
        "system": false,
        "type": "relation"
      },
      {
        "cascadeDelete": false,
        "collectionId": "ggepisodes00000",
        "help": "",
        "hidden": false,
        "id": "relation3718913242",
        "maxSelect": 1,
        "minSelect": 0,
        "name": "episode",
        "presentable": false,
        "required": false,
        "system": false,
        "type": "relation"
      },
      {
        "cascadeDelete": false,
        "collectionId": "ggtags000000000",
        "help": "Every tag this question answers to, difficulty + format included",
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
        "autogeneratePattern": "",
        "help": "Legacy per-question UI accent from the JSON bank",
        "hidden": false,
        "id": "text4210582990",
        "max": 9,
        "min": 0,
        "name": "colour",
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
      "CREATE UNIQUE INDEX `idx_questions_external_id` ON `questions` (`external_id`)",
      "CREATE INDEX `idx_questions_title` ON `questions` (`title`)",
      "CREATE INDEX `idx_questions_season` ON `questions` (`season`)",
      "CREATE INDEX `idx_questions_episode` ON `questions` (`episode`)"
    ],
    "system": false
  },
  {
    "id": "ggdecks00000000",
    "listRule": "is_system = true || (@request.auth.id != \"\" && owner = @request.auth.id)",
    "viewRule": "is_system = true || (@request.auth.id != \"\" && owner = @request.auth.id)",
    "createRule": "@request.auth.id != \"\" && owner = @request.auth.id",
    "updateRule": "@request.auth.id != \"\" && owner = @request.auth.id",
    "deleteRule": "@request.auth.id != \"\" && owner = @request.auth.id",
    "name": "decks",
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
      }
    ],
    "indexes": [
      "CREATE UNIQUE INDEX `idx_decks_slug` ON `decks` (`slug`) WHERE `slug` != ''",
      "CREATE INDEX `idx_decks_owner` ON `decks` (`owner`)"
    ],
    "system": false
  },
  {
    "id": "ggdeckslots0000",
    "listRule": "deck.is_system = true || (@request.auth.id != \"\" && deck.owner = @request.auth.id)",
    "viewRule": "deck.is_system = true || (@request.auth.id != \"\" && deck.owner = @request.auth.id)",
    "createRule": "@request.auth.id != \"\" && deck.owner = @request.auth.id",
    "updateRule": "@request.auth.id != \"\" && deck.owner = @request.auth.id",
    "deleteRule": "@request.auth.id != \"\" && deck.owner = @request.auth.id",
    "name": "deck_slots",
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
      }
    ],
    "indexes": [
      "CREATE UNIQUE INDEX `idx_deck_slots_deck_position` ON `deck_slots` (`deck`, `position`)",
      "CREATE INDEX `idx_deck_slots_deck` ON `deck_slots` (`deck`)"
    ],
    "system": false
  },
  {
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
      {
        "cascadeDelete": false,
        "collectionId": "ggdecks00000000",
        "help": "",
        "hidden": false,
        "id": "relation1336686135",
        "maxSelect": 1,
        "minSelect": 0,
        "name": "deck",
        "presentable": false,
        "required": false,
        "system": false,
        "type": "relation"
      },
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
        "values": [
          "one-for-one",
          "free-play"
        ]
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
        "values": [
          "playing",
          "finished",
          "abandoned"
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
        "values": [
          "all",
          "easy",
          "medium",
          "hard"
        ]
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
        "values": [
          "default",
          "ascending",
          "descending"
        ]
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
        "values": [
          "rotate",
          "stay"
        ]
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
  },
  {
    "id": "ggturns00000000",
    "listRule": "@request.auth.id != \"\" && session.owner = @request.auth.id",
    "viewRule": "@request.auth.id != \"\" && session.owner = @request.auth.id",
    "createRule": "@request.auth.id != \"\" && session.owner = @request.auth.id",
    "updateRule": "@request.auth.id != \"\" && session.owner = @request.auth.id",
    "deleteRule": "@request.auth.id != \"\" && session.owner = @request.auth.id",
    "name": "game_turns",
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
        "help": "",
        "hidden": false,
        "id": "number3706167346",
        "max": null,
        "min": 1,
        "name": "turn_number",
        "onlyInt": true,
        "presentable": true,
        "required": true,
        "system": false,
        "type": "number"
      },
      {
        "help": "1-based seat who reads this card",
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
        "help": "1-based slot picked off this card (one-for-one), null until picked",
        "hidden": false,
        "id": "number1855454463",
        "max": 50,
        "min": 1,
        "name": "picked_position",
        "onlyInt": true,
        "presentable": false,
        "required": false,
        "system": false,
        "type": "number"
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
      "CREATE UNIQUE INDEX `idx_game_turns_session_turn` ON `game_turns` (`session`, `turn_number`)"
    ],
    "system": false
  },
  {
    "id": "ggturnquestions",
    "listRule": "@request.auth.id != \"\" && turn.session.owner = @request.auth.id",
    "viewRule": "@request.auth.id != \"\" && turn.session.owner = @request.auth.id",
    "createRule": "@request.auth.id != \"\" && turn.session.owner = @request.auth.id",
    "updateRule": "@request.auth.id != \"\" && turn.session.owner = @request.auth.id",
    "deleteRule": "@request.auth.id != \"\" && turn.session.owner = @request.auth.id",
    "name": "game_turn_questions",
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
        "collectionId": "ggturns00000000",
        "help": "",
        "hidden": false,
        "id": "relation538973511",
        "maxSelect": 1,
        "minSelect": 0,
        "name": "turn",
        "presentable": false,
        "required": true,
        "system": false,
        "type": "relation"
      },
      {
        "help": "1-based slot on the card",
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
        "cascadeDelete": false,
        "collectionId": "ggquestions0000",
        "help": "",
        "hidden": false,
        "id": "relation3069659470",
        "maxSelect": 1,
        "minSelect": 0,
        "name": "question",
        "presentable": false,
        "required": true,
        "system": false,
        "type": "relation"
      },
      {
        "help": "",
        "hidden": false,
        "id": "bool1316136102",
        "name": "revealed",
        "presentable": false,
        "required": false,
        "system": false,
        "type": "bool"
      },
      {
        "help": "",
        "hidden": false,
        "id": "select950614952",
        "maxSelect": 1,
        "name": "answer_state",
        "presentable": false,
        "required": true,
        "system": false,
        "type": "select",
        "values": [
          "unanswered",
          "correct",
          "incorrect"
        ]
      },
      {
        "help": "1-based seat of the player who answered (Free Play)",
        "hidden": false,
        "id": "number961041823",
        "max": 6,
        "min": 1,
        "name": "answered_by",
        "onlyInt": true,
        "presentable": false,
        "required": false,
        "system": false,
        "type": "number"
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
      "CREATE UNIQUE INDEX `idx_gtq_turn_position` ON `game_turn_questions` (`turn`, `position`)",
      "CREATE INDEX `idx_gtq_question` ON `game_turn_questions` (`question`)"
    ],
    "system": false
  },
  {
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
      {
        "cascadeDelete": false,
        "collectionId": "ggdecks00000000",
        "help": "",
        "hidden": false,
        "id": "relation1336686135",
        "maxSelect": 1,
        "minSelect": 0,
        "name": "deck",
        "presentable": false,
        "required": false,
        "system": false,
        "type": "relation"
      },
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
        "values": [
          "one-for-one",
          "free-play"
        ]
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
  }
];

  return app.importCollections(snapshot, false);
}, (app) => {
  app.delete(app.findCollectionByNameOrId("game_results"))
  app.delete(app.findCollectionByNameOrId("game_turn_questions"))
  app.delete(app.findCollectionByNameOrId("game_turns"))
  app.delete(app.findCollectionByNameOrId("game_sessions"))
  app.delete(app.findCollectionByNameOrId("deck_slots"))
  app.delete(app.findCollectionByNameOrId("decks"))
  app.delete(app.findCollectionByNameOrId("questions"))
  app.delete(app.findCollectionByNameOrId("episodes"))
  app.delete(app.findCollectionByNameOrId("seasons"))
  app.delete(app.findCollectionByNameOrId("titles"))
  app.delete(app.findCollectionByNameOrId("tags"))
})
