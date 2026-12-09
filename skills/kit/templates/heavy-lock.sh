heavy_lock() {
    if [[ -n "${NEN_HEAVY_LOCK:-}" ]]; then
        return
    fi
    local lock="${XDG_CACHE_HOME:-$HOME/.cache}/nen/heavy.lock"
    mkdir -p "$(dirname "$lock")" 2>/dev/null || true
    if { exec 9>>"$lock"; } 2>/dev/null || { exec 9<"$lock"; } 2>/dev/null; then
        if ! flock -n 9; then
            echo "Waiting for another heavy run to finish ($lock)..."
            flock 9
        fi
        export NEN_HEAVY_LOCK="$lock"
    else
        echo "Running without the machine-wide lock: $lock can't be created here. Run this script once outside the sandbox to create it." >&2
    fi
}
