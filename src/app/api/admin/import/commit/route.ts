import { createHmac } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";

import { ClaimRequiredError } from "@/lib/auth/claim";
import { AuthError, requireUser } from "@/lib/auth/guards";
import { ensureAuthIdentity } from "@/lib/auth/identity";
import { isDevAuthEnabled } from "@/lib/env";
import { getAdminAuth } from "@/lib/firebase/admin";
import { prisma } from "@/lib/prisma";
import { requireCohortManager, requireSchoolAdmin } from "@/lib/sdms/access";
import { generateCourseCode, generateJoinCode } from "@/lib/sdms/codes";
import { defaultCohortPassword, studentAuthEmail } from "@/lib/sdms/import-normalization";
import { importReadiness } from "@/lib/sdms/import-target";
import { localStudentEmail, localStudentUserId } from "@/lib/sdms/local-identity";
import { sdmsSecret } from "@/lib/sdms/secret";
import type { ParsedCohortSheet, WorkbookIssue } from "@/lib/sdms/workbook-parser";

const commitSchema = z.object({
  token: z.string().min(1),
  commitKey: z.string().min(1),
  overridePassword: z.string().min(6).optional(),
  /** The admin confirmed that the sheet is the complete roster for the cohort. */
  completeRoster: z.boolean().optional(),
});

type ImportPayload = {
  cohortId: string | null;
  sheets: ParsedCohortSheet[];
  warnings: WorkbookIssue[];
  totalRows: number;
  passwordPolicies: Array<{
    sheetName: string;
    passwordPolicy: "DEFAULT" | "CUSTOM";
    passwordSeedYear: number;
  }>;
};

type Counters = { created: number; updated: number; skipped: number };

type MembershipRow = {
  userId: string;
  cohortId: string;
  cohort: { label: string; schoolId: string; academicYear: number };
};

type UserRow = {
  id: string;
  studentCode: string | null;
  role: string;
  passwordOverridden: boolean;
  archivedAt: Date | null;
};

type CohortRow = {
  id: string;
  label: string;
  passwordPolicy: string;
  passwordSeedYear: number;
};

type CourseRow = { id: string; code: string };

const MAX_REPORTED_ERRORS = 200;

function hashToken(token: string): string {
  return createHmac("sha256", sdmsSecret()).update(token).digest("hex");
}

async function inChunks<T>(
  items: T[],
  size: number,
  run: (item: T) => Promise<void>,
): Promise<void> {
  for (let index = 0; index < items.length; index += size) {
    await Promise.all(items.slice(index, index + size).map(run));
  }
}

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// A full roster is many database round trips. 60s is the maximum available on
// every Vercel plan, and Cloudflare Workers ignores the hint.
export const maxDuration = 60;

