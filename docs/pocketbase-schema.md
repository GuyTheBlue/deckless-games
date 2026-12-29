# PocketBase schema — deckless-games (7-collection design)

**Card:** `t_25d7976c@deckless-games` · **Date:** 2026-12-28 · **Author:** grunter
**Verified against:** PocketBase **0.40.6** — fresh instance, `pocketbase migrate up`,
then the importer with 822 Friends questions (§11 has the measured output)

The schema is the migration chain in `pocketbase/pb_migrations/` plus the importer
`scripts/pocketbase-import.mjs`. Seven app collections + the stock `users` auth collection:

```
packs · tags · questions · decks · deck_slots · game_sessions · game_results   (+ users)
```

---

## 1. What this replaced

The earlier draft carried **11** app collections — `titles`, `seasons`, `episodes`,
`game_turns`, `game_turn_questions` and the rest. Those are **gone**. No collection,
field, migration or importer line refers to them any more.

| Dropped | Why | What carries it now |
|---|---|---|
| `titles` (and `works`) | renamed concept | `packs` — a TV show, movie or book is a pack |
| `seasons` | season is a filterable value, not an entity | `tags` with `category = season` (`friends-s1` … `friends-s10`, `parent` = the pack tag) |
| `episodes` | same | display-only fields on `questions` — `season_number`, `episode_number`, `episode_name` |
| `game_turns` | per-card rows carry no queryable value the session doesn't | `game_sessions` pointers + `slot_config` snapshot |
| `game_turn_questions` | same | `game_sessions` pointers; `game_results` holds the finished-game tallies |

The inventory of what the DB holds is therefore small enough to read in one screen:
content (`packs`, `tags`, `questions`), deck configuration (`decks`, `deck_slots`),
play state (`game_sessions`, `game_results`).

---

## 2. Design rules (the anti-mess contract)

1. **Anything you filter, sort, join, count or page is a column or a relation.**
   JSON is allowed only for opaque payloads that are never queried:
   - `questions.options` — the ordered multiple-choice answers (a payload, not a vocabulary),
   - `decks.players` / `game_sessions.players` / `game_results.players` — the seat snapshot
     `[{name, colour}]` (never queried, order carries meaning),
   - `game_sessions.slot_config` — the slot strip frozen at deal time so a later deck edit
     cannot change a game in progress (`{ colours, slotTitles, slotTags }`, tags by name),
   - `game_sessions.state` — the resume snapshot: the dealt cards with their question ids
     and marks (`{ v, cards: [{ id, pickedQuestionIndex, questions: [{ id, revealed,
     answerState, answeredBy? }] }] }`) — never queried, it is what a resume rebuilds from.
   Nothing else is JSON — no tag array, no filter list, no seat count.
2. **One filter vocabulary: `tags`.** Pack, season, topic, genre, theme, difficulty and
   format are all rows in `tags`, distinguished by `category`. Tag `name` is a globally
   unique slug — the same key the app already stores in its slot filters. Episode tags
   (`friends-s1e5`, `category = episode`) and episode-name tags (`the-pilot`,
   `category = name`) are **identification tags**: every question carries them so the UI
   can identify/display an episode, but they are never offered as filters (the question
   also keeps the display-only columns `season_number`, `episode_number`, `episode_name`).
3. **No seasons / episodes tables.** A season is only ever used as a filter value
   (`friends-s3`), which is exactly what a tag is. Giving each one its own collection
   bought joins and migrations for zero query power: a pack-scoped slot filter already
   says `[friends-s3, hard]` in tag names, and `tags.parent` keeps the hierarchy
   (`season → pack`, `episode → season`) for a picker that wants to walk it. Episode
   numbers and titles also live as display-only fields on the question; their tags are
   identification only, never filter inputs.
4. **Ordinals are 1-based.** PocketBase `required` number fields reject `0` (zero is the Go
   zero value), so ordinal fields use `min: 1` (`deck_slots.position`, the seat indices,
   `current_turn`, `current_question_index`). The app's arrays are 0-based; map
   `position ↔ arrayIndex + 1`.
5. **Cascade direction follows ownership.** A pack owns its questions
   (`questions.pack` cascade delete). A deck owns its slots (`deck_slots.deck` cascade
   delete). A session owns its result (`game_results.session` cascade delete). A deck
   reference on a session/result is **not** cascade — the deck can be deleted and the game
   stays readable via `deck_name` + snapshots.
6. **Rules do the access control.** Content is public-read / superuser-write; player data
   is owner-only via `@request.auth.id`. No custom middleware — only one record hook, the
   multiple-choice options guard (§6).

---

## 3. Collection map — 7 collections + `users`

| # | collection | what it is | key relations |
|---|---|---|---|
| 1 | `packs` | a TV show, movie or book — one quiz content unit | — |
| 2 | `tags` | the whole filter vocabulary | `parent` → tags |
| 3 | `questions` | the question bank | `pack` (req) → packs, **`tags` (multi)** → tags |
| 4 | `decks` | a saved deck configuration | `owner` → users |
| 5 | `deck_slots` | one question slot of a deck | `deck` → decks, `tags` (multi) → tags |
| 6 | `game_sessions` | a game run (in progress or finished) | `owner` → users, `deck` → decks |
| 7 | `game_results` | finished-game summary row (history list) | `session` → game_sessions, `owner`, `deck` |
| — | `users` | PocketBase auth collection (ships with PB) | — |

```
packs ──< questions >── tags ──< tags.parent (season -> pack, episode -> season)
users ──< decks ──< deck_slots >── tags
users ──< game_sessions >── decks
users ──< game_results >── game_sessions
```

Migration chain (`pocketbase migrate up` applies all 8 in this order):

