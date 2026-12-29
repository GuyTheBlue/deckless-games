# Admin role — behind-the-scenes access (`/admin`)

**Card:** `t_06b92687@deckless-games` · **Branch:** `feat/pocketbase-schema`
**Author:** grunter

Adds an app-level admin role to the `users` collection: admins get a `/admin`
page for user management, system-deck editing, question management and
everyone's game sessions/results.

## 1. `users.role` + the escalation guard

- Migration `pocketbase/pb_migrations/1798580000_users_role_field.js` adds
  `role` (`select`: `player` | `admin`, single, optional) to `users` and
  backfills every existing account with `player`. Optional on the schema so a
  record written without it still validates; `userRole()` in
  `app/utils/pb-auth.ts` treats empty/unknown as `player`.
- PocketBase's stock users rules are `createRule = ""` (anyone may register)
  and `updateRule = id = @request.auth.id` (a user may edit their own record)
  — so without a hook a player could PATCH their own record `{ role: "admin" }`.
  `pocketbase/pb_hooks/users.pb.js` closes that:
  - non-superuser create request → `role` forced to `player`
  - non-superuser update request that changes `role` → **403**
  - superuser requests (admin client, seeds, migrations, PB dashboard) are
    untouched, so promotion works through those and only those.
- Verified live: a player PATCH with `{role:"admin"}` answers 403; a normal
  self-edit (name) answers 200; a public self-registration asking for
  `role=admin` is created with `role=player`.

## 2. Client auth surface

- `app/utils/pb-auth.ts` — `UserRole = 'player' | 'admin'`, `userRole()`,
  `AuthUser.role` (mapped by `toAuthUser` from the record's `role`).
- `layers/core/app/composables/useAuth.ts` — exposes `isAdmin`
  (`computed(() => user.role === 'admin')`).
- `app/utils/auth-guards.ts` — `/admin` added to `AUTH_PROTECTED_PATHS`
  (anonymous → /login) and `isAdminPath()` / `ADMIN_PATHS`.
- `app/middleware/admin.ts` — the admin route guard: anonymous → `/login?redirect=`,
  signed-in non-admin → `/?forbidden=admin`, admin → through.
- `app/pages/admin.vue` uses `definePageMeta({ middleware: 'admin' })`.
- `app/pages/account.vue` shows an `ADMIN` button (to `/admin`) only when
  `isAdmin`.

## 3. Server gate + API (`/api/admin/*`)

`server/utils/admin.ts` → `requireAdmin(event)`:
1. `requireSessionPocketBase(event)` → 401 when not signed in;
2. re-reads the caller's `users` row from PocketBase and requires
   `role === 'admin'` → 403 otherwise (the cookie's role is never trusted, so
   a stale admin cookie loses access right after a demotion);
3. returns a superuser PocketBase client for the actual work.

| route | body / query | does |
|---|---|---|
| `GET /api/admin/users` | — | every account (id, email, name, role, verified, created, updated) |
| `PATCH /api/admin/users/:id` | `{ role }` | promote / demote (`player`\|`admin`); 400 on invalid role or self-demotion |
| `DELETE /api/admin/users/:id` | — | delete an account (decks/sessions/results cascade); 400 on self-delete |
| `GET /api/admin/decks` | — | every deck (system + custom) with `recordId`, `isSystem`, owner details, resolved slots |
| `PATCH /api/admin/decks/:id` | `{ name, description, mode, settings }` (same draft as `/api/decks`) | edit ANY deck incl. system; keeps `is_system` / `owner` / `slug`; slots reconciled by position |
| `DELETE /api/admin/decks/:id` | — | delete ANY deck (slots cascade; games keep `deck_name`) |
| `GET /api/admin/questions` | `?q=&pack=&page=&perPage=` | one page of questions + `{ packs, tags }` taxonomy for the editor |
| `POST /api/admin/questions` | `{ question, answer, type, options, pack, tags, externalId? }` | add a question (MC needs 4+ options; tags = tag ids, min 1) |
| `PATCH /api/admin/questions/:id` | same shape | edit a question; `externalId` omitted keeps the existing one |
| `DELETE /api/admin/questions/:id` | — | remove a question |
| `GET /api/admin/sessions` | — | newest 200 `game_sessions` across all users + owner name/email |
| `GET /api/admin/results` | — | newest 200 `game_results` across all users + owner name/email |

All data logic lives in `server/utils/admin-store.ts` (mapping, validation,
`rethrowAdminError`); handlers are thin. Question writes are still checked by
`pb_hooks/questions.pb.js` (4+ MC options) as the backstop.

## 4. `/admin` page

`app/pages/admin.vue` — four tabs rendered by components under
`app/components/admin/`:

- `UsersPanel.vue` — account list, `MAKE ADMIN` / `MAKE PLAYER`, `DELETE`
  (self row shows YOU; actions hidden).
- `DecksPanel.vue` — deck list (SYSTEM/CUSTOM badge, owner, settings summary),
  inline editor for name/description/questions-per-card/turns/difficulty/game
  type, delete.
- `QuestionsPanel.vue` — search + pack filter + paging, question rows
  (type badge, prompt, answer, MC options, tag badges), create/edit form
  (type, pack, 4+ option lines, multi-select tags), delete.
- `GamesPanel.vue` — all players' game sessions and finished results.

Client calls go through `app/utils/admin-api.ts` (functions prefixed `api…` so
they cannot shadow the `server/utils` auto-imports inside Nitro routes).

## 5. Seeding

`scripts/seed-test-data.mjs` (idempotent):
- `batman-admin@guygames.local` → `role = admin` (was waiting on this migration).
- Batman's own account — `BATMAN_PB_ADMIN_EMAIL` from the repo `.env`
  (default `guy.meaker@gmail.com`), created with `BATMAN_PB_ADMIN_PASSWORD` when
  missing, else promoted to `role = admin`. The password is never printed.
- Verified: `guy.meaker@gmail.com` signs in through `/api/auth/login` with
  `role = admin` and `GET /api/admin/users` answers 200.

## 6. Verification

- `pnpm lint` 0, `pnpm typecheck` 0.
- `pnpm test:unit` — 36 files / 531 tests pass (new: `admin-store.test.ts`,
  `admin-ui.test.ts` covering the page tabs, role toggle and deck edit).
- `pnpm test:integration` — 7 files / 74 tests pass; new
  `tests/integration/admin.integration.test.ts` (21 tests) covers 401/403/200
  gates, role promotion/demotion + DB re-read, self-protection, user delete,
  deck edit/delete (system deck kept `is_system` + `slug`), question
  create/validate/search/edit/delete, sessions/results listing and the
  PocketBase hook escalation checks.
- Built server smoke (`pnpm build`, node on :3401): anonymous `/admin` → 302
  `/login?redirect=/admin`; player `/admin` → 302 `/?forbidden=admin`, player
  `/api/admin/users` → 403; admin `/admin` → 200 (USERS/DECKS/QUESTIONS/GAMES
  shell) and live question create → edit → delete round-trip (total returns
  to 1,180).
