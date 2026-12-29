# pocketbase/

PocketBase schema for deckless-games. Design review and the reasoning behind every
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
  pb_migrations/1798453020_questions_collection.js   questions: the bank — external_id (upsert key,
                                                      unique when set), question, answer, type
                                                      (open|multiple-choice), options (json), pack
                                                      relation -> packs (required, cascade delete),
                                                      tags multi-relation -> tags (required, min 1);
                                                      no difficulty/season/episode columns (tags carry
                                                      them); list/view public, writes superuser only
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
  pb_migrations/1798560000_game_sessions_state_field.js  adds game_sessions.state (json, 256 KB):
                                                      the resume snapshot — dealt cards with
                                                      their question ids + marks (docs §9.1);
                                                      also re-words slot_config's help to say
                                                      the slot strip stores tag NAMES
  pb_migrations/1798560100_users_password_reset.js     users.passwordResetTemplate -> the app's
                                                      /reset-password?token={TOKEN} page (PB's
                                                      stock link points at the PB dashboard), and
                                                      seeds meta.appURL from NUXT_PUBLIC_SITE_URL
                                                      (dev fallback http://localhost:3000) when
                                                      it is still PB's http://localhost:8090
  pb_migrations/1798570000_created_email_queue.js     email_queue: the transactional
                                                      outbox (to, subject, html, emailType,
                                                      status PENDING/SENT/FAILED, attempts,
                                                      lastAttemptAt, lastError); rules locked
                                                      (superuser only) — see docs/email-queue.md
  pb_migrations/1798580000_users_role_field.js        users.role select (player | admin) +
                                                      backfill existing users to player —
                                                      admin area, see docs/admin-role.md
  pb_migrations/1798600000_users_avatar_pixel_id.js   users.avatar swaps the image FILE field
                                                      for a text field holding a pixel avatar
                                                      id (friends-monica, …); the catalogue
                                                      lives in
                                                      layers/core/app/utils/pixel-avatars.ts.
                                                      Legacy uploaded filenames are cleared
                                                      (the UI falls back to initials)
  pb_migrations/1798620000_decks_answers_per_card.js  decks.answers_per_card select (single |
                                                      multiple) — how many answers a card takes,
                                                      independent of game_type; existing rows
                                                      backfilled (free-play -> multiple, else
                                                      single)
  pb_migrations/1798630000_game_sessions_name_field.js  optional custom `name` on game_sessions +
                                                      game_results (the deal dialog's game name)
  pb_migrations/1798650000_game_category_field.js    game_sessions.category + game_results.category
                                                      select [clever-decks] — the landing-page shelf
                                                      shown on the resume / history cards; existing
                                                      rows backfilled to clever-decks (the app
                                                      derives it from game_type when empty)
  pb_hooks/questions.pb.js                             onRecordValidate guard on `questions`: type =
                                                      multiple-choice needs an options array with 4+
                                                      entries (returns e.next() so the built-in
                                                      field validation still runs)
  pb_hooks/users.pb.js                                 users.role escalation guard: non-superuser
                                                      creates get role=player, non-superuser role
                                                      changes are rejected 403 (superuser writes —
                                                      admin routes, seeds, PB dashboard — pass)
  pb_hooks/email-queue.pb.js                          intercepts PocketBase's password-reset
                                                      mailer → email_queue (PENDING);
                                                      cron `email_queue_worker` drains the queue
                                                      through PB's built-in mailer (retry 3x,
                                                      60s*attempts backoff) and applies
                                                      NUXT_SMTP_* env to PB's mail settings
```

The importer (`scripts/pocketbase-import.mjs`) speaks the 7-collection
schema: packs, tags and questions only — the system decks are seeded by the
migrations above.

`pb_data/` (the binary's data dir) and the `pocketbase` binary itself are
git-ignored — only the migrations ship.

## Auth emails (password reset)

`POST /api/auth/forgot-password` calls PocketBase's
`requestPasswordReset(email)`; the reset link in that email is
`{APP_URL}/reset-password?token={TOKEN}` (see
`1798560100_users_password_reset.js`).

PocketBase does **not** send that email inline: `pb_hooks/email-queue.pb.js`
intercepts the password-reset mailer event and parks the rendered message in
`email_queue` (status PENDING). The `email_queue_worker` cron then drains the
queue through PocketBase's built-in mailer. Full design + env vars:
**`docs/email-queue.md`**.

Two things must be true for the link to work end to end:

- **PocketBase `meta.appURL`** (Settings → Application URL) must be the app's
  public origin — the migration seeds it from `NUXT_PUBLIC_SITE_URL` / `APP_URL`
  (dev fallback `http://localhost:3000`) when it is still PB's stock
  `http://localhost:8090`. Override it in the PB dashboard for any other host.
- **SMTP** (Settings → Mail settings) must be configured — either set the
  `NUXT_SMTP_*` env vars before starting PocketBase (the worker applies them)
  or fill in Settings → Mail settings directly. Without SMTP PocketBase answers
  `request-password-reset` with `204`, the reset row waits in `email_queue` as
  PENDING and nothing is sent.

## Run it locally

```bash
# 1. get the PocketBase binary (0.40.6) and start it on the repo's schema dir
#    --hooksDir is only needed when the binary is not sitting next to pb_hooks/
./pocketbase serve --http=127.0.0.1:8090 --dir=pocketbase/pb_data \
  --migrationsDir=pocketbase/pb_migrations --hooksDir=pocketbase/pb_hooks

# 2. first time only: create the superuser (content writes are superuser-only)
#    + the repo-root .env the Nuxt auth routes read (idempotent, run before serve)
bash scripts/dev-pb-setup.sh    # dev default: admin@example.com / admin123

# 3. load the question banks into `questions` (idempotent — a re-run PATCHes changed rows)
PB_URL=http://127.0.0.1:8090 \
PB_SUPERUSER_EMAIL=admin@example.com PB_SUPERUSER_PASSWORD='<password>' \
node scripts/pocketbase-import.mjs

#    bake in a fresh dataset: delete every question of the pack, then re-insert
node scripts/pocketbase-import.mjs --pack friends --clean

#    other flags: --pack <slug> (one bank only), --data-dir <dir>, --dry-run

# regenerate the Friends bank JSON from the XLSX workbook (no dependencies)
node scripts/parse-xlsx-questions.mjs \
  --xlsx "/Volumes/Secure/hermes-cmd-center/projects/deckless-games/trivia-data-sets/Friends-TV-Show—Trivia Suite-Mania.xlsx" \
  --pack friends --out data/friends-questions.json
```

The importer reads `data/<pack>-questions.json` (Friends = `data/friends-questions.json`,
1,180 questions), creates the pack row + any missing tags (season `season 3` ->
`friends-s3`, topics, difficulty, format), validates multiple-choice questions
(4+ options; the importer aborts before writing or deleting anything when a
bank fails) and upserts by `external_id`. Tags arrive as real `tags` relations.

The Nuxt app reads `runtimeConfig.public.pocketbaseUrl` (default
`http://127.0.0.1:8090`). `useQuestions()` is wired to this schema: it loads
the whole `questions` collection (with the `tags` collection resolving the tag
relation to names) over PocketBase's public REST API, pages 500 at a time, and
keeps the bundled `data/*-questions.json` bank as the offline fallback (the
page shows a warning when it takes over). Decks, sessions and auth are the
remaining wiring cards.

## Changing the schema

Never hand-edit the migration once it has been applied anywhere. Change the
collections in the PocketBase admin UI (or via API) with the server running,
then snapshot the result:

```bash
pocketbase migrate collections --dir=pocketbase/pb_data --migrationsDir=pocketbase/pb_migrations
```
