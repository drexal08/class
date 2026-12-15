# Remaining work — handover

Last updated: 2026-12-03. This is the list of what is finished, what has been
proven, and what still needs a person or another agent. Keep it current when an
item closes.

> `docs/STATUS.md` is the summary of the same material and is easier to read
> cold. This file keeps the working detail — the measured report-card
> geometry, the exact walkthrough steps and the environment facts that are
> easy to get wrong.

## Where the tree stands

- `main` is clean at the time of writing. The tree has moved on from the
  commits this note previously listed (`1594445`, `a918d9c`, `fd33682`,
  `aa10ae1`, `fa3963a`); the current head is whatever `git log` says.
- The four gates pass on the current tree: `npm run typecheck`,
  `npm run lint`, `npm run test` (**296 tests in 68 suites**) and
  `npm run build`. The build reports only unset optional integration variables
  (Firebase, Pusher, site URL) and a Node deprecation notice.
- CI now runs those four on every push and pull request
  (`.github/workflows/ci.yml`), so "does it pass?" is answered by the CI run
  rather than by whoever remembers to run it.
- The **dashboard** has had a signed-in browser pass (2026-12-14) for a student
  and a teacher, with zero console errors: the student's work panel and
  enrolled classes, and the teacher's next class, review queue, timetable and
  teaching list. The rest of the product still needs its pass — that is the
  bulk of what is left.
- The **cohort join** has had a signed-in browser pass (2026-12-15): a student
  with no class entered the cohort code, picked a stream, and was enrolled in
  the stream class and its subjects; switching streams and a double submit
  were exercised too.
- The **platform console's People panel** has had a signed-in browser pass
  (2026-12-15): cohorts with their true headcounts, accounts by role, and the
  students who belong to no cohort set aside. The search panel reports the
  real total rather than the number of rows it returns.

## Finished and verified

- **Dashboard**: `/dashboard` is the signed-in access hub. A student leads
  with their outstanding work and each row links into the task; a teacher
  leads with the next class on their timetable — where to be and when — then
  the work waiting to be marked. Each student's class card carries the work
  waiting in that class rather than a headcount. The navigation carries the
  hierarchy (Classes and To-do full weight and named on a phone; the
  look-up pages quieter) instead of a second rail repeating it. The queues
  are bounded and counted on the server, and the next-class maths is pure and
  tested in `src/lib/school/schedule.ts`. Checked in a browser signed in as
  a student and as a teacher.
- **Report cards**: template + publish switch in school settings, `/reports`,
  `/reports/[termId]`, `/course/[id]/reports`, bridge preview at
  `/bridge/report-card`, bulk print. Whole-number marks.
- **School deletion**: `deleteSchoolContents` in
  `src/lib/actions/platform-data-actions.ts` runs one transaction —
  release `Cohort.homeroomCourseId`, delete grade items and categories, delete
  courses, cohorts, terms, then the school. `deleteCourses`
  (`src/lib/sdms/delete-courses.ts`) handles the `GradeItem.category` RESTRICT
  explicitly and is shared with cohort deletion. Verified by a rolled-back dry
  run against `school_legacy` (1 term) and a synthetic school with a course,
  term, category and item (deletion succeeded).
- **Cohort deletion**: deleting a cohort removes the classes and the student
  accounts that have nothing left outside it. Firebase accounts are resolved by
  `User.id`, `AuthIdentity` and email, deleted in batches, and disabled if
  Firebase refuses the delete. A member still on another cohort, on staff, or
  owning classes/sessions keeps the account and only loses this membership.
  Firebase is closed before the database transaction so a failure leaves the
  cohort intact and a retry is safe. Rules and tests:
  `src/lib/sdms/cohort-accounts.ts`,
  `src/lib/firebase/delete-accounts.ts`.
- **Promotion**: per-student selection, only selected students become `MOVED`,
  destination homeroom enrollments for selected students, source enrollments
  deactivated, audit counts. `uniquePromotionMemberIds()` + test.
