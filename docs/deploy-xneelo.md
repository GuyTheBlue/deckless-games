# Deploy plan — Deckless Card Bored Games → xneelo box

**Status:** DEPLOYED 2026-12-29 (kanban `t_16360a19@deckless-games`). Release `663e935` on xneelo, PocketBase `pb-deckless` on `:8093` migrated (21 migrations + 3 hooks), superuser `guy.meaker@gmail.com`, Friends bank 1,180 questions imported.
**Target box:** `xneelo` = `154.65.97.160` (ubuntu, `~/.ssh/id_ed25519_guytheblue`).

## Deployed (2026-12-29, `t_16360a19@deckless-games`)

- **Box prep:** user `deckless` + dirs `/opt/deckless/{releases,shared}`, `/opt/pb-deckless/{pb_data,pb_migrations,pb_hooks}`; PocketBase **0.40.6** binary at `/opt/pb-deckless/pocketbase`; systemd units `deckless@.service` + `pocketbase-deckless.service`; `run-release.sh` → `/opt/deckless/shared/run-release.sh`; Caddy blocks appended + reloaded (certs obtained for both hostnames); `/opt/pb-deckless/pb.env` created (SMTP + site URL from local `.env`, 0600 root); `NUXT_PUBLIC_SITE_URL` added to `/opt/deckless/shared/app.env`.
- **Fixed Batman typo in `/opt/deckless/shared/app.env`:** `NUXT_PUBLIC_POCKETBASE_URL` had `pb-deckless-games@g-squared.co.za` (an `@` instead of `.`) → fixed to `https://pb-deckless-games.g-squared.co.za` (restored after noticing `/api/pocketbase/health` failing with "URL includes credentials").
- **PocketBase:** `box-deploy migrate` pushed 21 migrations + 3 hooks (backup `/opt/pb-backups/pre-migrate-deckless-20261229T141246Z.db`), `pb-restart` applied them (seeds: 4 packs, 4 system decks, 35 tags). `box-deploy pb-bootstrap` created superuser **guy.meaker@gmail.com** (auth verified).
- **Questions import:** `scripts/pocketbase-import.mjs --pack friends` run on the box against `127.0.0.1:8093` → **questions 1180 · tags 507 · packs 4**.
- **App deploy:** `box-deploy deploy --client deckless --yes` → preflight 5/5 (git/lint/typecheck/test/build), stage → `/opt/deckless/releases/663e935` (643 files, sha256 verified), release.json, migrate noop, pb-bootstrap skipped (auth ok), notice broadcast + 60s grace, swap `deckless@663e935.service` active (health 200), audit appended. Deploy id `7a34bca5-b690-46e3-a27e-8303375a2640` (release 663e935); earlier deploy `37bfe9c5-9408-4616-bf31-1c2d64f100bf` shipped 6e5bc90 then was replaced.
- **Repo fixes landed on `feat/pocketbase-schema` for this deploy:**
  - `6e5bc90` — vitest `testTimeout: 30000` (page-mount tests flaked past the 5s default under parallel load).
  - `663e935` — `runtimeConfig.public.pocketBaseUrl` → **`pocketbaseUrl`** (Nuxt maps camelCase keys to SNAKE_CASE, so `NUXT_PUBLIC_POCKETBASE_URL` was never applied at runtime — prod silently used the baked dev URL `http://127.0.0.1:8090`; fixed, verified prod app health reports the HTTPS PB URL).
- **Verified live:** `https://deckless-card-bored-games.g-squared.co.za/` → 200, landing renders; `/api/pocketbase/health` → `{"ok":true,"url":"https://pb-deckless-games.g-squared.co.za"}`; PB public `/api/health` 200 with CORS `access-control-allow-origin: *`; PB admin UI `/_/` → 403; public questions `totalItems 1180`, decks 4, tags 507, packs 4; register → login → `/api/auth/me` → bad-password 401 all work against prod (smoke user deleted afterwards, users 0); `box-deploy diff` → match (local 663e935 = box release = Caddy upstream); `box-deploy doctor` → all PASS except the known `super-admin` role-name mismatch (tappdraw convention; this app has no SUPER_ADMIN role).
- **Not exercised:** real SMTP send (password reset email), admin-role promotion via `/admin`, game play/persist smoke (E2E covered locally; prod DB writes for sessions not exercised).

