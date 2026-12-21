#!/bin/bash
# PostToolUse hook (Edit / Write). Reads the hook JSON on stdin.
#   * any edited .js / .mjs / .cjs file is syntax-checked;
#   * edits to code the headless tests cover run only the few tests for that file (a tight group, below; the full suite is run on request).
# On failure it exits 2 with the reason on stderr, which Claude Code feeds back to Claude.
set -uo pipefail

f=$(jq -r '.tool_input.file_path // .tool_response.filePath // empty')
[ -n "$f" ] && [ -f "$f" ] || exit 0
case "$f" in
  */node_modules/* | */dist/*) exit 0 ;;
  *.js | *.mjs | *.cjs) ;;
  *) exit 0 ;;
esac

# Test the checkout the edited file is in (a git worktree has its own tests), not the session's project folder.
root=$(git -C "$(dirname "$f")" rev-parse --show-toplevel 2>/dev/null) || root="${CLAUDE_PROJECT_DIR:-.}"
cd "$root" || exit 0

if ! out=$(node --check "$f" 2>&1); then
  echo "Syntax error in $f:" >&2
  echo "$out" | head -20 >&2
  exit 2
fi

# Tight test groups: an edit runs only the few tests for that spot (the owner, 2026-12-03: "Tests should
# be grouped together as tight as possible so we only have to run a few for the spots you are making an
# edit for. We want to iterate fast right now. I will ask for a full regression"). Full suite: the owner asks.
case "${f##*/}" in
  physics.js) T="physics tailscrape" ;;
  stepoff.js) T="stepoff" ;;
  rider.js | idle.js | board.js) T="idle stepoff" ;;
  buddy.js | friends.js) T="buddy taunt" ;;
  ragdoll.js | dims.js | bodycollide.js) T="ragdoll bodycollide" ;;
  health.js) T="health" ;;
  pileup.js) T="pileup" ;;
  ambulance.js) T="ambulance" ;;
  input.js | controls.js) T="input redwood" ;;
  adapt.js) T="adapt" ;;
  land.js) T="world places" ;;
  passersby.js | fauna.js) T="passersby fauna" ;;
  sections.js | sectioncheck.js | sectionload.js) T="sections" ;;
  chatter.js) T="chatter" ;;
  audio.js) T="audio" ;;
  styles.js | timeofday.js) T="styles timeofday" ;;
  menuflow.js | checkpoints.js) T="menuflow checkpoints" ;;
  tutorial.js) T="tutorial" ;;
  util.js) T="physics world" ;;
  *.test.mjs) T="${f##*/}"; T="${T%.test.mjs}" ;;
  *) T="${f##*/}"; T="${T%.*}" ;; # any other module: its same-named test, if there is one
esac
if [ -n "$T" ] && [ -d node_modules ]; then
  files=()
  for t in $T; do [ -f "tests/$t.test.mjs" ] && files+=("tests/$t.test.mjs"); done
  if [ ${#files[@]} -gt 0 ]; then
    if ! out=$(node --test "${files[@]}" 2>&1); then
      echo "Tests failed after editing ${f##*/} (ran: ${files[*]}):" >&2
      echo "$out" | grep -E "^not ok|message:|^# (pass|fail)" | head -30 >&2
      exit 2
    fi
  fi
fi
exit 0
