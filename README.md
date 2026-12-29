# Deckless Card Bored Games

Can't see? No deck? No problem! — retro 8-bit game platform by **Gsquared**. Nuxt 4 PWA — mobile-first,
desktop gets the board-game layout.

Stack: Nuxt 4 · Nuxt UI 4 · Tailwind CSS 4 · `@vite-pwa/nuxt` · PocketBase JS SDK · TypeScript · Vitest.

## Run it

```bash
pnpm install

# one-off: dev admin credentials + root .env (idempotent; run BEFORE starting PocketBase)
bash scripts/dev-pb-setup.sh    # superuser admin@example.com / admin123 + .env

pnpm dev          # PocketBase on http://127.0.0.1:8090 + Nuxt on http://localhost:3000
```

`pnpm dev` boots both under `concurrently` — the PocketBase server (data dir
`pocketbase/pb_data`, migrations `pocketbase/pb_migrations`, hooks `pocketbase/pb_hooks`)
and Nuxt. One Ctrl+C stops both. PocketBase schema migrations are applied on start —
see `pocketbase/README.md`.

Already running PocketBase yourself? `pnpm dev:only` starts Nuxt alone.

Registration (`POST /api/auth/register`) creates users through the PocketBase
superuser, so `NUXT_POCKETBASE_ADMIN_EMAIL` / `NUXT_POCKETBASE_ADMIN_PASSWORD`
must be in the root `.env` AND the dev server restarted after writing it —
otherwise the route answers 503 "admin credentials are not configured".

## Test data (seed)

```bash
pnpm db:seed-test-data      # idempotent — safe to re-run after a wipe
```

Seeds a known player, deck and games against the running PocketBase
(superuser from `.env`, defaults `admin@example.com` / `admin123`):

| what | value |
|---|---|
| test player | `batman-test@guygames.local` / `TestPlayer123!` (regular user, `role = player`) |
| test admin | `batman-admin@guygames.local` / `TestAdmin123!` (`role = admin` — can open `/admin`) |
| Batman's admin account | `guy.meaker@gmail.com` (from `BATMAN_PB_ADMIN_EMAIL` in `.env`, password from `BATMAN_PB_ADMIN_PASSWORD`) — `role = admin`; created on first seed, promoted on re-seed |
| test deck | **Test Deck** — custom deck owned by the test player, 4 slots with mixed tag filters (Season 1 / Multiple Choice / Open / any Friends) |
| game sessions | 1 in-progress card-reading (one-for-one, turn 2 of 3), 1 in-progress free-play (turn 2 of 3), 1 finished card-reading (all marks set) |
| game results | the finished session's `game_results` row — 2 correct, 1 wrong, 3 unanswered, per-seat tallies |

The script checks the 1,180 XLSX Friends questions and the 4 system decks are
present (run the migrations + import first) and builds the session snapshots
from real question `external_id`s, so the seeded in-progress games actually
resume in the app as `batman-test@guygames.local`.

## Admin area (`/admin`)

Signed-in users with `role = admin` get `/admin` (users, decks, questions,
games) — see `docs/admin-role.md`. Sign in as `batman-admin@guygames.local`
above, or as Batman's own account (`guy.meaker@gmail.com`), and open
http://localhost:3000/admin. Anonymous visitors are sent to `/login`;
signed-in players are bounced to `/` — the server re-checks the role in
PocketBase on every `/api/admin/*` call.

Idempotency keys: users by email, deck by slug `test-deck`, slots by
`(deck, position)`, sessions by owner + `deck_name` + deterministic `started_at`,
results by `session`. `pnpm db:clean-test-data` sweeps every `TEST-` / `test-`
row — that includes the test deck (its slug is `test-deck`), while the seeded
users and sessions stay; re-run the seed to rebuild the deck.

## Layout

