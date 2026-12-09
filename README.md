# agent-workflow

A small, working setup for running several AI coding agents (Claude Code, Codex and others) on one personal codebase without them stepping on each other.

This is a sanitized extract of a private repository I use every day. I am an IT support assistant in Brazil who builds internal tools and learns to engineer with AI agents. Everything here was built with AI assistance. The decisions recorded in the ADRs are mine.

## Problems this setup solves

**1. Every agent reads different instructions.**
One file, `AGENTS.md`, is the single source of truth. `CLAUDE.md` is a one-line pointer to it, so Claude Code, Codex and any other agent read the same rules.

**2. Concurrent agent sessions corrupt each other's commits.**
Several sessions in the same working tree led to commits that swept in someone else's staged files. The fix is in [ADR 004](docs/decisions/004-worktree-for-shared-infra.md) and enforced by a Git hook (`.githooks/pre-commit`): commits in the main working tree must name their paths explicitly, and changes to shared infrastructure must come from an isolated `git worktree`.

**3. Nobody remembers why something was decided.**
Structural decisions are written down as ADRs in `docs/decisions/`. A skill (`registro-decisao`) writes the record right after a decision is made.

**4. Agents run on the wrong model.**
[ADR 007](docs/decisions/007-model-per-agent.md) pins a model per agent in its frontmatter instead of switching by hand.

**5. Two machines drift apart.**
The `estado-maquina` skill snapshots one machine's Claude Code setup (MCP servers, plugins, and whether each environment variable is set or unset, never its value) into a versioned file, and compares two machines.

## Layout

```
AGENTS.md                  shared instructions for all agents
CLAUDE.md                  one-line pointer to AGENTS.md
.agents/skills/            skills shared by every agent (one folder per skill)
.claude/agents/            example subagents, each with a pinned model (ADR 007)
.githooks/pre-commit       worktree and pathspec guard from ADR 004
docs/decisions/            ADRs
.mcp.json                  MCP servers; secrets are ${VARIABLES}, never values
.env.example               names of the variables the MCP servers need
```

## Enabling the hook

Git does not run hooks from the repository on its own. Turn the guard on once per clone:

```
git config core.hooksPath .githooks
```

## Skills in this repo

| Skill | What it does |
|---|---|
| `security-review` | Two modes: audit existing code, or guide design before coding. Based on OWASP Top 10:2025 and ASVS 5.0. |
| `arquitetura-proporcional` | Matches architectural rigor to the real size of the project, so a small tool does not get enterprise layers. |
| `registro-decisao` | Writes an ADR after a structural decision. |
| `triagem-risco-commit` | Classifies the risk of a diff before committing and says which review to run first. |
| `estado-maquina` | Snapshots and compares the agent setup of two machines. |
| `arduino-embarcado` | Writes and reviews C/C++ for AVR and ESP boards, aimed at mistakes LLMs make: invented library APIs, accidental recursion, buffer and integer overflow. |
| `diagrama-hardware` | Generates SVG wiring and pinout diagrams for documentation. |

Skill descriptions are the trigger text agents match against, so they are written to fire on specific phrases.

## What is not here

Personal notes, employer data, credentials, server and hosting configuration, and skills I use but did not write.

## Status

A solo project in active use. The skills are prompt files tested by running them on real tasks, not by an automated suite. Expect rough edges.

## License

MIT
