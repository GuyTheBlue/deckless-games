#!/bin/sh
# /opt/deckless/shared/run-release.sh  (0750 deckless:deckless)
# Finds the Nuxt/Nitro server bundle in a release dir and execs node on it.
# Tolerates both upload shapes:
#   releases/<rel>/.output/server/index.mjs   (whole .output uploaded)
#   releases/<rel>/server/index.mjs           (build output dir uploaded flat
#                                              — what `box-deploy stage` does:
#                                              it tars the CONTENTS of .output)
# Node: /usr/bin/node is v22.23.5 on the xneelo box. Build locally on the same
# Node major (22) so the bundle matches the runtime.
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
        exec /usr/bin/node "$candidate"
    fi
done

echo "run-release.sh: no server/index.mjs found under $REL_DIR" >&2
exit 78
