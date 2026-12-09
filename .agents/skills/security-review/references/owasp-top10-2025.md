# OWASP Top 10:2025 — what to look for in code

The official list of the 8th edition, announced in November 2025 and finalized in January 2026.
It replaces the 2021 list. Two new categories (A03 and A10), SSRF was folded into A01, and the
criteria now favour root cause over symptom.

Review in this order. The order is real risk, not convenience.

---

## A01:2025 — Broken Access Control

Still #1. It now includes SSRF, which was A10 in 2021.

**Look for:**
- Authorization decided on the client: a hidden button, a route protected only in the router,
  `if (user.isAdmin)` in React. The backend must decide again, always.
- IDOR/BOLA: an endpoint that accepts an `id` and returns the resource without checking the
  owner. Test by swapping the ID for another user's.
- BFLA: an administrative function reachable by a regular user because only the UI hid it.
- An ownership check done on one route and forgotten on its sibling (`GET` protected,
  `DELETE` not).
- SSRF: anywhere the application fetches a URL supplied by the user (webhook, import by link,
  image preview, PDF generation).
- Open redirect, and CORS with `*` or a reflected `Origin`.

**Proof:** repeat the request with user B's token against user A's resource. If it returns 200,
it is a finding. If it returns 200 with an empty body, investigate: it may be a database filter
(fine) or a generic response hiding access.

---

## A02:2025 — Security Misconfiguration

Jumped from #5 to #2. The more an application's behaviour comes from configuration, the more
this weighs.

**Look for:**
- Credentials or services with factory defaults.
- A dev/staging environment reachable from the internet.
- Debug enabled in production; stack traces in responses.
- A bucket, database or admin panel that is public by accident.
- Missing headers: CSP, HSTS, `X-Content-Type-Options`.
- Excessive permissions in CI/CD and in deploy tokens.
- A test feature flag active in production.

**Proof:** a request without credentials against the resource. If it responds, it is exposed.

---

## A03:2025 — Software Supply Chain Failures (NEW)

An expansion of the old "outdated components" to the whole ecosystem: dependencies, build system
and distribution infrastructure. It has the lowest frequency in the data but the highest average
exploit and impact scores, and the community voted it the top concern.

**Look for:**
- Dependencies without a lockfile, or a lockfile that is not committed.
- Installation by open range (`^`, `latest`) in a production build.
- A package with a name close to the intended one (typosquatting), or published a few days ago
  with few downloads.
- A `postinstall` script from an unaudited dependency.
- A CI action referenced by a moving tag instead of a SHA.
- A third-party CDN loading JS on the page without SRI.
- No `npm audit`/`pip-audit`/Dependabot in the pipeline.

**Proof:** `npm audit --production`, inspecting the lockfile, and checking that the build
reproduces from it.

---

## A04:2025 — Cryptographic Failures

**Look for:**
- Sensitive data in transit without TLS, or TLS not enforced.
- Passwords hashed with a fast hash (MD5, SHA-1, plain SHA-256) instead of bcrypt/argon2/scrypt.
- A fixed key, IV or salt in the code.
- `Math.random()` where a cryptographically secure value is needed (token, session ID, recovery
  code).
- Sensitive data in logs, in URLs, or in `localStorage`.
- JWT with `alg: none` accepted, or a signature not verified on the server.

---

## A05:2025 — Injection

Dropped from #3 to #5, but it is the category with the most associated CVEs. It ranges from XSS
(high frequency, low impact) to SQL injection (low frequency, high impact).

**Look for:**
- SQL built by string concatenation. Parameterized queries or prepared statements, always.
- `dangerouslySetInnerHTML`, `innerHTML`, `v-html` with user data.
- A system command with unsanitized input.
- A server-side template interpolating user input.
- Validation by denylist instead of allowlist.
- A filter built dynamically in an ORM or query builder from a route parameter.

---

## A06:2025 — Insecure Design

Dropped from #4 to #6. A design flaw, not an implementation flaw: no "correct" code fixes it.

**Look for:**
- No rate limit on login, password recovery, email/SMS sending.
- A business flow without abuse control (reusable coupon, negative balance, race between
  requests).
- Account recovery weaker than login.
- Trusting data the user controls to decide permissions.
- No segregation between environments or between tenants in the data model.

---

## A07:2025 — Authentication Failures

Renamed (it was "Identification and Authentication Failures"). Standard auth frameworks reduced
the incidence, which means almost every finding here comes from home-made auth.

**Look for:**
- Hand-written auth instead of an established library or service.
- Sessions that never expire, or long-lived tokens without rotation.
- No session invalidation on logout and on password change.
- User enumeration: different messages for "email does not exist" and "wrong password".
- No MFA on administrative accounts.
- A predictable, non-expiring or reusable recovery token.

---

## A08:2025 — Software or Data Integrity Failures

Failure to keep a trust boundary and verify the integrity of code, artifacts and data. A lower
level than A03.

**Look for:**
- Deserialization of untrusted data.
- Auto-update or a plugin loaded without signature verification.
- A pipeline that promotes an artifact from dev to prod without checks.
- Data coming from the client written straight to the database without server-side
  revalidation.

---

## A09:2025 — Security Logging & Alerting Failures

Renamed to stress **alerting**: excellent logs without alerts have minimal value for spotting an
incident.

**Look for:**
- Failed logins, permission changes and denied access not recorded.
- Logs without an actor identifier and without a reliable timestamp.
- Logs containing sensitive data (password, token, national ID number).
- No alert configured: nobody is notified of anything.
- Logs that whoever has already compromised the application can delete.

---

## A10:2025 — Mishandling of Exceptional Conditions (NEW)

24 CWEs about improper error handling, logic errors and **failing open**.

**Look for:**
- An empty `catch`, or a `catch` that continues the flow as if it had worked.
- A permission check inside a `try` whose `catch` returns "allowed".
- A timeout or outage of the auth service resulting in access granted.
- An error message returning internal detail (query, path, version).
- A null/undefined value treated as "no restriction" instead of "deny".
- A generic error response that the frontend interprets as success.

**Mental test for each error path:** if this `catch` fires, does the user end up with more or
less access? More access = finding.
