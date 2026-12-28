# PocketBase schema review — guy-games

**Card:** `t_7eaaf544@guy-games` · **Date:** 2026-12-28 · **Author:** grunter
**Verified against:** PocketBase **0.40.6** (real instance, real import, 38/38 checks — see §12)

The schema below is not a sketch: it is the migration that ships in this repo
(`pocketbase/pb_migrations/1798453000_collections_schema.js`) plus the importer
(`scripts/pocketbase-import.mjs`), both already run against a clean PocketBase
instance with the 822-question Friends bank loaded.

**Batman's correction is honoured in full:** `tags` is its own collection and
`questions.tags` is a **many-to-many relation** — no JSON array of tags on a
question, no string-encoded tag filters on a deck slot. The only JSON left in
the schema is listed and justified in §2.

---

## 1. What changes versus today

| Today | In PocketBase |
|---|---|
| `data/friends-questions.json`, `tags: string[]` per question | `questions` rows + `tags` rows + `questions.tags` multi-relation |
| Series/season/episode implicit in tag strings | `titles` → `seasons` → `episodes` collections; question links to them |
| `difficulty` / `type` folded into tags by `questionTags()` | real columns **and** real tag rows (both written by the importer) |
| Decks in localStorage, slot filters as `string[][]` | `decks` + `deck_slots` with `deck_slots.tags` relations |
| Game session in memory only | `game_sessions` + `game_turns` + `game_turn_questions` (+ `game_results` summary) |
| No users | PocketBase `users` auth collection (already exists, default rules kept) |
| System decks hard-coded in `card-reading-settings.ts` | seeded as `decks` rows with `is_system = true` |

---

## 2. The design rules (the anti-mess contract)

1. **Anything you filter, sort, join, count or page must be a column or a
   relation.** JSON is allowed only for opaque payloads that are never
   queried:
   - `questions.options` — the ordered multiple-choice answers (a payload, not a vocabulary),
   - `decks.players` / `game_sessions.players` / `game_results.players` — the seat
     snapshot `[{name, colour}]` (never queried, order is meaningful),
   - `game_sessions.slot_config` — the slot strip frozen at deal time so a
     later deck edit cannot change a game in progress.
   Nothing else is JSON. No tag, no category, no filter, no seat count.
2. **One filter vocabulary.** Every value a deck slot can filter on is a row in
   `tags`: series, season, episode, difficulty, format, genre, theme, topic.
   Tag `name` is a globally unique slug — the thing the app already stores in
   `slotTags`, so the existing filter semantics carry over unchanged (§10.2).
3. **Content structure is real structure.** `titles` (TV show, movie or book) →
   `seasons` → `episodes`. Episode name/number/season number are columns on
   rows, not text tags. A question points at its title (required) and at its
   season/episode when the bank knows them.
4. **Ordinals are 1-based.** PocketBase `required` number fields reject `0`
   (zero is the Go zero value), so every ordinal — slot position, seat index,
   turn number, question position — is `1..N` with `min: 1`. The app's arrays
   are 0-based; the client maps `position ↔ arrayIndex + 1`. This is the one
   convention that must be respected everywhere.
5. **Cascade direction follows ownership.** A title owns its seasons, a season
   its episodes, a deck its slots, a session its turns/turn-questions/result.
   A question is **never** deleted because a title was deleted
   (`cascadeDelete: false` — PocketBase blanks the reference instead), and a
   session survives its deck being deleted (the deck reference is blanked, the
   snapshot in `slot_config`/`deck_name` keeps the game readable).
6. **Rules do the access control.** Content is public-read/superuser-write;
   player data is owner-only via `@request.auth.id` (§9). No custom hooks, no
   server middleware needed.

---

## 3. Collection map — 11 collections + `users`

| # | collection | what it is | key relations |
|---|---|---|---|
| 1 | `tags` | the whole filter vocabulary | `parent` → tags |
| 2 | `titles` | a TV show, movie or book | `filter_tag`, `genres`, `themes` → tags |
| 3 | `seasons` | one TV season | `title` → titles, `filter_tag` → tags |
| 4 | `episodes` | one TV episode | `title`, `season`, `filter_tag` |
| 5 | `questions` | the bank | `title` (req), `season`, `episode`, **`tags` (multi)** |
| 6 | `decks` | a saved deck configuration | `owner` → users |
| 7 | `deck_slots` | one question slot of a deck | `deck` → decks, `tags` → tags (multi) |
| 8 | `game_sessions` | a game run, in progress or finished | `owner` → users, `deck` → decks |
| 9 | `game_turns` | one card = one turn | `session` → game_sessions |
| 10 | `game_turn_questions` | the X questions on a turn's card + marks | `turn` → game_turns, `question` → questions |
| 11 | `game_results` | finished-game summary row (history list) | `session`, `owner`, `deck` |
| — | `users` | PocketBase auth collection (ships with PB) | — |

