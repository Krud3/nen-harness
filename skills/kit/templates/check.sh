#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/.."

lock="${XDG_CACHE_HOME:-$HOME/.cache}/nen/heavy.lock"
mkdir -p "$(dirname "$lock")" 2>/dev/null || true
if { exec 9>>"$lock"; } 2>/dev/null || { exec 9<"$lock"; } 2>/dev/null; then
    if ! flock -n 9; then
        echo "Waiting for another heavy run to finish ($lock)..."
        flock 9
    fi
else
    echo "Running without the machine-wide lock: $lock can't be created here. Run this script once outside the sandbox to create it." >&2
fi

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