## Redeploy 2026-12-29 evening — maintenance banner + BBT pack + pack badge (kanban `t_5b77b8ee@deckless-games`)

- **What shipped:** the code merged into `dev`/`main` after the first deploy — maintenance-notice countdown banner (`177cc17`), The Big Bang Theory pack (`3a7355e`, 1,395 questions / 12 seasons / 3 system decks + landing wordmark) and the per-question pack badge (`0eabf78`, E2E specs `e02f07a`).
- **Method:** `box-deploy deploy --client deckless --yes --no-restart` from `/Volumes/CaseSensitiveWorkspace/Nuxt/deckless-games` on branch `feat/pocketbase-schema` (tree = `main`). Preflight 5/5 gates (git, lint, typecheck, test, build) passed.
- **SSH gotcha:** the shell exports `BOX_DEPLOY_SSH_KEY=~/.ssh/id_ed25519_guytheblue` — the literal `~` is not expanded, so ssh says `Permission denied (publickey)`. Run with the absolute path: `BOX_DEPLOY_SSH_KEY=$HOME/.ssh/id_ed25519_guytheblue box-deploy deploy ...` (or `--key-file`).
- **Post-deploy data step:** the BBT questions/packs/tags/decks live in seed migrations and the `data/bbt-questions.json` import — the import must be run against prod PB (`scripts/pocketbase-import.mjs --pack bbt`) after the app swap if the new pack rows are not already there (seeds cover packs/decks/tags only; questions import is separate).
- **Verification:** see the ledger line for this card (`t_5b77b8ee@deckless-games`) for deploy id, release sha and the checked URLs/endpoints.

## Post-deploy fix 2026-12-29 — password-reset email blocked (kanban `t_c49cff1e@deckless-games`)

- **Symptom:** forgot-password on prod returned 200 and the `email_queue` row was created by the hook, but every attempt failed: `501 "<Deckless Bored Card Games [Admin] <decklesscardboredgames@g-squared.co.za>>: \"@\" or \".\" expected after \"Deckless\""`.
- **Cause:** `NUXT_SMTP_FROM` in `/opt/pb-deckless/pb.env` (copied from the local `.env`) held a full mailbox string `Name <addr>`. `pb_hooks/email-queue.pb.js` wrote it verbatim into PocketBase `meta.senderAddress`, which PocketBase puts straight into the `From` header → malformed header → SMTP 501.
- **Fix on box:** `NUXT_SMTP_FROM=decklesscardboredgames@g-squared.co.za` (display name stays in `NUXT_SMTP_FROM_NAME`); updated `pb_hooks/email-queue.pb.js` installed; `box-deploy pb-restart --client deckless`. PB settings now `senderAddress = decklesscardboredgames@g-squared.co.za`.
- **Repo fix (branch `feat/pocketbase-schema`):** the worker now normalises `NUXT_SMTP_FROM` — if given as `Name <addr>` it extracts `<addr>` for `senderAddress` and uses the leading text as fallback display name; docs + `deploy/xneelo/pb.env.example` say bare address only.
- **Verified:** `POST /api/auth/forgot-password {email: guy@g-squared.co.za}` → `200`, log `[email-queue] queued password_reset ...` → 10s later `[email-queue] sent password_reset email to guy@g-squared.co.za`, row `status=SENT attempts=1 lastError=""`. Old failed row `sboy0pft3a1str2` left as history.