```
tags ──< titles.genres / themes / filter_tag
tags <── seasons.filter_tag        titles ──< seasons ──< episodes
tags <── episodes.filter_tag       titles ──< episodes
tags <── questions.tags            questions >── titles / seasons / episodes

users ──< decks ──< deck_slots ──> tags
users ──< game_sessions ──< game_turns ──< game_turn_questions ──> questions
users ──< game_results >── game_sessions
```

---

## 4. Field definitions

Rendered straight off the running instance (so it cannot drift from the
migration). `autodate` fields `created`/`updated` exist on every collection and
are omitted.

### `tags`

| field | type | required | notes |
|---|---|---|---|
| `name` | text(64) | yes | Canonical filter key (lowercase slug), e.g. friends / friends-season-1 / hard |
| `label` | text(80) | no | Display label, e.g. Season 1 |
| `category` | select[series \| season \| episode \| difficulty \| format \| genre \| theme \| topic] | yes |  |
| `content_type` | select[tv \| movie \| book \| any] | yes | Which kind of content the tag applies to |
| `parent` | relation → tags | no | Hierarchy: season -> series, episode -> season |

Indexes:
```sql
CREATE UNIQUE INDEX `idx_tags_name` ON `tags` (`name`)
```

Rules: list `public` · view `public` · create `superuser only` · update `superuser only` · delete `superuser only`

### `titles`

| field | type | required | notes |
|---|---|---|---|
| `name` | text(120) | yes |  |
| `slug` | text(80) | yes |  |
| `content_type` | select[tv \| movie \| book] | yes |  |
| `year` | number int | no |  |
| `description` | text(2000) | no |  |
| `filter_tag` | relation → tags | no | The filter tag that identifies this title, e.g. friends |
| `genres` | relation → tags (multi, maxSelect 999) | no |  |
| `themes` | relation → tags (multi, maxSelect 999) | no |  |

Indexes:
```sql
CREATE UNIQUE INDEX `idx_titles_slug` ON `titles` (`slug`)
```

Rules: list `public` · view `public` · create `superuser only` · update `superuser only` · delete `superuser only`

### `seasons`

| field | type | required | notes |
|---|---|---|---|
| `title` | relation → titles, cascade delete | yes |  |
| `number` | number int | yes |  |
| `name` | text(120) | no |  |
| `filter_tag` | relation → tags | no | The filter tag for this season, e.g. friends-season-1 |

Indexes:
```sql
CREATE UNIQUE INDEX `idx_seasons_title_number` ON `seasons` (`title`, `number`)
```

Rules: list `public` · view `public` · create `superuser only` · update `superuser only` · delete `superuser only`

### `episodes`

| field | type | required | notes |
|---|---|---|---|
| `title` | relation → titles, cascade delete | yes |  |
| `season` | relation → seasons, cascade delete | yes |  |
| `number` | number int | yes |  |
| `name` | text(200) | yes |  |
| `air_date` | date | no |  |
| `filter_tag` | relation → tags | no | The filter tag for this episode, e.g. friends-s01e05 |

Indexes:
```sql
CREATE UNIQUE INDEX `idx_episodes_season_number` ON `episodes` (`season`, `number`)
```

Rules: list `public` · view `public` · create `superuser only` · update `superuser only` · delete `superuser only`

### `questions`

| field | type | required | notes |
|---|---|---|---|
| `external_id` | text(64) | yes | Source id from the JSON bank (friends-001) — import upsert key |
| `question` | text(500) | yes |  |
| `answer` | text(500) | yes |  |
| `difficulty` | select[easy \| medium \| hard] | yes |  |
| `type` | select[open \| multiple-choice] | yes |  |
| `options` | json(2000) | no | Multiple-choice answer options, ordered; null for open questions |
| `title` | relation → titles | yes |  |
| `season` | relation → seasons | no |  |
| `episode` | relation → episodes | no |  |
| `tags` | relation → tags (multi, maxSelect 999) | no | Every tag this question answers to, difficulty + format included |
| `colour` | text(9) | no | Legacy per-question UI accent from the JSON bank |

