# Severity and prioritization

Severity is not the theoretical gravity of the category. It is **how easy it is to exploit** ×
**what is gained by exploiting it**, in the real context of this application.

## The four bands

**CRITICAL** — Exploitable now, without credentials or with a regular user's credentials, and it
results in access to other users' data, code execution, or administrative control.
Examples: a table without RLS reachable with the public key; a secret key in the bundle; an
anonymous Web App executing with the author's account over third-party data; an IDOR that
returns someone else's record.
Action: stop feature work and fix it. It does not go to production like this.

**HIGH** — Exploitable, but it needs one more condition: a valid account in the system, knowing
an ID, or chaining with another finding.
Examples: a view exposing rows that the table policy hides; a policy reading `user_metadata`; no
rate limit on login; a definer function without `search_path`.
Action: fix before the next deploy.

**MEDIUM** — Weakens the defence but does not grant access on its own. Becomes HIGH when
combined.
Examples: a missing security header; logs without alerts; an error message leaking internal
detail; an outdated dependency with no known exploit in the path used.
Action: goes to the backlog with a deadline.

**LOW** — Hygiene. A good practice not followed, with no exploitation path identified.
Action: a plain list at the end of the report, without detail.

## Calibration rules

**Reachability decides.** An injection in a function nothing calls is LOW, not HIGH. State the
path: how the attacker's data gets there. If you cannot describe the path, the finding is
probably not what you think it is.

**Third-party data raises the band.** A flaw that exposes other users' data is always at least
HIGH, even if exploiting it is tedious. A flaw that only exposes the user's own data rarely goes
above MEDIUM.

**Unconfirmed is not CRITICAL.** A suspicion without proof goes one band lower, marked as such,
with what was missing to confirm it. Inflating severity destroys trust in the whole report:
after two false criticals, the user stops reading.

**Project context matters.** An internal tool with five users on a corporate network does not
have the same surface as a SaaS open to the internet. Adjust the band and say that you adjusted
it. But isolation between users is never discounted for being a small project: it is exactly
what breaks when the project grows.

**An expensive fix does not lower severity.** Hard to fix is still CRITICAL; what changes is the
plan, not the classification. When the fix is large, offer a temporary mitigation along with it
(turn off the endpoint, make the bucket private) and say explicitly that it is a stopgap.

## Presentation order

1. CRITICAL and HIGH findings, each with evidence and a patch.
2. MEDIUM, leaner.
3. LOW, one line each.
4. What was verified and was OK.
5. What was not covered.

If there is more than one CRITICAL, open the summary by saying which one to fix first and why.
"Everything is a priority" is not prioritization.
