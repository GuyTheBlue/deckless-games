# Integration tests — real PocketBase, test users, cleanup

Port of tappdraw's integration test infrastructure (`t_1d1b495c@deckless-games`).
Integration tests run the REAL server stores and route handlers against a REAL
PocketBase instance — nothing is mocked except the Nitro auto-import plumbing
(`tests/integration/nitro-shim.ts`).

## Run it

```bash
pnpm test:integration
```

- If PocketBase is already answering on `NUXT_PUBLIC_POCKETBASE_URL`
  (default `http://127.0.0.1:8090` — the dev stack), the run reuses it and
  leaves it alone.
- Otherwise `vitest.integration.global-setup.ts` starts the repo binary once
  for the whole run (`./pocketbase/pocketbase serve --dir=pocketbase/pb_data
  --migrationsDir=pocketbase/pb_migrations --hooksDir=pocketbase/pb_hooks`),
  upserts the dev superuser first, and kills it when the run ends.
- Files run serially (`fileParallelism: false`) because every suite shares the
  one PocketBase instance.

## Test database & super admin (for Batman)

The test instance is the local dev PocketBase — same `pb_data` dir as the app.

| what | value |
|---|---|
| URL | `http://127.0.0.1:8090` |
| Admin UI | `http://127.0.0.1:8090/_/` |
| **Batman's super admin** | **`guy.meaker@gmail.com`** — password recorded in the git-ignored repo `.env` as `BATMAN_PB_ADMIN_PASSWORD` (created by card `t_360eaacc`) |
| Dev/test super admin | `admin@example.com` / `admin123` — the default `scripts/dev-pb-setup.sh` writes and the integration suites use (`NUXT_POCKETBASE_ADMIN_EMAIL` / `NUXT_POCKETBASE_ADMIN_PASSWORD`) |
| Reset the dev super admin | `bash scripts/dev-pb-setup.sh` (idempotent; reads `PB_DEV_EMAIL` / `PB_DEV_PASSWORD`) |

There IS an app-level `role` on the `users` collection now (`player` | `admin`
— migration `1798580000_users_role_field.js`, `docs/admin-role.md`). It is a
separate thing from PocketBase's `_superusers`: a PocketBase superuser can
administer the database, an app admin can open `/admin` and call
`/api/admin/*` (the routes use the superuser client internally after checking
`role = admin`). The integration global setup upserts the dev super user
(`admin@example.com`) when it has to start PocketBase itself, and fails with an
instruction if a running instance rejects those credentials.

## Test users

Every suite creates its own users with `createTestUser()` (helpers):

- email `<prefix>-user-<n>@deckless-games.test` (reserved `.test` TLD, lowercase,
  starts with the suite prefix so cleanup can find it)
- password **`GgTestUser123!`** (`TEST_USER_PASSWORD` in
  `tests/integration/helpers.ts`)
- created via the superuser client, signed in for real with
  `authWithPassword` (either a PocketBase client via `clientForUser()` or a
  `pb_auth` cookie via `sessionCookieFor()` for the route handlers)
- deleted in `afterAll` by prefix — nothing is left behind after a run.

## Prefixes & cleanup contract

Same rule as tappdraw: **every fixture carries the suite's unique
`TEST-<SUITE>-` prefix**, and teardown is prefix-based.

- `testPrefix('AUTH')` → `TEST-AUTH-` (the stable cleanup prefix)
- `runPrefix('AUTH')` → `TEST-AUTH-<salt>` (the per-run fixture prefix)
- `cleanTestRecordsByPrefix(admin, CLEANUP_PREFIX)` in `beforeAll` (heals an
  aborted prior run) and `afterAll` (leaves no dirt).
- Prefix matching uses PocketBase's `~` operator — **CONTAINS, not equals** —
  so each suite must own a namespace no other suite's fixture names can
  contain. Never reuse another suite's prefix.
- Cleanup deletes children first:
  `game_results → game_sessions → deck_slots → decks → questions → tags
  (children then parents) → packs → users`.

