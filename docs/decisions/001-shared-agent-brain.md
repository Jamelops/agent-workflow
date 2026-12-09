# 001 — One repository as the shared operational brain for all agents

- **Status:** accepted
- **Date:** 2026-09-08
- **Related:** `003-agent-routing.md`

## Context

Three agents use the same operational knowledge: an orchestrator agent and two
coding agents (Claude Code and Codex). Before this decision there was a real risk of
keeping diverging copies: dozens of skills had been imported into the orchestrator
as physical copies; `AGENTS.md` and `CLAUDE.md` risked duplicating instructions; and
the orchestrator's own persona and memory files could be confused with engineering
memory.

## Decision

The repository is the **single operational source of truth**. The split is:

| Layer | Where | Role |
|---|---|---|
| Identity and personal memory of the orchestrator | kept **outside the repository** | persona, preferences, conversational memory |
| Shared operational knowledge | `AGENTS.md`, `.agents/skills/`, routing policy, `docs/` — **in the repository** | how engineering work is done |

Rules:

1. **One physical copy of each skill**, in `.agents/skills/`. No copies kept in sync
   by a script. Each agent reads that folder through its own mechanism (an external
   skills directory, native discovery, or a local plugin).
2. `CLAUDE.md` imports `AGENTS.md` and adds only what is genuinely specific to Claude
   Code (a few lines at most). `AGENTS.md` is the main instruction file, written as a
   **map** that points to the docs instead of growing.
3. The orchestrator's identity never enters the repository.
4. A versioned docs folder holds persistent operational memory: architecture,
   conventions, current state, learnings, decisions and handoffs between agents.
   Only the decisions are published in this extract, under `docs/decisions/`.

## Consequences

- **Positive:** edit once, every agent sees it. No drift. Auditable diffs.
- **Positive:** clear separation between identity and operations.
- **Cost:** the canonical skills folder moved to `.agents/skills/`, which required
  updating every reference to the old location (docs, link scripts, hooks, agent
  configuration) and re-linking skills on each machine.
- **Cost:** Claude Code sees the skills under a plugin namespace
  (`<plugin>:<skill>`). Expected, not a problem.
- **Reversible by:** a Git tag created right before the change.
