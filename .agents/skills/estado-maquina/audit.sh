#!/usr/bin/env bash
# estado-maquina — snapshot of this machine's Claude Code setup.
#
# Usage: bash audit.sh <slug>
#   <slug> = short, stable machine name (e.g. home, work).
#            Writes  docs/machine-state/<slug>.md  (relative to the repository root).
#   without <slug>: prints the current hostname + the slugs already recorded and exits
#            with code 2 — the agent decides the slug (see SKILL.md, step 1).
#
# Never writes a secret value: for environment variables it records only name + set/unset.
# Portable across Git Bash (Windows) and bash (Linux/macOS).

set -uo pipefail

SCRIPT_DIR=$(cd "$(dirname "${BASH_SOURCE[0]:-$0}")" && pwd)
# shellcheck source=scope-classify.sh
. "$SCRIPT_DIR/scope-classify.sh"

ROOT_GIT=$(git rev-parse --show-toplevel 2>/dev/null) || { echo "not inside a git repository" >&2; exit 1; }
ROOT=$(cd "$ROOT_GIT" && pwd -P) || { echo "could not resolve the repository root" >&2; exit 1; }
MSDIR="$ROOT/docs/machine-state"
HOST=$(hostname 2>/dev/null || echo unknown)
# Local, stable identifier of this machine/clone: the Windows hostname does not tell
# machines apart (two machines can share the same account name), so it is NEVER used to
# choose the slug on its own — only as an auxiliary signal for investigation. `.local/`
# is ignored by git (outside the versioned tree), so each clone/machine registers its own,
# once.
MID_DIR="$ROOT/.local/estado-maquina"
MID_FILE="$MID_DIR/machine-id"
LOCAL_ID=""
[ -f "$MID_FILE" ] && LOCAL_ID=$(tr -d '[:space:]' < "$MID_FILE" 2>/dev/null)
case "$(uname -s 2>/dev/null || echo unknown)" in
  MINGW*|MSYS*|CYGWIN*) OS_NAME=Windows ;;
  Linux)               OS_NAME=Linux ;;
  Darwin)              OS_NAME=macOS ;;
  *)                   OS_NAME=$(uname -s 2>/dev/null || echo unknown) ;;
