#!/usr/bin/env bash
set -euo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$root"

# nen:include heavy-lock.sh

if ! docker info >/dev/null 2>&1; then
    echo "Docker isn't responding: start Docker Desktop, then try again." >&2
    exit 1
fi

if (( $# == 0 )); then
    heavy_lock
fi

folder="$(basename "$root" | tr '[:upper:]' '[:lower:]' | tr -c 'a-z0-9\n' '_')"
hash="$(printf '%s' "$root" | sha1sum | cut -c1-8)"
export TEST_DB_NAME="test_${folder:0:40}_${hash}"

echo "scripts/dev/test.sh has no steps yet: run the tests its arguments name, or the full suite with none, against the database \$TEST_DB_NAME, so runs from different worktrees don't collide." >&2
exit 1
