/// <reference path="../pb_data/types.d.ts" />
//
// Seed rows for the packs + tags collections (1798453000_packs_tags_collections.js).
//
//   packs  4 : friends (tv, 1994), bbt (tv, 2007), harry-potter (movie, 2001), lotr (movie, 2001)
//   tags  35 : every tag the Friends bank (822 questions) uses plus the shared vocabularies
//          pack        4  friends / bbt / harry-potter / lotr (pack names are tags too)
//          season      10  friends-s1..friends-s10, parent = friends
//          episode     0  (no episode-level data in the bank yet)
//          name        0  (reserved for named items, e.g. episode titles)
//          topic       15
//          genre       1
//          theme       0
//          difficulty  3  easy / medium / hard
//          format      2  open / multiple-choice
//
// Generated from data/friends-questions.json + data/titles.json by the card-1
// build script; re-running the migration is a no-op (rows are matched by
// name / slug before insert).
migrate((app) => {
  var PACKS = [
    { name: 'Friends', slug: 'friends', content_type: 'tv', year: 1994, description: 'Six friends in Manhattan — the sitcom that ran 1994-2004.' },
    { name: 'The Big Bang Theory', slug: 'bbt', content_type: 'tv', year: 2007, description: 'The Big Bang Theory — four scientists and their neighbour Penny, 2007-2019.' },
    { name: 'Harry Potter', slug: 'harry-potter', content_type: 'movie', year: 2001, description: 'The Harry Potter film series — Harry\'s years at Hogwarts, 2001-2011.' },
    { name: 'The Lord of the Rings', slug: 'lotr', content_type: 'movie', year: 2001, description: 'The Lord of the Rings film trilogy — Peter Jackson\'s Middle-earth, 2001-2003.' }
  ]
  var TAGS = [
    { name: 'friends', label: 'Friends', category: 'pack' },
    { name: 'bbt', label: 'The Big Bang Theory', category: 'pack' },
    { name: 'harry-potter', label: 'Harry Potter', category: 'pack' },
    { name: 'lotr', label: 'The Lord of the Rings', category: 'pack' },
    { name: 'friends-s1', label: 'Season 1', category: 'season', parent: 'friends' },
    { name: 'friends-s2', label: 'Season 2', category: 'season', parent: 'friends' },
    { name: 'friends-s3', label: 'Season 3', category: 'season', parent: 'friends' },
    { name: 'friends-s4', label: 'Season 4', category: 'season', parent: 'friends' },
    { name: 'friends-s5', label: 'Season 5', category: 'season', parent: 'friends' },
    { name: 'friends-s6', label: 'Season 6', category: 'season', parent: 'friends' },
    { name: 'friends-s7', label: 'Season 7', category: 'season', parent: 'friends' },
    { name: 'friends-s8', label: 'Season 8', category: 'season', parent: 'friends' },
    { name: 'friends-s9', label: 'Season 9', category: 'season', parent: 'friends' },
    { name: 'friends-s10', label: 'Season 10', category: 'season', parent: 'friends' },
    { name: 'apartments', label: 'Apartments', category: 'topic' },
    { name: 'catchphrases', label: 'Catchphrases', category: 'topic' },
    { name: 'education', label: 'Education', category: 'topic' },
    { name: 'family', label: 'Family', category: 'topic' },
    { name: 'food', label: 'Food', category: 'topic' },
    { name: 'friendships', label: 'Friendships', category: 'topic' },
    { name: 'holidays', label: 'Holidays', category: 'topic' },
    { name: 'jobs', label: 'Jobs', category: 'topic' },
    { name: 'music', label: 'Music', category: 'topic' },
    { name: 'pets', label: 'Pets', category: 'topic' },
    { name: 'relationships', label: 'Relationships', category: 'topic' },
    { name: 'romance', label: 'Romance', category: 'topic' },
    { name: 'sports', label: 'Sports', category: 'topic' },
    { name: 'travel', label: 'Travel', category: 'topic' },
    { name: 'weddings', label: 'Weddings', category: 'topic' },
    { name: 'easy', label: 'Easy', category: 'difficulty' },
    { name: 'medium', label: 'Medium', category: 'difficulty' },
    { name: 'hard', label: 'Hard', category: 'difficulty' },
    { name: 'open', label: 'Open', category: 'format' },
    { name: 'multiple-choice', label: 'Multiple Choice', category: 'format' },
    { name: 'sitcom', label: 'Sitcom', category: 'genre' }
  ]

  var packsCol = app.findCollectionByNameOrId("packs")
  var tagsCol = app.findCollectionByNameOrId("tags")

  for (var i = 0; i < PACKS.length; i++) {
    var p = PACKS[i]
    if (app.findRecordsByFilter("packs", "slug = '" + p.slug + "'", "", 1, 0).length > 0) continue
    var prec = new Record(packsCol)
    prec.set("name", p.name)
    prec.set("slug", p.slug)
    prec.set("content_type", p.content_type)
    if (p.year) prec.set("year", p.year)
    if (p.description) prec.set("description", p.description)
    app.save(prec)
  }

  var tagIds = {}
  // two passes: tags without a parent first, then the parented ones (seasons -> pack)
  for (var pass = 0; pass < 2; pass++) {
    for (var j = 0; j < TAGS.length; j++) {
      var t = TAGS[j]
      var hasParent = !!t.parent
      if ((pass === 0) === hasParent) continue
      var existing = app.findRecordsByFilter("tags", "name = '" + t.name + "'", "", 1, 0)
      if (existing.length > 0) {
        tagIds[t.name] = existing[0].id
        continue
      }
      var trec = new Record(tagsCol)
      trec.set("name", t.name)
      if (t.label) trec.set("label", t.label)
      trec.set("category", t.category)
      if (t.parent) trec.set("parent", tagIds[t.parent])
      app.save(trec)
      tagIds[t.name] = trec.id
    }
  }
}, (app) => {
  var TAG_NAMES = [
  'friends',
  'bbt',
  'harry-potter',
  'lotr',
  'friends-s1',
  'friends-s2',
  'friends-s3',
  'friends-s4',
  'friends-s5',
  'friends-s6',
  'friends-s7',
  'friends-s8',
  'friends-s9',
  'friends-s10',
  'apartments',
  'catchphrases',
  'education',
  'family',
  'food',
  'friendships',
  'holidays',
  'jobs',
  'music',
  'pets',
  'relationships',
  'romance',
  'sports',
  'travel',
  'weddings',
  'easy',
  'medium',
  'hard',
  'open',
  'multiple-choice',
  'sitcom'
  ]
  var PACK_SLUGS = [
  'friends',
  'bbt',
  'harry-potter',
  'lotr'
  ]

  for (var i = 0; i < TAG_NAMES.length; i++) {
    var rows = app.findRecordsByFilter("tags", "name = '" + TAG_NAMES[i] + "'", "", 50, 0)
    for (var j = 0; j < rows.length; j++) app.delete(rows[j])
  }
  for (var k = 0; k < PACK_SLUGS.length; k++) {
    var packs = app.findRecordsByFilter("packs", "slug = '" + PACK_SLUGS[k] + "'", "", 50, 0)
    for (var m = 0; m < packs.length; m++) app.delete(packs[m])
  }
})