| migration | what it creates / seeds |
|---|---|
| `1798453000_packs_tags_collections.js` | `packs`, `tags` |
| `1798453010_packs_tags_seed.js` | 4 packs (friends, bbt, harry-potter, lotr) + 35 tags |
| `1798453020_questions_collection.js` | `questions` |
| `1798458700_created_game_sessions.js` | `game_sessions` |
| `1798458701_created_game_results.js` | `game_results` |
| `1798540000_decks_deck_slots_collections.js` | `decks`, `deck_slots` |
| `1798540010_decks_deck_slots_seed.js` | 4 system decks + 23 slots |
| `1798545000_bind_game_deck_relations.js` | backstop: attaches `deck` to sessions/results if the decks migration sorted after them (no-op otherwise) |
| `1798560000_game_sessions_state_field.js` | adds `game_sessions.state` (json 256 KB) — the resume snapshot (§9) |
| `1798580000_users_role_field.js` | adds `users.role` select (`player` \| `admin`) + backfills existing users with `player` |
| `1798630000_game_sessions_name_field.js` | adds optional `name` text(60) to `game_sessions` + `game_results` (custom game name from the deal dialog) |
| `1798640000_decks_favourite_field.js` | adds `decks.favourite` bool — starred "golden" custom decks for the landing page quick access |
| `1798650000_game_category_field.js` | adds optional `category` select[`clever-decks`] to `game_sessions` + `game_results` + backfills existing rows (the resume/history card category icon + name) |

Plus hooks in `pocketbase/pb_hooks/`:

- `questions.pb.js` — the multiple-choice options guard (§6)
- `users.pb.js` — the `users.role` privilege-escalation guard: a non-superuser
  create request has `role` forced to `player`, and a non-superuser update
  request that tries to change `role` is rejected with 403 (§10; admin docs:
  `docs/admin-role.md`)

---

## 4. Field definitions

Rendered from the running instance. `autodate` fields `created`/`updated` exist on every
collection and are omitted.

### `users` (PocketBase auth collection)

| field | type | required | notes |
|---|---|---|---|
| `name` | text | no | Display name |
| `avatar` | text(40) | no | Pixel avatar id from the catalogue (`friends-monica`, `friends-rachel`, …). Empty = no avatar, the UI shows initials. No file upload any more — `1798600000_users_avatar_pixel_id.js` swapped the old image field for this one. Validated against `layers/core/app/utils/pixel-avatars.ts` by `POST /api/auth/avatar` |
| `role` | select[player \| admin] | no | App role — empty/anything else counts as `player` (`1798580000_users_role_field.js`). `admin` unlocks `/admin` + `/api/admin/*` |

Rules: list/view/update/delete `id = @request.auth.id` · create `""` (registration open).
The API rules alone would let a player promote themselves, so `users.pb.js` pins
`role` to `player` on any non-superuser create and rejects a non-superuser
`role` change with 403 — only the superuser client (admin routes, seeds,
migrations, PB dashboard) can set it.

### `packs`

| field | type | required | notes |
|---|---|---|---|
| `name` | text(120) | yes | Display name, e.g. Friends |
| `slug` | text(80) | yes | URL-safe id, e.g. friends / harry-potter |
| `content_type` | select[tv \| movie \| book] | yes | |
| `year` | number int (1800–2200) | no | |
| `description` | text(2000) | no | |

Indexes: `CREATE UNIQUE INDEX idx_packs_slug ON packs (slug)`
Rules: list/view `public` · create/update/delete superuser only

### `tags`

| field | type | required | notes |
|---|---|---|---|
| `name` | text(64) | yes | Canonical filter key (lowercase slug), e.g. friends / friends-s1 / hard |
| `label` | text(80) | no | Display label, e.g. Season 1 |
| `category` | select[pack \| season \| episode \| name \| topic \| genre \| theme \| difficulty \| format] | yes | The filter axis |
| `parent` | relation → tags (no cascade) | no | Hierarchy: season → pack, episode → season |

Indexes:
```sql
CREATE UNIQUE INDEX `idx_tags_name` ON `tags` (`name`)
CREATE INDEX `idx_tags_category` ON `tags` (`category`)
CREATE INDEX `idx_tags_parent` ON `tags` (`parent`)
```
Rules: list/view `public` · create/update/delete superuser only

### `questions`

| field | type | required | notes |
|---|---|---|---|
| `external_id` | text(64) | no | Source id from the JSON bank (friends-001) — importer upsert key; unique when non-empty |
| `question` | text(500), min 1 | yes | The prompt |
| `answer` | text(500), min 1 | yes | The answer |
| `type` | select[open \| multiple-choice] | yes | |
| `options` | json(4000) | no | Ordered MC options. **Required with 4+ entries when `type = multiple-choice`** (§6); null/empty for open |
| `pack` | relation → packs (cascade delete) | yes | The pack this question belongs to |
| `tags` | relation → tags (multi, max 999, min 1, no cascade) | yes | Pack tag, season tag, episode tag, episode-name tag, topics, difficulty tag, format tag |
| `season_number` | number (int, min 0) | no | Display-only season number (0 = unset) |
| `episode_number` | number (int, min 0) | no | Display-only episode number (0 = unset) |
| `episode_name` | text(200) | no | Display-only episode title |

**Deliberately no `difficulty`, `season`, `episode` or `colour` filter columns:** difficulty and
format are tags (`easy|medium|hard`, `open|multiple-choice`), seasons are tags
(`friends-s1` … `friends-s10`). `season_number`, `episode_number` and `episode_name` are
display-only fields (migration `1798590000_questions_display_fields.js`) and the
matching `episode` / `name` tags are identification tags attached to the question — the
filter picker never offers either category.

Indexes:
```sql
CREATE UNIQUE INDEX `idx_questions_external_id` ON `questions` (`external_id`) WHERE `external_id` != ''
CREATE INDEX `idx_questions_pack` ON `questions` (`pack`)
CREATE INDEX `idx_questions_type` ON `questions` (`type`)
```
Rules: list/view `public` · create/update/delete superuser only

### `decks`