Indexes:
```sql
CREATE UNIQUE INDEX `idx_questions_external_id` ON `questions` (`external_id`)
CREATE INDEX `idx_questions_title` ON `questions` (`title`)
CREATE INDEX `idx_questions_season` ON `questions` (`season`)
CREATE INDEX `idx_questions_episode` ON `questions` (`episode`)
```

Rules: list `public` · view `public` · create `superuser only` · update `superuser only` · delete `superuser only`

### `decks`

| field | type | required | notes |
|---|---|---|---|
| `owner` | relation → users, cascade delete | no | Null for shipped system decks |
| `slug` | text(80) | no | Legacy/localStorage id, e.g. friends-6 or custom-my-deck |
| `name` | text(60) | yes |  |
| `description` | text(200) | no |  |
| `mode` | select[card-reading \| multiple-choice] | yes |  |
| `game_type` | select[one-for-one \| free-play] | yes |  |
| `questions_per_card` | number int | yes |  |
| `turns` | number int | yes |  |
| `difficulty` | select[all \| easy \| medium \| hard] | yes |  |
| `player_mode` | select[solo \| group] | yes |  |
| `player_count` | number int | yes |  |
| `player_order` | select[default \| ascending \| descending] | yes |  |
| `players` | json(2000) | no | Seat snapshot: [{name, colour}] |
| `is_system` | bool | no | Shipped default deck — readable by all, editable by none |

Indexes:
```sql
CREATE UNIQUE INDEX `idx_decks_slug` ON `decks` (`slug`) WHERE `slug` != ''
CREATE INDEX `idx_decks_owner` ON `decks` (`owner`)
```

Rules: list `is_system = true || (@request.auth.id != "" && owner = @request.auth.id)` · view `is_system = true || (@request.auth.id != "" && owner = @request.auth.id)` · create `@request.auth.id != "" && owner = @request.auth.id` · update `@request.auth.id != "" && owner = @request.auth.id` · delete `@request.auth.id != "" && owner = @request.auth.id`

### `deck_slots`

| field | type | required | notes |
|---|---|---|---|
| `deck` | relation → decks, cascade delete | yes |  |
| `position` | number int | yes | 1-based slot number (slot 1 = Q1) |
| `colour` | text(9) | yes |  |
| `title` | text(30) | no | Optional slot label (a label only, never a filter) |
| `tags` | relation → tags (multi, maxSelect 999) | no | AND filter for the slot; empty = any question |

Indexes:
```sql
CREATE UNIQUE INDEX `idx_deck_slots_deck_position` ON `deck_slots` (`deck`, `position`)
CREATE INDEX `idx_deck_slots_deck` ON `deck_slots` (`deck`)
```

Rules: list `deck.is_system = true || (@request.auth.id != "" && deck.owner = @request.auth.id)` · view `deck.is_system = true || (@request.auth.id != "" && deck.owner = @request.auth.id)` · create `@request.auth.id != "" && deck.owner = @request.auth.id` · update `@request.auth.id != "" && deck.owner = @request.auth.id` · delete `@request.auth.id != "" && deck.owner = @request.auth.id`

### `game_sessions`

| field | type | required | notes |
|---|---|---|---|
| `owner` | relation → users, cascade delete | no |  |
| `deck` | relation → decks | no |  |
| `deck_name` | text(60) | no |  |
| `game_type` | select[one-for-one \| free-play] | yes |  |
| `status` | select[playing \| finished \| abandoned] | yes |  |
| `questions_per_card` | number int | yes |  |
| `turns_planned` | number int | yes |  |
| `difficulty` | select[all \| easy \| medium \| hard] | yes |  |
| `slot_config` | json(5000) | no | Frozen slot colours/titles/tag ids at deal time |
| `players` | json(2000) | no | Seats snapshot: [{name, colour}] |
| `player_order` | select[default \| ascending \| descending] | yes |  |
| `reader_mode` | select[rotate \| stay] | yes |  |
| `reader_index` | number int | yes | 1-based seat of the current reader |
| `answerer_index` | number int | yes | 1-based seat of the current answerer (Free Play) |
| `current_turn` | number int | yes | Resume pointer: 1-based turn in play |
| `current_question_index` | number int | yes | 1-based question on the current card (Free Play) |
| `started_at` | date | yes |  |
| `finished_at` | date | no |  |