```
app/
  app.vue                     UApp + NuxtLayout shell
  pages/index.vue             landing (retro title + game menu + CONTINUE GAME / GAME HISTORY)
  pages/game/[id].vue         play page (reads the games registry)
  pages/game/clever-decks.vue read-aloud mode: setup → play → results
  pages/admin.vue             behind-the-scenes admin (users, decks, questions, games)
  components/admin/           UsersPanel, DecksPanel, QuestionsPanel, GamesPanel
  components/landing/         HeroTitle, GameMenu, ResumeGames, GameHistory
  components/game/            GameCard, QuestionPrompt, AnswerList, ScoreBoard
  components/card-reading/    Setup, Card, Navigator, Scoreboard, SettingsPanel (read-aloud mode)
  components/ui/              PixelPanel (pixel-art border primitive)
  composables/useGame.ts      reactive session wrapper
  composables/useCardReading.ts  read-aloud session wrapper (free nav, marks)
  composables/useCardReadingSettings.ts  game-type settings (localStorage)
  composables/useGameSessions.ts  game sessions in PocketBase: persist, resume, results
  composables/useQuestions.ts question bank access — PocketBase-backed, JSON fallback
  layouts/default.vue         nav + CRT scanline shell
  plugins/pocketbase.client.ts  $pb PocketBase client
  utils/games.ts              games registry (feature-gated)
  types/game.ts               Card, Question, GameSession, GameSummary
  assets/css/main.css         Tailwind + Nuxt UI + retro palette tokens
data/friends-questions.json   Friends bank (1,180 questions from the XLSX dataset) — offline fallback
data/bbt-questions.json       The Big Bang Theory bank (1,395 questions from the XLSX dataset) — offline fallback; PocketBase's `questions` collection is the live bank
layers/core/                  shell layer: NavBar, auth stub
layers/trivia/                trivia layer: rules engine (auto-imported utils)
  app/utils/question-tags.ts       tag model: categories, AND-across/OR-within-slot matching, tag catalog
  app/utils/question-banks.ts      mixes every data/*-questions.json into one bank (offline fallback)
  app/utils/question-records.ts    maps PocketBase questions + tags records to Question[]
  app/utils/question-bank-source.ts  PocketBase reads (paged) + fallback orchestration
  app/utils/card-reading-settings.ts  game-type settings, slot colour + tag filters, decks (localStorage)
  app/utils/session-records.ts     game-session records ↔ live sessions (write payloads, resume, results)
server/api/                   auth, decks, sessions, results + pocketbase health routes (session PocketBase client)
server/api/admin/             admin routes: users, decks, questions, sessions, results (requireAdmin gate)
docs/admin-role.md            admin role, escalation guard, /admin page, admin API, seed details
themes/default/theme.json     skin: PWA colours + icon base
public/icons/                 generated retro PWA icons (scripts/generate-icons.mjs)
tests/unit, tests/integration, tests/e2e   vitest suites + tests/e2e/browser Playwright E2E
docs/e2e-browser-tests.md     browser E2E suite: stack launcher, specs, cleanup
```

## Question tags, slots and decks

- **Tags** — every question carries `tags: string[]` (e.g. `["friends","season 1"]`).
  `questionTags()` folds `difficulty` and `type` in too, so `hard` and
  `multiple-choice` work as tags. Categories: series (`friends`, `bbt`, `lotr`),
  `season N`, `episode N`, `easy|medium|hard`, `open|multiple-choice`, topic.
- **The bank** — `useQuestions()` loads the whole bank from PocketBase's
  `questions` collection (tags relation resolved through the `tags`
  collection), cached in Nuxt state, and filters in memory:
  `filterQuestions({ pack, tags, difficulty, type })` — `pack` matches the pack
  tag (`friends`); tags are AND across categories, OR within one. If PocketBase
  is unreachable the bundled `data/*-questions.json` bank is loaded lazily as
  an offline fallback (`source: 'fallback'` + `warning`); `loading`, `error`
  and `reload()` cover the UI states. See `pocketbase/README.md`.
- **Slot tag filters** — every question slot (Q1..QX) has a colour AND a tag
  filter. Matching is AND across categories and OR within one, so
  `friends + bbt + hard + multiple-choice` means hard MC from either series;
  an empty filter deals any question. Filters reorder with their colour
  (drag handle or the ^/v buttons).
- **Decks** — a deck is a named, described CONFIGURATION of the one game
  (Clever Decks): `{ id, name, description, mode, settings, isDefault,
  createdAt, updatedAt }`. `Friends Trivia 6`, `Friends Trivia 10`,
  `Mixed Trivia 6`, `Friends Trivia — Multiple Choice`, `The Big Bang Theory Trivia 6`,
  `The Big Bang Theory Trivia 10` and `The Big Bang Theory — Multiple Choice` ship as
  seeded system decks (the Friends ones also stay as code defaults)
  (`isDefault`) — they can be played or copied, never altered. The player saves
  their own decks to localStorage (`deckless-games:card-reading:decks`) and deletes
  them again; a legacy `guy-games:card-reading:presets` blob, or the pre-rename
  `guy-games:card-reading:decks` / `guy-games:card-reading:settings` keys, are
  migrated on first read. There is NO game-type step: the landing page shows one game, the
  setup screen opens straight on the deck cards (name, description, tags,
  player chip, settings cog, PLAY), and the list is filtered by TAG, search and
  sort (defaults-first / name / recently saved). `PLAY` deals with that deck's
  settings straight away. A deck's `mode` says which play page it opens —
  `card-reading` deals the read-aloud cards, `multiple-choice` hands over to
  the classic Friends trivia page (`/game/friends-trivia`), which is therefore
  reached as a deck rather than as a second game on the menu.