| | |
|---|---|
| App | https://deckless-card-bored-games.g-squared.co.za → Caddy → `127.0.0.1:3040` |
| PocketBase | https://pb-deckless-games.g-squared.co.za → Caddy → `127.0.0.1:8093` |
| Repo | `/Volumes/CaseSensitiveWorkspace/Nuxt/deckless-games` — branch `feat/pocketbase-schema` |
| Box-deploy client | `deckless` in `~/.config/box-deploy/config.json` (snippet: `deploy/xneelo/box-deploy-client.json`) |

## Box state (inventoried live, 2026-12-29)

- **Host:** x86_64 Ubuntu, 2 GB RAM (1.15 GB available), 8.7 GB disk (3.5 GB free, 60 % used). **Node 24 (v24.24.0)** via nvm at `/opt/nvm/current/bin/node`; the system **Node v22.23.5** stays at `/usr/bin/node` (provisioned 2026-12-29, `t_d0599723@deckless-games`).
- **Ports in use:** apps 3000 (kgcstaff), 3020 (demo), 3030 (sandbox); PocketBase 8090 / 8091 / 8092; Caddy 80/443 + admin 2019; ssh 22.
  **Allocated for this app:** app **3040**, PocketBase **8093** (both free).
- **/opt on box:** `pb-backups`, `pb-demo`, `pb-kgcstaff`, `pb-sandbox`, `tappdraw*`. **No** `/opt/deckless`, `/opt/pb-deckless`; no `deckless` user yet. `pbuser` exists (uid 999, home `/opt/pb-prod`).
- **Caddyfile:** only tappdraw blocks; neither deckless hostname has a block yet.
- **DNS:** both hostnames already resolve (A) to `154.65.97.160` (verified `dig +short`). No DNS change needed; Caddy gets the Let's Encrypt certs on reload.
- **Existing PB binaries are v0.22.22** — see blocker #1.
- **Tools on box:** `sqlite3`, `unzip`, `curl`, `jq`, `node` all present. GitHub release download of PocketBase 0.40.6 returns HTTP 200 from the box.

## Node 24 provisioning (2026-12-29, `t_d0599723@deckless-games`)

- **nvm v0.42.0** cloned to `/opt/nvm` (root-owned, world-readable), `NVM_DIR=/opt/nvm`. Node **v24.24.0** installed under `/opt/nvm/versions/node/v24.24.0`; stable pointer `/opt/nvm/current -> versions/node/v24.24.0` (exec `/opt/nvm/current/bin/node`). `nvm alias default 24`.
- The system **Node v22.23.5** at `/usr/bin/node` (apt nodejs 22.23.5-1nodesource1) was left untouched — anything still calling `node` gets 22.
- All three tappdraw `run-release.sh` wrappers (`/opt/tappdraw-{kgcstaff,demo,sandbox}/shared/run-release.sh`) now exec Node 24 (with fallback to `/usr/bin/node`); originals kept beside them as `run-release.sh.pre-node24`. Same change in `deploy/xneelo/run-release.sh`.
- Smoke-verified: Node 24 boots the live kgcstaff bundle on a spare port (302, same as live). `tappdraw-kgcstaff`, `tappdraw-demo`, `tappdraw-sandbox` still answer 302 on 3000/3020/3030 (public URLs included) and pick up Node 24 on their next restart — **an unattended worker cannot restart units**, so that restart is an interactive step.
- PocketBase binaries and the email workers are untouched.

## Blockers / findings (fix before deploy)

1. **PocketBase version.** The app's 21 migrations + 3 hooks target **PocketBase 0.40.6** (0.23+ JSVM: `migrate((app) => ...)`, `new Collection({fields})`, `_superusers`). Every PB instance on the box runs **0.22.22** — do **not** reuse those binaries. Provision `/opt/pb-deckless/pocketbase` from the 0.40.6 linux_amd64 release:
   `https://github.com/pocketbase/pocketbase/releases/download/v0.40.6/pocketbase_0.40.6_linux_amd64.zip`.
   (Fresh 0.40.6 data dir applies all migrations + seeds cleanly — verified locally today.)