| field | type | required | notes |
|---|---|---|---|
| `owner` | relation → users (cascade delete) | no | Null for shipped system decks |
| `slug` | text(80) | no | Legacy/localStorage id, e.g. friends-6 — unique when non-empty |
| `name` | text(60) | yes | |
| `description` | text(200) | no | |
| `mode` | select[card-reading \| multiple-choice] | yes | |
| `game_type` | select[one-for-one \| free-play] | yes | |
| `answers_per_card` | select[single \| multiple] | no | How many answers a card takes — a deck setting independent of the game type. Empty = the game type's default (one-for-one → single, free-play → multiple) |
| `questions_per_card` | number int (1–50) | yes | X |
| `turns` | number int (min 1) | yes | N |
| `difficulty` | select[all \| easy \| medium \| hard] | yes | |
| `player_mode` | select[solo \| group] | yes | |
| `player_count` | number int (1–6) | yes | |
| `player_order` | select[default \| ascending \| descending] | yes | |
| `players` | json(2000) | no | Seat snapshot: `[{name, colour}]` |
| `is_system` | bool | no | Shipped default deck — readable by all, writable by none but superuser |
| `favourite` | bool | no | Starred ("golden") custom deck — the landing page quick-access list (max 2). Never set on system decks |

Indexes:
```sql
CREATE UNIQUE INDEX `idx_decks_slug` ON `decks` (`slug`) WHERE `slug` != ''
CREATE INDEX `idx_decks_owner` ON `decks` (`owner`)
```
Rules: list/view `is_system = true || (@request.auth.id != "" && owner = @request.auth.id)` · create/update/delete `@request.auth.id != "" && owner = @request.auth.id`

### `deck_slots`

| field | type | required | notes |
|---|---|---|---|
| `deck` | relation → decks (cascade delete) | yes | |
| `position` | number int (1–50, min 1) | yes | 1-based slot number (slot 1 = Q1) |
| `colour` | text(9) | yes | Slot colour, e.g. `#F44336` |
| `title` | text(30) | no | Optional slot label — a label only, never a filter |
| `tags` | relation → tags (multi, max 999) | no | AND filter for the slot; empty = any question |

Indexes:
```sql
CREATE UNIQUE INDEX `idx_deck_slots_deck_position` ON `deck_slots` (`deck`, `position`)
CREATE INDEX `idx_deck_slots_deck` ON `deck_slots` (`deck`)
```
Rules: list/view `deck.is_system = true || (@request.auth.id != "" && deck.owner = @request.auth.id)` · create/update/delete `@request.auth.id != "" && deck.owner = @request.auth.id`

### `game_sessions`

| field | type | required | notes |
|---|---|---|---|
| `owner` | relation → users (cascade delete) | no | |
| `deck` | relation → decks (no cascade) | no | Blanked if the deck is deleted |
| `deck_name` | text(60) | no | Snapshot so the game stays readable |
| `name` | text(60) | no | Optional custom game name given at deal time (empty = use `deck_name`) |
| `category` | select[clever-decks] | no | Landing-page shelf the game sits on (`1798650000_game_category_field.js`). Empty = derived from `game_type` (every current game is a Clever Decks game) |
| `game_type` | select[one-for-one \| free-play] | yes | |
| `status` | select[playing \| finished \| abandoned] | yes | |
| `questions_per_card` | number int (1–50) | yes | |
| `turns_planned` | number int (min 1) | yes | |
| `difficulty` | select[all \| easy \| medium \| hard] | yes | |
| `slot_config` | json(5000) | no | Frozen slot strip at deal time: `{ colours, slotTitles, slotTags }` (tag NAMES). See §9 |
| `players` | json(2000) | no | Seat snapshot: `[{name, colour}]` |
| `player_order` | select[default \| ascending \| descending] | yes | |
| `reader_mode` | select[rotate \| stay] | yes | |
| `reader_index` | number int (1–6) | yes | 1-based current reader seat |
| `answerer_index` | number int (1–6) | yes | 1-based current answerer seat (Free Play) |
| `current_turn` | number int (min 1) | yes | Resume pointer |
| `current_question_index` | number int (1–50) | yes | 1-based question on the current card |
| `started_at` | date | yes | |
| `finished_at` | date | no | |
| `state` | json(262144) | no | Resume snapshot: dealt cards, question ids + marks (opaque — never queried). See §9 |

Indexes: `CREATE INDEX idx_game_sessions_owner_status ON game_sessions (owner, status)`
Rules: all five `@request.auth.id != "" && owner = @request.auth.id`

### `game_results`

| field | type | required | notes |
|---|---|---|---|
| `session` | relation → game_sessions (cascade delete) | yes | One result per session |
| `owner` | relation → users (cascade delete) | no | |
| `deck` | relation → decks (no cascade) | no | |
| `deck_name` | text(60) | no | |
| `name` | text(60) | no | Optional custom game name copied from the session (empty = use `deck_name`) |
| `category` | select[clever-decks] | no | Landing-page shelf, mirrored from the session (`1798650000_game_category_field.js`). Empty = derived from `game_type` |
| `game_type` | select[one-for-one \| free-play] | yes | |
| `started_at` | date | yes | |
| `finished_at` | date | yes | |
| `duration_seconds` | number int (min 0) | no | |
| `turns_played` | number int (min 0) | no | |
| `questions_played` | number int (min 0) | no | |
| `correct` | number int (min 0) | no | |
| `wrong` | number int (min 0) | no | |
| `unanswered` | number int (min 0) | no | |
| `players` | json(2000) | no | Per-seat tally snapshot: `[{name, colour, asked, correct, wrong}]` |

Indexes:
```sql
CREATE UNIQUE INDEX `idx_game_results_session` ON `game_results` (`session`)
CREATE INDEX `idx_game_results_owner` ON `game_results` (`owner`)
```
Rules: all five `@request.auth.id != "" && owner = @request.auth.id`

---

## 5. The `tags` collection in detail

| `category` | `name` convention | `label` | `parent` | example |
|---|---|---|---|---|
| `pack` | pack slug | pack name | — | `friends` |
| `season` | `<pack>-s<n>` | `Season <n>` | pack tag | `friends-s3` |
| `episode` | `<pack>-s<season>e<episode>` (no padding) | `Season <n> Episode <m>` | season tag | `friends-s1e5` — identification tag, never a filter |
| `name` | episode-title slug (apostrophes stripped) | episode title | — | `the-pilot` — identification tag, never a filter |
| `topic` | plain slug | Title Case | — | `weddings`, `food` |
| `genre` | plain slug | Title Case | — | `sitcom` |
| `theme` | plain slug | Title Case | — | `muggles` (shared across titles) |
| `difficulty` | `easy` \| `medium` \| `hard` | `Easy` … | — | `hard` |
| `format` | `open` \| `multiple-choice` | `Open` … | — | `multiple-choice` |