Indexes:
```sql
CREATE INDEX `idx_game_sessions_owner_status` ON `game_sessions` (`owner`, `status`)
```

Rules: list `@request.auth.id != "" && owner = @request.auth.id` · view `@request.auth.id != "" && owner = @request.auth.id` · create `@request.auth.id != "" && owner = @request.auth.id` · update `@request.auth.id != "" && owner = @request.auth.id` · delete `@request.auth.id != "" && owner = @request.auth.id`

### `game_turns`

| field | type | required | notes |
|---|---|---|---|
| `session` | relation → game_sessions, cascade delete | yes |  |
| `turn_number` | number int | yes |  |
| `reader_index` | number int | yes | 1-based seat who reads this card |
| `picked_position` | number int | no | 1-based slot picked off this card (one-for-one), null until picked |

Indexes:
```sql
CREATE UNIQUE INDEX `idx_game_turns_session_turn` ON `game_turns` (`session`, `turn_number`)
```

Rules: list `@request.auth.id != "" && session.owner = @request.auth.id` · view `@request.auth.id != "" && session.owner = @request.auth.id` · create `@request.auth.id != "" && session.owner = @request.auth.id` · update `@request.auth.id != "" && session.owner = @request.auth.id` · delete `@request.auth.id != "" && session.owner = @request.auth.id`

### `game_turn_questions`

| field | type | required | notes |
|---|---|---|---|
| `turn` | relation → game_turns, cascade delete | yes |  |
| `position` | number int | yes | 1-based slot on the card |
| `question` | relation → questions | yes |  |
| `revealed` | bool | no |  |
| `answer_state` | select[unanswered \| correct \| incorrect] | yes |  |
| `answered_by` | number int | no | 1-based seat of the player who answered (Free Play) |

Indexes:
```sql
CREATE UNIQUE INDEX `idx_gtq_turn_position` ON `game_turn_questions` (`turn`, `position`)
CREATE INDEX `idx_gtq_question` ON `game_turn_questions` (`question`)
```

Rules: list `@request.auth.id != "" && turn.session.owner = @request.auth.id` · view `@request.auth.id != "" && turn.session.owner = @request.auth.id` · create `@request.auth.id != "" && turn.session.owner = @request.auth.id` · update `@request.auth.id != "" && turn.session.owner = @request.auth.id` · delete `@request.auth.id != "" && turn.session.owner = @request.auth.id`

### `game_results`

| field | type | required | notes |
|---|---|---|---|
| `session` | relation → game_sessions, cascade delete | yes |  |
| `owner` | relation → users, cascade delete | no |  |
| `deck` | relation → decks | no |  |
| `deck_name` | text(60) | no |  |
| `game_type` | select[one-for-one \| free-play] | yes |  |
| `started_at` | date | yes |  |
| `finished_at` | date | yes |  |
| `duration_seconds` | number int | no |  |
| `turns_played` | number int | no |  |
| `questions_played` | number int | no |  |
| `correct` | number int | no |  |
| `wrong` | number int | no |  |
| `unanswered` | number int | no |  |
| `players` | json(2000) | no | Per-seat tally snapshot: [{name, colour, asked, correct, wrong}] |

Indexes:
```sql
CREATE UNIQUE INDEX `idx_game_results_session` ON `game_results` (`session`)
CREATE INDEX `idx_game_results_owner` ON `game_results` (`owner`)
```

Rules: list `@request.auth.id != "" && owner = @request.auth.id` · view `@request.auth.id != "" && owner = @request.auth.id` · create `@request.auth.id != "" && owner = @request.auth.id` · update `@request.auth.id != "" && owner = @request.auth.id` · delete `@request.auth.id != "" && owner = @request.auth.id`

---

## 5. The `tags` collection in detail

| field | purpose |
|---|---|
| `name` | canonical filter key, lowercase slug, **globally unique index** — `friends`, `friends-season-1`, `friends-s01e05`, `muggles`, `hard`, `multiple-choice` |
| `label` | display string — `Friends`, `Season 1`, `Muggles` |
| `category` | `series \| season \| episode \| difficulty \| format \| genre \| theme \| topic` — the axis the app's AND/OR filter groups by |
| `content_type` | `tv \| movie \| book \| any` — which content the tag applies to (`any` for the shared vocabularies: difficulty, format, topics, genres) |
| `parent` | self-relation for hierarchy: `season → series`, `episode → season`; `null` for series/genre/theme/topic/difficulty/format |

**Naming convention** (import derives these):

