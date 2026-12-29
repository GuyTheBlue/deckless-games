# Browser E2E tests — real Chrome, real Nuxt app, real PocketBase

`kanban:t_44072903@deckless-games` — layered on top of the 46 integration tests in
`tests/integration/` (which exercise the server handlers directly). The
browser tier drives the ACTUAL pages the player sees, with the real PocketBase
behind them.

## Run it

```bash
pnpm test:e2e:browser
```

One command starts everything and tears it down:

1. **Dedicated PocketBase** on `127.0.0.1:8190` with a FRESH data dir
   (`tests/e2e/.tmp/pb_data`, wiped on every start) — never the dev instance
   on 8090.
2. Superuser upserted (`admin@example.com` / `admin123`), migrations + hooks
   applied → schema, 4 packs, 35+ tags, **4 system decks**.
3. `scripts/pocketbase-import.mjs` → **1180 Friends + 1395 Big Bang Theory questions**
   from `data/friends-questions.json` + `data/bbt-questions.json` (real PB data, not the JSON fallback).
4. **Nuxt dev server** on `127.0.0.1:3100` with `NUXT_PUBLIC_POCKETBASE_URL`
   pointed at the test PocketBase, and `NUXT_POCKETBASE_ADMIN_*` set (register
   uses the superuser server-side).
5. Playwright runs the specs in real **Google Chrome** (`channel: 'chrome'` —
   Playwright 1.62+ no longer ships Chromium for macOS 13).
6. Teardown kills both processes and deletes `tests/e2e/.tmp`; every spec also
   cleans its own `test-e2e-<suite>-*@deckless-games.test` users + `TEST-E2E-` decks
   from PocketBase in `afterAll`.

`scripts/e2e-stack.mjs` is Playwright's `webServer` command. An already-running
stack on port 3100 is reused locally (`reuseExistingServer: !CI`) — CI always
gets a fresh one.

## Specs

| spec | what it proves |
|---|---|
| `tests/e2e/browser/auth.spec.ts` | Guard redirects (`/game/*`, `/account`, `/admin` → `/login?redirect=…`) · register through the form → cookie → `/api/auth/me` → real `users` row in PB (role `player`) · normal player bounced from `/admin` to `/?forbidden=admin` · logout clears cookie + `/me` 401 · wrong password error · login · duplicate email refused · fresh-context login |
| `tests/e2e/browser/questions-decks.spec.ts` | Questions load from PB (2575, no offline warning) · system decks seeded in PB are the 7 templates · Friends Trivia 6 forecast is `6 CARDS · 36 QUESTIONS` · system deck locked (COPY & EDIT) · DEAL THE CARDS writes a `game_sessions` row whose 36 snapshot ids are real PB `external_id`s · EXIT marks the session `abandoned` · custom deck: MAKE YOUR OWN → rename → slot-1 tag filter (`friends-s1`) → persisted to `decks` + `deck_slots` relations → DELETE cascades slots |
| `tests/e2e/browser/game-flow.spec.ts` | The full journey: register → login → deck → deal → play turn 1 → leave → landing CONTINUE shows `TURN 2 OF 6` → RESUME rebuilds the deal with the mark intact → finish all 6 turns (one WRONG) → SEE FINAL SCORE (`5 / 6 CORRECT`, `1 WRONG`) → `game_sessions.status = finished` + one `game_results` row (correct 5, wrong 1, unanswered 0) → landing GAME HISTORY shows it and CONTINUE is empty |
| `tests/e2e/browser/offline.spec.ts` | PocketBase unreachable from the browser (PB REST calls aborted) → client-side navigation shows `OFFLINE QUESTION BANK — POCKETBASE UNAVAILABLE` and the bundled JSON bank still paints the templates + 36-question forecast · back online → fresh load uses PB with no warning |

## Helpers (`tests/e2e/browser/helpers.ts`)

- `makeIdentity(suite)` — unique `test-e2e-<suite>-<salt>@deckless-games.test`
  player, password `GgTestUser123!`.
- `registerViaUi` / `loginViaUi` / `logoutViaUi` — drive the real forms; wait
  for Vue hydration (`#__nuxt.__vue_app__`) so SSR markup is interactive.
- `pbAdmin` / `pbAdminList` — PocketBase superuser REST reads/writes used to
  VERIFY the persisted records (the "real data" half of each assertion).
- `waitForValue` — polls PocketBase for async optimistic writes (the app
  coalesces session PATCHes, so tests wait on the record, not a timer).
- `cleanupE2ESuite(suite)` — deletes the suite's users (cascades sessions,
  results, decks, slots) and any `TEST-E2E-` custom decks.

## Differences from the vitest tiers

- `pnpm test:e2e` (vitest, `tests/e2e/*.e2e.test.ts`) — HTTP smoke checks
  against a server you start yourself (`E2E_BASE_URL`).
- `pnpm test:e2e:browser` (Playwright, `tests/e2e/browser/*.spec.ts`) — the
  full-stack browser journey; self-contained, no manual prep.
- `pnpm test:integration` — the 46 handler-level tests against real PB.

## Env knobs

| var | default | what |
|---|---|---|
| `E2E_PORT` | `3100` | Nuxt dev port (Playwright `baseURL`) |
| `E2E_PB_PORT` | `8190` | dedicated PocketBase port |
| `E2E_PB_EMAIL` / `E2E_PB_PASSWORD` | `admin@example.com` / `admin123` | test superuser |
| `E2E_NUXT_MODE` | `dev` | `build` = `nuxt build` + `.output/server/index.mjs` instead of dev |
