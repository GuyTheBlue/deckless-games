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
  pb_hooks/                                           (empty — no custom server hooks needed)
```

The remaining collections (`questions`, `decks`, `deck_slots`, `game_sessions`,
`game_results`) arrive as their own migrations on sibling cards, and
`docs/pocketbase-schema.md` + `scripts/pocketbase-import.mjs` are being
rewritten to match (card `t_25d7976c`).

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