- **Players on the deck card** — every deck card carries a player chip (`👤 2
  PLAYERS`) showing the seat count that deck plays with. Tapping it opens the
  players overlay (separate from the settings cog, which is deck settings):
  a +/- seat stepper (1..6), a name per seat and a colour per seat (the same
  8-swatch palette the question slots use, plus a native colour input). Count,
  names and colours live in the deck's settings — `playerCount`, `playerNames`
  and `playerColours`, all `MAX_PLAYERS` long, `''` = unnamed — so they save
  with the deck, travel with it on PLAY, and a custom deck's SAVE writes them
  back into the deck. Saving players on a hard default detaches the table into
  a custom set-up (a default can never be altered).
- **Game sessions (PocketBase)** — a signed-in player's game is persisted as it
  is played: the deal creates a `game_sessions` row (`useGameSessions()` → `POST
  /api/sessions`), every change (card, pick, reveal, mark, reader/answerer
  switch) queues a `PATCH /api/sessions/:id` carrying the pointers + the resume
  snapshot, EXIT / NEW GAME asks `SAVE GAME?` (SAVE keeps it `playing`, DON'T
  SAVE marks it `abandoned`), and finishing writes the `game_results` row
  (`POST /api/sessions/:id/finish`). A deal mirrors its session id into the URL
  + localStorage so a refresh resumes the open game. A deck may hold several
  open games. The landing page lists the open games (CONTINUE GAME: `● OPEN`
  badge, RESUME → `/game/clever-decks?session=<id>`, DELETE to drop an open
  game) and the finished ones (GAME HISTORY: `■ CLOSED` badge). Mapping:
  `layers/trivia/app/utils/session-records.ts`; routes: `server/api/sessions/*`,
  `server/api/results/`; schema: `docs/pocketbase-schema.md` §9.1.

## Layers (features on/off)

`layers/<name>` are real Nuxt layers listed in `nuxt.config.ts` `extends`, built
from `LAYER_FLAGS`:

| Flag env | Layer | Holds |
|---|---|---|
| `GUY_GAMES_LAYER_CORE` | `layers/core` | NavBar, auth stub |
| `GUY_GAMES_LAYER_TRIVIA` | `layers/trivia` | trivia rules engine + card-reading engine |

```bash
GUY_GAMES_LAYER_TRIVIA=false pnpm build   # builds without the trivia engine
```

The flag is also copied into `runtimeConfig.public.features`, so the landing menu
hides the Clever Decks card and `/game/clever-decks` + `/game/friends-trivia`
404 when the layer is off. A layer's `~` alias points at the LAYER's srcDir — cross-layer imports go
by relative path.

## Skins

`themes/<skin>/theme.json` drives the PWA manifest (name, colours, orientation,
`icon_base`). Pick one at build time with `DEPLOYED_SKIN=<skin>` (default:
`default`). Bad colour values fail the build instead of shipping a white splash.
See `themes/default/README.md`.

## Env

| var | default | what |
|---|---|---|
| `NUXT_PUBLIC_POCKETBASE_URL` | `http://127.0.0.1:8090` | PocketBase base URL ($pb + server proxy stub) |
| `NUXT_POCKETBASE_ADMIN_EMAIL` | — | PocketBase superuser email (server-only; `/api/auth/register` creates users) |
| `NUXT_POCKETBASE_ADMIN_PASSWORD` | — | PocketBase superuser password (server-only; local dev default via `scripts/dev-pb-setup.sh`) |

## Gates

```bash
pnpm lint          # eslint (nuxt eslint config)
pnpm typecheck     # nuxt typecheck (vue-tsc)
pnpm test:unit     # vitest unit tier
pnpm test:integration # real PocketBase (auto-started if needed) — see docs/integration-testing.md
pnpm build         # production build
pnpm test:e2e      # e2e HTTP checks — needs a server: pnpm build && node .output/server/index.mjs
pnpm test:e2e:browser # Playwright browser E2E — self-contained stack (fresh PB + Nuxt) — see docs/e2e-browser-tests.md
pnpm pwa:icons     # regenerate PWA icons + favicon.svg
```
