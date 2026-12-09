# Google Apps Script

The risk of Apps Script is different from the risk of a regular web app: the code runs **inside
someone's Google account**, with that account's privileges. A badly deployed Web App does not
leak a database; it lends the author's identity to a stranger.

---

## 1. The deployment configuration is the most important control

Two choices at deploy time define almost all of the risk:

**Execute as:**
- *Me (the author)* — the script runs with the author's permissions. Any visitor acts with the
  author's privileges over every spreadsheet, Drive file and Gmail message the script reaches.
- *User accessing the web app* — runs with the caller's permissions. Much safer, but each user
  needs their own access to the resources.

**Who has access:**
- *Only myself*
- *Anyone with a Google account*
- *Anyone* — including anonymous visitors, with no login.

**The critical combination: "Execute as: me" + "Who has access: anyone".** It publishes an
anonymous API on the internet that operates with the author's account. Whoever finds the URL can
do whatever the script does: read, write, delete. A long URL is not a secret: it leaks through
history, logs, screenshots and shared spreadsheets, and it does not expire.

This combination is common and sometimes legitimate (a public form that writes to a
spreadsheet). When it is legitimate, it requires **its own authorization inside `doGet`/`doPost`**,
because the platform will not do any.

---

## 2. Authorization inside the code

In `doGet(e)` / `doPost(e)`:
- Is there any check of who is calling? With "execute as user", `Session.getActiveUser().getEmail()`
  identifies the caller; with anonymous access there is no identity at all.
- A URL parameter (`e.parameter`) is user input, with the same status as a query string in any
  app. Never use it directly to build a range, a spreadsheet ID, or to decide permissions.
- A destructive action (delete a row, clear a sheet, send bulk email) behind a GET request is a
  problem: GET requests are prefetched by browsers, indexed, and fired by link previews.
- A hardcoded allowlist of emails in the script works, but only if the execution mode exposes
  the caller's real identity.

---

## 3. Secrets

- Never in source code. Anyone with edit access to the script or the spreadsheet reads
  everything, and spreadsheets are usually shared with far more people than expected.
- Use `PropertiesService` (Script Properties) for tokens and keys.
- Watch out for a secret written in a spreadsheet cell "just to keep it somewhere".
- `Logger.log` / `console.log` of a payload containing a token ends up in the project log,
  visible to anyone with access to the script.
- A script bound to a spreadsheet inherits its sharing: giving edit access to the spreadsheet
  gives access to the code.

---

## 4. OAuth scopes

- Check `appsscript.json`: are the requested scopes the minimum? A script that only reads one
  spreadsheet should not request a broad Drive or Gmail scope.
- An excessive scope increases the damage of any other flaw, and it is what the user approves
  blindly on the consent screen.
- `UrlFetchApp` to an arbitrary domain controlled by a parameter is SSRF (A01:2025): the request
  leaves Google's infrastructure with the script's identity.

---

## 5. Spreadsheet as a database

- There is no RLS. Access control is the file's sharing, and it is all-or-nothing: whoever can
  read the spreadsheet reads **every** row, including other people's.
- A "hidden" sheet is not a security control: it comes back in two clicks.
- If data from different people lives in the same spreadsheet and access is through direct
  sharing, there is no isolation. The way out is access only through a Web App executing as the
  author, with authorization in the code, which brings the problem back to section 1.
- Personal data in a shared spreadsheet is also a data-protection matter (LGPD in Brazil, GDPR
  in the EU): legal basis, minimization and retention period.

---

## 6. Errors and limits

- A silent `catch` is frequent in Apps Script because execution is asynchronous through triggers
  and the error disappears. The same rule as A10:2025 applies: if the `catch` lets the flow
  continue as if it had worked, it is a finding.
- There is no native rate limit. A public Web App can be called in volume until the account's
  daily quota runs out: unavailability and, depending on the script, bulk email sent in the
  author's name.
- `onEdit`/`onFormSubmit` triggers run with privileges; validating input there matters as much
  as in an endpoint.