esac
if [ $# -lt 1 ] || [ -z "${1:-}" ]; then
  echo "current hostname      : $HOST"
  echo "os                    : $OS_NAME"
  echo "local identifier      : ${LOCAL_ID:-(none — first run on this machine; see SKILL.md step 1)}"
  echo "slugs already recorded in docs/machine-state/:"
  found=0
  for f in "$MSDIR"/*.md; do
    [ -e "$f" ] || continue
    s=$(basename "$f" .md)
    [ "$s" = "README" ] && continue
    found=1
    h=$(awk -F': *' '/^hostname:/{print $2; exit}' "$f")
    echo "  - $s  (hostname: ${h:-?})"
  done
  [ "$found" = 0 ] && echo "  (none yet)"
  echo "The hostname does NOT tell apart machines with the same Windows account name —" >&2
  echo "never choose the slug from it alone. Confirm with the user before the first registration." >&2
  exit 2
fi

SLUG=$1
CONFIRM=0
[ "${2:-}" = "--confirm" ] && CONFIRM=1

# --- slug validation (code review finding) — BEFORE any write, including before
# creating a directory or changing machine-id. $SLUG literally becomes a path component
# ($MSDIR/$SLUG.md) and is persisted in $MID_FILE; without validation, a value such as
# "../../outside" or "C:\outside" writes outside docs/machine-state/. Accepts only the
# machine-name format: lowercase ASCII letters, digits and hyphen, starting with a letter
# or digit — rejects empty, dot, slash, backslash, space and absolute paths on purpose
# (none of those characters is in the class).
# --confirm NEVER bypasses this check: it runs before CONFIRM is used for anything, so a
# re-identification is only accepted if the new slug is valid too.
case "$SLUG" in
  '')
    echo "REFUSED: empty slug." >&2
    echo "Accepted format: lowercase ASCII letters, digits and hyphen, starting with a letter or digit (e.g. home, work, server)." >&2
    exit 2
    ;;
esac
if ! printf '%s' "$SLUG" | grep -qE '^[a-z0-9][a-z0-9-]*$'; then
  echo "REFUSED: invalid slug: '$SLUG'." >&2
  echo "Accepted format: lowercase ASCII letters, digits and hyphen, starting with a letter or digit (e.g. home, work, server)." >&2
  echo "Rejected: empty, dot, slash, backslash, space, path separator or absolute path." >&2
  exit 2
fi

# Refuses (fail-closed) to silently overwrite the local identifier or another machine's
# snapshot: if a machine-id is already stored and it differs from the requested slug,
# an explicit --confirm is required (deliberate re-identification — machine reformatted
# or renamed). Without it, a wrong slug by mistake would overwrite the wrong machine's
# snapshot with no warning at all.
if [ -n "$LOCAL_ID" ] && [ "$LOCAL_ID" != "$SLUG" ] && [ "$CONFIRM" != 1 ]; then
  echo "REFUSED: this machine's local identifier is '$LOCAL_ID', but '$SLUG' was requested." >&2
  echo "Confirm with the user before continuing. If it is deliberate (machine" >&2
  echo "reformatted or renamed), run again with --confirm:" >&2
  echo "    bash .agents/skills/estado-maquina/audit.sh $SLUG --confirm" >&2
  exit 3
fi

OUT="$MSDIR/$SLUG.md"
# Validate the real anchor before creating directories or changing machine-id.
# Comparing OUT's directory with MSDIR would be tautological if MSDIR were a symlink
# pointing outside the repository; the reference must be the real ROOT/docs.
root_real=$(cd "$ROOT" 2>/dev/null && pwd -P) || {
  echo "REFUSED: could not resolve the repository root." >&2
  exit 2
}
docs_real=$(cd "$ROOT/docs" 2>/dev/null && pwd -P) || {
  echo "REFUSED: could not resolve $ROOT/docs." >&2
  exit 2
}
if [ "$docs_real" != "$root_real/docs" ]; then
  echo "REFUSED: docs is not inside the real repository root." >&2
  exit 2
fi
if [ -e "$MSDIR" ]; then
  msdir_real=$(cd "$MSDIR" 2>/dev/null && pwd -P) || {
    echo "REFUSED: could not resolve $MSDIR." >&2
    exit 2
  }
  if [ "$msdir_real" != "$docs_real/machine-state" ]; then
    echo "REFUSED: docs/machine-state points outside the expected directory." >&2
    exit 2
  fi
else
  mkdir -p "$MSDIR" || { echo "REFUSED: could not create $MSDIR." >&2; exit 2; }
fi
out_dir_real=$(cd "$(dirname "$OUT")" 2>/dev/null && pwd -P) || {
  echo "REFUSED: could not resolve the snapshot directory." >&2
  exit 2
}
if [ "$out_dir_real" != "$docs_real/machine-state" ] || [ -L "$OUT" ] || { [ -e "$OUT" ] && [ ! -f "$OUT" ]; }; then
  echo "REFUSED: invalid snapshot destination or outside docs/machine-state." >&2
  exit 2
fi

mkdir -p "$MID_DIR"
printf '%s' "$SLUG" > "$MID_FILE"
have_claude=1; command -v claude >/dev/null 2>&1 || have_claude=0
have_node=1;   command -v node   >/dev/null 2>&1 || have_node=0

# --- 1. MCP servers -------------------------------------------------------------
# project  = what is in the root .mcp.json (authoritative; `claude mcp list` has a
#            known bug and does not show project scope reliably).
# user/local = read from `claude mcp get <name>`.
# account connector (claude.ai OAuth) = appears in list, but `claude mcp get`
#            answers "No MCP server found".
#
# A project-scope server "in .mcp.json" != "active on this machine": in -p mode
# (non-interactive, as used by an orchestrator) there is no .mcp.json approval prompt,
# so a server outside enabledMcpjsonServers (or inside disabledMcpjsonServers) simply
# does not start, with no visible error.
project_names=""
if [ "$have_node" = 1 ] && [ -f "$ROOT/.mcp.json" ]; then
  project_names=$(node -e 'try{const o=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8"));console.log(Object.keys(o.mcpServers||{}).join("\n"))}catch(e){}' "$ROOT/.mcp.json" 2>/dev/null)
fi
listed_names=""
if [ "$have_claude" = 1 ]; then
  # `claude mcp list` sometimes appends an "MCP config diagnostics" block after the
  # list (missing env var, server in conflicting scopes) — those lines also look like
  # "name: text" and the sed below would mistake them for servers. Cut everything from
  # that header on before extracting names.
  listed_names=$(claude mcp list 2>/dev/null | awk '/^MCP config diagnostics/{exit} {print}' | sed -n 's/^\([^:]*\):[[:space:]].*/\1/p' | sed 's/[[:space:]]*$//')
fi

# Union of enabledMcpjsonServers / disabledMcpjsonServers across every settings file on
# this machine (project, project-local, user) — any one that lists the name counts, not
# only the most specific.
mcpjson_allowlist() {
  local field=$1 file
  [ "$have_node" = 1 ] || return
  for file in "$ROOT/.claude/settings.json" "$ROOT/.claude/settings.local.json" "$HOME/.claude/settings.json"; do
    [ -f "$file" ] || continue
    node -e 'try{const o=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8"));const a=o[process.argv[2]]||[];console.log(a.join("\n"))}catch(e){}' "$file" "$field" 2>/dev/null
  done
}
mcpjson_enabled=$(mcpjson_allowlist enabledMcpjsonServers | sed '/^$/d' | sort -u)
mcpjson_disabled=$(mcpjson_allowlist disabledMcpjsonServers | sed '/^$/d' | sort -u)

# enableAllProjectMcpServers: true is a second mechanism, independent of the named
# allowlist above — it turns on every project server at once, without an interactive
# prompt, also active in `-p`. A script that only looked at enabledMcpjsonServers would
# report "no allowlist" even with this flag on.
mcpjson_enable_all=0
if [ "$have_node" = 1 ]; then
  for file in "$ROOT/.claude/settings.json" "$ROOT/.claude/settings.local.json" "$HOME/.claude/settings.json"; do
    [ -f "$file" ] || continue
    v=$(node -e 'try{const o=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8"));console.log(o.enableAllProjectMcpServers===true?"1":"")}catch(e){}' "$file" 2>/dev/null)
    [ "$v" = "1" ] && mcpjson_enable_all=1
  done
fi

mcp_rows() {
  local all n info scope
  all=$(printf '%s\n%s\n' "$listed_names" "$project_names" | sed '/^$/d' | sort -u)
  [ -z "$all" ] && { echo "| _(no server detected — is \`claude\` on the PATH?)_ | — | — |"; return; }
  while IFS= read -r n; do
    [ -z "$n" ] && continue
    if printf '%s\n' "$project_names" | grep -qxF "$n"; then
      if printf '%s\n' "$mcpjson_disabled" | grep -qxF "$n"; then
        echo "| \`$n\` | project (in .mcp.json, outside the allowlist — inactive here) | .mcp.json |"
      elif [ -n "$mcpjson_enabled" ]; then
        if printf '%s\n' "$mcpjson_enabled" | grep -qxF "$n"; then
          echo "| \`$n\` | project (active) | .mcp.json |"
        else
          echo "| \`$n\` | project (in .mcp.json, outside the allowlist — inactive here) | .mcp.json |"
        fi
      elif [ "$mcpjson_enable_all" = 1 ]; then
        echo "| \`$n\` | project (active — enableAllProjectMcpServers) | .mcp.json |"
      else
        echo "| \`$n\` | project (no allowlist configured — active only with interactive approval; inactive in \`-p\`) | .mcp.json |"
      fi
      continue
    fi
    info=""
    [ "$have_claude" = 1 ] && info=$(claude mcp get "$n" 2>&1)
    label=$(classify_scope_from_get_output "$info")
    scope_out=${label%%|*}
    origin_out=${label#*|}
    echo "| \`$n\` | $scope_out | $origin_out |"
  done <<< "$all"
}

# --- 2. enabled plugins ------------------------------------------------------------
plugin_rows() {
  local any=0 pair scope file
  for pair in "project:$ROOT/.claude/settings.json" "user:$HOME/.claude/settings.json"; do
    scope=${pair%%:*}; file=${pair#*:}
    [ -f "$file" ] || continue
    [ "$have_node" = 1 ] || continue
    while IFS= read -r line; do
      [ -n "$line" ] && { echo "$line"; any=1; }
    done <<< "$(node -e '
      const fs=require("fs");
      try{ const o=JSON.parse(fs.readFileSync(process.argv[1],"utf8")); const ep=o.enabledPlugins||{};
        Object.keys(ep).sort().forEach(k=>{ if(ep[k]) console.log(`| \`${k}\` | ${process.argv[2]} |`); });
      }catch(e){}' "$file" "$scope")"
  done
  [ "$any" = 0 ] && echo "| _(no enabled plugin detected)_ | — |"
}

# --- 3. environment variable presence (name + set/unset, NEVER the value) ----------
env_rows() {
  local ex="$ROOT/.env.example" v
  [ -f "$ex" ] || { echo "| _(.env.example does not exist at the repository root)_ | — |"; return; }
  grep -E '^[A-Za-z_][A-Za-z0-9_]*=' "$ex" | sed 's/=.*//' | sort -u | while IFS= read -r v; do
    if [ -n "${!v:-}" ]; then echo "| \`$v\` | set |"; else echo "| \`$v\` | unset |"; fi
  done
}

# --- 4. `env` block of settings.json (local config that does not sync through git) --
# Only allowlisted keys show their value; any other key shows only set/unset, because
# the settings `env` block can hold secrets.
ENV_SETTINGS_ALLOWLIST="SLASH_COMMAND_TOOL_CHAR_BUDGET"
settings_env_rows() {
  local any=0 pair scope file line
  for pair in "project:$ROOT/.claude/settings.json" "local:$ROOT/.claude/settings.local.json" "user:$HOME/.claude/settings.json"; do
    scope=${pair%%:*}; file=${pair#*:}
    [ -f "$file" ] || continue
    [ "$have_node" = 1 ] || continue
    while IFS= read -r line; do
      [ -n "$line" ] && { echo "$line"; any=1; }
    done <<< "$(node -e '
      const fs=require("fs");
      try{ const o=JSON.parse(fs.readFileSync(process.argv[1],"utf8")); const e=o.env||{};
        const allow=process.argv[3].split(" ");
        Object.keys(e).sort().forEach(k=>{
          const v=e[k]; const set=(v!==null&&v!==undefined&&String(v)!=="");
          const shown=!set?"unset":(allow.includes(k)?`\`${String(v).replace(/[|`\r\n]/g," ")}\``:"set");
          console.log(`| \`${k}\` | ${shown} | ${process.argv[2]} |`); });
      }catch(e){}' "$file" "$scope" "$ENV_SETTINGS_ALLOWLIST")"
  done
  [ "$any" = 0 ] && echo "| _(no env key in settings.json)_ | — | — |"
}

# --- 5. skillOverrides (skill turned on/off per machine) ---------------------------
skill_override_rows() {
  local any=0 pair scope file line
  for pair in "project:$ROOT/.claude/settings.json" "local:$ROOT/.claude/settings.local.json" "user:$HOME/.claude/settings.json"; do
    scope=${pair%%:*}; file=${pair#*:}
    [ -f "$file" ] || continue
    [ "$have_node" = 1 ] || continue
    while IFS= read -r line; do
      [ -n "$line" ] && { echo "$line"; any=1; }
    done <<< "$(node -e '
      const fs=require("fs");
      try{ const o=JSON.parse(fs.readFileSync(process.argv[1],"utf8")); const s=o.skillOverrides||{};
        Object.keys(s).sort().forEach(k=>{
          const v=(typeof s[k]==="string"&&/^[A-Za-z0-9_-]{1,30}$/.test(s[k]))?s[k]:"(non-text value)";
          console.log(`| \`${k}\` | ${v} | ${process.argv[2]} |`); });
      }catch(e){}' "$file" "$scope")"
  done
  [ "$any" = 0 ] && echo "| _(no skillOverrides in settings.json)_ | — | — |"
}

{
  echo "---"
  echo "slug: $SLUG"
  echo "hostname: $HOST"
  echo "os: $OS_NAME"
  echo "generated: $(date +%Y-%m-%d)"
  echo "---"
  echo
  echo "# Machine state — \`$SLUG\`"
  echo
  echo "> Generated by \`.agents/skills/estado-maquina/audit.sh\`. If only the"
  echo "> \`generated:\` line changes and the inventory below stays the same, **do not commit**"
  echo "> — the value of this file is the inventory, not the date."
  echo
  echo "## MCP servers"
  echo
  echo "| server | scope | origin |"
  echo "|---|---|---|"
  mcp_rows
  echo
  echo "## Enabled plugins"
  echo
  echo "| plugin | scope |"
  echo "|---|---|"
  plugin_rows
  echo
  echo "## Environment variables (names from the root \`.env.example\`)"
  echo
  echo "| variable | presence on this machine |"
  echo "|---|---|"
  env_rows
  echo
  echo "## settings.json env (value only for allowlisted keys)"
  echo
  echo "| key | value | scope |"
  echo "|---|---|---|"
  settings_env_rows
  echo
  echo "## skillOverrides (skills turned on/off on this machine)"
  echo
  echo "| skill | mode | scope |"
  echo "|---|---|---|"
  skill_override_rows
} > "$OUT"

echo "written: docs/machine-state/$SLUG.md"