export async function POST(request: Request) {
  let user: Awaited<ReturnType<typeof requireUser>>;
  try {
    user = await requireUser();
  } catch (error) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: 403 });
    }
    if (error instanceof ClaimRequiredError) {
      return NextResponse.json({ error: error.message }, { status: 401 });
    }
    throw error;
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }

  const parsedBody = commitSchema.safeParse(body);
  if (!parsedBody.success) {
    return NextResponse.json(
      { error: parsedBody.error.issues[0]?.message ?? "Invalid request" },
      { status: 400 },
    );
  }

  const { token, commitKey, overridePassword, completeRoster } = parsedBody.data;

  try {
    const preview = await prisma.importPreview.findFirst({
      where: {
        tokenHash: hashToken(token),
        commitKey: hashToken(commitKey),
        expiresAt: { gt: new Date() },
        committedAt: null,
      },
    });
    if (!preview) {
      return NextResponse.json(
        { error: "This preview has expired or was already imported. Upload the workbook again." },
        { status: 404 },
      );
    }

    const payload = preview.payload as ImportPayload;
    if (!Array.isArray(payload.sheets) || payload.sheets.length === 0) {
      return NextResponse.json({ error: "This preview is incomplete. Upload again." }, { status: 400 });
    }

    if (payload.cohortId) {
      const access = await requireCohortManager(payload.cohortId);
      if (access.cohort.schoolId !== preview.schoolId) {
        return NextResponse.json({ error: "This preview belongs to another school." }, { status: 403 });
      }
    } else {
      await requireSchoolAdmin(preview.schoolId);
    }

    const adminAuth = await getAdminAuth();
    const domain = process.env.NEXT_PUBLIC_STUDENT_EMAIL_DOMAIN;
    const readiness = importReadiness({
      firebaseAdmin: Boolean(adminAuth),
      studentEmailDomain: Boolean(domain),
      devAuth: isDevAuthEnabled(),
    });
    if (!readiness.canCreateAccounts) {
      return NextResponse.json(
        { error: readiness.message ?? "Student accounts cannot be created on this deployment." },
        { status: 503 },
      );
    }
    if (readiness.mode === "firebase" && domain) {
      try {
        studentAuthEmail("ABC123", domain);
      } catch {
        return NextResponse.json(
          { error: "NEXT_PUBLIC_STUDENT_EMAIL_DOMAIN is not a valid email domain." },
          { status: 503 },
        );
      }
    }

    // Claim the preview before doing any work so a double click cannot run the
    // same import twice. The claim is released if the import throws, and every
    // write below is an idempotent upsert, so a retry is safe.
    const claim = await prisma.importPreview.updateMany({
      where: { id: preview.id, committedAt: null },
      data: { committedAt: new Date() },
    });
    if (claim.count === 0) {
      return NextResponse.json({ error: "This preview is already being imported." }, { status: 409 });
    }

    const totals: Counters = { created: 0, updated: 0, skipped: 0 };
    const errors: string[] = [];
    let absentTotal = 0;

    try {
      for (const sheet of payload.sheets) {
        const sheetCounters: Counters = { created: 0, updated: 0, skipped: 0 };
        const sheetErrors: string[] = [];

        const combination = await prisma.combination.upsert({
          where: {
            schoolId_name: { schoolId: preview.schoolId, name: sheet.combination },
          },
          create: {
            schoolId: preview.schoolId,
            name: sheet.combination,
            shortName: sheet.combination.slice(0, 20),
          },
          update: {},
        });
        await prisma.combinationAlias.upsert({
          where: {
            schoolId_normalizedAlias: {
              schoolId: preview.schoolId,
              normalizedAlias: sheet.normalizedCombination,
            },
          },
          create: {
            schoolId: preview.schoolId,
            combinationId: combination.id,
            alias: sheet.combination,
            normalizedAlias: sheet.normalizedCombination,
          },
          update: {},
        });

        const cohort = await prisma.cohort.upsert({
          where: {
            schoolId_label_academicYear: {
              schoolId: preview.schoolId,
              label: sheet.label,
              academicYear: sheet.academicYear.startYear,
            },
          },
          create: {
            schoolId: preview.schoolId,
            combinationId: combination.id,
            label: sheet.label,
            grade: sheet.grade,
            academicYear: sheet.academicYear.startYear,
            passwordSeedYear: sheet.academicYear.startYear,
            passwordPolicy: overridePassword ? "CUSTOM" : "DEFAULT",
            passwordSetAt: new Date(),
            createdById: user.id,
            ownerId: user.id,
          },
          update: {
            combinationId: combination.id,
            grade: sheet.grade,
            // A routine re-import never changes the cohort password. Only an
            // explicit override moves the cohort to a custom password.
            passwordPolicy: overridePassword ? "CUSTOM" : undefined,
            passwordSetAt: overridePassword ? new Date() : undefined,
          },
          select: {
            id: true,
            label: true,
            passwordPolicy: true,
            passwordSeedYear: true,
          },
        }) as CohortRow;

        // One COHORT join code per cohort: a promoted or rotated cohort
        // already has one, and the database refuses a second.
        const cohortCode = (await prisma.joinCode.findFirst({
          where: { cohortId: cohort.id, kind: "COHORT" },
          select: { id: true },
        })) as { id: string } | null;
        if (!cohortCode) {
          await prisma.joinCode.create({
            data: {
              code: generateJoinCode("COHORT"),
              kind: "COHORT",
              schoolId: preview.schoolId,
              cohortId: cohort.id,
            },
          });
        }

        const cohortPassword = overridePassword ?? defaultCohortPassword(cohort.passwordSeedYear);
        const firebaseAuth = readiness.mode === "firebase" ? adminAuth : null;

        // Resolve the whole sheet's existing rows in two queries rather than
        // six per student. A 100-student roster is otherwise hundreds of
        // sequential round trips, which is what pushed imports past the
        // platform's request timeout.
        const codes = sheet.students.map((student) => student.code);
        const existingUsers = (await prisma.user.findMany({
          where: { studentCode: { in: codes } },
          select: {
            id: true,
            studentCode: true,
            role: true,
            passwordOverridden: true,
            archivedAt: true,
          },
        })) as UserRow[];
        const userByCode = new Map(
          existingUsers.map((row) => [row.studentCode ?? "", row]),
        );

        // Active memberships decide whether a code may join this cohort. A code
        // that belongs to another school is a hard error, and a code that is
        // active in another cohort needs an explicit move or leave first.
        const membershipRows = (await prisma.cohortMember.findMany({
          where: { status: "ACTIVE", user: { studentCode: { in: codes } } },
          select: {
            userId: true,
            cohortId: true,
            cohort: { select: { label: true, schoolId: true, academicYear: true } },
          },
        })) as MembershipRow[];
        const membershipsByUser = new Map<string, MembershipRow[]>();
        for (const membership of membershipRows) {
          const list = membershipsByUser.get(membership.userId) ?? [];
          list.push(membership);
          membershipsByUser.set(membership.userId, list);
        }

        // Students who claimed their account keep the profile they set.
        const claimedUserIds = new Set(
          (
            (await prisma.cohortMember.findMany({
              where: { claimedAt: { not: null }, cohort: { schoolId: preview.schoolId } },
              select: { userId: true },
            })) as Array<{ userId: string }>
          ).map((row) => row.userId),
        );

        const existingMembers = (await prisma.cohortMember.findMany({
          where: { cohortId: cohort.id },
          select: { userId: true, status: true },
        })) as Array<{ userId: string; status: string }>;
        const memberStatusByUserId = new Map(
          existingMembers.map((row) => [row.userId, row.status]),
        );

        await inChunks(sheet.students, 5, async (student) => {
          try {
            const email =
              firebaseAuth && domain
                ? studentAuthEmail(student.code, domain)
                : localStudentEmail(student.code);

            // Resolve the LMS account for this code before touching Firebase so
            // an adopted account keeps its own identity.
            const knownUser = userByCode.get(student.code);
            let userId = knownUser?.id ?? null;
            let existed = Boolean(knownUser);
            let passwordOverridden = knownUser?.passwordOverridden ?? false;

            if (knownUser) {
              if (knownUser.role !== "STUDENT") {
                throw new Error("That student code belongs to a non-student account");
              }
              if (knownUser.archivedAt) {
                throw new Error("That account is archived");
              }
            } else {
              const byEmail = (await prisma.user.findUnique({
                where: { email },
                select: {
                  id: true,
                  role: true,
                  studentCode: true,
                  passwordOverridden: true,
                  archivedAt: true,
                },
              })) as UserRow | null;
              if (byEmail) {
                if (byEmail.role !== "STUDENT") {
                  throw new Error("That sign-in email belongs to a non-student account");
                }
                if (byEmail.studentCode && byEmail.studentCode !== student.code) {
                  throw new Error("That sign-in email belongs to another student code");
                }
                if (byEmail.archivedAt) {
                  throw new Error("That account is archived");
                }
                userId = byEmail.id;
                existed = true;
                passwordOverridden = byEmail.passwordOverridden;
              }
            }

            if (userId) {
              const activeMemberships = knownUser
                ? (membershipsByUser.get(userId) ?? [])
                : ((await prisma.cohortMember.findMany({
                    where: { userId, status: "ACTIVE" },
                    select: {
                      userId: true,
                      cohortId: true,
                      cohort: { select: { label: true, schoolId: true, academicYear: true } },
                    },
                  })) as MembershipRow[]);
              for (const membership of activeMemberships) {
                if (membership.cohortId === cohort.id) continue;
                throw new Error(
                  membership.cohort.schoolId === preview.schoolId
                    ? `Already active in "${membership.cohort.label}" (${membership.cohort.academicYear}/${membership.cohort.academicYear + 1}) — move or leave them there first`
                    : "That student code is already used in another school",
                );
              }
            }

            const claimed = userId ? claimedUserIds.has(userId) : false;
            let identityId: string;
            let passwordSet = false;

            if (firebaseAuth && domain) {
              try {
                const record = await firebaseAuth.createUser({
                  email,
                  password: cohortPassword,
                  displayName: student.displayName,
                  disabled: false,
                });
                identityId = record.uid;
                passwordSet = true;
              } catch (error: unknown) {
                const code = (error as { code?: string }).code;
                if (code !== "auth/email-already-exists") throw error;
                const existing = await firebaseAuth.getUserByEmail(email);
                if (existing.disabled) {
                  throw new Error("That sign-in account is disabled");
                }
                identityId = existing.uid;
                // An ordinary re-import never resets a password and never
                // re-enables an account. An explicit override only reaches
                // students who still use the cohort password.
                if (overridePassword && !passwordOverridden) {
                  await firebaseAuth.updateUser(existing.uid, {
                    password: cohortPassword,
                    displayName: student.displayName,
                  });
                  passwordSet = true;
                } else if (!claimed) {
                  await firebaseAuth.updateUser(existing.uid, {
                    displayName: student.displayName,
                  });
                }
              }
            } else {
              identityId = localStudentUserId(student.code);
            }

            const userRowId = userId ?? identityId;
            await prisma.user.upsert({
              where: { id: userRowId },
              create: {
                id: userRowId,
                email,
                displayName: student.displayName,
                studentCode: student.code,
                nameAsImported: student.nameAsImported,
                gender: student.gender,
                role: "STUDENT",
                authKind: "CODE",
                platformRole: "USER",
              },
              update: {
                // A claimed student keeps the profile they set themselves.
                displayName: claimed ? undefined : student.displayName,
                studentCode: student.code,
                nameAsImported: student.nameAsImported,
                gender: student.gender,
                authKind: "CODE",
              },
            });

            // A Firebase account may predate its roster row. Link that UID to
            // the canonical LMS user so student-code sign-in can resolve it.
            if (firebaseAuth && domain) {
              await ensureAuthIdentity({
                userId: userRowId,
                providerUid: identityId,
                email,
              });
            }

            if (memberStatusByUserId.get(userRowId) !== "ACTIVE") {
              await prisma.cohortMember.upsert({
                where: { cohortId_userId: { cohortId: cohort.id, userId: userRowId } },
                create: {
                  cohortId: cohort.id,
                  userId: userRowId,
                  status: "ACTIVE",
                  mustChangePassword: passwordSet,
                },
                update: {
                  status: "ACTIVE",
                  lastSignInAt: null,
                  mustChangePassword: passwordSet ? true : undefined,
                },
              });
              memberStatusByUserId.set(userRowId, "ACTIVE");
            }

            if (existed) {
              sheetCounters.updated += 1;
            } else {
              sheetCounters.created += 1;
            }
          } catch (error) {
            sheetCounters.skipped += 1;
            if (sheetErrors.length < MAX_REPORTED_ERRORS) {
              sheetErrors.push(
                `${student.code}: ${error instanceof Error ? error.message : String(error)}`,
              );
            }
          }
        });

        // Students who were on the roster but are absent from this workbook
        // have left the cohort. Their account and history are preserved, and
        // they only leave once the admin confirms the sheet is the full roster.
        const importedCodes = new Set(codes);
        const absentMembers = (await prisma.cohortMember.findMany({
          where: {
            cohortId: cohort.id,
            status: "ACTIVE",
            user: { studentCode: { notIn: Array.from(importedCodes) } },
          },
          select: { id: true },
        })) as Array<{ id: string }>;
        if (completeRoster && absentMembers.length > 0) {
          await prisma.cohortMember.updateMany({
            where: { id: { in: absentMembers.map((member) => member.id) } },
            data: { status: "LEFT" },
          });
          absentTotal += absentMembers.length;
        }

        // Every cohort gets a homeroom course so imported students land in a
        // class immediately instead of an empty dashboard.
        const existingHomeroom = (await prisma.course.findFirst({
          where: { cohortId: cohort.id, kind: "HOMEROOM" },
          select: { id: true, code: true },
        })) as CourseRow | null;
        const homeroom =
          existingHomeroom ??
          ((await prisma.course.create({
            data: {
              cohortId: cohort.id,
              schoolId: preview.schoolId,
              kind: "HOMEROOM",
              name: cohort.label,
              code: generateCourseCode("HOMEROOM"),
              teacherId: user.id,
            },
            select: { id: true, code: true },
          })) as CourseRow);

        // One COURSE join code per course, as the database requires.
        const courseCode = (await prisma.joinCode.findFirst({
          where: { courseId: homeroom.id, kind: "COURSE" },
          select: { id: true },
        })) as { id: string } | null;
        if (!courseCode) {
          await prisma.joinCode.create({
            data: {
              code: homeroom.code,
              kind: "COURSE",
              schoolId: preview.schoolId,
              courseId: homeroom.id,
            },
          });
        }

        // Promotion and cohort management use this direct relation to preserve
        // the homeroom teacher and copy its enrollments.
        await prisma.cohort.update({
          where: { id: cohort.id },
          data: { homeroomCourseId: homeroom.id },
        });

        const activeMembers = (await prisma.cohortMember.findMany({
          where: { cohortId: cohort.id, status: "ACTIVE" },
          select: { userId: true },
        })) as Array<{ userId: string }>;
        await inChunks(activeMembers, 10, async (member) => {
          await prisma.enrollment.upsert({
            where: {
              userId_courseId: { userId: member.userId, courseId: homeroom.id },
            },
            create: {
              userId: member.userId,
              courseId: homeroom.id,
              role: "STUDENT",
              active: true,
            },
            update: { active: true, leftAt: null },
          });
        });
        // A student who left the cohort keeps their history but loses access
        // to the class.
        const activeUserIds = activeMembers.map((member) => member.userId);
        await prisma.enrollment.updateMany({
          where: {
            courseId: homeroom.id,
            role: "STUDENT",
            ...(activeUserIds.length > 0 ? { userId: { notIn: activeUserIds } } : {}),
          },
          data: { active: false, leftAt: new Date() },
        });
        await prisma.enrollment.upsert({
          where: { userId_courseId: { userId: user.id, courseId: homeroom.id } },
          create: {
            userId: user.id,
            courseId: homeroom.id,
            role: "TEACHER",
            active: true,
          },
          update: { active: true, role: "TEACHER" },
        });

        const roster = codes;
        const sheetWarnings = (payload.warnings ?? [])
          .filter((warning) => warning.sheetName === sheet.sheetName)
          .map((warning) => warning.message);
        await prisma.cohortImport.upsert({
          where: { cohortId_fileHash: { cohortId: cohort.id, fileHash: preview.fileHash } },
          create: {
            cohortId: cohort.id,
            schoolId: preview.schoolId,
            fileName: preview.fileName,
            fileHash: preview.fileHash,
            importedById: user.id,
            rows: sheet.students.length,
            created: sheetCounters.created,
            updated: sheetCounters.updated,
            skipped: sheetCounters.skipped,
            warnings: sheetWarnings,
            roster,
            errors: sheetErrors,
            passwordPolicy: cohort.passwordPolicy,
          },
          update: {
            importedById: user.id,
            rows: sheet.students.length,
            created: sheetCounters.created,
            updated: sheetCounters.updated,
            skipped: sheetCounters.skipped,
            warnings: sheetWarnings,
            roster,
            errors: sheetErrors,
            passwordPolicy: cohort.passwordPolicy,
          },
        });

        totals.created += sheetCounters.created;
        totals.updated += sheetCounters.updated;
        totals.skipped += sheetCounters.skipped;
        errors.push(...sheetErrors);
      }

      await prisma.auditEvent.create({
        data: {
          schoolId: preview.schoolId,
          actorId: user.id,
          action: "COHORT_IMPORT_COMMITTED",
          targetType: "CohortImport",
          targetId: null,
          metadata: {
            file: preview.fileName,
            sheets: payload.sheets.length,
            totalCreated: totals.created,
            totalUpdated: totals.updated,
            totalSkipped: totals.skipped,
            completeRoster: Boolean(completeRoster),
            markedLeft: absentTotal,
          },
        },
      });
    } catch (error) {
      await prisma.importPreview.update({
        where: { id: preview.id },
        data: { committedAt: null },
      });
      throw error;
    }

    return NextResponse.json({ ok: true, ...totals, absent: absentTotal, errors });
  } catch (error) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: 403 });
    }
    if (error instanceof ClaimRequiredError) {
      return NextResponse.json({ error: error.message }, { status: 401 });
    }
    console.error("[import-commit] Error:", error);
    return NextResponse.json(
      { error: "The import failed before it could finish. Please try again." },
      { status: 500 },
    );
  }
}
