import "server-only";

import { prisma } from "@/lib/prisma";
import type { ParsedCohortSheet } from "@/lib/sdms/workbook-parser";

/**
 * What an import would change, computed before anything is written.
 *
 * The admin sees this on the preview screen so a mistyped workbook is caught
 * before accounts are created, not after.
 */
export type ImportSheetDiff = {
  sheetName: string;
  cohortLabel: string;
  /** The cohort this sheet targets, when one already exists. */
  cohortId: string | null;
  /** Students with no account yet. */
  creates: number;
  /** Students whose account already exists and will be updated in place. */
  updates: number;
  /** Active cohort members missing from the sheet. They only leave if the
   *  admin confirms the sheet is the complete roster. */
  absentees: number;
  /** Rows that will be rejected, one message per code. */
  conflicts: string[];
};

type DiffUser = {
  id: string;
  studentCode: string | null;
  email: string;
  role: string;
  archivedAt: Date | null;
};

type DiffMembership = {
  userId: string;
  cohortId: string;
  cohort: { label: string; schoolId: string; academicYear: number };
};

/**
 * Compares one parsed sheet against the database.
 *
 * `emailFor` resolves the sign-in email a student code would get, which
 * depends on whether the deployment creates Firebase accounts or local
 * development identities.
 */
export async function computeSheetDiff(
  schoolId: string,
  sheet: ParsedCohortSheet,
  emailFor: (code: string) => string,
): Promise<ImportSheetDiff> {
  const codes = sheet.students.map((student) => student.code);
  const codeSet = new Set(codes);

  const cohort = (await prisma.cohort.findFirst({
    where: {
      schoolId,
      label: sheet.label,
      academicYear: sheet.academicYear.startYear,
    },
    select: { id: true },
  })) as { id: string } | null;

  const usersByCode = new Map(
    (
      (await prisma.user.findMany({
        where: { studentCode: { in: codes } },
        select: {
          id: true,
          studentCode: true,
          email: true,
          role: true,
          archivedAt: true,
        },
      })) as DiffUser[]
    )
      .filter((user) => user.studentCode)
      .map((user) => [user.studentCode as string, user]),
  );

  // Codes that have no account yet may still have a Firebase account under the
  // email the import would use, so both are looked up.
  const missingCodes = codes.filter((code) => !usersByCode.has(code));
  const usersByEmail = new Map(
    missingCodes.length
      ? (
          (await prisma.user.findMany({
            where: { email: { in: missingCodes.map(emailFor) } },
            select: {
              id: true,
              studentCode: true,
              email: true,
              role: true,
              archivedAt: true,
            },
          })) as DiffUser[]
        ).map((user) => [user.email, user])
      : [],
  );

  const memberships = (await prisma.cohortMember.findMany({
    where: { status: "ACTIVE", user: { studentCode: { in: codes } } },
    select: {
      userId: true,
      cohortId: true,
      cohort: { select: { label: true, schoolId: true, academicYear: true } },
    },
  })) as DiffMembership[];
  const membershipsByUser = new Map<string, DiffMembership[]>();
  for (const membership of memberships) {
    const list = membershipsByUser.get(membership.userId) ?? [];
    list.push(membership);
    membershipsByUser.set(membership.userId, list);
  }

  const conflicts: string[] = [];
  let creates = 0;
  let updates = 0;

  for (const code of codes) {
    const byCode = usersByCode.get(code);
    const user = byCode ?? usersByEmail.get(emailFor(code));

    if (!user) {
      creates += 1;
      continue;
    }

    if (user.role !== "STUDENT") {
      conflicts.push(`${code}: that student code belongs to a non-student account`);
      continue;
    }
    if (user.archivedAt) {
      conflicts.push(`${code}: that account is archived`);
      continue;
    }
    if (!byCode && user.studentCode && user.studentCode !== code) {
      conflicts.push(`${code}: that sign-in email belongs to another student code`);
      continue;
    }

    const otherMemberships = (membershipsByUser.get(user.id) ?? []).filter(
      (membership) => membership.cohortId !== cohort?.id,
    );
    if (otherMemberships.length > 0) {
      const membership = otherMemberships[0] as DiffMembership;
      conflicts.push(
        membership.cohort.schoolId === schoolId
          ? `${code}: already active in "${membership.cohort.label}" — move or leave them there first`
          : `${code}: that student code is already used in another school`,
      );
      continue;
    }

    updates += 1;
  }

  // Members already on the cohort's roster who are absent from the sheet.
  let absentees = 0;
  if (cohort) {
    const activeMembers = (await prisma.cohortMember.findMany({
      where: { cohortId: cohort.id, status: "ACTIVE" },
      select: { user: { select: { studentCode: true } } },
    })) as Array<{ user: { studentCode: string | null } }>;
    absentees = activeMembers.filter(
      (member) => !member.user.studentCode || !codeSet.has(member.user.studentCode),
    ).length;
  }

  return {
    sheetName: sheet.sheetName,
    cohortLabel: sheet.label,
    cohortId: cohort?.id ?? null,
    creates,
    updates,
    absentees,
    conflicts,
  };
}
