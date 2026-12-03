#!/usr/bin/env bash
# Commit της δουλειάς ΠΕΑ σε ΠΡΟΣΩΠΙΚΟ ευρετήριο: HEAD + μόνο τα δικά μας αρχεία.
# Το κοινό ευρετήριο (με τα 37 σταδιοποιημένα της λωρίδας Β) μένει ανέγγιχτο.
set -euo pipefail
cd /c/Nestor_Pagonis
S=C:/Users/user/AppData/Local/Temp/claude/s/317986423664/scratchpad
GIT="/c/Program Files/Git/cmd/git.exe"
export GIT_INDEX_FILE="$S/energy.index"
rm -f "$GIT_INDEX_FILE"
"$GIT" read-tree HEAD
while IFS= read -r p; do
  [ -z "$p" ] && continue
  if [ -e "$p" ]; then "$GIT" add -- "$p"; else "$GIT" rm -q --cached -- "$p"; fi
done < "$S/mine.list"
echo "== staged in private index:"; "$GIT" diff --cached --name-status | wc -l
npm run -s generate:i18n-types:index
npm run -s generate:i18n-shell-slice:index
"$GIT" add -- src/i18n/generated/
echo "== after generators:"; "$GIT" diff --cached --name-status
"$GIT" commit -F "$S/msg.txt"
"$GIT" log --oneline -1
