/// <reference path="../pb_data/types.d.ts" />
//
// deckless-games PocketBase schema — maintenance_notices
// (kanban:t_ed252db2@deckless-games, xneelo deploy prep)
//
// The box-deploy tool's `notice` step (`box-deploy deploy` / `box-deploy
// notice`) broadcasts a maintenance notice before every swap by creating one
// record in a collection named `maintenance_notices` through the PocketBase
// admin API. Without that collection the step fails and the deploy pipeline
// aborts BEFORE the swap (abort-on-first-failure). `box-deploy doctor` also
// checks that the collection exists.
//
// Shape mirrors the tappdraw maintenance_notices collection (the contract the
// deploy tool writes):
//   message       text   required, max 500  — the toast text
//   graceSeconds  number optional, min 0    — seconds until the restart
//   release       text   optional, max 40   — short commit sha of the release
//   created/updated autodate
//
// Rules:
//   listRule/viewRule  ""   — public read so any connected client can
//                             subscribe; the record holds no personal data
//   create/update/delete null — superuser only (the deploy tool authenticates
//                             as the PocketBase superuser)
//
// `graceSeconds` is NOT required: PocketBase treats 0 as "empty" on a required
// number field and box-deploy accepts `--grace 0` (restart now).
//
// Generation note: the field/collection ids were authored for PocketBase 0.40
// (see the decks migration for the same JSON field shape) and the migration is
// verified against a fresh 0.40.6 data dir (`pocketbase migrate up`).
//
// Apply with:  pocketbase migrate up
migrate((app) => {
  const maintenanceNotices = new Collection({
    "createRule": null,
    "deleteRule": null,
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
        "help": "Toast text shown to connected clients",
        "hidden": false,
        "id": "text3100010001",
        "max": 500,
        "min": 1,
        "name": "message",
        "pattern": "",
        "presentable": true,
        "primaryKey": false,
        "required": true,
        "system": false,
        "type": "text"
      },
      {
        "help": "Seconds between the notice and the restart (0 = restart now)",
        "hidden": false,
        "id": "number3100010002",
        "max": null,
        "min": 0,
        "name": "graceSeconds",
        "onlyInt": true,
        "presentable": false,
        "required": false,
        "system": false,
        "type": "number"
      },
      {
        "autogeneratePattern": "",
        "help": "Short commit sha of the release being deployed",
        "hidden": false,
        "id": "text3100010003",
        "max": 40,
        "min": 0,
        "name": "release",
        "pattern": "",
        "presentable": false,
        "primaryKey": false,
        "required": false,
        "system": false,
        "type": "text"
      },
      {
        "hidden": false,
        "id": "autodate3100010004",
        "name": "created",
        "onCreate": true,
        "onUpdate": false,
        "presentable": false,
        "system": false,
        "type": "autodate"
      },
      {
        "hidden": false,
        "id": "autodate3100010005",
        "name": "updated",
        "onCreate": true,
        "onUpdate": true,
        "presentable": false,
        "system": false,
        "type": "autodate"
      }
    ],
    "id": "ggnotices000000",
    "indexes": [],
    "listRule": "",
    "name": "maintenance_notices",
    "system": false,
    "type": "base",
    "updateRule": null,
    "viewRule": ""
  })

  return app.save(maintenanceNotices)
}, (app) => {
  app.delete(app.findCollectionByNameOrId("maintenance_notices"))
})
