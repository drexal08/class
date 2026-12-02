# LMS Core — coding agent context

LMS Core is a Next.js 16 App Router app (React 19, Prisma 7 + PostgreSQL,
Firebase Auth/Admin, Pusher). This file is the shared memory for coding agents
working on the repository; deeper product notes live in `README.md`,
`SETUP.md` and `docs/`.

Current status: `main` includes native Bridge, school-record, report-card,
cohort-import, promotion, account-lifecycle and console work. See
`docs/remaining-work.md` for work that still needs a signed-in browser or live
service credentials. Run typecheck, lint and build after code changes.

## Commands

```bash
npm run dev          # local development
npm run typecheck    # tsc --noEmit
npm run lint         # eslint .
npm run build        # prisma generate && next build
npm run db:generate  # regenerate the Prisma client after schema changes
npm run db:migrate   # create/apply a dev migration
npm run db:deploy    # apply committed migrations in production
npm run db:seed      # demo data
```

Run typecheck, lint and build before handing work back. A clean tree means all
three pass.

## Architecture rules

- `src/lib/data/*` is server-only reads. `src/lib/actions/*` is `"use server"`
  mutations. Never import either from a client component.
- Authorization lives in `src/lib/auth/guards.ts` (`requireUser`,
  `requireCourseAccess`, `requireCourseTeacher`, …). Resolve a resource *inside*
  the scoped query (`where: { id, courseId }`) rather than checking after a
  lookup.
- The Prisma client is generated to `src/generated/prisma`. Schema changes need
  `npm run db:generate`; committed migrations live in `prisma/migrations`.
- UI uses the slate shadcn tokens (`bg-card`, `text-muted-foreground`,
  `border-border`, `text-danger`, `text-warning`). Do not introduce a second
  brand palette.
- Route handlers are used where a browser must fire-and-forget (for example
  `keepalive` on `pagehide`); everything else uses server actions.
- All authenticated routes are `noindex`; keep that behaviour.

## CLA Bridge (native port)

The standalone `clabridge` app has been rebuilt inside LMS Core at `/bridge`.
It is a student tool (admins may inspect every level; teachers are refused).
The old external tab and `NEXT_PUBLIC_CLA_BRIDGE_URL` are gone — do not
reintroduce them.

- UI: `src/components/bridge/*`
- Domain logic: `src/lib/bridge/*` (combinations, scoring, target tables,
  progress/MAP planner, validation, bookmarklet, mark import)
- Reads: `src/lib/data/bridge.ts`
- Level selection: `src/lib/actions/bridge-actions.ts`
- Autosave: `src/app/api/bridge/estimate/route.ts`
- Legacy import: `scripts/migrate-clabridge.ts` stages Firestore students in
  `BridgeLegacyStudent`; `src/lib/bridge/claim.ts` claims a row on the first
  `/bridge` visit, because the standalone app used a different Firebase project
  and its UIDs are not `User.id`s
- Schema: `BridgeLevel`, `BridgeProfile`, `BridgeEstimate`,
  `BridgeLegacyStudent` in `prisma/schema.prisma`
- Migration: `scripts/migrate-clabridge.ts`
- Full port map, scoring rules and data mapping: `docs/clabridge-port.md`

Keep the scoring behaviour identical to the standalone app. If you change a
weight, a target column maximum or an import rule, update
`docs/clabridge-port.md` and add or adjust a test so the two implementations
cannot drift.

## School records

Terms, weighted grades, attendance, absence requests, the weekly timetable and
report cards are native to LMS Core. School-record calculations must not read
from AcademicBridge. The Bridge estimator has its own optional legacy marks
import; keep that integration isolated from school records.

School cohorts contain grade-wide membership. `CourseKind.STREAM` courses are
roster-only and identify a student's stream; they are never report-card subjects.
`CourseKind.SUBJECT` courses represent real curricular subjects and may be
shared across streams. School-admin curricula are stored in the school's report
card settings JSON; subject marks and report rows use the same stream mapping.
Teacher subject assignments live on `SchoolMember.assignedSubjects` and are
materialised as teacher enrollments on existing and newly imported subject
courses. Assignment `targetCombinationIds` restrict student visibility and
submission to selected streams; an empty list means the whole course roster.

- Domain rules and tests: `src/lib/school/*` (`grading`, `attendance`, `schedule`,
  `validation`)