| category | `name` | `label` | `parent` | example |
|---|---|---|---|---|
| series | title slug | title name | — | `friends` |
| season | `<slug>-season-<n>` | `Season <n>` | series tag | `friends-season-3` |
| episode | `<slug>-s<season>e<episode>`, 2-digit zero-padded → `friends-s01e05` | episode name | season tag | `friends-s01e05` |
| genre / theme / topic | plain slug | Title Case | — | `sitcom`, `muggles`, `family` |
| difficulty | `easy` \| `medium` \| `hard` | `Easy` … | — | `hard` |
| format | `open` \| `multiple-choice` | `Open` … | — | `multiple-choice` |

**Why season names are prefixed by the title slug:** in a multi-series bank a
bare `season 1` is ambiguous, and the app's filter speaks tag names. Scoping
the season tag to the series keeps `name` globally unique *and* makes the
hierarchy explicit, so a slot filter can say `[friends-season-3, hard]`
instead of relying on the coincidence of two categories lining up. Final
design: the **genre/theme/topic** vocabulary is deliberately shared across
titles (one `family` tag for every show that has family questions); series,
season and episode tags are scoped.

Two big structural tags in one place: `titles.filter_tag` points at the series
tag so a title ↔ tag lookup is explicit, and `titles.genres` / `titles.themes`
hold the title-level `genre`/`theme` tags — Batman's "Harry Potter → muggles,
magical potions, magical creatures" is exactly
`titles(themes) = [muggles, magical-potions, magical-creatures]`, while a
question carries the topic/theme tags it actually tests.

For the Friends bank the importer creates **32 tag rows**: 1 series,
10 seasons, 15 topics, 3 difficulty, 2 format, 1 genre (`sitcom`, from
`data/titles.json`).

---

## 6. The `questions` collection in detail

| field | why |
|---|---|
| `external_id` (text, unique) | the JSON bank's `id` (`friends-001`). Import upsert key, and the client keeps using it as `Question.id` so every existing deck/session reference survives. |
| `question` / `answer` | text, required |
| `difficulty` (`easy\|medium\|hard`) + `type` (`open\|multiple-choice`) | the question's own rating/format as typed columns (needed for quota, sorting, options nullability) |
| `options` (json) | multiple-choice payload, `null` for open questions |
| `title` (relation, required) | which work this question is from |
| `season` / `episode` (relations, optional) | TV position; `season` is set whenever `episode` is, so grouping by season never needs the episode join |
| `tags` (**relation → tags, multi**) | every tag the question answers to: its series, its season/episode, its topics/themes, **plus its difficulty and format tags** |
| `colour` (text, optional) | kept from the JSON bank (`#4CAF50`) so the import is lossless; a legacy UI hint — drop it once the UI derives colour from the slot |

**Why difficulty and format are also tag rows.** The app treats them as tags
(`["friends", "hard", "multiple-choice"]` is one filter expression), and the
whole point of the correction is that a filterable value is a row, not a
string in a blob. So the importer writes *both*: the column is the question's
own rating, the tag row makes it filterable through the single tag filter.
They are written together by one writer (the importer) — nothing else edits
them, so they cannot drift.

**Filtering the bank by a slot's tag list** (this is the part with a trap):

PocketBase applies every condition on a multi-relation to the **same** related
record, so `tags.name ?= 'friends' && tags.name ?= 'hard'` is unsatisfiable and
returns **0** rows. The AND-across-tags filter must use `~` against the tag
**ids**:

```
# slot wants [friends, friends-season-3, multiple-choice]
?filter=tags ~ '<friends-id>' && tags ~ '<friends-season-3-id>' && tags ~ '<multiple-choice-id>'
# OR within a category:
?filter=(tags ~ '<easy-id>' || tags ~ '<hard-id>') && tags ~ '<friends-id>'
```

Measured against the real import (§12): `friends + hard` → 301 (`json` 301),
`friends + season 3 + multiple-choice` → 11 (`json` 11),
`friends + season 1 + family` → 10 (`json` 10),
`(friends OR sitcom) AND hard` → 301,
`(easy OR hard) AND friends AND season 2` → 168 (`json` 168),
`weddings` → 61 (`json` 61). The `?=` form returns 0 — pinned in the smoke
check so nobody reinvents it.

Tag names resolve to ids once (§10.2), so the client's existing
"AND across categories, OR within a category" rule in
`layers/trivia/app/utils/question-tags.ts` maps 1:1 onto the filter string.

---

