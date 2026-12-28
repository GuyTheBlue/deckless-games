# pocketbase/

PocketBase schema for guy-games. Design review and the reasoning behind every
collection: **`docs/pocketbase-schema.md`**.

The 7-collection design (`packs`, `tags`, `questions`, `decks`, `deck_slots`,
`game_sessions`, `game_results`) lands one card at a time; each migration file
owns one slice of it.

```
pocketbase/
  pb_migrations/1798453000_packs_tags_collections.js  packs + tags collections
                                                      (list/view public, writes superuser only)
  pb_migrations/1798453010_packs_tags_seed.js         seed: 4 packs (friends, bbt, harry-potter,
                                                      lotr) + 35 tags from the Friends bank
                                                      (pack / season / topic / difficulty /
                                                      format / genre), seasons parented to friends
  pb_migrations/1798458700_created_game_sessions.js   game_sessions: one row per game run (resumable
                                                      pointers, slot_config + players snapshots),
                                                      owner-only CRUD
  pb_migrations/1798458701_created_game_results.js    game_results: finished-game summary row
                                                      (session cascade delete, owner-only CRUD)
  pb_migrations/1798540000_decks_deck_slots_collections.js  decks + deck_slots collections: deck config
                                                      (slug unique when not empty, owner -> users cascade,
                                                      is_system) + one row per question slot (colour, title,
                                                      tags as real tag relations, unique (deck, position));
                                                      list/view = is_system OR owner, writes owner-only
  pb_migrations/1798540010_decks_deck_slots_seed.js   seed: 4 system decks (friends-6, friends-10, mixed-6,
                                                      friends-trivia-mc) + 23 slots with their tag filters
                                                      (friends / none / friends + multiple-choice)
  pb_migrations/1798545000_bind_game_deck_relations.js  adds the `deck` relation to both when the
                                                      decks migration sorts after them (no-op
                                                      otherwise — the 8700/8701 files attach it
                                                      themselves when `decks` already exists)
  pb_hooks/                                           (empty — no custom server hooks needed)
```

The remaining `questions` collection arrives on its own migration (card
`t_2ce56824`), and `docs/pocketbase-schema.md` + `scripts/pocketbase-import.mjs`
are being rewritten to match (card `t_25d7976c`).

`pb_data/` (the binary's data dir) and the `pocketbase` binary itself are
git-ignored — only the migrations ship.

## Run it locally

```bash
# 1. get the PocketBase binary (0.40.6) and start it on the repo's schema dir
./pocketbase serve --http=127.0.0.1:8090 --dir=pocketbase/pb_data \
  --migrationsDir=pocketbase/pb_migrations

# 2. first time only: create the superuser (content writes are superuser-only)
./pocketbase superuser upsert admin@example.com '<password>' --dir=pocketbase/pb_data

# 3. load the question banks + seed the system decks (idempotent, re-run freely)
PB_URL=http://127.0.0.1:8090 \
PB_SUPERUSER_EMAIL=admin@example.com PB_SUPERUSER_PASSWORD='<password>' \
node scripts/pocketbase-import.mjs
```

The Nuxt app reads `runtimeConfig.public.pocketBaseUrl` (default
`http://127.0.0.1:8090`); no integration code is wired to it yet — see the
migration phases in the doc.

## Changing the schema

Never hand-edit the migration once it has been applied anywhere. Change the
collections in the PocketBase admin UI (or via API) with the server running,
then snapshot the result:

```bash
pocketbase migrate collections --dir=pocketbase/pb_data --migrationsDir=pocketbase/pb_migrations
```
