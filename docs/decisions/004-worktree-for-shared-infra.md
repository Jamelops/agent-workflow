# 004 — Shared infrastructure is committed only from an isolated Git worktree

- **Status:** accepted
- **Date:** 2026-09-09
- **Related:** `001-shared-agent-brain.md`, `003-agent-routing.md`

> This public version is adapted from the private original. The set of protected
> folders is reduced to the folders that exist in this extract, and private session
> names, internal note numbers and project names were removed. The decision and its
> reasoning are unchanged.

## Context

Concurrent Claude Code (and Codex) sessions run in the same main working tree. In a
single day, four variations of the same root problem appeared:

1. `git add -A` capturing a file that belonged to another session.
2. A link script reporting success without checking what was actually on disk.
3. A push of a shared branch stacking commits from different sessions.
4. A parallel session committing and pushing another session's uncommitted work.

The mitigation already in use, explicit `git add <path>` and never `-A`/`.`, reduces
the risk but does not remove the cause: there is no isolation between sessions. Any
rule that depends on "noticing in time" has the same hole as manual discipline.

## Decision

**Hybrid, with automatic enforcement.**

Work that touches **shared infrastructure** is done and committed in an isolated
`git worktree`, on its own branch. Work inside a single project folder stays in the
main working tree, with the explicit `git add` discipline.

The worktree lives in a **sibling folder**, not inside the repository:

```
git worktree add ../agent-workflow-<task> -b <task>
cd ../agent-workflow-<task>          # work, test and commit here
# when done: push the branch and open a pull request
git worktree remove ../agent-workflow-<task>
```

Why a sibling folder and not `.worktrees/` inside the repository: the sibling folder
is outside the repository tree **by construction**, so nothing has to remember to
exclude it. An internal `.worktrees/` would depend on `.gitignore` plus a manual
exclusion in every future tool that scans the repository, and one of them would
eventually forget.

"Shared infrastructure" in this repository means:

- `.agents/skills/**`
- `docs/decisions/**`

Enforcement does not depend on discipline:

- **`.githooks/pre-commit`** (versioned) blocks a commit that touches shared
  infrastructure when the working tree is **not** an isolated worktree (detection:
  `git-dir` equals `git-common-dir`). Deliberate one-off escape:
  `git commit --no-verify`.
- `core.hooksPath` is local configuration per clone and does not travel through Git.
  Each clone enables it once with `git config core.hooksPath .githooks` (in the
  private setup, a session-start hook does this automatically).
- The **`triagem-risco-commit`** skill runs the same check in the agent's flow, to
  warn before the hook is hit.

## Consequences

- Changing a skill or a decision record requires opening a worktree: real friction
  for the "I only changed one line" case. `--no-verify` covers the deliberate
  one-liner.
- A clean `git merge` does not run `pre-commit`; the merge is the human checkpoint.
- `pre-push` is not covered in this version (variation 3 above). It remains a
  possible next step if push stacking comes back.
- It does not change the single-source rule of `001`.

## Addendum (2026-09-10, partly revoked on 2026-10-12): who merges

The body above said the merge to `main` is manual and is "the human checkpoint", but
not **who** runs it. Two sessions applied the ADR in opposite ways while citing the
same decision: one merged its own branch, the other left the merge to the owner. A
criterion was written: an agent could merge its own branch only for a brand-new skill
whose whole diff stayed inside that skill's folder, with no privacy or security
posture involved, and with smoke tests covering every distinct branch of the skill.
Anything else needed the owner.

The part that allowed an agent to merge was **revoked on 2026-10-12** (see the last
addendum): agents never merge, not even a new isolated skill. The list of what a
reviewer should look at more closely is still useful: shared configuration at the
repository root, another skill's `references/`, decision records, any change to
storage, privacy, security or compliance, a non-trivial edit to an existing skill,
and smoke tests that cover only some of the branches of a multi-branch skill.

## Addendum (2026-09-17): a commit without a pathspec sweeps the shared index

The body of this ADR solves collisions between **file contents** of concurrent
sessions. A later incident showed a mechanism that the body did not cover: the
exposure is not only file contents, it is the **Git index itself**, which is one
structure per working tree, not per session and not per path.

**What happened.** A session was correctly working in the main working tree, on a
file that is not shared infrastructure. It ran `git add <its file> && git status &&
git commit -m "..."` in one chain. The `commit`, without a pathspec, committed **the
whole real index**, including two files that another session had already staged.
The `git status` in the same chain showed the extra files only after the commit had
run, too late to stop it. Neither session used `git add -A`; both followed explicit
`git add <path>`, and they still collided. Path discipline on `add` does not close
the class, because a commit without a pathspec works at the index level.