## 7. Decks and deck slots

`decks` holds the deck-level configuration — everything that is one value per
deck (`questions_per_card` = X, `turns` = N, `difficulty`, `mode`,
`game_type`, `player_mode`, `player_count`, `player_order`, `players`
snapshot, `is_system`, `owner`, `slug`). `deck_slots` holds one row per
question slot — the per-slot `colour`, the optional `title` label and **the
slot's tag filter as relations**.

Why a child collection instead of `slotTags: string[][]`: a slot filter is a
set of tag references, so it belongs in the same relational vocabulary as the
questions; the per-slot colour and label ride in the same row, so reordering a
slot (which the setup screen already does by drag-and-drop) is a `position`
swap rather than three parallel arrays staying in sync. `unique (deck,
position)` keeps that honest.

- `slug` carries the current client ids (`friends-6`, `custom-my-deck`) so the
  localStorage → DB migration in §11 resolves by slug, not by name.
- `is_system = true` + `owner = null` marks the four shipped decks
  (`friends-6`, `friends-10`, `mixed-6`, `friends-trivia-mc`); the read rule
  lets anyone see them and the write rules make them read-only for non-superusers.
  The importer seeds all four with 23 slots (6 + 10 + 6 + 1).

## 8. Playing a game — sessions, turns, questions, results

| collection | holds | resumability |
|---|---|---|
| `game_sessions` | one game run: type, status, X/N/difficulty, `slot_config` + `players` snapshots, `reader_mode`, pointers `current_turn`, `current_question_index`, `reader_index`, `answerer_index`, `started_at`/`finished_at` | a single row update is enough to resume: read the pointers, fetch the turns |
| `game_turns` | one card = one turn: `turn_number` (1..N), `reader_index` (who reads this card), `picked_position` (the ONE slot picked in one-for-one) | all N turns are written at deal time, so resume never re-deals |
| `game_turn_questions` | the X questions dealt on that turn's card, in slot order: `position`, `question`, `revealed`, `answer_state`, `answered_by` (Free Play's per-question answerer) | per-question marks, editable |
| `game_results` | the finished game's summary row: duration, turns/questions played, correct/wrong/unanswered, per-seat tallies | history list is one query, no joins |

Write order at deal time: `game_sessions` → N × `game_turns` → (X × turn)
`game_turn_questions`. During play: `game_turn_questions` for marks/reveals,
`game_turns.picked_position` when a question is picked, `game_sessions`
pointers on each turn change. On finish: `game_sessions.status = 'finished'` +
`finished_at`, then the `game_results` row.

Seat indices are `1..6` and refer to the `players` snapshot order — a seat is
a position at the table, not a user account (a table has one signed-in owner
and up to six names, which is how the game already works).

## 9. Access rules

| collection | list / view | create / update / delete |
|---|---|---|
| `users` | `id = @request.auth.id` (PB default) | own record (PB default); registration open |
| `tags`, `titles`, `seasons`, `episodes`, `questions` | public | superuser only (`null`) — content is written by the importer |
| `decks` | `is_system = true \|\| (@request.auth.id != "" && owner = @request.auth.id)` | `@request.auth.id != "" && owner = @request.auth.id` |
| `deck_slots` | `deck.is_system = true \|\| (@request.auth.id != "" && deck.owner = @request.auth.id)` | `@request.auth.id != "" && deck.owner = @request.auth.id` |
| `game_sessions`, `game_results` | `@request.auth.id != "" && owner = @request.auth.id` | same |
| `game_turns` | `@request.auth.id != "" && session.owner = @request.auth.id` | same |
| `game_turn_questions` | `@request.auth.id != "" && turn.session.owner = @request.auth.id` | same |

The `@request.auth.id != ""` guard matters: without it an unauthenticated
request has `@request.auth.id = ""`, which would match records whose owner
relation is empty (the system decks). Verified: a signed-out client reads the
4 system decks and 822 questions, gets `400` trying to create a deck, and an
empty session list; a second signed-in user gets `404` on the first user's
deck, slot and session, and sees zero of their turns.

Guests stay local. Until sign-in ships, the app keeps decks in localStorage
and sessions in memory — exactly what it does today — and the DB side is only
exercised once someone is signed in. That is the phase boundary in §11.

## 10. Data flow

### 10.1 Into the DB — the importer

```
PB_URL=http://127.0.0.1:8090 \
PB_SUPERUSER_EMAIL=admin@… PB_SUPERUSER_PASSWORD=… \
node scripts/pocketbase-import.mjs            # [--data-dir data] [--dry-run]
```