Suites and their prefixes:

| suite | prefix | covers |
|---|---|---|
| `auth.integration.test.ts` | `TEST-AUTH-` | register → login → me → logout → guard (real `/api/auth/*` handlers + real PB) |
| `questions.integration.test.ts` | `TEST-QUESTIONS-` | fetch the bank from PB, filter (`filterQuestions`, tag-id filter), deal (`createCardReadingSession`) |
| `decks.integration.test.ts` | `TEST-DECKS-` | list / create / update (slot reconcile) / delete, system-deck read-only, per-owner isolation, 401/403/404 |
| `sessions.integration.test.ts` | `TEST-SESSIONS-` | create, list, fetch, patch (turn 2 + snapshot), resume, finish (+ idempotent result upsert), results, delete cascade |
| `landing.integration.test.ts` | `TEST-LANDING-` | `GET /api/sessions?status=…` (CONTINUE list), `GET /api/sessions/:id` (resume target), `GET /api/results` (game history), auth guards, isolation |
| `admin.integration.test.ts` | `TEST-ADMIN-` | `/api/admin/*`: 401/403/200 gates, role promotion/demotion + DB re-read, self-protection, user delete, deck edit/delete (system decks too), question create/search/edit/delete + validation, sessions/results listing, `users.pb.js` escalation guard |

## Files

| file | what |
|---|---|
| `vitest.integration.config.ts` | node env, serial files, `*.integration.test.ts`, setup + global setup |
| `vitest.integration.global-setup.ts` | start PocketBase once (or reuse a running one), superuser upsert, teardown |
| `vitest.integration.setup.ts` | `EventSource` polyfill (PocketBase SDK realtime in Node) |
| `tests/integration/helpers.ts` | PB clients, test users, session cookies, fixture bank, `cleanTestRecordsByPrefix` |
| `tests/integration/nitro-shim.ts` | Nitro auto-import shims + request/response cookie jar for calling real handlers |
| `scripts/clean-test-data.mjs` | manual cleanup (`pnpm db:clean-test-data`): deletes every `TEST-` row + orphan sweep |

## How handlers are invoked (`nitro-shim.ts`)

1. `installNitroShims()` attaches what Nitro normally auto-imports: h3 helpers
   (`defineEventHandler`, `readBody`, `createError`, `getCookie`, `setCookie`,
   `getRouterParam`, `getQuery`, `setHeader`, `getRequestProtocol`) plus every
   export of `server/utils/pocketbase.ts`, `deck-store.ts` and
   `game-session-store.ts`.
2. Nuxt's auto-import transform rewrites `useRuntimeConfig()` in server files
   to an import from `#app/nuxt` (which throws `NUXT_E1001` in a node worker),
   so `nitro-shim.ts` mocks `#app/nuxt` to return the same runtime config
   `nuxt.config.ts` builds (`public.pocketbaseUrl` + admin credentials).
3. Handler modules MUST be loaded with a dynamic `await import(...)` **after**
   `installNitroShims()` — a static import would evaluate `defineEventHandler`
   before the globals exist.
4. `request(jar, handler, { body, params, query })` builds a fake h3 event from
   the cookie jar, calls the real handler, and folds `setCookie` writes back
   into the jar (so an `auth → me → logout` flow works like a browser).

## Rules

- Never rely on seeded demo data — every suite creates the rows it asserts on
  (a fresh database with only the migrations applied still passes).
- Questions/packs/tags are superuser-write only; create fixtures with the
  `admin` client. Player data uses the user's own session client/cookie.
- Run `pnpm db:clean-test-data` if a run was killed mid-flight (or let the next
  suite's `beforeAll` heal it).

## Browser E2E tier

The Playwright browser tier (real Chrome + real Nuxt + a dedicated fresh
PocketBase, one command: `pnpm test:e2e:browser`) sits on top of these 46
handler-level tests — see `docs/e2e-browser-tests.md`.