**The 7 filter categories** the picker offers are `pack`, `season`, `topic`, `genre`,
`theme`, `difficulty`, `format`. `episode` and `name` exist in the collection and on
every question but are hidden from the filter UI (client side:
`FILTER_TAG_CATEGORIES` / `HIDDEN_TAG_CATEGORIES` in
`layers/trivia/app/utils/question-tags.ts`); the reading cards show the episode line
from the question's display fields instead.

**Seeded rows (35):** 4 pack, 10 season (friends-s1…s10, parent = friends), 15 topic,
3 difficulty, 2 format, 1 genre (sitcom). After importing the 1,180-question Friends
bank the collection holds **507** tags: the 35 seeded + 236 episode tags
(`friends-s1e1` … parented to their season) + 236 episode-name tags (`the-pilot`, one
per episode title). `--clean` prunes any episode / episode-name tag of the pack left
unreferenced (an episode dropped from the bank does not leave its tags behind).

**Naming convention.** Pack/season/episode tags are scoped by the pack slug so `name`
stays globally unique in a multi-pack bank (`friends-s3`, `friends-s1e5`, not
`season 3`). Topic, genre and theme tags are deliberately shared across packs (one
`weddings` tag serves every show that has wedding questions). The importer derives
these names from the bank: `"season 3"` → `friends-s3` with `parent = friends`;
the question's display coordinates produce `friends-s1e5` (`parent` = the season tag)
and the episode-title slug (`the-pilot`, category `name`).

**Restored identification tags (card `t_6e0a81e4@deckless-games`) — measured:**
`node scripts/pocketbase-import.mjs --pack friends --clean` →
`{"tagsCreated":472,"tagsDeleted":0,"questionsCreated":1180,"questionsDeleted":1180}`
→ `questions 1180 · tags 507 · packs 4` (236 `episode` + 236 `name` added to the 35
seeded). A second plain run: `{"tagsCreated":0,"questionsCreated":0,"questionsUnchanged":1180}`
— idempotent. Spot-check `friends-001`: tags
`friends (pack) · friends-s1 (season) · friends-s1e1 (episode, parent = friends-s1) ·
the-pilot (name) · medium (difficulty) · multiple-choice (format)`; display fields
`1 / 1 / The Pilot`.

---

## 6. Multiple-choice validation — 4+ options

A schema can require `options` to exist but cannot say "4+ entries only when
`type = multiple-choice`". That rule is enforced twice, on purpose:

- **Server hook** — `pocketbase/pb_hooks/questions.pb.js` (`onRecordValidate` on `questions`)
  rejects any create/update where `type = multiple-choice` and `options` is not an array
  with **at least 4 entries** (or where the stored JSON cannot be read as one). It returns
  `e.next()` on success so PocketBase's own field validation still runs.
  Measured: a 3-option MC POST returns `400` — `"Options: a multiple-choice question needs
  at least 4 options."`; a 4-option MC and an open question with `options: null` both `200`.
- **Importer pre-flight** — `scripts/pocketbase-import.mjs` validates the whole bank
  before writing or deleting anything (`MIN_OPTIONS = 4`), and aborts the run listing every
  problem. So a bad bank can never reach the hook and can never trigger a `--clean` delete.
  Measured on a broken bank: `friends-003: multiple-choice needs at least 4 options
  (got 3)` and `friends-008: empty answer` → exit 1, question count unchanged at 822.

---

## 7. Questions and tag filtering

Each question is one row in `questions`: `external_id` (unique upsert key), prompt, answer,
`type`, optional `options`, required `pack` relation, and a required **many-to-many**
`tags` relation (min 1). The importer writes the pack tag, the difficulty tag
(`easy|medium|hard`), the format tag (`open|multiple-choice`), the season tag and every
topic tag — all as relation ids, never as an array of strings.

**Filtering by a slot's tag list — the `~` form.** PocketBase applies every condition on a
multi-relation to the *same* related record, so `tags.name ?= "friends" && tags.name ?= "hard"`
matches nothing. Use `~` against the tag **ids**:

```
# slot wants [friends, hard]
?filter=tags ~ "<friends-id>" && tags ~ "<hard-id>"
# OR within one category:
?filter=(tags ~ "<easy-id>" || tags ~ "<hard-id>") && tags ~ "<friends-id>"
```

Measured on the 822-question Friends bank:

| filter | count |
|---|---|
| `tags ~ friends` | 822 |
| `tags ~ friends && tags ~ hard` | 301 |
| `tags ~ friends && tags ~ friends-s3 && tags ~ multiple-choice` | 11 |
| `tags ~ friends && tags ~ friends-s1 && tags ~ family` | 10 |
| `tags ~ weddings` | 61 |
| `tags.name ?= "friends" && tags.name ?= "hard"` (pitfall) | **0** |

The client's existing "AND across categories, OR within a category" rule in
`question-tags.ts` maps 1:1 onto the filter string once tag names are resolved to ids from
the tags collection.

---

## 8. Decks and deck slots

`decks` holds everything that is one value per deck (`questions_per_card` = X, `turns` = N,
`difficulty`, `mode`, `game_type`, `answers_per_card`, `player_mode`, `player_count`,
`player_order`, `players` snapshot, `is_system`, `owner`, `slug`). `deck_slots` holds one row
per question slot — the per-slot `colour`, the optional `title` label and the slot's tag
filter as relations.

`answers_per_card` (single | multiple) is the deck-level "how many answers does a card take"
setting: `single` = one question per card is answered (the pick-a-question turn),
`multiple` = every question on the card can be marked. It is independent of `game_type`
(Free Play always marks every question). The deal freezes it into `game_sessions.slot_config`
as `answersPerCard` so a resumed game keeps the same marking rules.

Why a child collection instead of `slotTags: string[][]`: a slot filter is a set of tag
references and belongs in the same relational vocabulary as the questions; reordering a
slot is a `position` swap, and `unique (deck, position)` keeps that honest.

