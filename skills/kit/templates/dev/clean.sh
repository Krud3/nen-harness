#!/usr/bin/env bash
set -euo pipefail

all=0
case "${1:-}" in
    "") ;;
    --all) all=1 ;;
    *)
        echo "Usage: scripts/dev/clean.sh [--all]" >&2
        exit 2
        ;;
esac

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$root"

if ! docker info >/dev/null 2>&1; then
    echo "Docker isn't responding: start Docker Desktop, then try again." >&2
    exit 1
fi

echo "scripts/dev/clean.sh has no steps yet: remove only this project's throwaway containers, test databases and dangling images, and with --all also reset the development database." >&2
exit 1
