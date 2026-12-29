/// <reference path="../pb_data/types.d.ts" />
//
// Seed the Big Bang Theory system decks (is_system = true, owner = null,
// slug = the deck id the UI/tests use):
//
//   bbt-6             Big Bang Theory Trivia 6             6 slots  [bbt]
//   bbt-10            Big Bang Theory Trivia 10           10 slots  [bbt]
//   bbt-trivia-mc     Big Bang Theory — Multiple Choice    1 slot   [bbt, multiple-choice]
//
// Slot colours follow the app palette (SLOT_PALETTE in card-reading.ts),
// wrapping for slot 9+. Depends on 1798670000_bbt_pack_tags_seed.js for the
// `bbt` season tags and the shared `multiple-choice` format tag (from the
// original packs/tags seed).
//
// Idempotent: decks are matched by slug, slots by (deck, position).
migrate((app) => {
  var PALETTE = ['#F44336', '#2196F3', '#4CAF50', '#FFEB3B', '#9C27B0', '#FF9800', '#00BCD4', '#E91E63']

  var DECKS = [
    {
      slug: 'bbt-6',
      name: 'The Big Bang Theory Trivia 6',
      description: 'Six cards, six questions each — all The Big Bang Theory.',
      mode: 'card-reading',
      game_type: 'one-for-one',
      questions_per_card: 6,
      turns: 6,
      difficulty: 'all',
      player_mode: 'solo',
      player_count: 1,
      player_order: 'default',
      players: [{ name: '', colour: '#F44336' }],
      slotCount: 6,
      slotTags: ['bbt']
    },
    {
      slug: 'bbt-10',
      name: 'The Big Bang Theory Trivia 10',
      description: 'Ten cards, ten questions each — the long Big Bang night.',
      mode: 'card-reading',
      game_type: 'one-for-one',
      questions_per_card: 10,
      turns: 10,
      difficulty: 'all',
      player_mode: 'solo',
      player_count: 1,
      player_order: 'default',
      players: [{ name: '', colour: '#F44336' }],
      slotCount: 10,
      slotTags: ['bbt']
    },
    {
      slug: 'bbt-trivia-mc',
      name: 'The Big Bang Theory — Multiple Choice',
      description: 'The Big Bang Theory multiple-choice quiz — pick the right answer from four options.',
      mode: 'multiple-choice',
      game_type: 'one-for-one',
      questions_per_card: 1,
      turns: 10,
      difficulty: 'all',
      player_mode: 'solo',
      player_count: 1,
      player_order: 'default',
      players: [{ name: '', colour: '#F44336' }],
      slotCount: 1,
      slotTags: ['bbt', 'multiple-choice']
    }
  ]

  var decksCol = app.findCollectionByNameOrId("decks")
  var slotsCol = app.findCollectionByNameOrId("deck_slots")

  function tagIdsFor(names) {
    var ids = []
    for (var i = 0; i < names.length; i++) {
      var rows = app.findRecordsByFilter("tags", "name = '" + names[i] + "'", "", 1, 0)
      if (rows.length === 0) throw new Error("bbt decks seed: tag '" + names[i] + "' not found — run 1798670000_bbt_pack_tags_seed.js first")
      ids.push(rows[0].id)
    }
    return ids
  }

  for (var d = 0; d < DECKS.length; d++) {
    var seed = DECKS[d]
    var existing = app.findRecordsByFilter("decks", "slug = '" + seed.slug + "'", "", 1, 0)
    var deck = existing.length > 0 ? existing[0] : new Record(decksCol)

    deck.set("slug", seed.slug)
    deck.set("name", seed.name)
    deck.set("description", seed.description)
    deck.set("mode", seed.mode)
    deck.set("game_type", seed.game_type)
    deck.set("questions_per_card", seed.questions_per_card)
    deck.set("turns", seed.turns)
    deck.set("difficulty", seed.difficulty)
    deck.set("player_mode", seed.player_mode)
    deck.set("player_count", seed.player_count)
    deck.set("player_order", seed.player_order)
    deck.set("players", seed.players)
    deck.set("is_system", true)
    if (existing.length === 0) deck.set("owner", "")
    app.save(deck)

    var slotTagIds = tagIdsFor(seed.slotTags)
    var currentSlots = app.findRecordsByFilter("deck_slots", "deck = '" + deck.id + "'", "position", 500, 0)
    var byPosition = {}
    for (var c = 0; c < currentSlots.length; c++) byPosition[currentSlots[c].getInt("position")] = currentSlots[c]

    for (var p = 1; p <= seed.slotCount; p++) {
      var slot = byPosition[p] || new Record(slotsCol)
      slot.set("deck", deck.id)
      slot.set("position", p)
      slot.set("colour", PALETTE[(p - 1) % PALETTE.length])
      slot.set("title", "")
      slot.set("tags", slotTagIds)
      app.save(slot)
    }

    // a stale slot left over from an earlier seed run (deck shrank) goes away
    for (var k = seed.slotCount + 1; k <= 50; k++) {
      if (byPosition[k]) app.delete(byPosition[k])
    }
  }
}, (app) => {
  var SLUGS = ['bbt-6', 'bbt-10', 'bbt-trivia-mc']

  for (var i = 0; i < SLUGS.length; i++) {
    var decks = app.findRecordsByFilter("decks", "slug = '" + SLUGS[i] + "'", "", 500, 0)
    for (var j = 0; j < decks.length; j++) {
      var slots = app.findRecordsByFilter("deck_slots", "deck = '" + decks[j].id + "'", "", 500, 0)
      for (var s = 0; s < slots.length; s++) app.delete(slots[s])
      app.delete(decks[j])
    }
  }
})
