# Status — the current state of LMS Core

**Last updated:** 2026-12-15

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
| `npm run test` | ✅ **296 tests / 68 suites, 0 failing** |
| `npm run build` | ✅ compiles, patches `.next/server/` |
| `GET /api/health` (Vercel) | ✅ `{"ok":true,"services":{"database":true,"auth":true,"storage":true,"realtime":true}}` |
| `npm audit` | ⚠️ 46 findings (2 critical, 18 high) after the `next@16.5.0` and `prisma@7.10.1` upgrades — the reachable `next`/OpenNext set is cleared; the two criticals (`cross-spawn`, `websocket-driver`) are build-/unused-path only; see `AUDIT_FINDINGS.md` |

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

### The access-first dashboard
`/dashboard` is the signed-in access hub, not a summary page. It answers one
question — *what do I do now* — and links straight into it.

- **Students** lead with their outstanding work: the missing assignments
  first, then what is still to do, each row a direct link into the task.
  The counts behind the headline are the real totals, not the number of rows
  on screen.
- **Teachers** lead with the next class on their timetable — where to be and
  when, in the school's timezone — then the work waiting to be marked.
- Each student's class card carries the work waiting **in that class**, so
  the list answers "where is my work?" instead of "how many people are in
  the room?".
- The navigation carries the hierarchy rather than repeating it: Classes and
  To-do are full weight and keep their names on a phone; Calendar, Grades,
  Attendance, Reports and CLA Bridge are the quieter look-up pages.
- The queues are bounded and counted on the server
  (`getStudentDashboardQueue`, `getTeacherDashboardQueue`), so the landing
  page does not load every assignment across every class to show a preview.
- The "next class" maths is pure and tested
  (`nextClass` / `describeNextClass` in `src/lib/school/schedule.ts`): it
  reads the whole week, keeps a lesson that is under way as the next one,
  and wraps after Sunday.

A signed-in browser pass was done against a real cohort: the student landing
page shows the caught-up state and the enrolled classes, and the teacher
landing page shows the next class, the review queue, today's timetable and
the teaching list.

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
audit log, global search, account merge, orphan Firebase sign-in cleanup,
migration rehearsal), account merge
that archives rather than deletes, and promotion that moves students without
resetting credentials.

### Joining a class or a cohort
One code goes in, and the app works out what it is.

- A **cohort code** (`CLS-…`) opens the cohort's real streams. The student
  chooses one and is enrolled in that stream class plus every subject
  assigned to it — the same set the other members of the stream have.
- A **class code** (`CL-…`, `ST-…`, `HR-…`, or a legacy seven-character
  code) joins that one class.
- A **school code** (`SCH-…`) is the staff form, not a class.

Only `SCH-` is reserved. Every other code is looked up against `Course.code`
and `JoinCode`, so a code the app itself issued can never be rejected by the
form that issued it. Covered by `src/lib/sdms/codes.test.ts` and
`src/lib/sdms/cohort-join.test.ts`.

### Accounts and cohorts are different records
An account is a person; a cohort is a group of people in one year of school.
The platform console keeps them apart: the People panel lists cohorts with
their own headcount and accounts with their own role, and the student
accounts that are in no cohort and on no school's staff team are set aside
under "Waiting to be placed". Every count in the console is the real total —
a search that shows 25 of 65 accounts says so. Covered by
`src/lib/platform/roster.test.ts` and `src/lib/platform/attention.test.ts`.

### Report-card fidelity
The print sheet is measured against a reference PDF at 1.5 px/pt: column rules
within 0.6 pt, header rule within 0.4 pt, and row pitches within 0.3 pt.
Tall cards reclaim up to 56 pt from the whitespace above the school heading
before anything is scaled down. Covered by `src/lib/school/report-card.test.ts`.

A print run is chosen by class (the cohort) and then by stream (the
combination), and the card itself prints the full stream name, so the two
math streams are never merged. The print picker groups the **whole** run by
class and stream: the groups are `S4 · Arts and Humanities` (26),
`S4 · Math and Science Stream One` (13) and
`S4 · Math and Science Stream Two` (10) for the current S4 roster. Grouping
happens over the complete run, never over a page of thumbnails — that was the
bug that made a 49-card run look like 18 Arts and Humanities cards.
Covered by `src/lib/school/report-streams.test.ts` and
`src/lib/school/report-card-groups.test.ts`.

---

## What is not done

Ordered by how much it matters.

### 1. No signed-in browser pass

**Partly done (2026-12-15).** The dashboard was walked signed-in in a browser
against the live cohort — student and teacher both — with zero console errors.
The dev sign-in works through `POST /api/auth/session` with a `devEmail`, and
the current database has a teacher (`cla@gmail.com`) and a claimed student
(`130101220360@students.gmail.com`) that can be used for it. A teacher with a
timetable was exercised by inserting a `CourseSchedule` row and removing it
again afterwards; the database was left with zero schedule rows, as found.

