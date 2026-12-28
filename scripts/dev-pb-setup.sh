#!/usr/bin/env bash
# Dev bootstrap: create the local PocketBase superuser + the repo-root .env
# that POST /api/auth/register needs (admin client creates the users).
#
# Idempotent: re-running updates the superuser password and leaves an existing
# .env untouched. Run it BEFORE starting PocketBase (the superuser upsert opens
# pb_data directly). Override the defaults with PB_DEV_EMAIL / PB_DEV_PASSWORD /
# PB_URL if you want different dev credentials.
set -euo pipefail

cd "$(dirname "$0")/.."

PB_EMAIL="${PB_DEV_EMAIL:-admin@example.com}"
PB_PASSWORD="${PB_DEV_PASSWORD:-admin123}"
PB_URL="${PB_URL:-http://127.0.0.1:8090}"

if [ ! -x pocketbase/pocketbase ]; then
  echo "pocketbase binary missing at pocketbase/pocketbase — see pocketbase/README.md" >&2
  exit 1
fi

mkdir -p pocketbase/pb_data

if lsof -nP -iTCP:8090 -sTCP:LISTEN >/dev/null 2>&1; then
  echo "note: something is listening on 127.0.0.1:8090 — stop PocketBase first if the upsert fails to lock pb_data" >&2
fi

./pocketbase/pocketbase superuser upsert "$PB_EMAIL" "$PB_PASSWORD" --dir=pocketbase/pb_data

if [ -f .env ]; then
  echo ".env already exists — leaving it untouched"
else
  cat > .env <<EOF
NUXT_PUBLIC_POCKETBASE_URL=$PB_URL
NUXT_POCKETBASE_ADMIN_EMAIL=$PB_EMAIL
NUXT_POCKETBASE_ADMIN_PASSWORD=$PB_PASSWORD
EOF
  echo "wrote .env for $PB_EMAIL (git-ignored)"
fi