- **Cohort import**: one cohort per workbook, one stream class per combination,
  and tabs that name the same stream of the same class/year are merged into one
  roster. `import-target.ts` grouping, merge, absentee split + tests.
- **Notifications**: full-width `/notifications`, "View all" opens in the same tab.
- **Bridge/account updates**: legacy Bridge data can be claimed/reconciled by the
  same LMS account, lookup falls back to the legacy Firestore email record, and
  teachers/students have a guarded account deletion flow in Settings. The
  deployment still needs valid `CLABRIDGE_SERVICE_ACCOUNT_KEY` credentials for
  legacy recovery to work outside local development.
- **Imports**: tabs with a shared grade and academic year form one cohort;
  students can be assigned among its streams, and Cornerstone subject courses
  enroll only students from streams taking that subject. Stream roster courses
  are distinct from subject courses. School admins can configure the
  core/subsidiary curriculum by stream; saving it synchronizes current stream
  rosters into subject classes. A year shared across sheets is accepted without
  a warning; missing-year fallback still warns. Duplicate tabs of one stream are
  merged before the diff, so neither tab's students look absent on re-import.
- **Teacher assignments**: school admins can assign multiple subjects to a
  teacher while approving them or later; enrollment gives access across
  cohorts, and future imports add those teachers automatically. Shared work can
  target all eligible streams or a chosen subset; students outside that subset
  cannot view or submit the assignment.
- **School invites**: school admins can create/copy a SCHOOL invite code from
  the Staff tab.
- **Report preview/printing**: Bridge previews use an `UNOFFICIAL` watermark;
  report-card print routes isolate the sheet from the app shell. These code
  paths compile, but a real browser print check remains open below.
- **Report-card print run**: chosen by class (the cohort) and then by stream
  (the combination); the card prints the full stream name, so the two math
  streams are never merged. The picker groups the **whole** run by class and
  stream — A&H 26, MS1 13, MS2 10 for the current S4 roster. Grouping over a
  page of thumbnails instead of the whole run is what made a 49-card run look
  like 18 Arts and Humanities cards; that is fixed and pinned by
  `src/lib/school/report-card-groups.test.ts`.
- **Category weights**: unnamed rows excluded from the total; CLA Bridge
  presets with lesson credits; a preset asks before it replaces the categories
  already on the form.
- **Console**: viewport-fixed rail, no duplicate "School admin", account-merge busy
  flag, small-screen icons with `aria-label`/`title`.

## Report-card layout

`src/lib/school/report-card-layout.ts` now:

- wraps on word boundaries and only hard-breaks a word that cannot fit;
- measures the teacher column at its printed 7 pt (`REPORT_TABLE_FONT_SIZES`)
  instead of 8.5 pt, which is why the reference's teacher names wrap;
- computes the table bottom as `top + inset + rowsHeight` — row heights are
  rule-to-rule pitches, so the frame must not be added again;
- exposes `reportCardFooterOffset()` and `REPORT_SCALE_TOP` so the invariant is
  testable.
- tall cards reclaim up to 56 pt from the whitespace above the school heading
  before any remaining overflow is scaled down; cards that naturally fit keep
  the reference geometry and 612 pt page size.

Measured against `C:\Users\EKHS\Desktop\S4 Term one.pdf` (a JPEG-only PDF with
no text layer) at 1.5 px/pt:

| Item | Reference | Sheet |
| --- | --- | --- |
| Column rules | 35.0 … 757.0 | 35.52 … 757.32 (≤ 0.6 pt) |
| Header rule | 238.65 | 239.04 |
| Header / group / subject pitch | 22.30 / 12.35 / 12.00 | 22.32 / 12.12 / 12.24 |
| Header, total, average, position fill | `#dfe3ee` | `#dfe3ee` |
| Group fill | `#e7f6fb` | `#e7f6fb` |
| Rules | `#000000` | `#000000` |
| Scale box | 433.0 … 477.0 | 433.8 … 477.48 |