**Also done (2026-12-15): the cohort join.** A student account with no class
at all — the shape a Google sign-in leaves behind — was walked through
`/join/CLS-TKDG6NRD`: the cohort's three streams appeared, the subject list
for the chosen stream matched the live subject set, and joining enrolled the
student in the stream class and its eleven subjects with one active cohort
membership. Switching streams was then exercised: the student left the first
stream's own subjects, kept the subjects both streams share, and joined the
second stream's own subjects. A double submit produced one membership and no
duplicate enrolments. The throwaway accounts were deleted afterwards and the
database was left as found (70 accounts, 49 active cohort members, 655
enrolments).

The platform console's People panel was walked the same way: one cohort with
its true headcount (S4 — 49 students), accounts listed separately by role
(67 students, 3 teachers), and the student accounts in no cohort set aside
under "Waiting to be placed" (18). The search panel reports the real total
rather than the number of rows it happens to return.

Two things to know before signing in as a student: an imported student with an
unclaimed `CohortMember` row is sent to `/welcome` first, which is the
intended flow, not a fault. And the dev sign-in does not bypass Firebase, so
a student whose `authKind` is `CODE` still needs the identity step.

**Still missing.** The rest of the product has not had the same pass: school
settings → report-card template → publish; `/reports`; print preview;
promotion; import; account merge. Those still need the walk described below.

Everything else below has been verified by unit test, type check or a
rolled-back database dry run, but **not** by a person using the app while
signed in.

To do it without leaving state behind:

1. Create a throwaway superuser row (or promote one, then demote it).
2. Set `AUTH_DEV_MODE=true`.
3. `POST { devEmail }` to `/api/auth/session` with the dev-mode body.
4. Walk: school settings → report-card template → publish; `/reports`; print
   preview; promotion; import; account merge.
5. Delete the throwaway account and unset `AUTH_DEV_MODE`.

**This is the single highest-value remaining task.** It is cheap once the
superuser exists, and it is the only way to close most of the items below.

### 2. Cross-school isolation — rules tested, end-to-end not

**Done (2026-12-03).** The school-scope *rules* are now pure functions in
`src/lib/sdms/scope.ts` — no Prisma, no `server-only`, no request context —
and the guards call them:

| Function | Decides |
|----------|---------|
| `schoolScopeDecision` | may this membership act in this school, and as an admin? |
| `cohortScopeDecision` | read / owner / manager of a cohort |
| `courseSchoolScopeDecision` | the school-admin overlay on a class |
| `platformScopeDecision` | platform superuser |

25 cases in `src/lib/sdms/scope.test.ts` pin them, including the one that
matters most: **an admin of School A gets nothing in School B**, at school,
cohort and class level.

Every membership now carries its own `schoolId`, and every decision checks it
against the school being acted on. The scoped query already guaranteed the
match; the explicit check makes it an invariant of the *rule* rather than an
accident of the query, so a later change to a query cannot silently widen
access without the tests failing.

**Still missing.** Nothing exercises a real session against a real database
with two schools in it. The unit tests prove the rules; they do not prove that
a forged or stale cookie resolves to the right user, or that the queries
return the rows they should. That needs the signed-in pass above, and it is
the reason that pass is still the highest-value task.

The cases to cover end-to-end are listed in `AUDIT_FINDINGS.md` →
"Cross-school isolation".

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

**Handled (2026-12-10).** The preview now combines tabs that name the same
stream of the same grade and year, so two tabs of one stream are one roster
instead of two sheets that each treat the other tab's students as absent.
`mergeSheetsByStream` and `splitAbsentStudents` live in
`src/lib/sdms/import-target.ts` with tests. The rules:

- **Same stream, different years**: separate cohorts; the school-global
  `Combination` row is reused. Covered by `groupSheetsByCohort` tests.
- **Class-name collision**: impossible through the importer — the cohort label
  is the normalized grade (`S4`), and `[schoolId, label, academicYear]` makes
  the same grade and year one cohort. A mislabelled sheet is rejected earlier
  when its grade cannot be normalized.
- **Re-import**: every write is an upsert and the `ImportPreview` claim stops a
  double commit. Re-importing the same file updates the existing
  `CohortImport` snapshot; an updated file adds a new history row. Passwords
  and claimed profiles are not reset.
- **Roster-completeness checkbox**: it is per stream. When checked, students
  who were active in that stream but are on no sheet of the class become
  `LEFT`; students on another stream sheet only move. Unchecked, missing
  students keep their membership and are only removed from the stream class.
  Preview and commit share the same split helper, so the promised count matches
  the commit.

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

- Console: check the overview against the Data tab on a database that has an
  account with no school.

**Done (2026-12-09).** The notification history is now a 25-row window with
the row range, the unread count and Previous/Next controls
(`src/lib/notifications/pagination.ts`); a stale `?page=` value clamps to the
last real page. A gradebook preset now asks before it replaces the categories
already on the form, naming what will be lost, and the unnamed-row rule is
stated on the form itself.

