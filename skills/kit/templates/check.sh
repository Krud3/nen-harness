#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/.."

# nen:include heavy-lock.sh

heavy_lock

step() {
    local name="$1"
    shift
    echo "==> $name"
    if ! "$@"; then
        echo "Check failed at: $name" >&2
        exit 1
    fi
}

echo "scripts/check.sh has no steps yet: add the lint, typecheck, build and test commands CI runs, each as: step \"Name\" command args" >&2
exit 1
