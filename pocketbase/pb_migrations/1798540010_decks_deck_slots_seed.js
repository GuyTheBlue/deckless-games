/// <reference path="../pb_data/types.d.ts" />
//
// Seed rows for the decks + deck_slots collections
// (1798540000_decks_deck_slots_collections.js).
//
// The 4 shipped system decks from defaultCardReadingDecks() in
// layers/trivia/app/utils/card-reading-settings.ts — is_system = true,
// owner = null, slug = the legacy localStorage deck id:
//
//   friends-6            Friends Trivia 6                    6 slots  [friends]
//   friends-10           Friends Trivia 10                  10 slots  [friends]
//   mixed-6              Mixed Trivia 6                      6 slots  [] (any question)
//   friends-trivia-mc    Friends Trivia — Multiple Choice    1 slot   [friends, multiple-choice]
//
// 23 deck_slots rows in total (6 + 10 + 6 + 1). Slot colours come off the app
// palette (SLOT_PALETTE in card-reading.ts: RED, BLUE, GREEN, YELLOW, PURPLE,
// ORANGE, CYAN, PINK, wrapping for slot 9+). Slot titles are empty — the four
// system decks ship without slot labels.
//
// Idempotent: decks are matched by slug, slots by (deck, position); re-running
// updates the row in place instead of inserting a duplicate.
migrate((app) => {
  var PALETTE = ['#F44336', '#2196F3', '#4CAF50', '#FFEB3B', '#9C27B0', '#FF9800', '#00BCD4', '#E91E63']

  var DECKS = [
    {
      slug: 'friends-6',
      name: 'Friends Trivia 6',
      description: 'Six cards, six questions each — all Friends.',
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
      slotTags: ['friends']
    },
    {
      slug: 'friends-10',
      name: 'Friends Trivia 10',
      description: 'Ten cards, ten questions each — the long Friends night.',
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
      slotTags: ['friends']
    },
    {
      slug: 'mixed-6',
      name: 'Mixed Trivia 6',
      description: 'Six cards, six questions each — every dataset mixed in.',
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
      slotTags: []
    },
    {
      slug: 'friends-trivia-mc',
      name: 'Friends Trivia — Multiple Choice',
      description: 'The classic multiple-choice Friends quiz — pick the right answer from four options.',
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
      slotTags: ['friends', 'multiple-choice']
    }
  ]

  var decksCol = app.findCollectionByNameOrId("decks")
  var slotsCol = app.findCollectionByNameOrId("deck_slots")

  function tagIdsFor(names) {
    var ids = []
    for (var i = 0; i < names.length; i++) {
      var rows = app.findRecordsByFilter("tags", "name = '" + names[i] + "'", "", 1, 0)
      if (rows.length === 0) throw new Error("decks seed: tag '" + names[i] + "' not found — run the packs/tags migrations first")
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
  var SLUGS = ['friends-6', 'friends-10', 'mixed-6', 'friends-trivia-mc']

  for (var i = 0; i < SLUGS.length; i++) {
    var decks = app.findRecordsByFilter("decks", "slug = '" + SLUGS[i] + "'", "", 500, 0)
    for (var j = 0; j < decks.length; j++) {
      var slots = app.findRecordsByFilter("deck_slots", "deck = '" + decks[j].id + "'", "", 500, 0)
      for (var s = 0; s < slots.length; s++) app.delete(slots[s])
      app.delete(decks[j])
    }
  }
})
