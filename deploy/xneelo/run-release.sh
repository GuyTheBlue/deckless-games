#!/bin/sh
# /opt/deckless/shared/run-release.sh  (0750 deckless:deckless)
# Finds the Nuxt/Nitro server bundle in a release dir and execs node on it.
# Tolerates both upload shapes:
#   releases/<rel>/.output/server/index.mjs   (whole .output uploaded)
#   releases/<rel>/server/index.mjs           (build output dir uploaded flat
#                                              — what `box-deploy stage` does:
#                                              it tars the CONTENTS of .output)
# Node: the box runtime is Node 24 via nvm — /opt/nvm/current/bin/node (v24.24.0,
# installed 2026-12-29 alongside the system Node 22 at /usr/bin/node). Falls back
# to /usr/bin/node if the nvm path is ever missing. Build locally on Node 24
# (v24.12.0 on the Mac) so the bundle matches the runtime.
set -eu

REL_NAME="${1:-}"
if [ -z "$REL_NAME" ]; then
    echo "run-release.sh: no release name given" >&2
    exit 78
fi

REL_ROOT="${DECKLESS_ROOT:-/opt/deckless/releases}"
REL_DIR="$REL_ROOT/$REL_NAME"
if [ ! -d "$REL_DIR" ]; then
    echo "run-release.sh: release dir missing: $REL_DIR" >&2
    exit 78
fi

for candidate in \
    "$REL_DIR/.output/server/index.mjs" \
    "$REL_DIR/server/index.mjs"
do
    if [ -f "$candidate" ]; then
        echo "run-release.sh: starting $candidate on ${HOST:-127.0.0.1}:${PORT:-3040}"
        NODE_BIN="${NODE_BIN:-/opt/nvm/current/bin/node}"
        [ -x "$NODE_BIN" ] || NODE_BIN=/usr/bin/node
        echo "run-release.sh: node $("$NODE_BIN" -v) ($NODE_BIN)"
        exec "$NODE_BIN" "$candidate"
    fi
done

echo "run-release.sh: no server/index.mjs found under $REL_DIR" >&2
exit 78