**Decision.** `.githooks/pre-commit` gets a second check, **with no path carve-out**
(it applies to every commit in the main working tree, infrastructure or not): it
blocks `git commit` without a pathspec (bare, or `-a`/`-am`). A scoped commit
(`git commit -m "..." -- <path>`, the same paths as the `add`) makes Git build a
**temporary** index (`next-index-<pid>.lock`) holding only the requested paths; the
rest of the real index stays untouched for the other session to commit later. The
hook tells the two cases apart through `$GIT_INDEX_FILE`: containing `next-index`
means scoped; any other value (empty, `.git/index`, the `index.lock` of `-a`) means
bare. Escape: `git commit --no-verify`, same pattern as the infrastructure check.

**Why not a lock file.** The first idea was a lock or "active session" marker file
("another session is running, open a worktree"). It was dropped after reproducing
the mechanism in isolation: the scoped pathspec closes the collision **completely and
deterministically** (the real index never loses another session's staged files),
with no need to detect concurrent sessions, no state file that goes stale when a
session crashes, and no "how recent is recent" heuristic. Less infrastructure, same
guarantee.

**Verified under real concurrency**, not "should work": reproduced in a throwaway
repository with interleaved `add`/`commit` simulating the two sessions. Without a
pathspec, the second commit absorbs the first session's staged file (exactly the
incident); with a pathspec, the two commits come out separate, each with only its
own file, nothing lost. Also confirmed that the new check composes with the
infrastructure check (a scoped commit touching `.agents/skills/` outside an isolated
worktree is still blocked by the first check) and does not affect the isolated
worktree bypass (a bare commit inside an isolated worktree is still allowed, because
the worktree test exits before either check runs).

**New consequence.** Every commit in the main working tree, not only those touching
shared infrastructure, needs a scoped pathspec. This turns "commit task by task"
(already expected by convention) into a mechanical requirement, and it is part of
the Git rules in `AGENTS.md`.

### `MERGE_HEAD` exception (same addendum, 2026-09-17)

A merge commit cannot be scoped by pathspec: it has to reflect the full tree of both
parents, not a subset of paths. Without an exception, the pathspec check would block
the very commit that closes an isolated infrastructure branch.

**Tested before assuming the mechanism:** a **clean** `git merge --no-ff` (no
conflict) does not run `pre-commit`; Git finalizes the merge commit through
`pre-merge-commit` (a different hook, not installed here), so the pathspec check never
runs in that case. Only the **final commit of a conflicted merge**, resolved by hand
(`git add <resolved> && git commit`), actually goes through `pre-commit`, and in that
commit `MERGE_HEAD` is present.

**Decision:** `.githooks/pre-commit` exits early (before both checks) when
`git rev-parse -q --verify MERGE_HEAD` resolves. This covers the path that needs it
(a resolved conflict) without relying on the clean merge, which never reached the hook
anyway. The exception applies to both checks, because the commit that closes a merge
conflict belongs to the same category as the merge itself: the human checkpoint.

**Verified in three scenarios:** (1) clean `--no-ff` merge passes (the hook does not
run); (2) `--no-ff` merge with a forced conflict, resolved by hand, `git commit
--no-edit` without a pathspec passes, because `MERGE_HEAD` allows it; (3) regression:
the original incident (two staged files, one from "another session", bare commit
**outside** a merge) is still blocked; `MERGE_HEAD` is absent in that case, so the
exception does not fire by mistake.

## Addendum (2026-10-12): pull requests, drafts and merge

Process rule for pull requests opened by agents.

1. **Done:** when a pull request is finished, tested, has no red checks and does not
   depend on a human decision or on another pull request, the agent that opened it
   marks it ready with `gh pr ready <number>`. Ready means ready for human review and
   merge, not a request for the agent to merge.
2. **Blocked:** if the pull request depends on a human decision or on another pull
   request, it stays a draft and its body starts with the line
   `Blocked by: <what>`. When the cause is resolved, the line goes away and the pull
   request leaves draft.
3. **Merge:** only the repository owner merges, with "Create a merge commit". An agent
   never merges a pull request, ready or draft.
4. **Ownership:** each session marks ready only the pull requests it opened. Another
   session's pull request is changed only when the owner asks.
5. **Relation to the 2026-09-10 criterion:** rule 3 also covers a new isolated skill.
   The automatic-merge part of the 2026-09-10 addendum is **revoked** on this point.
   The rest of that addendum stays as it is.
