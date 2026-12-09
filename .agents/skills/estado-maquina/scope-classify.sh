#!/usr/bin/env bash
# estado-maquina — classification of the "Scope:" returned by `claude mcp get`.
#
# Kept in this file (instead of inline in audit.sh) so it can be tested without the
# `claude` binary or a git repository — see tests/test-scope-classify.sh. Sourced by
# audit.sh.
#
# classify_scope_from_get_output <info>
#   <info> = raw (or already captured) output of `claude mcp get <name>`.
#   Prints "scope|origin" (separated by '|'), ready to go into the table.
#   Never echoes the raw <info> — only the classified label — so an embedded
#   credential (e.g. an Authorization: Bearer header) is never exposed.
#
# History: the original version only recognized "No MCP server found" as the signal
# of an OAuth connector, and extracted Scope: with a regex that stopped at the first
# non-letter (`[A-Za-z]*`). On a Linux install, `claude mcp get` for a connected OAuth
# connector returns "Scope: claude.ai config" instead of "No MCP server found"; the
# regex truncated that to "claude" and fell into the generic branch (`| claude | ? |`).
# Fixed by treating any Scope: that contains "claude.ai" as the same OAuth connector
# signal, and by capturing the whole Scope: phrase (not only letters) before comparing.
classify_scope_from_get_output() {
  local info="$1" scope
  if printf '%s' "$info" | grep -q "No MCP server found"; then
    printf '%s' "account connector (OAuth)|claude.ai account"
    return
  fi
  scope=$(printf '%s' "$info" | sed -n 's/.*Scope:[[:space:]]*\([A-Za-z0-9._ -]*\).*/\1/p' | head -1)
  scope=$(printf '%s' "$scope" | sed 's/[[:space:]]*$//')
  case "$scope" in
    User)        printf '%s' "user|~/.claude.json" ;;
    Local)       printf '%s' "local|~/.claude.json (per project)" ;;
    *claude.ai*) printf '%s' "account connector (OAuth)|claude.ai account" ;;
    *)           printf '%s' "${scope:-?}|?" ;;
  esac
}
