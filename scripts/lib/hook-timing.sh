# shellcheck shell=bash
# ═══════════════════════════════════════════════════════════════════════════════
# ΜΕΤΡΗΣΗ ΧΡΟΝΟΥ ΑΝΑ ΦΑΣΗ ΤΟΥ pre-commit hook — χρόνος τοίχου, τυπώνεται στο τέλος
# (και σε αποτυχία, μέσω `trap … EXIT`) + μία γραμμή JSON στο
# `.git/precommit-timing/phases.jsonl` (ΠΟΤΕ σε αρχείο που παρακολουθεί το git).
#
# ⚠️ ΜΟΝΟ ΤΥΠΩΜΑ. Δεν αλλάζει τι τρέχει ούτε τι μπλοκάρει: ο κωδικός εξόδου του hook
#    διατηρείται (το bash κρατά το `exit N` όταν το EXIT trap δεν καλεί `exit`) και
#    κάθε σφάλμα της μέτρησης καταπίνεται.
# ⚠️ Η Φάση 2 (dead-code) μπορεί να ρωτήσει άνθρωπο στο /dev/tty: ο χρόνος της
#    περιλαμβάνει τότε και την αναμονή του ανθρώπου.
#
# Χρήση: `source scripts/lib/hook-timing.sh` · `hook_phase <όνομα>` σε κάθε όριο φάσης
#        (κλείνει την προηγούμενη) · `trap hook_timing_report EXIT`.
# Απενεργοποίηση JSON: HOOK_TIMING_JSON=0.
# ═══════════════════════════════════════════════════════════════════════════════

HOOK_TIMING_NAMES=()
HOOK_TIMING_MS=()
HOOK_TIMING_CURRENT=""
HOOK_TIMING_CURRENT_US=0
HOOK_TIMING_START_US=0
HOOK_TIMING_NOW=0

# Μικροδευτερόλεπτα από το EPOCHREALTIME (bash ≥ 5) — τα ψηφία μόνο, ανεξάρτητα από το
# δεκαδικό διαχωριστικό της locale. Εφεδρεία: printf %(%s)T (ακρίβεια δευτερολέπτου).
# Γράφει στο HOOK_TIMING_NOW χωρίς υποκέλυφος (κάθε `$(...)` κοστίζει ~10 ms στο Git Bash).
_hook_timing_now_us() {
    local t="${EPOCHREALTIME:-}"
    if [[ -n "$t" ]]; then
        HOOK_TIMING_NOW="${t//[!0-9]/}"
    else
        printf -v HOOK_TIMING_NOW '%(%s)T' -1
        HOOK_TIMING_NOW=$(( HOOK_TIMING_NOW * 1000000 ))
    fi
}

_hook_timing_close() {
    [[ -z "$HOOK_TIMING_CURRENT" ]] && return 0
    _hook_timing_now_us
    HOOK_TIMING_NAMES+=("$HOOK_TIMING_CURRENT")
    HOOK_TIMING_MS+=("$(( (HOOK_TIMING_NOW - HOOK_TIMING_CURRENT_US) / 1000 ))")
    HOOK_TIMING_CURRENT=""
}

hook_phase() {
    _hook_timing_close
    HOOK_TIMING_CURRENT="$1"
    _hook_timing_now_us
    HOOK_TIMING_CURRENT_US=$HOOK_TIMING_NOW
    [[ "$HOOK_TIMING_START_US" -eq 0 ]] && HOOK_TIMING_START_US=$HOOK_TIMING_CURRENT_US
    return 0
}

_hook_timing_json() {
    local rc="$1" total="$2" dir i sep="" items=""
    [[ "${HOOK_TIMING_JSON:-1}" == "0" ]] && return 0
    dir=$(git rev-parse --git-path precommit-timing 2>/dev/null) || return 0
    [[ -z "$dir" ]] && return 0
    mkdir -p "$dir" 2>/dev/null || return 0
    for i in "${!HOOK_TIMING_NAMES[@]}"; do
        items+="${sep}{\"phase\":\"${HOOK_TIMING_NAMES[$i]}\",\"ms\":${HOOK_TIMING_MS[$i]}}"
        sep=","
    done
    printf '{"at":"%s","exit":%s,"totalMs":%s,"phases":[%s]}\n' \
        "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$rc" "$total" "$items" >> "$dir/phases.jsonl" 2>/dev/null
    return 0
}

hook_timing_report() {
    local rc=$? i total
    {
        _hook_timing_close
        [[ "$HOOK_TIMING_START_US" -eq 0 ]] && return 0
        _hook_timing_now_us
        total=$(( (HOOK_TIMING_NOW - HOOK_TIMING_START_US) / 1000 ))
        printf '\033[1;33m  ⏱️  pre-commit ανά φάση (τοίχος, σύνολο %d.%d s, έξοδος %s):\033[0m\n' \
            "$(( total / 1000 ))" "$(( (total % 1000) / 100 ))" "$rc"
        for i in "${!HOOK_TIMING_NAMES[@]}"; do
            printf '\033[2m     %8s ms  %s\033[0m\n' "${HOOK_TIMING_MS[$i]}" "${HOOK_TIMING_NAMES[$i]}"
        done
        _hook_timing_json "$rc" "$total"
    } 2>/dev/null || true
    return 0
}
