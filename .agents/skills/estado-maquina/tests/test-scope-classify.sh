#!/usr/bin/env bash
# Fixture test for classify_scope_from_get_output.
# Usage: bash .agents/skills/estado-maquina/tests/test-scope-classify.sh
set -uo pipefail
DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
. "$DIR/scope-classify.sh"

fail=0
check() {
  local desc="$1" input="$2" expected="$3" got
  got=$(classify_scope_from_get_output "$input")
  if [ "$got" = "$expected" ]; then
    echo "ok   - $desc"
  else
    echo "FAIL - $desc: expected [$expected], got [$got]"
    fail=1
  fi
}

check "Scope: User"                 $'Some header\nScope: User\nStatus: Connected'      "user|~/.claude.json"
check "Scope: Local"                $'Scope: Local'                                      "local|~/.claude.json (per project)"
check "No MCP server found"         $'No MCP server found'                               "account connector (OAuth)|claude.ai account"
check "Scope: claude.ai config"     $'Status: Connected\nScope: claude.ai config'         "account connector (OAuth)|claude.ai account"
check "Unknown scope"               $'Scope: Whatever'                                    "Whatever|?"

if [ "$fail" -eq 0 ]; then
  echo "ALL TESTS PASSED"
else
  echo "FAILED"
fi
exit "$fail"