2. ~~**Node major mismatch.**~~ **Resolved 2026-12-29 (`t_d0599723@deckless-games`):** nvm v0.42.0 is installed system-wide at `/opt/nvm` with **Node v24.24.0** (`/opt/nvm/current` → `versions/node/v24.24.0`, world-readable). The deploy `run-release.sh` execs `/opt/nvm/current/bin/node` (falls back to `/usr/bin/node` if missing), and the three tappdraw `run-release.sh` wrappers on the box were patched the same way. Local build machine runs Node v24.12.0 — same major. `build.node_version` is `v24.24.0` in the box-deploy client so `release.json` records the box runtime. **Note: tappdraw services only pick up Node 24 on their next restart** (an unattended worker cannot restart services — the restart is an interactive step).
3. **`maintenance_notices` collection was missing.** `box-deploy deploy` aborts before the swap if its `notice` step fails, and that step writes one record into `maintenance_notices` (plus `doctor` checks it). **Added this card:** migration `pocketbase/pb_migrations/1798660000_maintenance_notices_collection.js` (message/graceSeconds/release; public read, superuser write). Tested on a fresh 0.40.6 DB: superuser POST → 200, anonymous list → 200, anonymous POST → 403.
4. **box-deploy config wants `DEPLOYED_STORE`; this app uses `DEPLOYED_SKIN` (default only).** Config sets `DEPLOYED_STORE: ""` (validator's default-skin rule) plus `DEPLOYED_SKIN: "default"` (what `nuxt.config.ts` reads). No app change; no re-skin needed.
5. **`doctor` `super-admin` check will report FAIL.** It probes for `users.role = 'SUPER_ADMIN'` (tappdraw convention); this app's roles are `player | admin` and its superuser is PocketBase's `_superusers`. Cosmetic — `doctor` is read-only and not part of the deploy pipeline. Leave as known mismatch unless we standardise role names later.
6. **Email needs `NUXT_SMTP_*` in the PocketBase process env** (`pb_hooks/email-queue.pb.js` applies them to PB mail settings and drains `email_queue`). Unlike tappdraw there is no separate email worker. Values are in the local `.env` (g-squared mailbox; host = xneelo server hostname, port 465). Put them in `/opt/pb-deckless/pb.env` on the box only; never print or commit them.
7. **No demo-mode gate in this app.** It has no `NUXT_PUBLIC_ENVIRONMENT` / seed panel / `/dev/styles`; the skill's `NUXT_PUBLIC_ENVIRONMENT=demo` rule is tappdraw-specific. It also uses no `NUXT_DB_PEPPER`, `NUXT_SESSION_PASSWORD` or VAPID keys, so `service.required_env` is overridden to the 4 keys the app actually reads.
8. **Questions bank is empty after migrations.** Seeds create 4 packs, 4 system decks, 23 deck slots and 35 tags; `questions` starts empty. Import with `scripts/pocketbase-import.mjs --pack friends` (verified against fresh 0.40.6: 1180 questions, 507 tags). Needs Batman's word (data seeding).
9. **No admin user is seeded.** Batman registers in the app, then promote: `PATCH /api/collections/users/records/<id> {"role":"admin"}` as PB superuser (or via admin API).

## What changed in the repo (this card)

- `pocketbase/pb_migrations/1798660000_maintenance_notices_collection.js` — collection for box-deploy notice + doctor.
- `deploy/xneelo/` — box-side artifacts, ready to install:
  - `deckless@.service` — systemd template unit, port 3040, `EnvironmentFile=` lines after `Environment=` so `release.env` can override the port.
  - `pocketbase-deckless.service` — PB 0.40.6 on `:8093`, `EnvironmentFile=/opt/pb-deckless/pb.env`.
  - `run-release.sh` — execs Node 24 (`/opt/nvm/current/bin/node`, fallback `/usr/bin/node`) on `server/index.mjs` (flat output that `box-deploy stage` uploads) or `.output/server/index.mjs`.
  - `Caddyfile.blocks` — app + PB site blocks (PB `/_/*` → 403).
  - `app.env.example`, `pb.env.example` — key names with comments, no values.
  - `box-deploy-client.json` — the `deckless` client snippet.
- `~/.config/box-deploy/config.json` — `deckless` client added and validated (`box-deploy validate-config` → `ok — 1 box, 4 clients`; `box-deploy list --box xneelo` reaches the box and reports the missing pieces as expected; `box-deploy --dry-run --summary deploy --client deckless` prints the full 8-step plan with exit 0).

## Box prep steps (needs Batman's go — provisioning/start/reload)

Everything in this section changes the box. Do it in order.

1. **User + dirs**
   - `sudo useradd --system --home /opt/deckless --shell /usr/sbin/nologin deckless`
   - `sudo install -d -o deckless -g deckless -m 2755 /opt/deckless /opt/deckless/releases`
   - `sudo install -d -o deckless -g deckless -m 0750 /opt/deckless/shared`
   - `sudo install -d -o pbuser -g pbuser -m 0755 /opt/pb-deckless /opt/pb-deckless/pb_data /opt/pb-deckless/pb_migrations /opt/pb-deckless/pb_hooks`
2. **PocketBase 0.40.6 binary** → `/opt/pb-deckless/pocketbase` (chown pbuser, 0755); `--version` must print `0.40.6`. (mkdir a temp dir on box, curl the release zip, unzip, move.)
3. **Runtime files**
   - `/opt/deckless/shared/run-release.sh` (0750 deckless:deckless) ← `deploy/xneelo/run-release.sh`.
   - `/opt/deckless/shared/app.env` (0600 deckless:deckless) ← `deploy/xneelo/app.env.example`, filled: `NUXT_PUBLIC_POCKETBASE_URL=https://pb-deckless-games.g-squared.co.za`, `NUXT_PUBLIC_SITE_URL=https://deckless-card-bored-games.g-squared.co.za`, and PB superuser creds (pick a strong password; it must match what `pb-bootstrap` / `superuser upsert` creates).
   - `/opt/pb-deckless/pb.env` (0600 root:root) ← `deploy/xneelo/pb.env.example`, filled with the g-squared SMTP values + `NUXT_PUBLIC_SITE_URL`.
   - Install both unit files into `/etc/systemd/system/`, `systemctl daemon-reload`, `systemd-analyze verify deckless@.service pocketbase-deckless.service`.
4. **Caddy** — append `deploy/xneelo/Caddyfile.blocks` to `/etc/caddy/Caddyfile`; `caddy validate --config /etc/caddy/Caddyfile`; `sudo systemctl reload caddy` (graceful, issues certs since DNS already points here).
5. **Start PocketBase** — `sudo systemctl enable --now pocketbase-deckless.service`; `systemctl is-active`; `curl http://127.0.0.1:8093/api/health`. First boot applies the 21 migrations (incl. seeds + `maintenance_notices`). Then ensure the superuser exists: `sudo -u pbuser /opt/pb-deckless/pocketbase superuser upsert <email> <pass> --dir=/opt/pb-deckless/pb_data` (box-deploy's `pb-bootstrap` step would do the same on first deploy).
6. **Import the Friends bank** (Batman's word): from the repo on the Mac —
   `PB_URL=http://127.0.0.1:8093` isn't reachable from the Mac directly; run it on the box or via SSH tunnel (`ssh -L 8093:127.0.0.1:8093 ubuntu@154.65.97.160`) then
   `PB_URL=http://127.0.0.1:8093 PB_SUPERUSER_EMAIL=… PB_SUPERUSER_PASSWORD=… node scripts/pocketbase-import.mjs --pack friends`
   Expect `questions 1180 · tags 507`.
7. **Deploy the app** — build + deploy via box-deploy on Node 24 (clean tree, on the commit to ship):
   - Merge `feat/pocketbase-schema` → `dev` → `main` per git-flow; push only on Batman's word.
   - `node -v` → `v24.x` (local Mac is v24.12.0, box runtime v24.24.0); `box-deploy deploy --client deckless` (preflight `git status`/`lint`/`typecheck`/`test`/`build` → stage → release.json → migrate → pb-bootstrap → notice → swap+health → audit). `--dry-run` first.
   - The tool's `migrate` step pushes `pocketbase/pb_migrations` + `pb_hooks` to `/opt/pb-deckless/` (backup first) and reports pending; `pb-bootstrap` creates the superuser if absent; `notice` writes a `maintenance_notices` record (grace 60 s); `swap` enables/starts `deckless@<sha>`, health-checks `127.0.0.1:3040`; `audit` appends to `/var/log/box-deploy/audit.jsonl`.
   - Since the tool never restarts PB by default, run `box-deploy pb-restart --client deckless` if migrations were pushed after PB started (or do step 5 after the migrate step).
8. **Admin user** — register at `/register` with Batman's chosen email, promote to `role=admin` via PB superuser API; verify `/admin` loads.

## Verification checklist (all must pass before "deployed")

- `dig +short` for both hostnames → `154.65.97.160` (already true).
- `curl -sI https://deckless-card-bored-games.g-squared.co.za/` → 200, valid cert; `/api/pocketbase/health` 200.
- `curl -s https://deckless-card-bored-games.g-squared.co.za/_nuxt/builds/latest.json` matches the active release build (not a stale service worker).
- CORS: `curl -I -H 'Origin: https://deckless-card-bored-games.g-squared.co.za' https://pb-deckless-games.g-squared.co.za/api/health` → `access-control-allow-origin`.
- PB admin UI not public: `curl -s -o /dev/null -w '%{http_code}' https://pb-deckless-games.g-squared.co.za/_/` → **403**.
- Real flows in a browser: landing renders, register + login + logout, pixel avatar, system decks list (4), question count 1180, deal a game → mark answers → finish → resume/history card, admin page with `role=admin`.
- DB write lands: a `game_sessions`/`game_results` row for the played game; a `decks` row for a custom deck.
- Password reset: request reset → `email_queue` row goes `SENT` (means `pb.env` SMTP works; check `journalctl -u pocketbase-deckless` for `[email-queue]`).
- Logs: `journalctl -u deckless@<rel> -n 50` and `caddy` show no startup/upstream errors.
- `box-deploy doctor --client deckless` — every check PASS except the known `super-admin` role-name mismatch (finding #5).
- `box-deploy diff --client deckless` — local build commit == box release == Caddy upstream.

## Rollback

- **First deploy has no previous app release**, so app rollback = `systemctl disable --now deckless@<rel>` (Caddy block can stay; it will 502).
- After later deploys: `box-deploy rollback --client deckless` (starts the previous template instance, no rebuild). A rollback instance that needs a different port sets `PORT`/`NITRO_PORT` in `releases/<rel>/release.env` and needs the Caddy upstream repointed.
- **DB:** app rollback does not undo migrations. `box-deploy migrate` takes a `sqlite3 .backup` into `/opt/pb-backups/pre-migrate-deckless-<UTC>.db` before pushing; restore from that if a migration must be undone.
- **DNS:** both hostnames point at the box (new subdomains); no old target to restore. If the whole thing is abandoned, remove the two Caddy blocks + reload and stop the two units.

## Decisions needed from Batman

1. Go-ahead for box provisioning (user, dirs, units, Caddy append + reload, start PB) — no new money, no DNS change.
2. SMTP values for `/opt/pb-deckless/pb.env` (from the local `.env`, g-squared mailbox).
3. Approval to import the Friends bank (1180 questions) into production PB.
4. Which email becomes the `admin` user.
5. Optional, not required for deploy: teaching box-deploy about `DEPLOYED_SKIN` so the `DEPLOYED_STORE: ""` workaround can go away. (The app-side maintenance notice is DONE — `layers/core/app/components/MaintenanceNoticeBanner.vue` polls `maintenance_notices` and shows the box-deploy broadcast as a countdown banner; kanban `t_367087d0@deckless-games`.)
