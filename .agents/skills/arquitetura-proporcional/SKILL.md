---
name: arquitetura-proporcional
description: >
  Calibrates the level of architectural rigor to the real size of the project before writing or
  reviewing code. Avoids both shallow generic code and heavy abstraction (Repository, DI, DTOs in
  every layer) applied without a real reason. Use it whenever writing or reviewing new code in any
  project: web apps, internal tools, scripts that will live on, or microcontroller firmware. It
  does not apply to day-to-day support SQL nor to one-off scripts that run once.
---

# Architecture proportional to the project

Heavy architectural patterns (Hexagonal, Repository, DI/IoC, DTOs in every layer,
Strategy/Factory for everything) only pay for themselves when there is a real reason: a large
team, several real implementations that need to be swapped, a long project life. Applying them
to a small solo app or to Arduino firmware is the classic mistake of a small company copying a
microservice architecture built for Big Tech scale: heavy work with nobody to collect the
benefit.

## Questions before writing anything
1. Does more than one person work on this project, or is it just me?
2. Is there a real second implementation planned (a second database, a second provider), or is it
   a hypothesis?
3. Does this code need to survive for years, or is it a validation build or prototype?

If the answer is "just me, hypothesis, prototype", do not apply the heavy patterns of section 3.
Go to section 2 and stop.

## 1. What always applies, regardless of project size
- Variable and function names reflect the real domain (`calculateAccountBalance`, not
  `processData`).
- Specific error handling: never an empty catch, never a silent generic catch.
- Functions small enough to fit in your head, but do not split just to hit a line target;
  splitting too fine is the same over-engineering mistake as splitting too little.
- Can this logic be tested without the real database or API running? If not, that usually means
  business logic and the external call are glued together. Separate THOSE TWO, with no extra
  layer beyond that.
- No abstraction nobody asked for: no interface for a single implementation, no factory for a
  single product, no config file for a value that never changes. Abstraction buys flexibility; it
  is only worth the price when someone will actually use that flexibility, not "we might need it
  one day".

## 2. Calibration by stack
- **Arduino / embedded firmware:** procedural code is normal and correct here; do not force
  classes, do not force DI. Memory and real time matter more than OOP purity. An explicit state
  machine is the right pattern, not the Strategy pattern.
- **Google Apps Script (internal tools and dashboards):** a pragmatic script style is expected.
  Being CONFIG-driven is already the right abstraction for the size of the project; no Repository
  or DTO on top of that.
- **PL/SQL:** not object-oriented, the patterns of section 3 do not apply. Focus on clear
  procedures, named after the domain, with specific exception handling.
- **Small React/TypeScript apps:** separating "API/database call" from "screen logic" already
  covers 90% of the benefit of Hexagonal without the whole layer. A formal DTO only if the same
  data structure is consumed by very different parts of the system.

## 3. Heavy patterns — only with a real reason, stated explicitly
Before introducing Repository, DI/IoC, strict DTOs between every layer, or
Strategy/Factory/Observer: state the concrete reason in one sentence (for example, "this project
will move from Supabase to another database soon" or "three developers work on this"). If you
cannot name a real, current reason, do not introduce it; stay in sections 1 and 2.

## 4. Deliberate simplification — mark it, do not hide it
When you cut a corner on purpose because of the project's size (a global lock instead of one per
account, an O(n²) scan instead of an index, a simple heuristic instead of the general case), make
it traceable in the code itself: a comment `# simplification: <what was simplified>, revisit if
<condition that makes it a problem>`, for example `# simplification: global lock, switch to a
per-account lock if throughput becomes a bottleneck`. Without it, today's conscious decision
becomes a mysterious bug a year from now: whoever reads the code later (including you) cannot
tell "conscious decision" from "forgot".

**Never simplify:** validation at a trust boundary (user input, webhook, upload), error handling
that prevents data loss, anything the `security-review` skill covers, and basic accessibility.
These are not part of the "cost that only pays off with a real reason" in section 3: they are the
floor, not a luxury.

## Relation to heavyweight process tooling
Some agent plugins run a full process (planning, red-green-refactor TDD, execution by subagents,
two-stage review) on every task by default. Before letting that whole process run, go through the
same three questions of "Questions before writing anything" above. If the answer is "just me,
hypothesis, prototype" (a quick firmware test, a small change during a validation phase), use a
lighter version: implement directly, without the full TDD cycle. If the answer points to a real
team, a long life, or several planned implementations (a new feature that is going to stay), then
let the full process run. This skill decides **how much** of that process to use; the two do not
compete, one calibrates the other.

## Relation to automated lint gates
In a project with lint quality gates (maximum lines per file, no direct console calls, layer
boundaries enforced by lint), the linter is the **automatic enforcement** of what this skill only
gives as guidance: on every commit it catches what a manual review of section 1 (mainly functions
that are too large and abstraction nobody asked for) would let through. They do not compete: this
skill calibrates judgement before writing; the linter is the automatic ruler afterwards.

## Checklist before delivering
1. Can it be tested without touching the real database or API?
2. Does the name reflect the domain, not a loose technical term?
3. Is there an empty or generic catch anywhere?
4. If I justified a heavy pattern in section 3, is the reason I wrote real today, not a
   hypothesis?
5. Did non-trivial logic (a branch, a loop, a parser, a money or security path) get at least one
   minimal executable check (an assert, a `demo()` or `__main__` block, or a one-off
   `test_*.py`) before calling it done? No framework and no fixtures unless the project already
   asks for them; this question is only about the minimum acceptable.
