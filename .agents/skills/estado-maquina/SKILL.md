---
name: estado-maquina
description: >
  Snapshots the Claude Code setup of ONE machine (MCP servers with their scope, enabled plugins,
  and the presence, set or unset and never the value, of each environment variable listed in the
  root .env.example) into a versioned file docs/machine-state/<slug>.md, and compares two machines
  to show what exists on one and not on the other. Use it when the user asks "generate this
  machine's state", "update the machine-state", "compare home and work", "what does the home
  machine have that the work one does not", or right after adding or removing an MCP server or a
  plugin. Never writes a secret value. Does not trigger on its own, only when explicitly asked.
---

# Machine state — snapshot and comparison between machines

The user switches between machines (for example a home computer and a work computer).
Configuration that lives outside Git (`~/.claude.json`, `~/.claude/settings.json`, machine
environment variables) does not sync, so one machine accumulates MCP servers and plugins the other
does not have, and that only shows up when something breaks. This skill turns that state into one
versioned file per machine, so that `git pull` brings the state of both and the difference can be
read with `git diff`.

**Not the same as a skill inventory audit.** An inventory audit looks at the collection of skills,
commands and plugins on ONE machine looking for overlap and ambiguous triggers: judgement,
ephemeral output, run rarely. This skill is a factual snapshot, without judgement, whose value is
the diff between two machines, and it runs every time you switch machines. The snapshot is good
input for an inventory audit, and vice versa: they reference each other, they do not merge.

## What it delivers

`docs/machine-state/<slug>.md` with five sections, all sorted (clean diff):

1. **MCP servers** — name, scope (`project` / `user` / `local` / `account connector (OAuth)`),
   origin. The `project` scope comes from reading the root `.mcp.json` directly, **not** from
   `claude mcp list` (which has a known bug and does not show project scope reliably).
   `user`/`local` come from `claude mcp get <name>`. A `claude.ai *` connector appears in `list`
   and `get` answers **"No MCP server found" OR "Scope: claude.ai config"**: both forms are the
   same concept (messages differ between platforms and CLI versions; the second form was confirmed
   on a Linux install), classified by the same function (`scope-classify.sh`, testable in
   isolation through `tests/test-scope-classify.sh`, without the `claude` binary).
2. **Enabled plugins** — from `enabledPlugins` in the repository's `.claude/settings.json`
   (project scope) and in `~/.claude/settings.json` (user scope).
3. **Environment variables** — the names extracted from the root `.env.example`, each marked `set`
   or `unset` on this machine. **Only the name and the boolean. Never the value.**
4. **`settings.json` env** — the keys of the `env` block of `~/.claude/settings.json` (and of the
   repository's `.claude/settings.json` / `settings.local.json`), with the **value only for keys
   on the allowlist** in `audit.sh` (today `SLASH_COMMAND_TOOL_CHAR_BUDGET`, the cap on the skill
   listing). Any other key appears only as `set`: the settings `env` block can hold secrets.
5. **`skillOverrides`** — skills turned on or off per machine (user, project and local). When the
   project starts using a new class of local configuration, the snapshot gains a section for it;
   otherwise the inventory stays right about what it measures and blind to what matters.

## 1. Identify the machine

The snapshot needs a stable `slug` (for example `home`, `work`). **Never let the Windows
`hostname` decide on its own**: two machines can share an identical hostname (same account name),
so that field does not tell the real machines apart.

The real identifier is local to the clone/machine, outside Git:
`.local/estado-maquina/machine-id` (the root `.local/` is ignored by `.gitignore`, so it never
syncs between machines, which is exactly the property needed here).

```bash
bash .agents/skills/estado-maquina/audit.sh          # no argument
```

This prints the hostname, the OS, the current content of `.local/estado-maquina/machine-id` (if
it exists) and the slugs already recorded in `docs/machine-state/`, and exits with code 2.

- If `.local/estado-maquina/machine-id` already exists → use the slug stored in it, without asking
  again.
- If it does **not** exist (first time on this machine) → **ask the user** which machine this is
  before running `audit.sh <slug>`: that is the manual registration of the first run. The hostname
  and differences in `.claude/settings.local.json` (an MCP allowlist, for example) can help
  **investigate** which machine it is, but never decide on their own.

## 2. Generate the snapshot

```bash
bash .agents/skills/estado-maquina/audit.sh <slug>
```

Writes or rewrites `docs/machine-state/<slug>.md` and, the first time on this machine, stores
`<slug>` in `.local/estado-maquina/machine-id`. If the local identifier already exists with a
**different** slug from the one requested, the script **refuses** (exit 3) instead of
overwriting: confirm with the user first; if it is a deliberate re-identification (machine
reformatted or renamed), repeat with `--confirm`:
`bash .agents/skills/estado-maquina/audit.sh <slug> --confirm`.

The script is deterministic: running it twice on the same day with no real change → no diff (the
date is a day, not a timestamp).

## 3. Compare two machines

With both files in the repository (after `git pull`):

```bash
git --no-pager diff --no-index docs/machine-state/home.md docs/machine-state/work.md
```

The tables are sorted, so the diff shows line by line what is on one machine and not on the other.
Give the user a summary: "only at home: X, Y", "only at work: Z", "different scope: W (user at
home, project at work)".

## 4. Security rules

- **Never** write a token, key or password value in the file. `audit.sh` already emits only
  `set`/`unset` for environment variables; do not work around that by adding the value "for
  reference".
- If an MCP server shows up with a literal embedded secret in `claude mcp get` (an
  `Authorization: Bearer <value>` header), the snapshot records only the name and the scope; the
  value does not go in. If that reveals a literal secret where a `${VAR}` should be, it is a
  finding to report to the user, not to copy.

## 5. Before committing

- **Always** go through the `triagem-risco-commit` skill before `git add`: sweep untracked files
  too, and check that no secret value got in.
- Explicit `git add` by path, and a commit scoped by the same path. Never `-A` / `.`
  (concurrent sessions in the repository, ADR 004).
- **Where to commit:**
  - A change **only** in `docs/machine-state/<slug>.md` (you ran the snapshot): commit from the
    main working tree, `git add docs/machine-state/<slug>.md` and
    `git commit -m "..." -- docs/machine-state/<slug>.md`. It is not infrastructure blocked by
    `.githooks/pre-commit`, so no worktree is needed.
  - A change **to this skill** (`.agents/skills/estado-maquina/**`): shared infrastructure, so an
    isolated worktree `../agent-workflow-<task>` and a pull request (ADR 004).

## Tests

```bash
bash .agents/skills/estado-maquina/tests/test-scope-classify.sh
python .agents/skills/estado-maquina/tests/test-audit-paths.py
```
