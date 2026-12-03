# Status — the current state of LMS Core

**Last updated:** 2026-12-03

This file is the single place that says what is true *now*. Everything else in
`docs/` describes a rule, a product domain or a historical decision; if one of
those contradicts this file, this file wins until the other is corrected.

Three other documents describe the product and are not superseded by this one:

| Document | What it owns |
|----------|--------------|
| `AGENTS.md` | How to work in this repository: architecture rules, commands, constraints that must not be undone |
| `docs/school-records.md` | Grading, attendance, timetable and report-card rules |
| `docs/clabridge-port.md` | The CLA Bridge scoring rules that must not drift from the original app |

---

## Verified state

Everything below was run against the tree at the commit named in
[Repository](#repository).

| Gate | Result |
|------|--------|
| `npm run typecheck` | ✅ 0 errors |
| `npm run lint` | ✅ 0 errors, 0 warnings |
| `npm run test` | ✅ **166 tests / 44 suites, 0 failing** |
| `npm run build` | ✅ compiles, patches `.next/server/` |
| `GET /api/health` (Vercel) | ✅ `{"ok":true,"services":{"database":true,"auth":true,"storage":true,"realtime":true}}` |
| `npm audit` | ⚠️ 46 findings (3 critical, 20 high) — only the `next` set and the OpenNext cache bypass are reachable from a request; see `AUDIT_FINDINGS.md` |

The four gates run automatically on every push and pull request
(`.github/workflows/ci.yml`), and again before the Cloudflare Worker deploy
(`.github/workflows/deploy-workers.yml`).

---

## Repository

| | |
|---|---|
| Remote | `https://github.com/drexal08/class` |
| Branch | `main` |
| Production | `https://class-omega-dusky.vercel.app` |
| Worker | `class` in the `core` Cloudflare account, `https://class.2core.workers.dev` |
| Database | Neon project `neon-amethyst-candle`, project id `floral-king-64647468`, branch `main` (`br-divine-mode-bcy5flj3`), `aws-us-east-1`, PostgreSQL 18 |

> The `ep-…` hostname in a connection string is the **branch endpoint**, not
> the project id. `neon connection-string --project-id floral-king-64647468`
> is the command that returns it.

There are 21 committed migrations in `prisma/migrations/`, 40 Prisma models
and 17 enums.

---

## What the app does

Four product areas, each with a rule document:

1. **Core LMS** — classes, the discussion stream, classwork, rubrics,
   submissions, grading and the gradebook.
2. **School records** — terms, weighted grades, attendance, absence requests,
   the weekly timetable and printable report cards. Rules:
   `docs/school-records.md`.
3. **CLA Bridge** — a native port of a standalone TanStack/Firebase report
   estimator, with scoring frozen against the original. Rules:
   `docs/clabridge-port.md`.
4. **SDMS school tenancy** — schools, cohorts, streams, join codes, roster
   import, claim disputes, account merge, student promotion and the platform
   console.

---

## What is done

### Core LMS
Classes with join codes and invite links, a stream with announcements and
threaded comments, classwork (assignment / quiz / question / material) with
topics, due dates and optional rubrics, submissions with file attachments and
automatic `LATE` detection, a split-screen grading workspace with keyboard
navigation, a live gradebook with CSV export, a to-do list, a calendar and a
notification feed.

### School records
School-scoped terms with exclusive activation, weighted gradebooks where
`null` means "not marked" and empty categories redistribute their weight,
per-cell autosaving that does not revalidate under the cursor, attendance with
five statuses and the `EXCUSED`-excluded-from-both-sides rule, absence
requests that never write attendance records, a weekly timetable in the
school's timezone, and report cards computed from live data with a per-school
printable template and a publication switch.

### CLA Bridge
The estimator, level picker, autosave endpoint, bookmarklet marks import and
the Firestore → PostgreSQL staging/claim flow, all native to LMS Core. Legacy
data is keyed by address because the standalone app's Firebase UIDs are not
`User.id`s.

### SDMS tenancy
Schools with permanent `SCH-` codes, cohorts with per-stream classes, teacher
subject assignments, roster import with preview and commit, student-number
sign-in with rate limiting and dispute locking, the `/welcome` claim flow, the
school console (teachers, cohorts, disputes, imports, join codes, terms,
promotion, settings, report cards), the platform console (schools, accounts,
audit log, global search, account merge, migration rehearsal), account merge
that archives rather than deletes, and promotion that moves students without
resetting credentials.

### Report-card fidelity
The print sheet is measured against a reference PDF at 1.5 px/pt: column rules
within 0.6 pt, header rule within 0.4 pt, and row pitches within 0.3 pt.
Tall cards reclaim up to 56 pt from the whitespace above the school heading
before anything is scaled down. Covered by `src/lib/school/report-card.test.ts`.

---

## What is not done

Ordered by how much it matters.

### 1. No signed-in browser pass

Everything below has been verified by unit test, type check or a rolled-back
database dry run, but **not** by a person using the app while signed in. The
blocker is that the dev database has no superuser — the ten seeded users are
all students — and there is no dev sign-in form, only the `POST /api/auth/session`
route with a `devEmail`.

To do it without leaving state behind:

1. Create a throwaway superuser row (or promote one, then demote it).
2. Set `AUTH_DEV_MODE=true`.
3. `POST { devEmail }` to `/api/auth/session` with the dev-mode body.
4. Walk: school settings → report-card template → publish; `/reports`; print
   preview; promotion; import; account merge.
5. Delete the throwaway account and unset `AUTH_DEV_MODE`.

**This is the single highest-value remaining task.** It is cheap once the
superuser exists, and it is the only way to close most of the items below.

### 2. No cross-school isolation integration tests

The `schoolId` foreign keys are verified in the schema, but nothing proves the
*guards* refuse a cross-school read or write. This is the foundation of every
SDMS feature and it has no test. The list of cases is in
`AUDIT_FINDINGS.md` → "Cross-school isolation".

### 3. Print fidelity unproven

The report-card layout is modelled to sub-point accuracy and unit-tested, but
the final print has not been checked in a browser:

- Print to PDF from Chrome with "Save as PDF", margins **None**, scale 100%.
- Confirm the page is 792 × 612 pt (11 × 8.5 in) and the legend is not clipped.
- The sheet asks for Times New Roman, then Times, then Georgia. Georgia is
  wider; on a host without Times the conservative wrapper prevents clipping but
  can add a line. Installing Liberation Serif (metric-compatible) or narrowing
  the fallback removes the difference.

### 4. Migration rehearsal never run

21 migrations are committed. None has been applied to a production-shaped
database from scratch. `scripts/migration-rehearsal.ts` is written and needs:

- `NEON_API_KEY` (create one in the Neon console), and
- a disposable branch — the project hit its branch limit, so the old rehearsal
  branches are still there and need deleting.

### 5. Import edge cases

- Two sheets with the same combination but different academic years.
- Two sheets that would produce the same class name (collision).
- Re-importing the same workbook (idempotency vs duplicates).
- What the roster-completeness checkbox actually blocks.

### 6. Promotion edge cases

- Destination with no homeroom set.
- A student already enrolled in the destination course.
- Unselected students must stay `ACTIVE`; audit counts must match the rows.

### 7. School deletion cascade

The UI path is confirmed and the transaction was verified by a rolled-back dry
run against `school_legacy` and a synthetic school. Still unconfirmed: that
the foreign keys for `SchoolMember`, `JoinCode`, `Combination`,
`CombinationAlias`, `BridgeLevel`, `BridgeProfile` and `BridgeEstimate` all
cascade; the lock time of `deleteAllSchoolsAction` with several schools; and
the `PLATFORM_SCHOOL_DELETED` audit payload.

### 8. Notifications, weights, console polish

- Notifications: pagination for long histories, mark-all-read, unread count.
- Category weights: presets overwrite existing weights without confirmation,
  and the unnamed-row rule is not visible in the UI.
- Console: check the overview against the Data tab on a database that has an
  account with no school.

### 9. No component or end-to-end tests

166 unit tests cover the pure logic. There are no component tests and no
browser tests, so every UI is unverified by machine. The cheapest missing
test is the print sheet: render `ReportCardSheet` to static HTML and assert
`scaleTop === 433.8 + expandedBy` and that the table bottom is above it. A
temporary script did exactly this once and was removed after the check — it
should be a test.

### 10. Deployment configuration

- `NEXT_PUBLIC_STUDENT_EMAIL_DOMAIN` and `SUPERUSER_EMAILS` are not yet set in
  the Vercel or Worker environments.
- `CLABRIDGE_SERVICE_ACCOUNT_KEY` is not set in the deployment, so legacy
  Bridge recovery only works locally.
- `SDMS_SECRET` falls back to a public constant when unset. Production must
  set it.

### 11. Dependency upgrades

`next@16.5.0` + `@opennextjs/cloudflare@1.20.19` together, then
`prisma@7.10.1`. The full plan, with reachability analysis, is in
`AUDIT_FINDINGS.md`.

---

## Design decisions worth keeping

These are decisions that look like mistakes unless the reason is recorded.

- **No `src/proxy.ts`.** Next 16 runs proxies on the Node.js runtime only and
  every OpenNext release refuses to build Node middleware. The session gate
  lives in `src/app/(app)/layout.tsx`; the signed-in `/` shortcut is a
  cookie-conditioned `beforeFiles` rewrite in `next.config.ts`. Adding a proxy
  back makes `npm run deploy:workers` fail.
- **The two `postinstall` patches must survive.** They make the OpenNext
  bundle work on Windows and are no-ops on Linux.
- **Reads and writes are separated.** Every export of a `"use server"` file is
  a public POST endpoint, which is why reads live in `src/lib/data/*` behind
  `import "server-only"`.
- **Resources are resolved inside the scoped query**, not checked after a
  lookup, so an id from another class simply does not resolve.
- **One session lookup per request.** `getCurrentUser()` is wrapped in
  `React.cache`.
- **Every client is lazy.** `next build` succeeds with a completely empty
  `.env`; the app degrades gracefully rather than crashing.
- **The landing page is a static document.** It reads no cookies and no
  database, so it is prerendered and served from the CDN.
- **A shared cohort password is temporary-only.** `Cla@<year>` plus a
  classmate's code is not proof of identity; it exists so an imported
  roster can sign in once and then change it. Unique one-time activation
  secrets would be stronger.
- **Names are never used to pair accounts.** Two students called "Anonymous"
  are common; a shared student number or a verified address is the evidence.
- **Google sign-in awaits nothing before the popup.** Firebase's
  `setPersistence` (and its default persisted-user restore) performs an
  `accounts:lookup` round trip; running it inside the click handler pushes
  `window.open` past Chrome's transient activation and the browser blocks the
  popup. The client uses `inMemoryPersistence` (the app session is the httpOnly
  cookie), warms the SDK on mount, and never forces `prompt=select_account`,
  which always loads Google's full account-chooser app.

---

## Where to look

| Question | File |
|----------|------|
| How do I work in this repo? | `AGENTS.md` |
| What is true right now? | `docs/STATUS.md` (this file) |
| How do I deploy? | `SETUP.md`, `docs/deployment.md` |
| What is the grading/attendance/report-card rule? | `docs/school-records.md` |
| What is the Bridge scoring rule? | `docs/clabridge-port.md` |
| What is the SDMS design history and its rules? | `docs/sdms-implementation-handoff.md` §8 |
| What are the known security findings? | `AUDIT_FINDINGS.md` |
| What is still open? | `docs/remaining-work.md` |