- Reads: `src/lib/data/school.ts`
- Actions: `src/lib/actions/{term,gradebook,attendance,schedule,report}-actions.ts`
- UI: `src/components/school/*`, admin term manager in
  `src/components/admin/term-manager.tsx`
- Routes: `/course/[id]/grades`, `/grades`, `/course/[id]/attendance`,
  `/attendance`, `/course/[id]/reports`, `/reports/[termId]`
- Schema: `Term`, `GradeCategory`, `GradeItem`, `GradeScore`, `AttendanceSession`,
  `AttendanceRecord`, `AttendanceRequest`, `CourseSchedule`, `ReportComment`
- Coursework bridge: `src/lib/school/assignment-grade.ts` links a graded
  submission to a grade item through the nullable unique `GradeItem.assignmentId`
- Full rules (grading, attendance, absences, reconciliation fixture):
  `docs/school-records.md`

Keep the scoring and attendance behaviour identical everywhere it is displayed.
If you change a weight rule, an attendance status rule or the coursework bridge,
update `docs/school-records.md` and adjust the tests in `src/lib/school`.

## Environment

The database is Neon, project `neon-amethyst-candle` (`floral-king-64647468`,
`aws-us-east-1`, PostgreSQL 18). Get connection strings with the Neon CLI
(`neon connection-string --project-id floral-king-64647468 [--pooled]`) or the
Neon MCP server; never commit them. `prisma.config.ts` accepts `DIRECT_URL`,
`DATABASE_URL_UNPOOLED`, `POSTGRES_URL_NON_POOLING` or `DATABASE_URL` for
migrations.

Only `DATABASE_URL` is required to boot. Firebase, Pusher, object storage and
the AcademicBridge import degrade gracefully when their variables are absent.
`AUTH_DEV_MODE=true` signs in as a seeded user without Firebase credentials
and is hard-disabled in production.

File uploads live in Neon Object Storage, bucket `uploads`, declared in
`neon.ts` and provisioned with `neon deploy`. `neon env pull` writes the
AWS-standard `AWS_*` variables into `.env`; the app reads them when the
`S3_*` ones are absent (`src/lib/env.ts` → `getStorageConfig`). The bucket
is private, so reads go through the presigned URLs in
`src/lib/storage/s3.ts`. Neon allows cross-origin requests on its buckets by
default, so no CORS setup is needed. `npm run storage:test` proves the round
trip (upload, list, read back, CORS preflight) and leaves the bucket empty.

The app is deployed on Vercel (project `class` under `drexal08s-projects`).
Its Production and Preview environments hold `AWS_ACCESS_KEY_ID`,
`AWS_SECRET_ACCESS_KEY`, `AWS_ENDPOINT_URL_S3`, `AWS_REGION` and `S3_BUCKET`;
env changes only reach new deployments, so redeploy and check
`GET /api/health` (`services.storage`) afterwards.

The same source also deploys to Cloudflare Workers through OpenNext
(`wrangler.jsonc`, `open-next.config.ts`). `npm run preview:workers` runs the
whole app in workerd locally; `npm run deploy:workers` builds and deploys.
`src/lib/prisma.ts` detects workerd and sets `maxUses: 1` so a pool socket is
never reused across requests; the Vercel path is unchanged. `@opennextjs/
cloudflare` is pinned to `1.20.1` because newer releases require Next
`>=16.4.5` (the app is on `16.2.6`). Full setup, secrets and Hyperdrive notes:
`docs/deployment.md`.

Two constraints follow from that target and must not be undone:

- **No `src/proxy.ts`.** Next 16 runs proxies on the Node.js runtime only, and
  every OpenNext release refuses to build Node middleware. The session gate
  lives in `src/app/(app)/layout.tsx`; the signed-in `/` shortcut is a
  cookie-conditioned `beforeFiles` rewrite in `next.config.ts`. Adding a proxy
  back makes `npm run deploy:workers` fail.
- **`patches/@opennextjs+aws+4.0.2.patch`** (applied by `postinstall`) passes
  `"junction"` to `symlinkSync` on Windows, which needs no privilege there, and
  **`patches/@opennextjs+cloudflare+1.20.1.patch`** stops the generated wasm
  loader from pasting unescaped Windows paths into JS source. Do not drop them
  while OpenNext still does either thing; both are no-ops on Linux.
