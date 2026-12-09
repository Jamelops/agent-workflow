# Supabase / Postgres exposed through an API

Supabase's model is: the database is reachable directly from the browser, and RLS is the
authorization. That means **every RLS flaw is an authorization flaw directly exposed to the
internet**: there is no server layer between the attacker and the table to save you.

Risk context: CVE-2025-48757 hit more than 170 applications in 2025, all through missing or
misconfigured RLS in AI-generated migrations. Assistant-generated code compiles, migrates and
returns data; it is not optimized for authorization correctness, which requires testing the
**denied** case, not the case that works. Treat an AI-generated migration as unreviewed until
proven otherwise.

---

## 1. Keys — understand them before reporting

New format: `sb_publishable_*` (replaces anon) and `sb_secret_*` (replaces service_role). The
legacy format still coexists during the migration.

| | publishable / anon | secret / service_role |
|---|---|---|
| Goes in the browser? | **Yes, on purpose** | Never |
| Respects RLS? | Yes | **No** — the role has `BYPASSRLS`, policies are not even evaluated |
| If it leaks | Not an incident by itself | Equivalent to root access to the database |

**Common audit mistake:** reporting "key exposed in the bundle" when finding the publishable key.
It is made for that. The real finding is **a table without a policy behind it**. Only report key
exposure if it is the secret key.

Where the secret key usually leaks:
- A variable with a public build prefix (`VITE_`, `NEXT_PUBLIC_`, `REACT_APP_`): that prefix on a
  secret key's name is an immediate finding.
- A committed `.env`.
- Using the secret key on the client "because RLS was blocking". Classic symptom: instead of
  writing the policy, someone swapped the key.

The new gateway rejects a secret key sent from something that looks like a browser, but that is a
bodyguard: it does not replace keeping the key out of the bundle.

**If the secret key leaked:** rotating it is the user's job, not yours. After rotating, audit
the logs for unauthorized access, and at that point it is an incident, not a review.

---

## 2. RLS — the order of verification

**a) Which tables have no RLS?**
```sql
SELECT tablename, rowsecurity FROM pg_tables WHERE schemaname = 'public';
```

**b) Which have RLS but no policy?** RLS enabled without a policy denies everything by default:
safe, but it usually means someone enabled it and did not finish, or that the application uses
the secret key to get around it.

**c) The table owner bypasses RLS.** Without `FORCE ROW LEVEL SECURITY`, the owner skips the
policies. `SECURITY DEFINER` functions owned by the owner that write to "protected" tables become
a silent bypass: through the REST edge it looks like a normal RPC, and the hole happens entirely
inside the database.

**d) Views bypass RLS by default.** Postgres creates a view as security definer, normally as the
`postgres` user. A view over a protected table returns every row the policies should hide.
**Every view exposed in the API needs the same attention as a table.** The same goes for a
materialized view exposed in the API.

**e) A policy that reads `user_metadata` is privilege escalation.** Users edit their own
`user_metadata`. An admin policy based on it = anyone becomes admin. The role must come from
`app_metadata` (not editable by the user) or from a table queried by a definer function.

**f) A `SECURITY DEFINER` function without a fixed `search_path`.** Without
`SET search_path = ''` and schema-qualified names, the caller can point an unqualified name to
their own object and execute it with the owner's privileges. Also: a definer function in an
exposed schema is callable through the Data API with the creator's privileges; never create one
in a schema listed as exposed.

**g) Recursion between policies.** Two tables whose policies read each other never resolve:
Postgres raises `42P17, infinite recursion detected in policy for relation` and the query fails
for every role. If it shows up, the fix is a definer function that queries the roles table
without going through RLS.

**h) A policy without an `auth.uid()` check.** "Public can read" usually makes the rows readable
to the anonymous role too, which sometimes was not the intention.

---

## 3. Run the Advisor first

Supabase already has a database linter that runs automatically and catches much of the above.
Security-relevant lints:

| Lint | What it catches |
|---|---|
| `0002` | auth users exposed |
| `0007` | policy exists but RLS disabled |
| `0008` | RLS enabled without a policy |
| `0010` | security definer view |
| `0011` | function with a mutable search_path |
| `0012` | anonymous sign-in allowed |
| `0013` | RLS disabled in a public schema |
| `0015` | policy referencing user metadata |
| `0016` | materialized view in the API |
| `0023` | sensitive columns exposed |
| `0024` | overly permissive RLS policy |
| `0025` | public bucket allowing listing |
| `0028`/`0029` | definer function executable by anon/authenticated |

Treat it as a first pass. It does not know your application's business rules: a syntactically
correct and logically wrong policy passes clean.

---

## 4. Prove the exposure

Configuration is not proof. Make the real request with the public key, without a session:

```bash
curl 'https://<project>.supabase.co/rest/v1/<table>?select=*' \
  -H "apikey: <publishable_key>"
```

If rows come back, the anonymous role reads the table. Repeat with user B's JWT against user A's
resource to find isolation holes between tenants.

Only do this against the user's own project.

---

## 5. Denial tests as regression tests

The Supabase documentation recommends a `.sql` file in `supabase/tests/` that asserts **allow and
deny** for `select`, `insert`, `update` and `delete`, for the `anon` and `authenticated` roles.
Run `supabase test db`. Until the suite passes, nobody knows whether the policies do what was
intended.

For each table, the minimum:
- anonymous: denied on everything that is not public
- owner: allowed on their own rows
- non-owner: **denied on someone else's rows** ← this is the test most people do not write, and
  it is the only one that catches leaks between tenants
- member vs non-member, when there is an organization or team

When proposing a new policy, deliver the test with it. A policy without a denial test is an
intention, not a control.

---

## 6. Details that bite

- **UPDATE needs a SELECT policy.** Without it, the update does not find the row.
- **Storage is RLS on `storage.objects`.** Buckets are private by default; a public bucket serves
  any file to whoever has the URL. Only make public what is genuinely meant for the open web.
- **Edge Functions** verify the caller's JWT by default and return 401 without a valid token.
  Making one public must be a deliberate decision. If the function uses the secret key
  (legitimate, it is server-side), it has to validate the JWT and the authorization on its own:
  the secret key turned RLS off.
- **Rotating the JWT secret on a legacy project invalidates every issued JWT**: everyone is
  logged out and integrations lose access until they renew. The new key format allows
  independent rotation.
- **An SSR client initialized with the secret key** inherits the user's session through the
  cookie, and the user's `Authorization` header overrides the key: RLS applies again and things
  "stop working" in a confusing way. RLS is applied through the `Authorization` header, not
  through `apikey`.
- **Performance:** a policy with a per-row subquery is expensive. Index the columns the policy
  filters on (`user_id`, `organization_id`) and prefer a definer function for recursive
  permission checks. But never trade correctness for performance: a fast, leaky policy is worse
  than a slow one.