1. Reads every `data/*-questions.json` (one file = one title; filename slug is
   the title slug). Optional `data/titles.json` supplies title metadata
   (`name`, `content_type: tv|movie|book`, `year`, `description`,
   `genres`, `themes`, `episodes: [{season, number, name}]`). Without metadata
   a bank is a TV title named after its slug.
2. Ensures the tag rows: series, one per season, one per episode, difficulty,
   format, and one per remaining tag (topic, or genre/theme when the title
   metadata declares it). Seasons are also created in `seasons`; episodes and
   their tags only when the bank's metadata lists them (the Friends bank has
   seasons only — the episodes collection is ready and empty).
3. Upserts the `titles` row and wires `filter_tag`, `genres`, `themes`.
4. Upserts each question keyed on `external_id`, with `tags` as the
   many-to-many relation and `season`/`episode` set when known.
5. Seeds the four system decks + their `deck_slots`.

**Idempotent by construction**: tag by `name`, title by `slug`, season by
(title, number), question by `external_id`, deck by `slug`, slot by
(deck, position). Measured: first run `questionsCreated: 822, tags: 32,
seasons: 10, titles: 1, decks: 4, slots: 23`; second run
`questionsCreated: 0, questionsUpdated: 822`, nothing else created, counts
unchanged. Safe to run on every deploy/CI.

Writes need a PocketBase superuser (the content collections are locked to
superuser, §9). The importer signs in with
`POST /api/collections/_superusers/auth-with-password`; credentials come from
the environment, never from the repo.

### 10.2 Out of the DB — reads

Reads go through one Nuxt server route per shape so components keep talking
their existing types (the `Question` interface in `app/types/game.ts` does not
change):

- `GET /api/collections/questions/records?perPage=500&sort=external_id&expand=tags,title,season,episode`
  → map to `Question`: `id ← external_id`, `tags ← expand.tags.map(t => t.name)`,
  `difficulty`/`type` as-is, `options`, `color ← colour`.
