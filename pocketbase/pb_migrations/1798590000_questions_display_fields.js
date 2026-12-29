/// <reference path="../pb_data/types.d.ts" />
//
// deckless-games PocketBase schema — questions display fields
// (kanban:t_9b097410@deckless-games)
//
// The tag vocabulary is simplified: episode-level tags (friends-s1e5) and
// episode-name tags (the-pilot) are gone. The episode coordinates now live on
// the question row as DISPLAY-ONLY fields — never filterable tags:
//
//   season_number   number (optional, 0 = unset)  e.g. 1
//   episode_number  number (optional, 0 = unset)  e.g. 1
//   episode_name    text   (optional)             e.g. "The Pilot"
//
// Filtering stays on the `tags` relation: pack, season (friends-s1),
// topic, genre, theme, difficulty, format.
//
// Apply with:  pocketbase migrate up
migrate((app) => {
  const collection = app.findCollectionByNameOrId("ggquestions0000")

  if (!collection.fields.getByName("season_number")) {
    collection.fields.add(new NumberField({
      "help": "Display-only season number (never a filter tag)",
      "hidden": false,
      "id": "number5901000001",
      "max": null,
      "min": 0,
      "name": "season_number",
      "onlyInt": true,
      "presentable": false,
      "required": false,
      "system": false
    }))
  }

  if (!collection.fields.getByName("episode_number")) {
    collection.fields.add(new NumberField({
      "help": "Display-only episode number (never a filter tag)",
      "hidden": false,
      "id": "number5901000002",
      "max": null,
      "min": 0,
      "name": "episode_number",
      "onlyInt": true,
      "presentable": false,
      "required": false,
      "system": false
    }))
  }

  if (!collection.fields.getByName("episode_name")) {
    collection.fields.add(new TextField({
      "autogeneratePattern": "",
      "help": "Display-only episode title (never a filter tag)",
      "hidden": false,
      "id": "text5901000003",
      "max": 200,
      "min": 0,
      "name": "episode_name",
      "pattern": "",
      "presentable": false,
      "primaryKey": false,
      "required": false,
      "system": false
    }))
  }

  return app.save(collection)
}, (app) => {
  const collection = app.findCollectionByNameOrId("ggquestions0000")
  for (const name of ["season_number", "episode_number", "episode_name"]) {
    if (collection.fields.getByName(name)) collection.fields.removeByName(name)
  }
  return app.save(collection)
})
