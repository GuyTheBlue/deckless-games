/// <reference path="../pb_data/types.d.ts" />
//
// deckless-games PocketBase server hooks — questions collection guard
// (kanban:t_2ce56824@deckless-games)
//
// A schema can require a field, but it cannot say "4+ entries when type is
// multiple-choice". This hook enforces that rule on every create/update of a
// `questions` row — admin UI, superuser API and the importer all go through it:
//
//   type = "multiple-choice"  =>  options must be an array with length >= 4
//
// Open questions are left alone (options null / empty / absent is fine).
//
// Three JSVM facts this file has to get right:
//   1. record hooks are middleware-style — `return e.next()` runs PocketBase's
//      own field validation further down the chain. Without it the required /
//      select / relation checks silently stop running for every questions row.
//   2. a json field read with record.get() comes back as a byte array of the
//      raw JSON text ([91,34,97,...] for ["a",...]), not as a JS array, so it
//      has to be decoded before the length means anything.
//   3. each handler runs in its own isolated runtime — no closures over the
//      file scope, so helpers live inside the handler (or in a required module).
//
// PocketBase loads every pb_hooks/*.pb.js file on boot; the collection name is
// the hook tag, so this only fires for `questions` records.

onRecordValidate((e) => {
  var record = e.record
  if (!record) return e.next()

  if (record.get("type") === "multiple-choice") {
    var raw = record.get("options")
    var options = raw

    // json field -> byte array of the raw JSON text; decode it
    if (Array.isArray(raw)) {
      if (raw.length === 0) {
        options = null
      } else if (typeof raw[0] === "number") {
        try {
          options = JSON.parse(String.fromCharCode.apply(null, raw))
        } catch (err) {
          options = raw
        }
      }
    }

    if (!Array.isArray(options) || options.length < 4) {
      throw new BadRequestError("options: a multiple-choice question needs at least 4 options.")
    }
  }

  return e.next()
}, "questions")
