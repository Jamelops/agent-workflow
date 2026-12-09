---
name: security-review
description: >-
  Application security review in two modes: audit code and infrastructure that already exist,
  and guide design decisions before coding. Based on OWASP Top 10:2025 and ASVS 5.0. Trigger this
  skill ALWAYS when any security signal appears, even an indirect one: "is this secure", "review
  the security", "security review", "audit", "vulnerability", "it leaked", "I exposed the key",
  "can someone see another user's data", "can I ship this to production", "production checklist".
  Trigger it ALSO, without being asked, when the work involves: an RLS policy, a database
  migration, authentication or login, file upload, a public endpoint, a webhook, an API key, an
  environment variable, user permissions, roles, multi-tenancy, deploying a Google Apps Script Web
  App, or error handling in a sensitive flow. When in doubt between triggering and not
  triggering, trigger: the cost of one extra review is low and the cost of a leak is high.
---

# Security Review

Practical security review, with evidence. The goal is not to produce a list of good practices.
It is to find what is actually exposed, prove that it is, and say what to fix first.

## Core rule: prove it, do not trust the configuration

Configuration says what someone intended. A request says what the system does. A finding is a
finding only when there is reproducible evidence: an HTTP response, a query, a test that passed
when it should have been denied.

This works both ways:
- Do not report as a vulnerability something you only suspect from reading the code. Mark it as
  **suspected, not confirmed** and say what would prove it.
- Do not call something safe because you only read its configuration. RLS "enabled" with no
  policy, a view over a protected table, and a definer function without a fixed `search_path`
  all show up as "configured" in the dashboard.

Never test a system that does not belong to the user. If the target is not clearly theirs, ask
first.

## The two modes

Identify which one is in play from the question. If both fit, do the design one first: fixing
before building is cheaper.

### Design mode (before coding)

Use it when the user is deciding architecture, modelling data, choosing authentication, or asking
"how do I do X securely".

1. **Who are the actors?** Anonymous, authenticated user, resource owner, admin,
   service/cron. List them all: the classic mistake is forgetting the anonymous one.
2. **What is the most sensitive data here and who can reach it?** Trace the path from the client
   to the table row and say where authorization is decided. If it is decided in the frontend,
   that is the finding: the frontend is a UX control, not a security control.
3. **What happens when it goes wrong?** Timeout, exception, invalid token, empty response. If the
   error path grants more access than the happy path, the system fails open (A10:2025).
4. **How will it be proven?** Propose the denial test together with the design. Security design
   without a denial test is an intention, not a control.

Deliver the recommendation and the test. Never only the recommendation.

### Audit mode (code that already exists)

Follow the order. Each step feeds the next.

**1. Map the surface.** What is reachable from outside without credentials? Endpoints, tables
exposed through an API, buckets, Web Apps, callable functions. List them before reading code:
you cannot review what you have not enumerated.

**2. Run what is already automatic first.** The platform advisor or linter, dependency audit,
secret scanning. It is free and catches the obvious. Treat it as a first pass, never as the
review.

**3. Review by category, in order of risk.** Start with access control: it has been OWASP's #1
category for two editions and it is the one that shows up most in small projects. See
`references/owasp-top10-2025.md` for what to look for in each category.

**4. Prove each suspicion.** Real request, real role. See `references/supabase.md` or
`references/apps-script.md` depending on the stack.

**5. Prioritize and report.** See `references/severity.md`.

## Trusting third-party code or content before using it

An extension of the core rule (prove, do not trust) for when the "system" being evaluated is
code or content hosted by someone else that you are about to copy, install or follow as an
instruction, not the user's own application. Fetch the **raw bytes** (`curl` or a direct
download) and read the saved file in full. A web-fetch tool that returns a model's summary of
the page does not count: it satisfies "I fetched it" but not "I read it in full before trusting
it".

## Report format

Use exactly this structure, ordered by descending severity:

```
## Summary
[2–4 lines: what the worst finding is and whether this can go to production as it is]

## Findings

### [CRITICAL|HIGH|MEDIUM|LOW] Short title of the problem
**Where:** file:line, table, or endpoint
**Category:** A0X:2025 — Name
**Evidence:** [request/query/output that proves it — or "not confirmed: missing X"]
**Impact:** what an attacker can do, concretely
**Fix:** the patch or policy, ready to paste
**Regression test:** what guarantees it does not come back

## Verified and OK
[what you checked and was right — the user needs to know what had coverage]

## Not covered
[what was left out and why]
```

The **Not covered** section is not optional. A report without it implies full coverage and gives
a false sense of security, which is worse than not reviewing.

## Calibration

The default target is **ASVS 5.0 level L2** (an application that handles sensitive data). L3 is
for systems where a leak is catastrophic: do not force L3 on a personal project, it creates noise
and the user stops reading.

When citing an ASVS requirement, use the format `v5.0.0-<chapter>.<section>.<requirement>`. IDs
were renumbered in 5.0; a 4.0.3 ID is no longer valid.

Do not invent a CVE or a version number. If you need the current state of a dependency or a
standard, look it up; if you cannot, say you did not verify it.

Three well-proven critical findings are worth more than thirty checklist items. If the list
passes ~10 findings, move the LOW ones to a plain list at the end, without detail.

## When to stop and ask

- The target may not belong to the user.
- The fix involves rotating a production credential: propose it, but the user executes it.
- The finding suggests unauthorized access has already happened: stop the review and treat it
  as an incident. Preserving logs comes before fixing.

## References

Read only what the stack in play requires:

- `references/owasp-top10-2025.md` — the 10 categories of 2025 and what to look for in code for
  each one. Always read it in Audit mode.
- `references/supabase.md` — RLS, keys, views, definer functions, storage, edge functions,
  multi-tenancy. Read it when there is Supabase, Postgres exposed through an API, or PostgREST.
- `references/apps-script.md` — Web Apps, execution mode, OAuth scopes, secrets, spreadsheets as
  a database. Read it when there is Google Apps Script.
- `references/severity.md` — how to classify and order findings. Read it before writing the
  report.
