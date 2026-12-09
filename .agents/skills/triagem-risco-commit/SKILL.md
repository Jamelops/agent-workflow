---
name: triagem-risco-commit
description: >
  Classifies the risk of a diff before a commit, to decide whether to go straight ahead or run a
  review first. Triggers when the user is about to commit ("I'm going to commit", "make the
  commit", "commit this", "can I commit?", "/triagem-risco-commit") or asks for a look at the diff
  before closing. HIGH risk: authentication, credentials or tokens; production or deploy
  configuration; database migration or schema; financial logic; a diff too large to review in one
  pass.
---

# Risk triage before a commit

Analyse the diff and score its risk, without suggesting a human reviewer, because the user works
solo. The goal is not to block commits; it is to catch the case where a sensitive change was about
to go in without the right review, and to point to that review beforehand.

## How to look

Look at **the whole diff at once** (`git diff` of what will go into the commit), not file by file.
Risk usually appears in the combination: a config file plus a query change plus a new endpoint
count together, not in isolation. Read the whole and decide: high or low.

## Before the diff: sweep untracked files

`git diff` does not show untracked files. If the commit is going to be made with `git add -A` /
`git add .`, every new file **outside `.gitignore`** goes in with it, including a test `.env`, a
dump, a loose key, a credentials file. Before classifying risk, run `git status` (or
`git status --porcelain`) to see the non-ignored untracked files and sweep each one for secret
patterns: `ghp_`, `sk-`, `AKIA`, `xox[bap]-`, `-----BEGIN … PRIVATE KEY-----`,
`Authorization: Bearer`, `password =`, `api_key =`. Found one → HIGH risk, and the
recommendation is an explicit `git add <path>` of only what belongs to the change, **never**
`git add -A`, plus sending it to `security-review`. This applies even if `git diff` is clean.

## Shared infrastructure: isolated worktree, not the main working tree

Before classifying content, check **where** the commit will come from. If the staged diff touches
`.agents/skills/` or `docs/decisions/`, that commit **does not leave the main working tree**: it
comes from an isolated `git worktree` with its own branch, and the merge to `main` goes through a
pull request. Reason: concurrent agent sessions in the same working tree have already captured
someone else's files, stacked commits and run batch scripts without checking the disk (decision
`docs/decisions/004-worktree-for-shared-infra.md`).

How to tell whether it is isolated: `git rev-parse --git-dir` differs from
`git rev-parse --git-common-dir` → it is a worktree, allowed. Equal → it is the main one.

- **In the main working tree, touching shared infrastructure** → do not commit here. Point to
  `git worktree add ../agent-workflow-<task> -b <task>` (a sibling folder, outside the repository
  tree on purpose, see ADR 004), move the work there, commit, and open a pull request at the end.
  The `.githooks/pre-commit` hook blocks this commit anyway; this skill only warns before it is
  hit.
- **Who merges to `main`** → always the repository owner (ADR 004, 2026-10-12 addendum). The agent
  does not merge, not even a **new** isolated skill: it opens a pull request and the merge is the
  owner's. Inside the pull request, what the review should look at most closely is still: shared
  configuration at the repository root (`.gitignore`, `*.example.json`), another skill's
  `references/`, `docs/decisions/**`, any privacy, security or compliance posture, an existing
  skill, and a smoke test that does not cover **every branch** the skill handles (each mode, each
  type of input).
- **Deliberate one-liner** (fixing a typo already committed, etc.) → `git commit --no-verify`, and
  say explicitly that the escape was used.

## Every commit in the main working tree: pathspec on the `commit`, not only on the `add`

An explicit `git add <path>` (above) only protects what THIS session includes in THIS commit. It
does not protect against ANOTHER session's `commit` sweeping what you already staged: a
`git commit` **without a pathspec** (bare, or `-a`/`-am`) works on the real index of the working
tree, which is shared between sessions, and commits **everything** in it, even what another
session staged. This happened with both sessions following explicit `git add` (ADR 004,
2026-09-17 addendum): the index is per working tree, not per session.