**Seeded system decks** (`is_system = true`, `owner` empty, `slug` = legacy localStorage
id), 4 decks + 23 slots:

| slug | name | slots | slot tag filter |
|---|---|---|---|
| `friends-6` | Friends Trivia 6 | 6 | `[friends]` |
| `friends-10` | Friends Trivia 10 | 10 | `[friends]` |
| `mixed-6` | Mixed Trivia 6 | 6 | `[]` (any question) |
| `friends-trivia-mc` | Friends Trivia — Multiple Choice | 1 | `[friends, multiple-choice]` |

Slot colours come from the app's 8-colour palette, wrapping for slot 9+; slot titles are
empty on the shipped decks.

### Deck storage wiring (`t_3cc51be8@deckless-games`)

- **Reading + writing** goes through the Nuxt routes, always with the caller's session
  cookie (`useServerPocketBase`), so the same code path works in SSR and the browser:
  - `GET /api/decks` — system decks for everyone, plus the caller's own decks when signed
    in. Returns the app's `CardReadingDeck[]` shape (settings flattened, slot tag relations
    resolved to tag names).
  - `POST /api/decks` — create a custom deck (`owner = @request.auth.id`) + its slot rows.
  - `PUT /api/decks/:id` — overwrite one of the caller's own decks; slots are reconciled by
    position (update in place, create new positions, delete the ones dropped).
  - `DELETE /api/decks/:id` — delete one of the caller's own decks (slots cascade).
- **Mapping** lives in `layers/trivia/app/utils/deck-records.ts` (`deckFromRecords`,
  `decksFromRecords`, `deckWritePayload`) and is unit tested directly.
- **Deck ids in the app**: a system deck keeps its `slug` (`friends-6`, `mixed-6`, …) so the
  DB decks answer to the same ids the code defaults used; a custom deck uses its
  PocketBase record id. Custom decks leave `slug` EMPTY — the unique `slug` index is
  global across users, so two players naming a deck the same thing must not collide on it.
- **Client side** `useDecks()` (`app/composables/useDecks.ts`) loads the list, keeps the
  custom list in localStorage (`deckless-games:card-reading:decks`) as the offline cache, saves
  optimistically then POST/PUTs in the background (queued per deck), and degrades to the
  shipped code defaults (`defaultCardReadingDecks()`) + local cache when PocketBase is
  unreachable. A deck saved while signed out (or offline) carries a pending id
  (`custom-…`); on the next signed-in load it is pushed to the account and its id becomes
  the PocketBase record id — that is the localStorage → PocketBase migration.

---

## 9. Game sessions and results

- `game_sessions` — one row per game run: `game_type`, `status`, X/N/difficulty,
  `slot_config` + `players` snapshots, player order, reader mode, and the pointers
  (`current_turn`, `current_question_index`, `reader_index`, `answerer_index`), plus
  `started_at` / `finished_at` — and `state`, the resume snapshot (§9.1).
- `game_results` — the finished game's summary: one row per session (`unique (session)`),
  duration, turns/questions played, correct/wrong/unanswered, per-seat tallies.

Seat indices are `1..6` and refer to the `players` snapshot order — a seat is a position
at the table, not a user account (a table has one signed-in owner and up to six names).

There are **no** per-turn / per-question child collections (the dropped `game_turns` /
`game_turn_questions`); `game_sessions` keeps the pointers and the frozen snapshots, and
`game_results` keeps the outcome numbers.

### 9.1 Session wiring (`t_b3afbd6e@deckless-games`)

The pointers alone cannot rebuild a game — where the table *is* is not what is *on the
table*. So `game_sessions.state` carries the deal:

```json
{
  "v": 1,
  "cards": [
    { "id": "card-1", "pickedQuestionIndex": 1,
      "questions": [
        { "id": "friends-001", "revealed": true, "answerState": "correct" },
        { "id": "friends-002", "revealed": false, "answerState": "unanswered" }
      ] }
  ]
}
```

- `id` is the question's bank id (`Question.id` = the DB `external_id`) — the resume
  resolves it against the loaded bank; `answeredBy` (a seat id, Free Play only) is added
  for per-seat attribution. `v` is the snapshot version (1); an unknown version or a
  malformed payload is treated as "no snapshot" and the game is not resumed.
- Cards are stored in deal order; `pickedQuestionIndex` is 0-based (null until the reader
  picks). The column `current_question_index` is the 1-based question on the current card
  (Free Play); `current_turn` is the 1-based card in play for both game types.
- Size: 6 cards × 6 questions ≈ 2 KB; the worst possible deal (every question of the
  1,180-question bank, one per card) ≈ 60 KB — the column is capped at 256 KB.

**Mapping** lives in `layers/trivia/app/utils/session-records.ts` (pure, unit tested in
`tests/unit/session-records.test.ts`):

| what | function |
|---|---|
| live session → write payload | `cardReadingPayload` / `freePlayPayload` |
| finished session → result row | `cardReadingResult` / `freePlayResult` |
| record + bank → live session | `resumeCardReading` / `resumeFreePlay` |
| record → list rows | `sessionSummaryFromRecord` / `resultSummaryFromRecord` |
| request body → record fields | `sessionRecordFromBody` / `resultRecordFromBody` |

**Routes** (`server/api/sessions/*`, `server/api/results/index.get.ts`, session client →
`owner = @request.auth.id`; the store is `server/utils/game-session-store.ts`):

| route | what it does |
|---|---|
| `GET /api/sessions?status=playing` | the caller's unfinished games (`status=all\|finished\|abandoned` widen it) |
| `POST /api/sessions` | create one row from a write payload |
| `GET /api/sessions/:id` | one record, `state` included — the resume read |
| `PATCH /api/sessions/:id` | write the pointers + snapshot after a turn |
| `POST /api/sessions/:id/finish` | session → `finished` + upsert the `game_results` row |
| `DELETE /api/sessions/:id` | drop a game — the store deletes its `game_results` row first, then the session (the relation cascade is a backstop) |
| `GET /api/results` | the finished-game history, newest first |

