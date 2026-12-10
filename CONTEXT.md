# LMS Core — agent context

> **This file is a map, not a status report.** For what is true right now —
> the verified gates, what is done, what is still open — read
> **`docs/STATUS.md`**. This file tells you where things live and which rules
> you must not break. `docs/STATUS.md` tells you what state they are in.

## What this is

**LMS Core** — a Google Classroom alternative built with Next.js 16.2.6 (App
Router, React 19), Prisma 7.9.1 + PostgreSQL (Neon), Firebase Auth/Admin,
Pusher (realtime) and Neon Object Storage. Dual deployment: **Vercel
(primary)** + **Cloudflare Workers (via OpenNext)**.

| | |
|---|---|
| Repository | `https://github.com/drexal08/class` |
| Production | `https://class-omega-dusky.vercel.app` |
| Worker | `class` in the `core` Cloudflare account |
| Database | Neon project `neon-amethyst-candle`, project id `floral-king-64647468`, branch `main` (`br-divine-mode-bcy5flj3`), `aws-us-east-1`, PostgreSQL 18 |
| Working directory | `C:\Users\EKHS\Music\class` |

> The `ep-…` hostname in a connection string is the **branch endpoint**, not
> the project id. `neon connection-string --project-id floral-king-64647468`
> returns it.

---

## The map

| Area | Where it lives | Rule document |
|------|----------------|---------------|
| Core LMS (classes, stream, classwork, grading) | `src/lib/{data,actions}/*`, `src/components/{course,classwork,grading,gradebook,stream}/*` | — |
| School records (terms, grades, attendance, timetable, report cards) | `src/lib/school/*`, `src/lib/data/school.ts`, `src/components/school/*` | `docs/school-records.md` |
| CLA Bridge (the report estimator) | `src/lib/bridge/*`, `src/lib/data/bridge.ts`, `src/components/bridge/*` | `docs/clabridge-port.md` |
| SDMS tenancy (schools, cohorts, import, merge, promotion) | `src/lib/sdms/*`, `src/lib/data/school-admin.ts`, `src/components/{school,platform}/*` | `docs/sdms-implementation-handoff.md` §8 |
| Auth, sessions, claims | `src/lib/auth/*`, `src/app/api/auth/*`, `src/components/auth/*` | — |
| Database | `prisma/schema.prisma` (40 models, 17 enums), `prisma/migrations/*` (21) | — |
| Deployment | `wrangler.jsonc`, `open-next.config.ts`, `.github/workflows/*` | `docs/deployment.md` |

### Key routes

```
/                       landing (static, no cookies, no database)
/login /register        auth
/welcome                the claim flow (outside the (app) group, on purpose)
/dashboard /grades /calendar /notifications /todo
/course/[id]/*          a class: stream, classwork, grades, attendance, reports
/reports /reports/[termId]
/bridge                 the CLA Bridge estimator
/admin?school=<id>     the school console
/platform               the platform console
/join-school /join/[code]
```

---

## The rules

These come from `AGENTS.md` and are the ones that matter most. Breaking one
of them is a regression even if every gate still passes.

1. **`src/lib/data/*` is server-only reads; `src/lib/actions/*` is
   `"use server"` mutations.** Never import either from a client component.
   Every export of a `"use server"` file is a public POST endpoint, which is
   exactly why the reads live behind `import "server-only"`.

2. **Authorization lives in `src/lib/auth/guards.ts`** (`requireUser`,
   `requireCourseAccess`, `requireCourseTeacher`, …) and, for school-scoped
   work, in `src/lib/sdms/access.ts` (`requireSchoolMember`,
   `requireSchoolAdmin`, `requireCohortAccess`, `requireCohortOwner`,
   `requireCohortManager`). Resolve a resource **inside** the scoped query
   (`where: { id, courseId }`), not by checking ownership after a lookup.

3. **Never add `src/proxy.ts`.** Next 16 runs proxies on the Node.js runtime
   only, and every OpenNext release refuses to build Node middleware. The
   session gate lives in `src/app/(app)/layout.tsx`; the signed-in `/`
   shortcut is a cookie-conditioned `beforeFiles` rewrite in `next.config.ts`.
   Adding a proxy back makes `npm run deploy:workers` fail.

4. **Never remove the two `postinstall` patches.**
   `patches/@opennextjs+aws+4.0.2.patch` passes `"junction"` to `symlinkSync`
   on Windows, which needs no privilege there, and
   `patches/@opennextjs+cloudflare+1.20.1.patch` stops the generated wasm
   loader from pasting unescaped Windows paths into JS source. Both are
   no-ops on Linux.

5. **Schema changes need `npm run db:generate`.** The Prisma client is
   generated to `src/generated/prisma` (Node/Vercel) and
   `src/generated/prisma-workerd` (Workers). Both are gitignored; never
   commit them.

6. **UI uses the slate shadcn tokens** — `bg-card`, `text-muted-foreground`,
   `border-border`, `text-danger`, `text-warning`. Do not introduce a second
   brand palette.

7. **All authenticated routes are `noindex`.** Keep it that way.