**Done (2026-12-10).** Deleting a cohort now closes its students' Firebase
sign-in accounts instead of leaving them behind. `closeFirebaseAccounts`
(`src/lib/firebase/delete-accounts.ts`) resolves the LMS users through
`User.id`, `AuthIdentity` and email, deletes them in batches, and disables a
UID if Firebase refuses the delete. Accounts that are still on another cohort,
on staff, or own classes/attendance sessions are kept; the rule is
`accountLeavesWithCohort` in `src/lib/sdms/cohort-accounts.ts` with tests.
Firebase is cleaned before the database transaction, so a cleanup failure
leaves the cohort intact and the action can be retried safely. The batching,
per-identifier fallback and disable-on-refusal rules live in
`src/lib/firebase/firebase-account-cleanup.ts` and have 11 tests; 245 in total.
Cohort course deletion shares `src/lib/sdms/delete-courses.ts` with the
platform console.

**Done (2026-12-10).** The platform Data controls can find and close Firebase
accounts that match neither a current LMS user id, linked Firebase identity nor
email. The action is superuser-only, protects the current superuser, requires
the phrase `DELETE ORPHAN ACCOUNTS`, processes accounts in batches, and disables
and revokes tokens when Firebase refuses deletion. Partial results are written
to the audit log. The pure matching rules are covered by
`src/lib/firebase/orphan-accounts.test.ts`.

### 9. No component or end-to-end tests

245 unit tests cover the pure logic. There are no component tests and no
browser tests, so every UI is unverified by machine. The cheapest missing
test is the print sheet: render `ReportCardSheet` to static HTML and assert
`scaleTop === 433.8 + expandedBy` and that the table bottom is above it. A
temporary script did exactly this once and was removed after the check — it
should be a test.

### 10. Deployment configuration

- Vercel has `SUPERUSER_EMAILS`, `NEXT_PUBLIC_STUDENT_EMAIL_DOMAIN`,
  `FIREBASE_SERVICE_ACCOUNT_KEY` and (since 2026-12-10) `SDMS_SECRET` set for
  Production. `SDMS_SECRET` had a public fallback constant; a new deployment
  is required before the new value is used.
- `CLABRIDGE_SERVICE_ACCOUNT_KEY` is still empty in the deployment, so legacy
  Bridge recovery only works locally.
- The Worker reads its own secrets through `wrangler secret put`; the Vercel
  values above do not reach it (see `docs/deployment.md`).

### 11. Dependency upgrades

**Done (2026-12-10).** `next@16.5.0`, `eslint-config-next@16.5.0` and
`@opennextjs/cloudflare@1.20.19` (which brings `@opennextjs/aws@4.2.1`) are
installed. The critical and high `next`/OpenNext findings in
`AUDIT_FINDINGS.md` are cleared by this set. The Google-font findings are
unchanged.

Two patch consequences:

- `patches/@opennextjs+cloudflare+1.20.1.patch` was **deleted**. 1.20.19
  normalizes traced paths with `normalizePath` before generating the Turbopack
  chunk table, so the Windows backslash bug it patched is fixed upstream. The
  same file still emits the wasm loader, which is what the patch also covered;
  `npx opennextjs-cloudflare build` on Windows is the check.
- `patches/@opennextjs+aws+4.0.2.patch` became
  `patches/@opennextjs+aws+4.2.1.patch` (same `symlinkSync` junction change,
  regenerated against the new version). `npx patch-package` applies it cleanly.

`prisma@7.10.1`, `@prisma/client@7.10.1` and `@prisma/adapter-pg@7.10.1`
followed on the same day, closing the Prisma CLI findings. `npm audit` still
reports transitive build-tool chains (`cross-spawn`, `firebase`'s unused
Realtime Database client) and the exact-pinned `postcss@8.5.8`; none is on a
request path.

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
- **A class list is a list, not a grid of cards.** `CourseRow` replaced
  `CourseCard` on the dashboard and the archive. Thirteen identical cards make
  the page a wall; a row is scanned down a column, and only what differs
  between classes (the work waiting, the people, the code) takes space. The
  course accent is a leading dot, not a bar down one edge of a rounded box.
- **A console's navigation becomes a strip of named tabs on a phone.** Ten
  unlabelled icons in a 64px rail ask the person to remember what "Promotion"
  looks like and take a sixth of the screen. Below `md` the same rail is a
  horizontal strip of named tabs under the header.
- **The platform console's front page does not list its own navigation.** It
  answers "is anything wrong?" with findings computed from data the page
  already loads (`src/lib/platform/attention.ts`), and each finding opens the
  panel that fixes it. A quick-action list that repeats the rail beside it is
  the "Elsewhere" rail the dashboard already had removed.
- **Muted text is `slate-600` in the light theme and `slate-300` in the dark
  one.** `slate-500` measured 4.55:1 against AA's 4.5 — no headroom on a
  classroom projector — and `slate-400` in dark mode measured 4.04:1 on the
  secondary surface, which is a failure.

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