Fix: scope the `commit` with the **same paths** as the `add`: `git commit -m "..." --
<path1> <path2>`, never a plain `git commit -m "..."`. `.githooks/pre-commit` already blocks a
commit without a pathspec in the main working tree (it composes with the infrastructure check:
one blocks by path, the other by the absence of a pathspec, and both apply together). This skill
warns before the hook is hit, just as it does for shared infrastructure.

- **Committing in the main working tree (not in an isolated worktree)** → the final command must
  be `git commit -m "..." -- <path(s)>`, with the same paths as the `git add` run before.
- **Deliberate escape** (rare: only when you are sure no concurrent session shares the index) →
  `git commit --no-verify`, and say explicitly that the escape was used.

## HIGH risk signals

Mark it high if the diff touches any of these:

- **Authentication / credentials / tokens** — login logic, session, JWT, password hashing, API
  key, secret, sensitive environment variable, user permission or role.
- **Production or deploy configuration** — production environment file, CI/CD pipeline, deploy
  script, infrastructure configuration, a feature flag that changes production behaviour.
- **Database migration / schema change** — `CREATE`/`ALTER`/`DROP`, a new column, a type change,
  an index, an RLS policy, a migration file.
- **Financial or payment logic** — calculation of amounts, balances, fees, a payment integration,
  anything where a mistake becomes the wrong amount of money.
- **A diff too large to review in one pass** — many things together, several fronts in the same
  commit. Here the problem is not that the content is sensitive; it is that the volume hides a
  mistake. Suggest splitting it into smaller commits before going on.

## If it is HIGH risk — where to send it

Do not repeat the content of the skills below. Only point to which one(s) to run before
committing, depending on what the diff touched:

- **Touched auth, credentials, tokens, production config, a public endpoint, upload, webhook** →
  run `security-review` first. If it reports something CRITICAL, stop everything and show it to
  the user.
- **Touched a query, procedure, schema or migration** → run a database review first (correctness
  and efficiency of the query itself, separate from security).
- **Changed structure — folder architecture, layers, a core dependency, a project pattern** → run
  `arquitetura-proporcional` to check whether the change is proportional to the project.
- **The structural change is a weighty decision, not just sensitive code** → that is **the same
  signal that triggers an ADR**. Say it explicitly: "this looks like a structural decision; besides
  the review, consider recording it with `registro-decisao`." Do not leave it implicit just
  because you already pointed to security or the database. Moving a credential is a security risk
  and nothing more; switching databases is a risk **and** an ADR.
- **After the risk pointed out has been handled** → before calling the change done, suggest an
  end-to-end test in a real browser if it is a frontend change.

Practical order: handle what the reviews point out → (if applicable) record the ADR → real test →
commit.

> The user works solo: this skill never suggests a human reviewer as the next step, not even for
> HIGH risk. The "reviewer" is always one of the reviews above.

## If it is LOW risk

Block nothing. Confirm in one line what the diff does and go straight to the commit in the
**Conventional Commits** format defined in `AGENTS.md`: `type(scope): short imperative description,
no final period`. Do not invent ceremony for a small change.

## Triage checklist

1. Did I look at the whole diff together, not file by file?
1b. Did I run `git status` and sweep the non-ignored untracked files for secret patterns before any `git add -A`?
1c. Does the diff touch `.agents/skills/` or `docs/decisions/`? → it must come from an isolated `git worktree`, not the main working tree, and the merge to `main` belongs to the owner: the agent opens a pull request and does not merge, not even a new isolated skill (ADR 004, 2026-10-12 addendum).
1d. Am I committing in the main working tree (not an isolated worktree)? → the final `git commit` takes `-- <path(s)>` with the same paths as the `add`, never plain (ADR 004, 2026-09-17 addendum).
2. Does it touch auth, credentials, tokens, production config, schema, or money? → high risk.
3. Is it too large to spot a mistake in one pass? → high risk, suggest splitting.
4. If it is high: did I point to the right review (`security-review` / database review /
   `arquitetura-proporcional`) instead of repeating its content?
5. Is the structural part also a weighty decision? → I mentioned `registro-decisao`.
6. If it is low: did I go straight to Conventional Commits without blocking?