8. **Route handlers are for browser fire-and-forget only** (for example
   `keepalive` on `pagehide`). Everything else uses server actions.

9. **Vercel is Node.js** and uses `src/generated/prisma/client` with
   `inlineWasm`. **Cloudflare Workers is workerd** and uses the workerd
   client with the `prisma-workerd-runtime.ts` shim. `src/lib/prisma.ts`
   detects workerd and sets `maxUses: 1` so a pool socket is never reused
   across requests.

10. **Every client is lazy.** `next build` succeeds with a completely empty
    `.env`. A missing service surfaces as a clear disabled state, never a
    crash.

11. **Keep the Bridge scoring identical to the standalone app.** If you change
    a weight, a target-column maximum or an import rule, update
    `docs/clabridge-port.md` and add or adjust a test so the two cannot drift.

12. **Keep school-record scoring and attendance identical everywhere they are
    displayed.** If you change a weight rule, an attendance-status rule or the
    coursework bridge, update `docs/school-records.md` and adjust the tests in
    `src/lib/school`.

---

## Commands

```bash
# Development
npm run dev                    # local dev server
npm run build                  # prisma generate && next build
npm run vercel-build           # prisma generate && migrate deploy && next build
npm run preview:workers        # the whole app in workerd, locally
npm run deploy:workers         # build and deploy the Worker + assets

# Database
npm run db:generate            # regenerate the Prisma client after a schema change
npm run db:migrate             # create/apply a dev migration
npm run db:deploy              # apply committed migrations in production
npm run db:seed                # demo data (needs SEED_ALLOW=true)
npm run db:migrate-clabridge   # one-time Firestore -> PostgreSQL Bridge import

# Quality gates — run all four before handing work back
npm run typecheck              # tsc --noEmit
npm run lint                   # eslint .
npm run test                   # tsx --test "src/lib/**/*.test.ts"
npm run build                  # production build

# Storage
npm run storage:test           # upload, list and read back an object
```

The four gates run automatically on every push and pull request
(`.github/workflows/ci.yml`), and again before the Worker deploy
(`.github/workflows/deploy-workers.yml`).

---

## Environment

Only `DATABASE_URL` is required to boot. Firebase, Pusher, object storage and
the AcademicBridge import degrade gracefully when their variables are absent.
`AUTH_DEV_MODE=true` signs in as a seeded user without Firebase credentials
and is hard-disabled in production.

`prisma.config.ts` accepts `DIRECT_URL`, `DATABASE_URL_UNPOOLED`,
`POSTGRES_URL_NON_POOLING` or `DATABASE_URL` for migrations.

### The SDMS variables

Three are read by the import and student-number sign-in paths and were missing
from `.env.example` until 2026-12-03:

| Variable | Purpose |
|----------|---------|
| `NEXT_PUBLIC_STUDENT_EMAIL_DOMAIN` | The permanent domain synthetic student addresses are built from (`00123456@<domain>`). Decided before the first import; never changed afterwards. |
| `SDMS_SECRET` | HMAC secret for student numbers, IPs and other SDMS tokens. **Must** be set in production: the fallback constant is public. |
| `SUPERUSER_EMAILS` | Comma-separated verified Google addresses that bootstrap `platformRole = SUPERUSER`. |

### Storage

File uploads live in Neon Object Storage, bucket `uploads`, declared in
`neon.ts` and provisioned with `neon deploy`. `neon env pull` writes the
AWS-standard `AWS_*` variables into `.env`; the app reads them when the `S3_*`
ones are absent (`src/lib/env.ts` → `getStorageConfig`). The bucket is
private, so reads go through the presigned URLs in `src/lib/storage/s3.ts`.
Neon allows cross-origin requests on its buckets by default, so no CORS setup
is needed.

### Deployment

Vercel project `class` under `drexal08s-projects`. Env changes only reach new
deployments, so redeploy and check `GET /api/health` afterwards.

The Worker is deployed by `.github/workflows/deploy-workers.yml` on every push
to `main`. There is **no** Cloudflare Builds integration connected to this
repository. `NEXT_PUBLIC_*` values are build-time (inlined into the bundle);
everything else is a Worker secret. The Worker never migrates: apply
migrations with `npm run db:deploy` before deploying code that needs new
tables.

---

## Health check

```bash
curl https://class-omega-dusky.vercel.app/api/health
```

Healthy:

```json
{"ok":true,"services":{"database":true,"auth":true,"storage":true,"realtime":true}}
```

Each service is reported separately, so the response says *which* integration
is missing rather than just that something is.

---

## Before you hand work back

1. `npm run typecheck`, `npm run lint`, `npm run test`, `npm run build` — all
   four.
2. If you changed a Bridge scoring rule, `docs/clabridge-port.md` and its
   test.
3. If you changed a school-record rule (grading, attendance, the coursework
   bridge), `docs/school-records.md` and the tests in `src/lib/school`.
4. If you changed what is true about the project, `docs/STATUS.md`.
5. Do not commit `src/generated/`, `.env`, `.dev.vars` or `.open-next/`.
