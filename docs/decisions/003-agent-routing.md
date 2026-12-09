# 003 — Routing and concurrency between Claude Code and Codex

- **Status:** accepted
- **Date:** 2026-09-08
- **Related:** `001-shared-agent-brain.md`

## Context

An orchestrator agent delegates programming tasks to two coding agents. We need
(a) a way to decide which one to use, and how, and (b) a guarantee that the two do
not corrupt each other's work in the same repository.

Routing by a fixed domain rule ("frontend = Claude, backend = Codex") is shallow and
ages badly. At the same time, this is not the moment to build a learning system.

## Decision

### Routing

A versioned YAML routing policy (v1, not included in this extract) defines
**strategies per task type**, not the agent itself:

| Type | Strategy |
|---|---|
| `small_fix` | `single_agent` |
| `implementation`, `debugging`, `architecture` | `best_available` |
| `code_review` | `cross_review` |
| `high_risk` | `implement_and_cross_review` |

`best_available` means the orchestrator picks the agent case by case (context,
history, availability, quota). High-risk signals (authentication, credentials,
migrations, production configuration, payments, a large diff) raise any task to
`high_risk`.

The policy is data, not code: it can be extended without touching logic.

### Concurrency

**Strictly sequential execution** in this version:

```
orchestrator → agent A finishes → orchestrator checks `git status` / diff → agent B starts
```

- Never both agents editing the same working tree at the same time.
- Delegated sessions always start in the repository root.
- Explicit `git add <path>`, never `-A` or `.`: concurrent sessions had already
  committed files that belonged to another session.
- Handoff between A and B goes through a handoff file, not through a commit of
  half-finished work.
- The orchestrator has **no** automatic push to GitHub.

Parallelism (Git worktrees, isolated branches, controlled merge) is left for a future
decision, if a real need appears. In this version, safety beats speed.

## Consequences

- **Positive:** one agent cannot overwrite the other; the state can be inspected
  between steps.
- **Positive:** changing a routing strategy means editing YAML.
- **Cost:** no gain from parallelism; an implement → review chain is serial.
- **Cost:** `best_available` depends on the orchestrator's judgement. Acceptable and
  intended at this stage (it avoids a bad fixed rule).
