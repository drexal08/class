import "server-only";

import type { Auth } from "firebase-admin/auth";

import { ensureAuthIdentity } from "@/lib/auth/identity";
import { prisma } from "@/lib/prisma";
import { studentAuthEmail } from "@/lib/sdms/import-normalization";
import { localStudentEmail, localStudentUserId } from "@/lib/sdms/local-identity";
import type { ParsedStudentRow } from "@/lib/sdms/workbook-parser";

/** The most rows written at once; Firebase throttles beyond this. */
const STUDENT_CHUNK_SIZE = 5;

/** Per-row failures kept for the import report. */
const MAX_REPORTED_ERRORS = 200;

export type StudentImportResult = {
  created: number;
  updated: number;
  skipped: number;
  errors: string[];
  /**
   * The students this sheet put on the roster.
   *
   * The import needs their ids to enrol them in the class of their stream:
   * the cohort is the whole year group and each stream is a class inside it.
   */
  userIds: string[];
};

export type StudentImportContext = {
  schoolId: string;
  cohortId: string;
  /** The password new accounts start with. */
  cohortPassword: string;
  /** Set only when the admin explicitly asked for a new cohort password. */
  overridePassword: string | undefined;
  /** Null on deployments that use local development identities. */
  firebaseAuth: Auth | null;
  /** The domain student sign-in addresses are built from. */
  domain: string | undefined;
};

type UserRow = {
  id: string;
  studentCode: string | null;
  role: string;
  passwordOverridden: boolean;
  archivedAt: Date | null;
};

type MembershipRow = {
  userId: string;
  cohortId: string;
  cohort: { label: string; schoolId: string; academicYear: number };
};

/** Runs `run` over `items` in fixed-size batches. */
export async function inChunks<T>(
  items: T[],
  size: number,
  run: (item: T) => Promise<void>,
): Promise<void> {
  for (let index = 0; index < items.length; index += size) {
    await Promise.all(items.slice(index, index + size).map(run));
  }
}

/**
 * Writes one sheet's students into the roster.
 *
 * The existing rows are resolved in a handful of queries rather than several
 * per student: a 100-student roster is otherwise hundreds of sequential round
 * trips, which is what pushed imports past the platform's request timeout.
 *
 * A row that cannot be written is skipped and reported rather than failing
 * the whole import.
 */
export async function importSheetStudents(
  students: ParsedStudentRow[],
  context: StudentImportContext,
): Promise<StudentImportResult> {
  const { schoolId, cohortId, cohortPassword, overridePassword, firebaseAuth, domain } =
    context;

  const counters: StudentImportResult = {
    created: 0,
    updated: 0,
    skipped: 0,
    errors: [],
    userIds: [],
  };

  const codes = students.map((student) => student.code);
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
        where: { claimedAt: { not: null }, cohort: { schoolId } },
        select: { userId: true },
      })) as Array<{ userId: string }>
    ).map((row) => row.userId),
  );

  const existingMembers = (await prisma.cohortMember.findMany({
    where: { cohortId },
    select: { userId: true, status: true },
  })) as Array<{ userId: string; status: string }>;
  const memberStatusByUserId = new Map(
    existingMembers.map((row) => [row.userId, row.status]),
  );

  await inChunks(students, STUDENT_CHUNK_SIZE, async (student) => {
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
          if (membership.cohortId === cohortId) continue;
          throw new Error(
            membership.cohort.schoolId === schoolId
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
          where: { cohortId_userId: { cohortId, userId: userRowId } },
          create: {
            cohortId,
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
        counters.updated += 1;
      } else {
        counters.created += 1;
      }
      counters.userIds.push(userRowId);
    } catch (error) {
      counters.skipped += 1;
      if (counters.errors.length < MAX_REPORTED_ERRORS) {
        counters.errors.push(
          `${student.code}: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
    }
  });

  return counters;
}
