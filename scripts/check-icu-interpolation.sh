#!/bin/bash
# =============================================================================
# ENTERPRISE: ICU Interpolation — RATCHET Pattern
# =============================================================================
# Blocks {{variable}} (i18next default) in locale files.
# Project uses i18next-icu plugin → all variables must be {variable} (single braces).
#
# RULES:
#   1. Per-file violation count can only DECREASE (ratchet down)
#   2. New files (not in baseline) = ZERO tolerance
#   3. Existing legacy violations allowed until touched
#
# BASELINE FILE: .icu-violations-baseline.json
#
# BLOCKS commit if:
#   - A staged locale file has MORE {{var}} than baseline
#   - A new (non-baseline) locale file has ANY {{var}}
#
# PATTERN: {{word}} — matches i18next double-brace interpolation
# VALID:   {word}   — ICU single-brace interpolation
# VALID:   {count, plural, =1 {one} other {{count} items}} — ICU plural (nested braces)
#
# ΚΑΝΟΝΑΣ 2 (ZERO TOL): κανένα κλειδί με επίθημα πληθυντικού (`foo_one`, `foo_other` …) —
# βλ. scripts/lib/i18n-runtime-dialect.js (η μία λίστα, η μέτρηση, ο λόγος).
# =============================================================================

RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m'

# `--index` (ο εκτελεστής, ADR-924): κρίνονται τα locale και η baseline ΤΟΥ COMMIT, όχι του δίσκου.
# shellcheck source=lib/commit-source.sh
source "$(dirname "${BASH_SOURCE[0]}")/lib/commit-source.sh"
commit_source_parse "$@"
set -- "${COMMIT_SOURCE_ARGS[@]}"

FILES="$@"
BASELINE_FILE=".icu-violations-baseline.json"
HAS_BLOCK=0
RATCHET_UPDATES=""

# Count {{variable}} violations in a JSON locale file
count_violations() {
    local file="$1"
    local result
    result=$(read_source "$file" | grep -coE '\{\{[a-zA-Z_]+\}\}' 2>/dev/null || echo "0")
    # Trim whitespace/newlines (Windows compat)
    echo "$result" | tr -d '[:space:]'
}

# Get baseline count for a file
get_baseline_count() {
    local file="$1"
    if ! has_source "$BASELINE_FILE"; then
        echo "0"
        return
    fi
    local normalized="${file//\\//}"
    local result
    result=$(read_source "$BASELINE_FILE" | grep -oE "\"$normalized\":\s*[0-9]+" 2>/dev/null \
        | grep -oE "[0-9]+$" \
        | head -1 \
        || echo "0")
    echo "$result" | tr -d '[:space:]'
}

for file in $FILES; do
    has_source "$file" || continue

    # Only locale JSON files
    echo "$file" | grep -qE 'src/i18n/locales/.*\.json$' || continue

    CURRENT=$(count_violations "$file")
    BASELINE=$(get_baseline_count "$file")
    CURRENT=${CURRENT:-0}
    BASELINE=${BASELINE:-0}

    # Zero violations → skip
    if [[ "$CURRENT" -eq 0 && "$BASELINE" -eq 0 ]]; then
        continue
    fi

    # Ratcheted DOWN → good
    if [[ "$CURRENT" -lt "$BASELINE" ]]; then
        DIFF=$((BASELINE - CURRENT))
        RATCHET_UPDATES="${RATCHET_UPDATES}\n  ✅ ${file}: ${BASELINE} → ${CURRENT} (-${DIFF})"
        continue
    fi

    # Same count → allow
    if [[ "$CURRENT" -eq "$BASELINE" ]]; then
        continue
    fi

    # INCREASED or NEW → BLOCK
    if [[ "$BASELINE" -eq 0 ]]; then
        echo -e "${RED}  🚫 NEW FILE with {{var}}: $file ($CURRENT violations)${NC}"
    else
        DIFF=$((CURRENT - BASELINE))
        echo -e "${RED}  🚫 INCREASED {{var}}: $file ($BASELINE → $CURRENT, +$DIFF)${NC}"
    fi
    HAS_BLOCK=1
done

# ── ΚΑΝΟΝΑΣ 2 (ZERO TOL, ADR-867 2026-09-22): κλειδί με επίθημα πληθυντικού (`foo_one` / `foo_other` …) ──
# Το i18next-icu ΔΕΝ τα λύνει: με βάση δίπλα ⇒ πάντα η βάση («1 αδιάβαστες»), χωρίς βάση ⇒ ωμό κλειδί.
# Η μία λίστα + η εξήγηση ζουν στο scripts/lib/i18n-runtime-dialect.js — ΜΗΝ τη ξαναγράψεις εδώ σε regex.
# ── ΚΑΝΟΝΑΣ 3 (ZERO TOL, ADR-945 §8.4 2026-12-02): '{x}' = κυριολεκτικό στο ICU ⇒ ωμό {x} στην οθόνη. Ίδιο module.
INDEX_FLAG=""
[[ "$COMMIT_SOURCE_INDEX" -eq 1 ]] && INDEX_FLAG="--index"
if ! node scripts/lib/i18n-runtime-dialect.js $INDEX_FLAG $FILES; then
    echo -e "${RED}  ❌ ICU διάλεκτος: επίθημα _one/_other (κανόνας 2) ή απόστροφος που εξουδετέρωσε {παράμετρο} (κανόνας 3)${NC}"
    HAS_BLOCK=1
fi

if [[ -n "$RATCHET_UPDATES" ]]; then
    echo -e "${GREEN}  📉 ICU ratchet improvements:${RATCHET_UPDATES}${NC}"
fi

if [[ $HAS_BLOCK -eq 1 ]]; then
    echo -e "${RED}  ❌ ICU interpolation check FAILED — use {var} not {{var}} (i18next-icu)${NC}"
    exit 1
fi

echo -e "${GREEN}  ✅ ICU interpolation: no new {{var}} violations${NC}"
exit 0
