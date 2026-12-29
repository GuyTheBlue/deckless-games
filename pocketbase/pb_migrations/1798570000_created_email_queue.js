/// <reference path="../pb_data/types.d.ts" />
//
// deckless-games PocketBase schema — email_queue (kanban:t_f6fe2119@deckless-games)
//
// The outbox for every transactional email (password reset, verification,
// email change, test). Ported from tappdraw's `email_queue` collection.
//
// Written by:
//   - pb_hooks/email-queue.pb.js  (PocketBase's own auth emails are intercepted
//     and parked here instead of being sent inline)
//   - server/utils/emailQueue.ts  (the Nuxt app's enqueue primitive, via the
//     admin client — see POST /api/email/enqueue)
// Drained by the PocketBase cron job `email_queue_worker` (pb_hooks), which
// sends through PocketBase's built-in mailer (Settings → Mail settings).
//
// Rules are locked (null = superuser only): the queue holds arbitrary
// recipients + full HTML bodies, so no public/owner API rule may see it. The
// app reaches it through the admin client; PocketBase hooks bypass rules.
//
// Apply with:  pocketbase migrate up
migrate((app) => {
  const collection = new Collection({
    "id": "ggemailqueue000",
    "listRule": null,
    "viewRule": null,
    "createRule": null,
    "updateRule": null,
    "deleteRule": null,
    "name": "email_queue",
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
        "help": "Recipient address",
        "hidden": false,
        "id": "text8941000001",
        "max": 320,
        "min": 0,
        "name": "to",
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
        "id": "text8941000002",
        "max": 500,
        "min": 0,
        "name": "subject",
        "pattern": "",
        "presentable": false,
        "primaryKey": false,
        "required": true,
        "system": false,
        "type": "text"
      },
      {
        "autogeneratePattern": "",
        "help": "Full HTML body, sent verbatim by the email worker",
        "hidden": false,
        "id": "text8941000003",
        "max": 100000,
        "min": 0,
        "name": "html",
        "pattern": "",
        "presentable": false,
        "primaryKey": false,
        "required": true,
        "system": false,
        "type": "text"
      },
      {
        "autogeneratePattern": "",
        "help": "password_reset | verification | email_change | test",
        "hidden": false,
        "id": "text8941000004",
        "max": 60,
        "min": 0,
        "name": "emailType",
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
        "id": "select89410005",
        "maxSelect": 1,
        "name": "status",
        "presentable": false,
        "required": true,
        "system": false,
        "type": "select",
        "values": ["PENDING", "SENT", "FAILED"]
      },
      {
        "help": "Send attempts made by the worker",
        "hidden": false,
        "id": "number89410006",
        "max": null,
        "min": 0,
        "name": "attempts",
        "onlyInt": true,
        "presentable": false,
        "required": false,
        "system": false,
        "type": "number"
      },
      {
        "help": "Unix ms of the last send attempt (0/empty = never attempted)",
        "hidden": false,
        "id": "number89410007",
        "max": null,
        "min": 0,
        "name": "lastAttemptAt",
        "onlyInt": true,
        "presentable": false,
        "required": false,
        "system": false,
        "type": "number"
      },
      {
        "autogeneratePattern": "",
        "help": "Last SMTP error reported by the worker",
        "hidden": false,
        "id": "text8941000008",
        "max": 2000,
        "min": 0,
        "name": "lastError",
        "pattern": "",
        "presentable": false,
        "primaryKey": false,
        "required": false,
        "system": false,
        "type": "text"
      },
      {
        "hidden": false,
        "id": "autodate8941009",
        "name": "created",
        "onCreate": true,
        "onUpdate": false,
        "presentable": false,
        "system": false,
        "type": "autodate"
      },
      {
        "hidden": false,
        "id": "autodate8941010",
        "name": "updated",
        "onCreate": true,
        "onUpdate": true,
        "presentable": false,
        "system": false,
        "type": "autodate"
      }
    ],
    "indexes": [
      "CREATE INDEX `idx_email_queue_status_created` ON `email_queue` (`status`, `created`)"
    ],
    "system": false
  });

  return app.save(collection);
}, (app) => {
  const collection = app.findCollectionByNameOrId("ggemailqueue000");

  return app.delete(collection);
})