`deck` arrives as a REFERENCE — a system deck's slug (`friends-6`) or a custom deck's
record id — and the store resolves it to the decks record id (`resolveDeckRecordId`); an
unknown reference leaves the relation alone rather than clearing it. On PATCH the field is
only rewritten when the reference resolves (a transient lookup miss cannot wipe it).

**Pointers on write / pointers on read:**

- one for one — `reader_index` is the seat reading the CURRENT card (`readerIndexAt`),
  `answerer_index` the answering seat, `current_question_index` the picked question + 1.
  The engine rotates from a base seat (card 0), so a resume inverts: `base = (reader −
  cardIndex) mod seats` (`readerBaseFor`) — the reader lands on the same seat and moving
  on keeps rotating correctly. `reader_mode = stay` keeps the single reader as-is.
- free play — `answerer_index` is the tapped seat, `current_question_index` the question
  on the card in the middle, `player_order` the order END TURN walks. Free Play picks its
  reader by hand, so `reader_mode` is written `stay`.

**Client side** — `app/composables/useGameSessions.ts`:

- `save(payload)` — POST on the deal, then a coalescing queue of PATCHes: at most one
  pending payload per session id and it is always the LATEST (a fast run of clicks
  becomes one or two PATCHes, not one per click). A change landing while the create is in
  flight is pushed as a PATCH right after it.
- `finish(payload, result)` — `POST /api/sessions/:id/finish`, then refreshes the history
  and the CONTINUE list. The returned result row is put into the history list immediately
  (and the finished game dropped from CONTINUE) so a refresh racing the navigation cannot
  mask the new game. If the create never landed (offline at deal time) it creates the
  row first so the result still exists.
- `abandon(payload)` — PATCH `status = abandoned` (EXIT → DON'T SAVE) so the game
  drops off the CONTINUE list; it leaves the list locally at once.
- `remove(id)` — `DELETE /api/sessions/:id`: the owner deletes one of their open games
  from the CONTINUE list (the server cascades the result row).
- `flush()` — wait for the coalescing queue (and an in-flight create) to land; EXIT →
  SAVE awaits it before the landing page paints.
- `loadPlaying()` / `loadResults()` — the landing page's CONTINUE and GAME HISTORY lists
  (read on mount for a signed-in player; both hide when empty, and a failed load is
  silent — offline-first, like the deck list). A `force` refresh requested while a load
  is in flight is queued and re-run when it settles, never dropped.
- `fetchSession(id)` — the record a resume rebuilds from.
- A failed write never breaks the game: it sets `warning` and the next write retries.

**Page wiring** — `app/pages/game/clever-decks.vue`:

- the deal (`onStart`) records the deck/difficulty/seat-colour meta and begins tracking;
  a watcher on both engine sessions persists the game on every change (card change, pick,
  reveal, mark, reader/answerer switch) — a deal creates the row, a finished session goes
  through `finish` once (one result row);
- **multiple open games per deck are allowed**: every deal is its own `game_sessions`
  row, even on the same deck (no one-active-game restriction);
- as soon as a deal's record id lands it is mirrored into the URL (`?session=<id>`,
  `router.replace`) and `localStorage['gg-open-session']` — a mid-game refresh drops
  straight back into the same game. The pointer is cleared on finish / leave;
- **EXIT / NEW GAME mid-game asks `SAVE GAME?`**: SAVE writes `status = playing` (the game
  stays on the CONTINUE list, resumable) and waits for the write to land; DON'T SAVE
  writes `status = abandoned` (off the list). CANCEL stays at the table;
