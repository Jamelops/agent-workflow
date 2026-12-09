# agent-workflow: instructions for every agent

This file is the single source of truth for any AI agent working in this repository
(Claude Code, Codex or others). `CLAUDE.md` only imports it. Keep this file a map:
details live in `docs/decisions/` and in the skills.

## Where things are

| Need | Location |
|---|---|
| Shared instructions (this file) | `AGENTS.md` |
| Skills shared by every agent, one folder each | `.agents/skills/<name>/` |
| Architecture decision records (ADRs) | `docs/decisions/NNN-*.md` |
| Commit guard for concurrent sessions | `.githooks/pre-commit` |
| MCP servers (secrets as `${VARIABLES}`) | `.mcp.json`, names in `.env.example` |

## Before starting a task

1. Make sure the working tree is up to date with `main`.
2. Read the skill that matches the task before acting, if one exists.
3. Ask before any destructive or hard-to-reverse action: deleting files, rewriting
   history, changing production configuration, sending anything outside the machine.
4. If the task touches authentication, credentials, migrations, public endpoints or
   deploys, run the `security-review` skill. Stop and report any CRITICAL finding.

## Git rules

- Conventional Commits: `type(scope): short imperative description`, no final period.
  Types: `feat`, `fix`, `docs`, `refactor`, `chore`, `test`.
- Stage paths explicitly: `git add <path>`. Never `git add -A` or `git add .`.
- Scope every commit with the same paths: `git commit -m "..." -- <path>`. The Git
  index is shared by every session in a working tree, so a commit without a pathspec
  can sweep in files another session staged. Merge commits are the only exception.
- Shared infrastructure (`.agents/skills/` and `docs/decisions/`) is committed only
  from an isolated `git worktree` in a sibling folder:
  `git worktree add ../agent-workflow-<task> -b <task>`.
- `.githooks/pre-commit` enforces the two rules above. Enable it once per clone with
  `git config core.hooksPath .githooks`. Details: `docs/decisions/004-worktree-for-shared-infra.md`.
- Never `push --force` and never rewrite published history.
- Work reaches `main` through a pull request. A human merges it; agents do not.

## Security

- Never commit a secret, token, password or key: not in code, skills or docs.
- `.mcp.json` references secrets as `${VARIABLE}`; real values live only in the
  environment of each machine.
- Never print a secret value in output, logs or reports.

## After finishing a task

1. Run the relevant tests and report the real result, including failures.
2. If a structural decision was made, record it with the `registro-decisao` skill.
3. Do not change the core rules in this file on your own; propose the change instead.

## General

- One source of truth per topic: link to it instead of copying it.
- Point out the problem or risk before proposing a solution.
- Challenge a weak premise before agreeing with it.
