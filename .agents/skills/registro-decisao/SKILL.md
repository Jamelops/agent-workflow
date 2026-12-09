---
name: registro-decisao
description: >
  Creates an ADR (Architecture Decision Record) when a structural decision is closed in a project:
  structure, dependency, non-functional characteristic or construction technique (switching
  databases, adopting a queue or cache, changing the auth pattern, reorganizing folders, choosing
  a framework, defining the deploy). Triggers on "record this decision", "this becomes an ADR",
  "document the decision", "/registro-decisao", or right after such a choice is closed. Does NOT
  trigger for an aesthetic choice, a reversible change with no cost, a bug fix, or "record what
  changed" (that is a commit message).
---

# Decision record — ADR

Based on Architecture Decision Records (Michael Nygard, 2011), an established industry practice.
The idea: a weighty decision does not live only in the head of whoever made it, nor lost in the
commit history. It becomes a short file, versioned with the code, that preserves **the
reasoning**: the context that existed, what was decided, and what that came to imply. Six months
later, when you (or someone else) look at the code and think "why on earth is it like this?", the
ADR answers without rebuilding the whole conversation.

## 1. Calibration — only create an ADR for a decision that matters

This is the critical part. It is what separates a useful ADR from documentation noise. Create an
ADR **only** when the decision affects at least one of these:

- **Structure** — folder or layer architecture, how modules are divided, the boundary between
  parts of the system.
- **Dependency** — adopting, switching or removing a database, framework, core library, external
  service, runtime.
- **Non-functional characteristic** — a decision made because of performance, scale, security,
  cost, availability, offline-first.
- **Construction technique** — the auth pattern adopted in the project, the data migration
  strategy, the way of deploying, a test convention the whole project will follow.

**Do not create an ADR** for: an aesthetic choice, a variable name, a screen layout, a change that
can be reverted at no cost, a bug fix, a local refactor, or "I want to note what I did today".
None of that is an architectural decision; it is normal work, covered by a commit.

Before creating the file, ask the same question as the `arquitetura-proporcional` skill: **"is
this really structural, or is it reversible without pain?"** If it is reversible without pain, it
does not become an ADR. Same question, two skills: one decides how much architecture to apply,
the other decides whether the decision deserves a record.

When genuinely unsure whether to create one: describe the decision in one sentence and ask the
user whether it carries the weight of an ADR. Do not create one by reflex.

## 2. Where it goes and how it is named

- Folder: `docs/decisions/` at the root of **the project's** repository, never in a different
  repository and never in personal notes (see section 6).
- Name: `NNNN-short-title.md`, with `NNNN` a sequential four-digit number (`0001`, `0002`, …).
  Look at the files already in the folder to get the next number. If the folder does not exist,
  create it and start at `0001`.
- Short title in the file name, in kebab-case: `0003-switch-supabase-to-managed-postgres.md`.
- **Exception: decisions about this agent-workflow repository itself** (skills, agents, hooks,
  repository conventions) go in its own `docs/decisions/NNN-short-title.md`, with that folder's
  numbering (**three** digits: `001`…; look at the last file in the folder) and the title
  `# NNN — Title`. The rest of this skill (format, status, calibration) applies the same way.

## 3. File format

Use exactly this structure:

```markdown
# NNNN — Decision title

- **Status:** Proposed | Accepted | Superseded by NNNN
- **Date:** YYYY-MM-DD

## Context

The situation that forced the decision, told neutrally: only the facts and the constraints,
without already pushing toward the chosen solution. Whoever reads it later needs to understand
the problem before seeing the answer.

## Decision

What was decided, directly, in the present tense. "We will use X", "The project now does Y". One
or two sentences are enough if the decision is clear.

## Consequences

What this decision implies, positive **and** negative. What becomes easier, what becomes harder,
what trade-off we accept, what needs to be done because of it. An honest negative consequence
here is worth more than an ADR that lists only advantages.
```

The status starts as **Proposed** while the decision is still open, and becomes **Accepted**
when it is closed. `Superseded by NNNN` only appears when a new ADR overturns this one (section
4).

## 4. Immutability — an accepted ADR is not edited

Once the status is **Accepted**, the content does not change anymore. If the decision is
revisited, you:

1. Create a **new** ADR with the next number, whose Context starts by referencing the old one
   ("Supersedes ADR 0003, which decided X; it changed because…").
2. Go back to the old ADR and change only its Status to `Superseded by NNNN`, nothing besides
   that line.

The old ADR stays there, with its original reasoning intact. The value lies precisely in seeing
the sequence: what we thought before, and why we changed our minds. Editing over it erases that.

Fixing a typo or a broken link in an accepted ADR is fine. Rewriting Context, Decision or
Consequences is not.

## 5. When the decision came out of a structured debate

If the structural decision was resolved through a structured multi-agent debate (a "council" of
agents with different lenses, a review panel), **do not rewrite the reasoning from scratch**. The
final verdict (where there was agreement, where there was disagreement, what the recommendation
was) becomes the direct basis of the ADR's **Context** and **Consequences**. The ADR can even say
"decision closed through a council on DATE" and summarize the verdict instead of redoing the whole
argument. The debate produces the thinking; the ADR records the result in a place that stays
versioned with the code.

## 6. Boundary with personal notes — not connected, on purpose

An ADR lives **inside the project's repository**, versioned with the code: that is the standard
convention and its reason to exist. Personal notes or a cross-machine memory store are about
general life and things that do not belong to a specific repository. They are different layers
by design. Do not copy an ADR into personal notes, and do not turn a personal note into an ADR. If
the decision belongs to a project, it is an ADR in that project's repository, period.

## 7. What an ADR is not

- Not a changelog: a changelog lists what changed version by version; an ADR records *why* a
  weighty choice was made, once.
- Not a replacement for a commit message: a commit describes the code change; an ADR describes the
  decision that motivated a series of changes.
- Not a diary: if it does not affect structure, dependency, a non-functional characteristic or a
  construction technique, it does not go in.

## Checklist before saving the ADR

1. Does this decision affect structure, dependency, a non-functional characteristic or a
   construction technique? If not, it is not an ADR.
2. Is it reversible at no real cost? If so, it is not an ADR.
3. Is the Context neutral, or already biased toward the decision I made?
4. Do the Consequences also list the downside, or only advantages?
5. If it came out of a structured debate, did I reference the verdict instead of rewriting
   everything?
6. Is the number `NNNN` the next free one in that project's `docs/decisions/` (or, for a decision
   about this repository, the next free `NNN` in its `docs/decisions/`)?
