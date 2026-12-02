# Remaining work — handover

Last updated: 2026-12-02. This is the list of what is finished, what has been
proven, and what still needs a person or another agent. Keep it current when an
item closes.

## Where the tree stands

- `main` ends with this note, after `1594445` (console rail and platform
  counts), `a918d9c` (report-card wrapping and row heights), `fd33682`
  (report cards, imports, promotion, notifications, route rename), `aa10ae1`
  (gradebook deletion ordering) and `fa3963a`.
- `1594445` carries the console rail and platform-count fixes
  (`overview-tab.tsx`, `console-sidebar.tsx`, `platform-console.tsx`):
  `PlatformCounts` now drives the overview, so accounts with no school are
  counted, and the rail stays inside the viewport.
- The last full test run before this handoff passed 151 tests in 40 suites.
  This handoff's updated tree passes `npm run typecheck`, `npm run lint` and
  `npm run build`; the build reports only unset optional integration variables
  (Firebase, Pusher, site URL) and a Node deprecation notice. End-to-end browser
  and print checks remain with the project owner.

## Finished and verified

- **Report cards**: template + publish switch in school settings, `/reports`,
  `/reports/[termId]`, `/course/[id]/reports`, bridge preview at
  `/bridge/report-card`, bulk print. Whole-number marks.
- **School deletion**: `deleteSchoolContents` in
  `src/lib/actions/platform-data-actions.ts` runs one transaction —
  release `Cohort.homeroomCourseId`, delete grade items and categories, delete
  courses, cohorts, terms, then the school. `deleteCourses` handles the
  `GradeItem.category` RESTRICT explicitly. Verified by a rolled-back dry run
  against `school_legacy` (1 term) and a synthetic school with a course, term,
  category and item (deletion succeeded).
- **Promotion**: per-student selection, only selected students become `MOVED`,
  destination homeroom enrollments for selected students, source enrollments
  deactivated, audit counts. `uniquePromotionMemberIds()` + test.
- **Cohort import**: one cohort per workbook, one stream class per combination,
  `import-target.ts` grouping + tests.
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
  a warning; missing-year fallback still warns.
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
- **Category weights**: unnamed rows excluded from the total; CLA Bridge
  presets with lesson credits.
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

- Two sheets with the same combination but different academic years.
- Two sheets that would produce the same class name (collision).
- Re-importing the same workbook (idempotency vs duplicates).
- What the roster-completeness checkbox actually blocks.

### 6. Promotion

- Destination with no homeroom set.
- A student already enrolled in the destination course.
- Unselected students must stay `ACTIVE`; audit counts must match the rows.

### 7. Notifications, weights, console

- Notifications: pagination for long histories, mark-all-read, unread count.
- Category weights: presets overwrite existing weights without confirmation;
  the unnamed-row rule should be visible in the UI.
- The console rail and platform counts landed in `1594445`; check the overview
  against the Data tab on a database with an account that has no school.

### 8. Test coverage

There are no component or end-to-end tests. A cheap smoke test for the print
sheet: render `ReportCardSheet` to static HTML, open it in the in-app browser,
and assert `scaleTop === 433.8 + expandedBy` and that the table bottom is above
it. The temporary script used for this session did exactly that; it was removed
after the check.

## Useful environment facts

- Neon project `neon-amethyst-candle` (`floral-king-64647468`, `aws-us-east-1`,
  PostgreSQL 18). `neon connection-string --project-id floral-king-64647468`.
- `AUTH_DEV_MODE=true` is hard-disabled in production.
- Prisma scripts must construct the client with the pg adapter and keep the
  file under `scripts/`; top-level `await` fails under `tsx` (wrap in `main()`).
- `pdfjs-dist` and `@napi-rs/canvas` are installed with `--no-save` for PDF and
  raster analysis; they are not dependencies.
- Headless Chrome:
  `--headless=new --force-device-scale-factor=1.125 --window-size=1056,816`
  renders the 792 × 612 pt sheet at exactly 1188 × 918 px (1.5 px/pt).