- `GET /api/collections/tags/records?perPage=500` → the tag picker/slot filter
  catalogue (category + label come from here now instead of
  `tagCategory()`'s regex guessing).
- A slot's filter (tag names) → ids via the cached tag list → the `~` filter
  of §6. `sort=@random` or a client-side shuffle can pick the dealt questions;
  the dealt rows are then pinned into the session.

`useQuestions()` keeps its signature; only its loader changes (fetch when
PocketBase is reachable, bundled JSON fallback when it is not, so the PWA
still works offline — the 822-question bank is ~450 KB).

### 10.3 Writes from the app

| user action | writes |
|---|---|
| save / copy / rename deck | `POST/PATCH decks` + `deck_slots` rows (1 per active slot) |
| deal a game (signed in) | `POST game_sessions` → N × `game_turns` → X × `game_turn_questions` per turn |
| pick / reveal / mark | `PATCH game_turn_questions` (+ `game_turns.picked_position`) |
| next turn / end turn (Free Play) | `PATCH game_sessions` pointers (`current_turn`, `reader_index`, `answerer_index`, `current_question_index`) |
| finish / exit | `PATCH game_sessions` (`status`, `finished_at`) + `POST game_results` |
| history screen | `GET game_results?filter=owner='…'&sort=-finished_at` |
| resume | `GET game_sessions?filter=owner='…' && status='playing'&sort=-updated` → turns → turn questions |

The whole session graph is a handful of small REST calls; PocketBase's
`/api/batch` can wrap the deal (1 session + N turns + N·X turn questions)
into one request if the round-trip count ever matters.

## 11. Migration plan — from JSON + localStorage to PocketBase

**Phase 0 — schema lands (this card, no app behaviour change).**
`pocketbase/pb_migrations/1798453000_collections_schema.js` +
`scripts/pocketbase-import.mjs` + `data/titles.json`. The app still reads the
JSON bank and localStorage. Deploy = run `pocketbase migrate up` then the
importer against the target instance.

**Phase 1 — content read from PocketBase.**
Add Nuxt server routes for questions/tags, switch `useQuestions()` to the
route, keep the bundled JSON as the offline/unreachable fallback. Slot filters
resolve tag names → ids through the tags catalogue and use the `~` filter.
No components change. Exit test: the bank screen, tag picker and deal produce
identical counts to today (the 5 filter cases in §12 are the regression
fixture).

**Phase 2 — users and decks.**
Turn on sign-in (users collection is already there). On first sign-in, import
the device's localStorage into the DB:

| localStorage key | destination |
|---|---|
| `guy-games:card-reading:decks` | one `decks` row (owner = user, `slug` = stored id, `createdAt`/`updatedAt` → `created`/`updated` timestamps) + one `deck_slots` row per active slot, `slotTags` strings mapped to tag ids |
| `guy-games:card-reading:presets` (legacy) | same path as `decks` — the existing `readCustomDecks()` migration already folds it in |
| `guy-games:card-reading:settings` | stays localStorage (table preferences, not user data) |
| active deck id | stays localStorage (device preference) |

The four system decks now come from the seeded `decks` rows; the hard-coded
`defaultCardReadingDecks()` array becomes the seeder's source only and is
removed once the DB deck list is live. Unknown tag names in an old deck's slot
filter (a tag that no longer exists) are dropped and reported to the user —
never silently widened to "any question".

**Phase 3 — sessions and history.**
Signed-in players deal games into `game_sessions` (deal-at-start so resume is
read-only), resume from `status = 'playing'`, finish into `game_results`.
Unsigned visitors keep the in-memory game (unchanged). Optional history screen
reads `game_results`.

**Rollback:** every phase is additive and flag-able (PB read behind a runtime
flag, guest path never removed), and content can be re-imported from the JSON
at any time because the JSON bank stays the source of truth for questions.

---

## 12. Verification actually run (2026-12-28, PocketBase 0.40.6)

1. `pocketbase migrate up` on an **empty** data dir → `Applied 1798453000_collections_schema.js`;
   `migrate down 1` → all 11 collections dropped; `migrate up` again → applied.
2. Importer, first run: `created: {"tags":32,"titles":1,"seasons":10,"episodes":0,"questionsCreated":822,"questionsUpdated":0,"decks":4,"slots":23}`.
3. Importer, second run: `{"tags":0,"titles":0,"seasons":0,"episodes":0,"questionsCreated":0,"questionsUpdated":822,"decks":0,"slots":0}`
   — idempotent, no duplicates.
4. 38-check smoke run against that instance — **38/38 passed**. Highlights:
   - row counts `questions 822 · tags 32 · titles 1 · seasons 10 · decks 4 · deck_slots 23`;
   - tag categories `series 1 · season 10 · topic 15 · difficulty 3 · format 2 · genre 1`;
   - `friends-season-3` expands to parent `friends`; title expands to `filter_tag = friends`, `genres = [sitcom]`;
   - a question's `tags` is a relation array of 15-char ids (6 tags on `friends-001`:
     friends, easy, open, friends-season-1, friendships, food);
   - filter parity against the JSON bank computed with the app's matching rule:
     301 / 11 / 10 / 11 / 61 / 168 all exact; `?=`-AND pitfall returns 0 as documented;
   - rules: guest reads 4 system decks + 822 questions, guest create → 400,
     guest sessions → 0 rows; second user → 404 on another's deck/slot/session, 0 turns;
   - lifecycle for a signed-in player: deck → slot (tag relations) →
     session → turn → 3 dealt questions → mark correct by seat 2 → resume read
     with expanded questions → finish → `game_results` row;
   - cascades: delete deck → its slots gone, session survives with a blank
     deck; delete session → turns, turn questions and result gone.

---

## 13. Decisions I made that Batman should confirm

1. **System decks live in the DB** (seeded, `is_system = true`), not in code —
   so deck configuration is editable in the PocketBase admin without a deploy.
   Flip side: the code array has to be retired in phase 2. Say the word if you
   want them to stay code-only.
2. **Sign-in is PocketBase email + password** (the default `users` collection
   is already open for registration). If you want magic-link/Google instead,
   only the `users` collection changes.
3. **Season/episode tags are title-scoped** (`friends-season-3`), topic/genre
   tags are shared (`family`, `sitcom`). That keeps `name` globally unique and
   is the one naming change the client must absorb in phase 1.
4. **`episodes` is empty for now** — the Friends bank only knows seasons. It
   fills as soon as a bank ships episode metadata (`data/titles.json`), which
   is also where a movie's themes/genres get declared.
5. **`questions.colour`** is carried over from the JSON as a legacy UI hint.
   Drop it if the UI should paint cards from the slot colour only.
6. **Auth is not built yet** (per the brief, "users: none yet"). The rules are
   in place; the client work is phase 2/3.
