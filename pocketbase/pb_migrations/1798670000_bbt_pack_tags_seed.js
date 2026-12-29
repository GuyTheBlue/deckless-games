/// <reference path="../pb_data/types.d.ts" />
//
// Seed the Big Bang Theory (bbt) tag vocabulary for the BBT question bank
// ("The Big Bang Theory — Trivia Suite Mania.xlsx" → data/bbt-questions.json).
//
//   season  12  bbt-s1..bbt-s12, parent = bbt
//   topic    8  science / physics / pop-culture / comics / technology /
//               academia / roommates / star-trek
//
// Episode (bbt-s1e1 …) and episode-name tags are NOT seeded here — the importer
// creates them from the bank's display coordinates (question-bank importer
// §5), exactly like the Friends pack.
//
// Idempotent: every row is matched by name before insert, so re-running (or a
// fresh DB that already ran the packs/tags seed) touches nothing twice.
migrate((app) => {
  var packRows = app.findRecordsByFilter("tags", "name = 'bbt'", "", 1, 0)
  if (packRows.length === 0) {
    throw new Error("bbt pack tag missing — run 1798453010_packs_tags_seed.js first")
  }
  var packTagId = packRows[0].id

  var TAGS = [
    { name: 'bbt-s1', label: 'Season 1', category: 'season', parent: packTagId },
    { name: 'bbt-s2', label: 'Season 2', category: 'season', parent: packTagId },
    { name: 'bbt-s3', label: 'Season 3', category: 'season', parent: packTagId },
    { name: 'bbt-s4', label: 'Season 4', category: 'season', parent: packTagId },
    { name: 'bbt-s5', label: 'Season 5', category: 'season', parent: packTagId },
    { name: 'bbt-s6', label: 'Season 6', category: 'season', parent: packTagId },
    { name: 'bbt-s7', label: 'Season 7', category: 'season', parent: packTagId },
    { name: 'bbt-s8', label: 'Season 8', category: 'season', parent: packTagId },
    { name: 'bbt-s9', label: 'Season 9', category: 'season', parent: packTagId },
    { name: 'bbt-s10', label: 'Season 10', category: 'season', parent: packTagId },
    { name: 'bbt-s11', label: 'Season 11', category: 'season', parent: packTagId },
    { name: 'bbt-s12', label: 'Season 12', category: 'season', parent: packTagId },
    { name: 'science', label: 'Science', category: 'topic' },
    { name: 'physics', label: 'Physics', category: 'topic' },
    { name: 'pop-culture', label: 'Pop Culture', category: 'topic' },
    { name: 'comics', label: 'Comics', category: 'topic' },
    { name: 'technology', label: 'Technology', category: 'topic' },
    { name: 'academia', label: 'Academia', category: 'topic' },
    { name: 'roommates', label: 'Roommates', category: 'topic' },
    { name: 'star-trek', label: 'Star Trek', category: 'topic' }
  ]

  var tagsCol = app.findCollectionByNameOrId("tags")

  for (var i = 0; i < TAGS.length; i++) {
    var t = TAGS[i]
    if (app.findRecordsByFilter("tags", "name = '" + t.name + "'", "", 1, 0).length > 0) continue
    var rec = new Record(tagsCol)
    rec.set("name", t.name)
    rec.set("label", t.label)
    rec.set("category", t.category)
    if (t.parent) rec.set("parent", t.parent)
    app.save(rec)
  }
}, (app) => {
  var TAG_NAMES = [
    'bbt-s1',
    'bbt-s2',
    'bbt-s3',
    'bbt-s4',
    'bbt-s5',
    'bbt-s6',
    'bbt-s7',
    'bbt-s8',
    'bbt-s9',
    'bbt-s10',
    'bbt-s11',
    'bbt-s12',
    'science',
    'physics',
    'pop-culture',
    'comics',
    'technology',
    'academia',
    'roommates',
    'star-trek'
  ]

  for (var i = 0; i < TAG_NAMES.length; i++) {
    var rows = app.findRecordsByFilter("tags", "name = '" + TAG_NAMES[i] + "'", "", 50, 0)
    for (var j = 0; j < rows.length; j++) app.delete(rows[j])
  }
})