A real Chromium render confirmed the DOM matches the model: row heights
22.31 / 12.12 / 12.24, a three-line subject row at 32.1 pt, the grading scale at
`433.8 + expandedBy`, and a constant 36 pt gap between the last rule and the
scale. The final legend row reserves two text lines for its wrapped notes, and
the sheet budgets the same four line-heights in its overall height, so ordinary
cards keep their existing page size. Tests: `src/lib/school/report-card.test.ts`.

## Remaining

### 0. Cross-school isolation tests — the biggest gap

The `schoolId` foreign keys are verified in the schema, but nothing proves the
**guards** refuse a cross-school read or write. This is the foundation of every
SDMS feature and it has no test.

The cases to cover, against `src/lib/auth/guards.ts` and
`src/lib/sdms/access.ts`:

- A School A admin cannot read or write School B's cohort, course, term,
  gradebook or import.
- A teacher from School A cannot join or teach School B's course.
- A student from School A cannot enrol in School B's course.
- An import cannot target another school's cohort.
- A superuser can read across schools; a school admin cannot.
- `AuditEvent` rows are scoped to the school that caused them.

The functions to put under test: `requireSchoolMember`,
`requireSchoolAdmin`, `requireCohortAccess`, `requireCohortOwner` and
`requireCohortManager`.

### 1. Signed-in flows

The school deletion was exercised through the platform console by the project
owner and works. The other flows still need a signed-in pass, because the dev
database has no superuser (the ten existing users are students). To do it
without leaving state behind:

1. Create a throwaway superuser row (or promote one, then demote it), set
   `AUTH_DEV_MODE=true`, and POST `{ devEmail }` to `/api/auth/session` — there
   is no dev sign-in form.
2. Walk: school settings → report-card template → publish; `/reports`; print
   preview; promotion; import.
3. Delete the throwaway account and unset `AUTH_DEV_MODE`.

### 2. School deletion

The UI path is confirmed. The transaction was also verified by a rolled-back
dry run against `school_legacy` (1 term) and a synthetic school with a course,
term, category and item. Still worth checking:

- A school that also has `SchoolMember`, `JoinCode`, `Combination`,
  `CombinationAlias`, `BridgeLevel`, `BridgeProfile` or `BridgeEstimate` rows:
  confirm those FKs cascade (the transaction only deletes courses, cohorts and
  terms explicitly).
- `deleteAllSchoolsAction` with several schools: one transaction, so check the
  lock time on a realistic database.
- The confirmation phrase and the `PLATFORM_SCHOOL_DELETED` audit payload.

### 3. Print fidelity

- Print to PDF from Chrome with "Save as PDF", margins **None**, scale 100%,
  and confirm the page is 792 × 612 pt (11 × 8.5 in) and the legend is not
  clipped.
- Font fallback: the sheet asks for Times New Roman, then Times, then Georgia.
  Georgia is wider; on a host without Times the conservative wrapper prevents
  clipping but can add a line. Install Liberation Serif (metric-compatible) or
  narrow the fallback.
- The reference is a raster, so its exact line breaks cannot be recovered; the
  remaining differences are the original's manually sized rows.
- Tall cards now shift the whole composition up by at most 56 pt, then scale
  only if the remaining height still exceeds 612 pt. The user should confirm
  this behavior on the tall sample in a browser print preview.

### 4. Report-card data edge cases

The data edge cases are handled in the current tree:

- Subjects are limited to the term's school and the student's active cohort
  (plus school-wide courses), repeated subjects keep a marked row, and an
  unmarked subject prints `-` in its average cell without affecting totals.
- Ranking uses active members of that cohort with marks for the term; tied
  scores share a one-based place, and students without marks have no position.
- `/reports` queries term IDs, so a term published for two of a student's
  cohorts appears once. The report-card builder uses the latest active cohort
  for that term.
- The Bridge preview explicitly sets `showUnofficialWatermark`; official report
  cards use the default `false`.

### 5. Import as cohort, streams and subject classes

The importer now creates one cohort per grade/year, keeps stream roster
courses separate from subjects, and creates subject courses with only the
eligible stream rosters. Cornerstone has Bridge defaults, while every school
can customize core/subsidiary subjects in the Subjects console. The workbook's
shared academic year is no longer reported as a warning. Still needs a
signed-in pass to confirm the teacher assignment UI, subject enrollment, and
re-import behavior with a real workbook.