- PLAY AGAIN / RESHUFFLE deal a new session id → a new record;
- `/game/clever-decks?session=<id>` (the landing page's RESUME link) fetches the record,
  rebuilds the session against the loaded bank and installs it into the engine for its
  game type; if the record is gone or the snapshot no longer resolves, a note says so and
  the setup flow stays put. Without a query the stored pointer is resumed the same way
  when it still points at an open game;
- the app is SSR and the PWA workbox config leaves `navigateFallback` unset — a `'/'`
  fallback would serve the cached landing page for `/game/clever-decks?session=…` in the
  installed PWA (RESUME / refresh landed back on the landing screen).

**Landing page** — `app/components/landing/ResumeGames.vue` (CONTINUE GAME: deck, game
type, turn x of y, seats, a `● OPEN` status badge, RESUME link, DELETE with a confirm
dialog — the creator's own open games only) and `app/components/landing/GameHistory.vue`
(GAME HISTORY: deck, game type, date, a `■ CLOSED` status badge, `correct / total
CORRECT`, per-seat tally).

---

## 10. Access rules

| collection | list / view | create / update / delete |
|---|---|---|
| `users` | `id = @request.auth.id` (PB default) | own record (PB default); registration open. `role` is pinned to `player` for non-superuser creates/updates by `pb_hooks/users.pb.js` |
| `packs`, `tags`, `questions` | public | superuser only (`null`) — content is written by the migrations and the importer |
| `decks` | `is_system = true \|\| (@request.auth.id != "" && owner = @request.auth.id)` | `@request.auth.id != "" && owner = @request.auth.id` |
| `deck_slots` | `deck.is_system = true \|\| (@request.auth.id != "" && deck.owner = @request.auth.id)` | `@request.auth.id != "" && deck.owner = @request.auth.id` |
| `game_sessions`, `game_results` | `@request.auth.id != "" && owner = @request.auth.id` | same |

The `@request.auth.id != ""` guard matters: without it an unauthenticated request has an
empty auth id and would match records whose `owner` relation is empty (the system decks).

Measured as a guest: GET returns `packs 5 · tags 37 · questions 824 · decks 4 ·
deck_slots 23 · game_sessions 0 · game_results 0` (200 each); POST `questions` → `403`
(superuser-only), POST `decks` → `400` (rule fails the required/owner check).

---

## 11. Importer — `scripts/pocketbase-import.mjs`

```bash
PB_URL=http://127.0.0.1:8090 \
PB_SUPERUSER_EMAIL=admin@example.com PB_SUPERUSER_PASSWORD=... \
node scripts/pocketbase-import.mjs [--pack friends] [--clean] [--data-dir data] [--dry-run]
```

| flag | effect |
|---|---|
| *(none)* | import every `data/*-questions.json` bank |
| `--pack <slug>` | import only that pack's bank (`data/<slug>-questions.json`) |
| `--clean` | delete every question of the target pack, then re-insert from JSON and prune unreferenced episode / episode-name tags. **Requires `--pack`** — refuses to run bare so it can never wipe every pack at once |
| `--data-dir <dir>` | read banks from another directory |
| `--dry-run` | validate + log the plan, write nothing |

What a run does:

1. Reads `data/<pack>-questions.json` — one file is one pack (filename slug becomes the
   pack `slug`). The bank is an array of `{id, question, answer, difficulty, type,
   options, tags, season_number, episode_number, episode_name}`.
2. Validates the whole bank up front (missing id/question/answer, bad `type`, MC with
   fewer than 4 options). Any problem aborts the run with every error listed — **before**
   any write or `--clean` delete. `--clean` deletes only after validation passes.
3. Ensures the pack row exists in `packs`. An existing row is left untouched — pack
   metadata (`name`, `year`, `description`, `content_type`) is owned by the
   `1798453010_packs_tags_seed.js` seed or the admin UI. A bank with no pack row gets a
   minimal one: name from the slug (Title Case), `content_type = tv`, empty description.
4. Ensures every tag the bank needs exists in `tags`: the pack tag, season tags
   (`season 3` → `friends-s3`, parent = pack), episode tags (`friends-s1e5`, parent =
   the season tag), episode-name tags (`the-pilot`, category `name`), difficulty, format
   and topic tags — creating only missing rows. Episode and name tags are derived from
   the question's display coordinates (`season_number`, `episode_number`,
   `episode_name`) and attached to the `tags` relation for identification; the app's
   filter picker never offers those two categories. `--clean` prunes unreferenced
   episode / episode-name tags.
5. Upserts every question keyed on `external_id` with `pack` and `tags` as real
   relations. Existing rows are PATCHed only when something differs.
6. Seeds nothing else — `decks`/`deck_slots` are seeded by their own migration and
   `game_sessions`/`game_results` are written by the app.

**Idempotent by construction:** questions by `external_id`, tags by `name`, packs by
`slug`. Measured on a fresh instance:

```
run 1:  created {"tagsCreated":0,"packsCreated":0,"questionsCreated":822,"questionsUpdated":0,"questionsUnchanged":0,"questionsDeleted":0}
        in DB now: questions 822 · tags 35 · packs 4
run 2:  created {"tagsCreated":0,"packsCreated":0,"questionsCreated":0,"questionsUpdated":0,"questionsUnchanged":822,"questionsDeleted":0}
        in DB now: questions 822 · tags 35 · packs 4
```

**Clean re-import** (`--pack friends --clean`, measured):

```
  clean: deleted 822 questions of pack 'friends'
  bank friends-questions.json -> pack 'friends' (822 questions)
  created: {"tagsCreated":0,"packsCreated":0,"questionsCreated":822,"questionsUpdated":0,"questionsUnchanged":0,"questionsDeleted":822}
  in DB now: questions 822 · tags 35 · packs 4
```

`--clean` without `--pack` → exit 1 with the guard message. `--pack nope` → exit 1
(`No bank for pack 'nope'`). A broken bank under `--clean` → exit 1, nothing deleted.
A brand-new bank (`newshow-questions.json`, no pack row, no `titles.json`) → created 1
pack (`newshow` / `Newshow` / `tv`), 2 tags, 2 questions.

`--data-dir` + `--pack` are the only arguments needed for a targeted re-import; a full
reproducible dataset swap is `--pack <slug> --clean` per pack.

Writes need a PocketBase superuser (content collections are superuser-only, §10). The
importer signs in at `POST /api/collections/_superusers/auth-with-password`; credentials
come from the environment, never from the repo.

**Removed stale data file:** `data/titles.json` is deleted — the title concept was renamed
to `packs` and its metadata now lives in the packs seed migration. `data/works.json` never
existed in this repo. The only importer input is `data/*-questions.json`.

---

## 12. Verification actually run (2026-12-28, PocketBase 0.40.6)

1. `pocketbase migrate up` on an **empty** data dir → all 8 migrations applied in order.
2. Collections present = `users` + the 7 app collections; dropped names
   (`titles`, `seasons`, `episodes`, `game_turns`, `game_turn_questions`, `works`)
   absent; `game_sessions` and `game_results` carry the `deck` relation.
3. Seed state: 4 packs · 35 tags (pack 4, season 10, topic 15, difficulty 3, format 2,
   genre 1) · 4 system decks · 23 deck_slots · 0 questions.
4. Importer run 1 → 822 questions created; run 2 → 822 unchanged, 0 created.
5. `friends-s3` resolves to parent `friends`; MC 3 options → 400 from the hook,
   MC 4 options → 200, open options null → 200.
6. Filter counts (table in §7) measured against the imported bank, including the `?=`
   pitfall returning 0.
7. `--clean` path: deleted 822, re-created 822, DB back to 822 questions; broken bank
   under `--clean` aborts before delete (still 822).
8. `--pack` + `--data-dir` → new `newshow` pack created with slug-derived name and a
   `pack` tag relation; existing packs untouched.
9. Guest reads public content and sees only the 4 system decks; guest writes rejected.

---

## 13. Open decisions

1. **System decks live in the DB** (seeded, `is_system = true`), not in code — editable in
   the PocketBase admin without a deploy.
2. **Sign-in is PocketBase email + password** (the stock `users` collection is open for
   registration). Magic link / OAuth would only change the `users` collection.
3. **Pack-scoped season/episode tag names** (`friends-s3`, `friends-s1e5`); topic / genre /
   theme tags are shared across packs.
4. **Question colour is not stored** anymore — the UI derives card colour from the slot.
   The JSON bank's `color` field is ignored by the importer.
5. **Auth is not wired into the Nuxt app yet** — rules are in place, the client work comes
   with the auth/app wiring cards.

---

## 14. App wiring — `useQuestions()` (card `t_f610ec77@deckless-games`)

The Nuxt app's `app/composables/useQuestions.ts` reads the bank from PocketBase
instead of globbing the JSON files. Reads only — both collections are
public-read, so no auth is involved:

```
GET /api/collections/tags/records      ?fields=id,name,category,label            (paged, 500)
GET /api/collections/questions/records ?fields=id,external_id,question,answer,type,options,pack,tags,season_number,episode_number,episode_name (paged, 500)
```

`layers/trivia/app/utils/question-records.ts` maps a `questions` row to the
app's `Question`: `id` = `external_id` (fallback row id), `tags` = the tag ids
resolved to `tags.name` (dangling ids dropped), `difficulty` = the
`easy|medium|hard` tag (default `medium`), `options` only kept for
`multiple-choice`, and the display-only `season_number`, `episode_number`,
`episode_name` fields mapped through (0/blank → null). `layers/trivia/app/utils/question-bank-source.ts` does the
paging (`perPage=500` until the last page) and the load orchestration.

- **Caching** — `useAsyncData` ('gg-question-bank-load') makes SSR wait for the
  bank and serialises it in the payload; the shared `useState`
  ('gg-question-bank') is what every `useQuestions()` caller reads, so the bank
  is fetched once per app load and not refetched on navigation.
- **Filtering** — in memory, because the engines filter per slot on every
  settings change (forecast counts, pool sizes). `filterQuestions({ pack, tags,
  difficulty, type })`: `pack` matches the pack tag (`friends`) every question
  of that pack carries; `tags` keeps the existing AND-across-categories /
  OR-within-category rule from `question-tags.ts` (so `['friends','friends-s3','hard']`
  and `['friends','bbt']` both behave as before).
- **Offline fallback** — if PocketBase is unreachable or the questions
  collection is empty, the bundled `data/*-questions.json` bank is imported
  lazily and the game stays playable: `source: 'fallback'` and a `warning`
  say why. If both fail, `error` is set and `reload()` retries.
- **UI states** — `card-reading.vue` paints `LOADING QUESTIONS...` while
  `loading`, `QUESTIONS UNAVAILABLE` + `TRY AGAIN` on a fatal `error`, and an
  `OFFLINE QUESTION BANK — POCKETBASE UNAVAILABLE` note on the `warning`
  (detail in the `title`). `/game/[id]` (multiple-choice) does the same around
  its deal.

Measured against the local PocketBase 0.40.6 instance with the 1,180-question
Friends bank imported: SSR HTML of `/game/clever-decks` renders the deck picker
from PocketBase; with PocketBase stopped the same URL renders the offline
warning and still deals; the dealt card shows a real Friends question.

---

## 15. Verification — session wiring (`t_b3afbd6e@deckless-games`)

Unit tier — `tests/unit/session-records.test.ts` (26), `tests/unit/use-game-sessions.test.ts`
(16), `tests/unit/card-reading-sessions.test.ts` (6: deal → POST, pick/reveal/mark → PATCHes,
SEE FINAL SCORE → finish + result, EXIT → abandoned, free-play deal, resume from
`?session=<id>`, the two resume-failure notes), `tests/unit/landing-sessions.test.ts` (4:
CONTINUE link, GAME HISTORY row, guest sees neither, signed-in player with nothing sees
neither). Full unit suite: 30 files, 474 tests green.

Live stack — fresh PocketBase 0.40.6 data dir (`migrate up` applied all 10 migrations
incl. `1798560000_game_sessions_state_field.js`; `migrate down 1` removes `state`,
`migrate up` re-adds it), 1,180 Friends questions imported, the app built and served
against it, then a scripted walk over the real routes:

| step | measured |
|---|---|
| register a user (via `/api/auth/register`) | 200 + `pb_auth` cookie |
| guest `GET /api/sessions` | 401 |
| `POST /api/sessions` (deck reference `friends-6`) | 200, record id; `deck` = the decks record id `k1vhmo8hsr7gdu1`, `owner` = caller |
| stored row | `state.v=1`, 2 cards, the card-2 mark `correct`; pointers `1/1/2`; `slot_config.slotTitles[0] = "Season 1"`; players `[{Alice,#F44336},{Bob,#2196F3}]` |
| `GET /api/sessions?status=playing` | 1 light row (`deckName`, `gameType`, `currentTurn`, `turnsPlanned`, seats — no `state`) |
| `PATCH /api/sessions/:id` (turn 2) | 200, `current_turn 2 / reader_index 2 / current_question_index 2`, snapshot rewritten |
| `GET /api/sessions/:id` | 200, record incl. the snapshot |
| `PATCH` without `started_at` | 400 |
| `PATCH` with an unknown deck reference | 200, the existing `deck` relation kept |
| another account's `GET` / `PATCH` / list | 404 / 404 / 0 rows |
| `POST /api/sessions/:id/finish` | 200; session `finished` + `finished_at`; result row with `turnsPlayed 2`, `correct 1`, seat tally |
| finished game on `?status=playing` | 0 rows (it left the CONTINUE list) |
| `GET /api/results` | 1 history row (`sessionId`, `correct`, seats) |
| finish a second time | still 1 result row, updated (unique (session) upsert) |
| PocketBase direct | 1 `game_sessions` row + 1 `game_results` row for the account; the session row carries `state` |
| a second game PATCHed `abandoned` | 200; 0 rows on `?status=playing`; 2 rows on `?status=all` |
| a 50 × 10 snapshot (500 entries) | 200 — 33,258 bytes of snapshot accepted by the 256 KB column |
| out-of-range body (`questions_per_card 999`, `reader_index 0`, `answerer_index 99`, `current_turn -4`, `current_question_index 75`, `difficulty extreme`, `status nope`) | 200 — clamped to 50 / 1 / 6 / 1 / 50 / all / playing |
| `DELETE /api/sessions/:id` | 200; the result row cascaded away; deleting again → 404 |
| SSR `/` as a guest | 200, menu only (no CONTINUE / HISTORY sections); `/game/clever-decks` → 302 `/login` |

46/46 checks passed. What was **not** run: an in-browser click-through (the browser tool
is unavailable in this unattended session) — the page-level behaviour is covered by the
`mountSuspended` page tests above (real page component, real engine, real question bank,
only `/api/sessions`+`/api/results` faked).
