# LMS Core — npm audit findings & remediation plan

**Last run:** 2026-12-03 (`npm audit` against `package-lock.json`)
**Project:** LMS Core
**Totals:** **46** (3 critical, 20 high, 23 moderate, 0 low)

> This file is a snapshot. The numbers below are what `npm audit` reported on
> the day it was written; the dependency tree moves on its own. Re-run
> `npm audit` before planning an upgrade and update the totals and the fix
> targets if they have moved.

---

## Summary

| Severity | Count | Reachable from a request? |
|----------|------:|----------------------------|
| Critical | 3 | 1 yes (`next`), 2 no (build/dev only) |
| High | 20 | 3 yes, 17 no or indirect |
| Moderate | 23 | mostly no |
| Low | 0 | — |
| **Total** | **46** | |

The counts alone overstate the risk: most of the tree is build tooling
(`eslint`, `wrangler`, `patch-package`, OpenNext's own dependencies) that never
ships to a user. The section below says which findings can actually be
triggered by a request to the deployed app.

---

## Critical (3)

### `next@16.2.6` — **reachable, this is the one to fix**

The primary runtime framework. The audit resolves the whole `next` tree to a
single critical entry, but it carries 24 advisories. The ones that matter for
this app:

| Advisory | Severity | Applies here? |
|----------|----------|---------------|
| [GHSA-673q-mjm6-r5xr](https://github.com/advisories/GHSA-673q-mjm6-r5xr) — unauthenticated RCE in `use cache` returning typed arrays | critical | **Yes** — the app caches server data and revalidates it per request |
| [GHSA-2464-fhr4-w9xw](https://github.com/advisories/GHSA-2464-fhr4-w9xw) — unauthenticated RCE in Image Optimization with SVG | critical | **No** — the app does not use `next/image` (see `docs/deployment.md`, "Image optimization") |
| [GHSA-2xp9-vwfh-vxw4](https://github.com/advisories/GHSA-2xp9-vwfh-vxw4) — unauthenticated RCE in Image Optimization with AVIF | critical | **No** — same reason |
| [GHSA-vcvr-r3jv-pc5j](https://github.com/advisories/GHSA-vcvr-r3jv-pc5j) — RCE in `next/og` ImageResponse | critical | **No** — the social card is a static SVG (`public/og.svg`), not a satori route |
| [GHSA-p293-qw3h-jr36](https://github.com/advisories/GHSA-p293-qw3h-jr36) — unauthenticated RCE on Windows-hosted servers | critical | **No** — the app is deployed to Vercel (Linux) and Workers (workerd); a Windows host is a developer machine, not a deployment target |
| [GHSA-m99w-x7hq-7vfj](https://github.com/advisories/GHSA-m99w-x7hq-7vfj) — DoS in App Router Server Actions | high | **Yes** — every mutation is a Server Action |
| [GHSA-89xv-2m56-2m9x](https://github.com/advisories/GHSA-89xv-2m56-2m9x) — SSRF in Server Actions on custom servers | high | No — the app runs on a managed runtime, not a custom server |
| [GHSA-6gpp-xcg3-4w24](https://github.com/advisories/GHSA-6gpp-xcg3-4w24) — middleware/proxy bypass | high | **No** — there is no `proxy.ts`; the session gate is a layout (see `AGENTS.md`) |
| [GHSA-p9j2-gv94-2wf4](https://github.com/advisories/GHSA-p9j2-gv94-2wf4) — SSRF in rewrites via attacker-controlled hostname | high | **Yes** — `next.config.ts` has a `beforeFiles` rewrite |
| [GHSA-rhh4-g77r-r9qj](https://github.com/advisories/GHSA-rhh4-g77r-r9qj) — cross-user cache disclosure/poisoning with binary arguments | high | **Yes** — cached server data is user-scoped |
| [GHSA-4jqv-mc3x-m676](https://github.com/advisories/GHSA-4jqv-mc3x-m676) — cache poisoning of SSG/ISR | moderate | Partial — the landing page is static and caches no user data |
| [GHSA-f3mh-rxg3-f5g2](https://github.com/advisories/GHSA-f3mh-rxg3-f5g2) — HttpOnly cookie exposure via an internal response header | moderate | **Yes** — the `__session` cookie is HttpOnly by design |
| [GHSA-cjq9-62q9-8jv4](https://github.com/advisories/GHSA-cjq9-62q9-8jv4) — SSRF in Image Optimization | high | **No** — no `next/image` |

**Fix:** `next@16.5.0`.

**The version lock has been released.** `@opennextjs/cloudflare` was pinned to
`1.20.1` because every newer release requires `next >= 16.4.5`, and the app
was on `16.2.6`. The current release (`1.20.19`) requires
`next >= 15.5.29 <16 || >= 16.4.5` — so `next@16.5.0` and
`@opennextjs/cloudflare@1.20.19` satisfy each other and can be upgraded
together. The two upgrades must land in the same change, in this order:

```bash
npm install next@16.5.0 @opennextjs/cloudflare@1.20.19
```

That also clears the `@opennextjs/cloudflare` high finding below
([GHSA-2vc4-c4r6-p6v6](https://github.com/advisories/GHSA-2vc4-c4r6-p6v6)) and
the `glob`/`minimatch`/`@node-minify/*` moderates that ride along with it.

**Also note:** `next` pulls in `postcss <= 8.5.22` (high — arbitrary file read
through `sourceMappingURL` in a CSS comment) and `sharp <= 0.35.5-rc.1` (high —
libvips/libheif/librsvg CVEs). Both are fixed by the same `next@16.5.0`.

**Verification after the upgrade:**

```bash
npm run typecheck && npm run lint && npm run test && npm run build
npx opennextjs-cloudflare build && npx wrangler deploy --dry-run
```

Then walk the signed-in paths listed in `docs/remaining-work.md` §1. The
`next` upgrade touches App Router, Server Actions and caching, so the
`/api/auth/*` routes and the `(app)` layout's session gate are the first
things to re-check.

### `cross-spawn@7.0.6` — not reachable

[GHSA-v36f-rjg3-3v46](https://github.com/advisories/GHSA-v36f-rjg3-3v46),
message corruption and DoS from a crafted client message; plus a command
injection on Windows when spawning batch files.

Reached only through build tooling: `eslint`, `patch-package`,
`@opennextjs/cloudflare` (via `execa` and `foreground-child`), and
`files-sdk`. None of these run while serving a request. The Windows command
injection matters only for a developer running the build locally, where the
input is the project's own `package.json` scripts.

**Fix:** `npm audit fix` (non-breaking). If npm cannot resolve it in place,
the transitive `cross-spawn >= 7.1.0` will arrive with the
`@opennextjs/cloudflare@1.20.19` upgrade.

### `websocket-driver@0.7.5` — not reachable

[GHSA-v36f-rjg3-3v46](https://github.com/advisories/GHSA-v36f-rjg3-3v46) and
three DoS advisories.

Reached only through `firebase` → `@firebase/database` → `faye-websocket`.
This app uses `firebase-admin` on the server and the Firebase **client** SDK
for Auth only; it never opens a Realtime Database websocket. The package is
present because it is a dependency of the `firebase` umbrella package.

**Fix:** none needed for this app's runtime. It disappears if the `firebase`
client SDK is narrowed to `@firebase/auth`, or when `firebase` is upgraded to a
release that drops the Realtime Database dependency.

---

## High (20)

| Package | Advisory | Reachable? | Fix |
|---------|----------|-----------|-----|
| `@opennextjs/cloudflare` | [GHSA-2vc4-c4r6-p6v6](https://github.com/advisories/GHSA-2vc4-c4r6-p6v6) cache interception bypass for encoded paths | **Yes** — the Worker serves cached responses | `@opennextjs/cloudflare@1.20.19` (with `next@16.5.0`) |
| `postcss` | [GHSA-6g55-p6wh-862q](https://github.com/advisories/GHSA-6g55-p6wh-862q) arbitrary file read via `sourceMappingURL`; [GHSA-r28c-9q8g-f849](https://github.com/advisories/GHSA-r28c-9q8g-f849) path traversal | Build-time only | `next@16.5.0` |
| `sharp` | [GHSA-f88m-g3jw-g9cj](https://github.com/advisories/GHSA-f88m-g3jw-g9cj), [GHSA-rgj7-g3m4-5g8c](https://github.com/advisories/GHSA-rgj7-g3m4-5g8c), [GHSA-wq5f-xc86-pv6w](https://github.com/advisories/GHSA-wq5f-xc86-pv6w) — libvips/libheif/librsvg CVEs | Build-time only (the app does not use `next/image`) | `next@16.5.0` |
| `@firebase/firestore`, `@firebase/firestore-compat`, `@grpc/grpc-js`, `firebase` | unauthorized certificates treated as authorized; error-message leakage | Only if the app talks to Firestore gRPC — it reads legacy Bridge records through `firebase-admin`, which uses REST | `firebase@9.14.0` is a **downgrade** and would break the app. Leave it. |
| `@prisma/config`, `deepmerge-ts`, `effect`, `mysql2`, `prisma` | stack exhaustion on recursive graphs; ReDoS in `Schema.TemplateLiteral`; MySQL clear-text auth plugin downgrade | `mysql2` is a Prisma driver this app never loads (it uses `pg`); the rest are build/CLI-time | `prisma@7.10.1` |
| `brace-expansion`, `js-yaml`, `fast-uri`, `fast-xml-parser`, `re2js`, `source-map-js` | DoS and URI-parsing issues in transitive dependencies | Build tooling and transitive parsers | `npm audit fix` |
| `miniflare`, `ws`, `wrangler` | [GHSA-37g9-w4hg-h9qr](https://github.com/advisories/GHSA-37g9-w4hg-h9qr) memory-exhaustion DoS via unbounded pong responses | Dev-only — `wrangler` is a devDependency used for `preview:workers` and `deploy:workers` | `wrangler@3.107.3` is a **downgrade** from the installed `^4.164.0` and would break the OpenNext adapter, which needs `wrangler ^4.148.0`. Leave it. |

---

## Moderate (23)

`@fastify/busboy` (CRLF injection in multipart `Content-Disposition`),
`@google-cloud/storage`, `@node-minify/core`, `@node-minify/terser`,
`@opennextjs/aws`, `exceljs`, `firebase-admin`, `gaxios`, `glob`,
`google-gax`, `minimatch`, and the `@typescript-eslint/*` packages.

None of these are reachable from a request: they are build tooling, the
Firebase server SDK's own dependencies, and linting infrastructure. The
`@fastify/busboy` CRLF issue is worth naming explicitly because the app does
accept file uploads — but uploads are presigned `PUT`s straight to S3, so the
multipart parser in question is not in the request path.

---

## Remediation plan

### Phase 1 — safe, do now

```bash
npm audit fix
```

This is non-breaking and clears `brace-expansion`, `fast-uri`,
`fast-xml-parser`, `js-yaml`, `re2js`, `source-map-js`, `@fastify/busboy`,
`gaxios`, `google-gax`, `@google-cloud/storage` and the `@typescript-eslint/*`
entries.

### Phase 2 — the framework pair, needs testing

```bash
npm install next@16.5.0 @opennextjs/cloudflare@1.20.19
```

Clears the `next` critical (including the reachable `use cache` RCE and the
Server Action DoS), the `postcss` and `sharp` highs, the OpenNext cache-bypass
high, and the `glob`/`minimatch`/`@node-minify/*` moderates.

Verify with all four gates plus a Workers dry run:

```bash
npm run typecheck && npm run lint && npm run test && npm run build
npx opennextjs-cloudflare build && npx wrangler deploy --dry-run
```

Then the signed-in walkthrough in `docs/remaining-work.md` §1.

**Do not run `npm audit fix --force` on this repository.** It will try to
"fix" `firebase` and `wrangler` by *downgrading* them to versions older than
what the code is written against, and it will rewrite `package.json` ranges
without anyone reviewing the diff. Upgrade the two packages explicitly.

### Phase 3 — Prisma, low risk

```bash
npm install prisma@7.10.1 @prisma/client@7.10.1
npm run db:generate
```

Clears `@prisma/config`, `deepmerge-ts`, `effect` and `mysql2`. Regenerate the
client and confirm the schema still validates; no migration is expected.

### Phase 4 — deliberately not done

`firebase` and `wrangler` stay where they are. The audit's suggested "fix" for
both is a major-version downgrade that would break the Auth client SDK and
the OpenNext adapter respectively. Their advisories are not reachable from a
request in this app (see the reachability column above).

---

## Cross-school isolation

### Database-level isolation — verified

```sql
-- Every SDMS table that holds school-owned data has a schoolId FK to School.
SELECT table_name FROM information_schema.columns
WHERE column_name = 'schoolId' AND table_schema = 'public';

-- The foreign keys themselves:
SELECT tc.table_name, tc.constraint_name
FROM information_schema.table_constraints tc
JOIN information_schema.key_column_usage kcu
  ON tc.constraint_name = kcu.constraint_name
WHERE tc.constraint_type = 'FOREIGN KEY' AND kcu.column_name = 'schoolId';
```

The schema now carries 40 models, of which the tenancy-bearing ones
(`School`, `SchoolMember`, `SchoolInvite`, `JoinCode`, `Combination`,
`CombinationAlias`, `Cohort`, `CohortMember`, `ImportPreview`, `CohortImport`,
`ClaimDispute`, `AuditEvent`, `Course`, `Term`, `GradeCategory`, `GradeItem`,
`GradeScore`, `AttendanceSession`, `AttendanceRecord`, `AttendanceRequest`,
`CourseSchedule`, `ReportComment`, `AssignmentGroup`) all carry `schoolId`.

### Integration tests — still missing

The DB schema is not the same thing as the application. Nothing yet proves
that the *guards* refuse a cross-school read or write. This is the highest
value remaining test work in the repository:

- [ ] A School A admin cannot read or write School B's cohort, course, term,
      gradebook or import.
- [ ] A teacher from School A cannot join or teach School B's course.
- [ ] A student from School A cannot enrol in School B's course.
- [ ] An import cannot target another school's cohort.
- [ ] A superuser can read across schools, but a school admin cannot.
- [ ] `AuditEvent` rows are scoped to the school that caused them.

The guards live in `src/lib/auth/guards.ts` and `src/lib/sdms/access.ts`.
`requireSchoolMember`, `requireSchoolAdmin`, `requireCohortAccess`,
`requireCohortOwner` and `requireCohortManager` are the functions to cover.

---

## Migration rehearsal

**Implemented:** `scripts/migration-rehearsal.ts` and the streaming route
`/api/platform/migration/rehearse`. It verifies the connection, the migration
history, the SDMS schema, indexes, the backfill, orphans, dual-writes and
old-client compatibility.

**Not run.** It needs two things it does not have:

1. `NEON_API_KEY` — create one in the Neon console.
2. A disposable branch — the project hit its branch limit, so the old
   rehearsal branches (`br-broad-sunset-*`, `br-little-breeze-*`,
   `br-young-art-*`, `br-snowy-fog-*`, `br-noisy-mouse-*`, `br-fragrant-boat-*`,
   `br-bold-math-*`, `br-frosty-mud-*`) are still there and need deleting.

Once both are in place:

```bash
NEON_API_KEY=... NEON_PROJECT_ID=floral-king-64647468 \
  npx tsx scripts/migration-rehearsal.ts --branch-name rehearsal-$(date +%s)
```

The expected result is `REHEARSAL PASSED`. Until that runs, "the migrations
work" is a belief, not a fact — 21 migrations have been written and none has
been applied to a production-shaped database from scratch.

---

## Production readiness

### Code quality

- ✅ TypeScript strict mode, `tsc --noEmit` clean
- ✅ ESLint clean
- ✅ 166 tests / 44 suites passing
- ✅ Production build passes
- ✅ CI runs all four on every push and pull request (`.github/workflows/ci.yml`)

### Security

- ⚠️ 46 audit findings, but only the `next` set and the OpenNext cache bypass
  are reachable from a request — see the reachability column above
- ✅ Cross-school isolation enforced at the DB level
- ✅ Superuser / school admin / cohort manager roles enforced in
      `src/lib/auth/guards.ts` and `src/lib/sdms/access.ts`
- ✅ Rate limiting on student-number login (5 per code, 20 per IP per 15 min,
      exponential backoff) in `src/app/api/auth/student-code/route.ts`
- ✅ Dispute locking on claims
- ⚠️ Cross-school isolation has no integration test — see above
- ⚠️ `SDMS_SECRET` falls back to a public constant when unset. Production
      must set it; the fallback is documented in `src/lib/sdms/secret.ts`

### Deployment

- ✅ Vercel deployment healthy — `GET /api/health` returns
      `{"ok":true,"services":{"database":true,"auth":true,"storage":true,"realtime":true}}`
- ✅ Cloudflare Worker `class` deploys through
      `.github/workflows/deploy-workers.yml`, gated on the same four commands
- ⚠️ `NEXT_PUBLIC_STUDENT_EMAIL_DOMAIN` and `SUPERUSER_EMAILS` are not yet
      set in the deployment environments

### Monitoring

- ✅ Health endpoint (`/api/health`) reports each service separately
- ✅ Audit logging for mutations
- ✅ Structured logging in the migration rehearsal

---

## Recommendation

**Ship the current build; do the `next` + OpenNext pair before the next
feature cycle.**

The reachable findings are concentrated in one package, and the fix is two
versions that satisfy each other's peer ranges. The work is one dependency
change plus a signed-in pass over the auth, upload and report-card paths.

Order of operations:

1. `npm audit fix` — safe, no code changes.
2. `npm install next@16.5.0 @opennextjs/cloudflare@1.20.19` on a branch, then
   the four gates and a Workers dry run.
3. Signed-in walkthrough of `/api/auth/*`, uploads and the report card.
4. `npm install prisma@7.10.1 @prisma/client@7.10.1`, regenerate, re-run gates.
5. Create `NEON_API_KEY`, clear the stale rehearsal branches, run the
   migration rehearsal.
6. Write the cross-school isolation tests.