**Edge cases handled (2026-12-10).** A preview combines tabs that name the same
stream of the same grade and year, and preview and commit share one absentee
split. The remaining list is kept as the signed-in checklist:

- Two sheets with the same combination but different academic years: separate
  cohorts, one school-global `Combination` row. `groupSheetsByCohort` tests.
- Two sheets that would produce the same class name: not reachable from the
  importer — the cohort label is the normalized grade, and the unique key is
  `[schoolId, label, academicYear]`. A sheet with an unreadable grade is
  rejected during parsing.
- Re-importing the same workbook: idempotent upserts, one snapshot per file
  hash, preview claim blocks a double commit, passwords and claimed profiles
  are preserved.
- Roster-completeness checkbox: per stream; checked means active students of
  that stream who are on no sheet of the class become `LEFT`, while students on
  another stream sheet only move. Unchecked keeps the membership and only
  removes the stream enrollment. `splitAbsentStudents` is shared by preview and
  commit.

### 6. Promotion

- Destination with no homeroom set.
- A student already enrolled in the destination course.
- Unselected students must stay `ACTIVE`; audit counts must match the rows.

### 7. Notifications, weights, console

- Notifications: **done** — the history is a 25-row window with the row range,
  the unread count and Previous/Next controls
  (`src/lib/notifications/pagination.ts`); mark-all-read and the unread count
  were already there.
- Category weights: **done** — a preset asks before it replaces the categories
  and names what will be lost, and the unnamed-row rule is stated on the form.
- The console rail and platform counts landed in `1594445`. **Done (2026-12-15):**
  the overview and the Data tab were checked against each other on the live
  database, which has student accounts in no cohort — 67 students, 49 in a
  cohort, 18 not placed. The two agree, and the People panel sets those 18
  aside under "Waiting to be placed".

### 8. Test coverage

There are no component or end-to-end tests. A cheap smoke test for the print
sheet: render `ReportCardSheet` to static HTML, open it in the in-app browser,
and assert `scaleTop === 433.8 + expandedBy` and that the table bottom is above
it. The temporary script used for this session did exactly that; it was removed
after the check.

## Useful environment facts

- Neon project `neon-amethyst-candle` (`floral-king-64647468`, `aws-us-east-1`,
  PostgreSQL 18). `neon connection-string --project-id floral-king-64647468`.
  The `ep-…` hostname in the resulting string is the **branch endpoint**, not
  the project id — they are different identifiers and the two are easy to mix
  up in a connection string.
- The SDMS import and student-number sign-in need three variables that were
  missing from `.env.example` until 2026-12-03:
  `NEXT_PUBLIC_STUDENT_EMAIL_DOMAIN`, `SDMS_SECRET` and `SUPERUSER_EMAILS`.
  All three are now set in Vercel Production and Preview (2026-12-10); the
  `SDMS_SECRET` value only takes effect on a deployment created after it was
  added. The Worker still needs its own secrets.
- `npm audit fix --force` is **not** safe here: it would "fix" `firebase` and
  `wrangler` by downgrading them below what the code and the OpenNext adapter
  require. `next@16.5.0` + `@opennextjs/cloudflare@1.20.19` and
  `prisma@7.10.1` landed on 2026-12-10. See `AUDIT_FINDINGS.md`.
- `AUTH_DEV_MODE=true` is hard-disabled in production.
- Prisma scripts must construct the client with the pg adapter and keep the
  file under `scripts/`; top-level `await` fails under `tsx` (wrap in `main()`).
- `pdfjs-dist` and `@napi-rs/canvas` are installed with `--no-save` for PDF and
  raster analysis; they are not dependencies.
- Headless Chrome:
  `--headless=new --force-device-scale-factor=1.125 --window-size=1056,816`
  renders the 792 × 612 pt sheet at exactly 1188 × 918 px (1.5 px/pt).
