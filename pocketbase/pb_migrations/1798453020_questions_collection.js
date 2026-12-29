/// <reference path="../pb_data/types.d.ts" />
//
// deckless-games PocketBase schema — questions (card 2 of the 7-collection design,
// kanban:t_2ce56824@deckless-games)
//
//   questions  the bank: one row per trivia question. Every question belongs to
//              exactly one pack and carries its filter vocabulary as a REAL
//              many-to-many `tags` relation (never a JSON array).
//
// Fields
//   external_id  source id from the JSON bank (friends-001) — the importer
//                upsert key; unique when set, optional for hand-made rows
//   question     the prompt
//   answer       the answer text
//   type         open | multiple-choice
//   options      ordered multiple-choice options (json payload, not a
//                vocabulary). REQUIRED with 4+ entries when type is
//                multiple-choice — enforced by pb_hooks/questions.pb.js
//                (onRecordValidate) and again client-side by the importer
//   pack         relation -> packs, required, cascade delete (a deleted pack
//                takes its questions with it)
//   tags         relation -> tags, multi, required (min 1), no cascade delete.
//                Every tag this question answers to: the pack tag, the season
//                tag (friends-s1 .. friends-s10), topic tags, the difficulty
//                tag (easy/medium/hard) and the format tag (open /
//                multiple-choice)
//
// There are deliberately NO difficulty / season / episode columns:
// difficulty is a tag (easy/medium/hard) and seasons are tags
// (friends-s1, friends-s1e5 for episodes).
//
// Rules: list / view public; create / update / delete superuser only — content
// is written by scripts/pocketbase-import.mjs.
//
// Apply with:  pocketbase migrate up
migrate((app) => {
  const packsId = app.findCollectionByNameOrId("packs").id
  const tagsId = app.findCollectionByNameOrId("tags").id

  const collection = new Collection({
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
        "help": "Source id from the JSON bank, e.g. friends-001 — the importer upsert key",
        "hidden": false,
        "id": "text4223768549",
        "max": 64,
        "min": 0,
        "name": "external_id",
        "pattern": "",
        "presentable": false,
        "primaryKey": false,
        "required": false,
        "system": false,
        "type": "text"
      },
      {
        "autogeneratePattern": "",
        "help": "The question prompt",
        "hidden": false,
        "id": "text1173860148",
        "max": 500,
        "min": 1,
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
        "help": "The answer text",
        "hidden": false,
        "id": "text3110050943",
        "max": 500,
        "min": 1,
        "name": "answer",
        "pattern": "",
        "presentable": false,
        "primaryKey": false,
        "required": true,
        "system": false,
        "type": "text"
      },
      {
        "help": "open = read the answer aloud · multiple-choice = pick from the options",
        "hidden": false,
        "id": "select3290141359",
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
        "hidden": false,
        "id": "json3694345128",
        "help": "Ordered multiple-choice answer options. Required with 4+ entries when type = multiple-choice; null (or []) for open questions.",
        "maxSize": 4000,
        "name": "options",
        "presentable": false,
        "required": false,
        "system": false,
        "type": "json"
      },
      {
        "cascadeDelete": true,
        "collectionId": packsId,
        "help": "The pack this question belongs to",
        "hidden": false,
        "id": "relation3632547701",
        "maxSelect": 1,
        "minSelect": 1,
        "name": "pack",
        "presentable": false,
        "required": true,
        "system": false,
        "type": "relation"
      },
      {
        "cascadeDelete": false,
        "collectionId": tagsId,
        "help": "Every tag this question answers to — pack, season (friends-s1 .. friends-s10), topics, difficulty (easy/medium/hard), format (open/multiple-choice)",
        "hidden": false,
        "id": "relation3950231786",
        "maxSelect": 999,
        "minSelect": 1,
        "name": "tags",
        "presentable": false,
        "required": true,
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
      // external_id is the import upsert key; partial so hand-made rows without
      // one never collide on the empty string
      "CREATE UNIQUE INDEX `idx_questions_external_id` ON `questions` (`external_id`) WHERE `external_id` != ''",
      "CREATE INDEX `idx_questions_pack` ON `questions` (`pack`)",
      "CREATE INDEX `idx_questions_type` ON `questions` (`type`)"
    ],
    "system": false
  })

  return app.save(collection)
}, (app) => {
  return app.delete(app.findCollectionByNameOrId("questions"))
})
