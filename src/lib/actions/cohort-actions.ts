"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { runAction } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { requireCohortManager, requireSchoolAdmin, requireSuperuser } from "@/lib/sdms/access";
import { generateJoinCode, generateCourseCode } from "@/lib/sdms/codes";
import { exchangeStudentCodes } from "@/lib/sdms/code-swap";
import type { ActionState } from "@/lib/types";
import type { Prisma } from "@/generated/prisma/client";

const memberActionSchema = z.object({
  cohortId: z.string().min(1),
  memberId: z.string().min(1),
  action: z.enum(["MOVE", "LEFT"]),
});

export async function updateMemberStatusAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return runAction(async () => {
    const actor = await requireCohortManager(formData.get("cohortId") as string);
    const parsed = memberActionSchema.safeParse({
      cohortId: formData.get("cohortId"),
      memberId: formData.get("memberId"),
      action: formData.get("action"),
    });
    if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid request" };

    const { cohortId, memberId, action } = parsed.data;

    await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      const member = await tx.cohortMember.findUnique({
        where: { id: memberId },
        select: { cohortId: true, userId: true, status: true },
      });
      if (!member || member.cohortId !== cohortId) {
        throw new Error("Member not found in this cohort");
      }

      const newStatus = action === "MOVE" ? "MOVED" : "LEFT";

      await tx.cohortMember.update({
        where: { id: memberId },
        data: { status: newStatus },
      });

      // Sync enrollments: deactivate all course enrollments for this student in this cohort's courses
      const cohortCourses = await tx.course.findMany({
        where: { cohortId },
        select: { id: true },
      });
      const courseIds = cohortCourses.map((c) => c.id);
      if (courseIds.length > 0) {
        await tx.enrollment.updateMany({
          where: {
            userId: member.userId,
            courseId: { in: courseIds },
            active: true,
          },
          data: { active: false, leftAt: new Date() },
        });
      }

      await tx.auditEvent.create({
        data: {
          schoolId: actor.cohort.schoolId,
          actorId: actor.user.id,
          action: `COHORT_MEMBER_${action}`,
          targetType: "CohortMember",
          targetId: memberId,
          metadata: { previousStatus: member.status, newStatus },
        },
      });
    });

    revalidatePath(`/admin/cohort/${cohortId}`);
  });
}

const combinationSchema = z.object({
  schoolId: z.string().min(1),
  name: z.string().trim().min(1, "Name is required").max(120),
  shortName: z.string().trim().min(1, "Short name is required").max(20),
  stream: z.string().trim().optional().nullable(),
  aliases: z.array(z.string().trim().min(1).max(120)).default([]),
});

export async function createCombinationAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return runAction(async () => {
    const actor = await requireSchoolAdmin(formData.get("schoolId") as string);
    const parsed = combinationSchema.safeParse({
      schoolId: formData.get("schoolId"),
      name: formData.get("name"),
      shortName: formData.get("shortName"),
      stream: formData.get("stream") || null,
      aliases: formData.getAll("aliases").map((a) => a.toString().trim()).filter(Boolean),
    });
    if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid request" };

    const { schoolId, name, shortName, stream, aliases } = parsed.data;

    await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      const combination = await tx.combination.create({
        data: {
          schoolId,
          name,
          shortName,
          stream: stream ?? null,
          aliases: [],
        },
      });

      for (const alias of aliases) {
        const normalized = alias
          .normalize("NFKC")
          .toLocaleLowerCase("en")
          .replace(/&/g, " and ")
          .replace(/[^\p{L}\p{N}]+/gu, " ")
          .trim();
        if (!normalized) continue;
        await tx.combinationAlias.upsert({
          where: { schoolId_normalizedAlias: { schoolId, normalizedAlias: normalized } },
          create: {
            schoolId,
            combinationId: combination.id,
            alias,
            normalizedAlias: normalized,
          },
          update: { combinationId: combination.id },
        });
      }

      await tx.auditEvent.create({
        data: {
          schoolId,
          actorId: actor.user.id,
          action: "COMBINATION_CREATED",
          targetType: "Combination",
          targetId: combination.id,
          metadata: { name, shortName, stream, aliasCount: aliases.length },
        },
      });
    });

    revalidatePath(`/admin?school=${schoolId}`);
    revalidatePath(`/admin/cohort/${formData.get("cohortId") as string}`);
  });
}

export async function updateCombinationAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return runAction(async () => {
    const actor = await requireSchoolAdmin(formData.get("schoolId") as string);
    const parsed = combinationSchema.extend({ combinationId: z.string().min(1) }).safeParse({
      combinationId: formData.get("combinationId"),
      schoolId: formData.get("schoolId"),
      name: formData.get("name"),
      shortName: formData.get("shortName"),
      stream: formData.get("stream") || null,
      aliases: formData.getAll("aliases").map((a) => a.toString().trim()).filter(Boolean),
    });
    if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid request" };

    const { combinationId, schoolId, name, shortName, stream, aliases } = parsed.data;

    await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      const existing = await tx.combination.findUnique({
        where: { id: combinationId },
        select: { schoolId: true, name: true },
      });
      if (!existing || existing.schoolId !== schoolId) {
        throw new Error("Combination not found");
      }

      await tx.combination.update({
        where: { id: combinationId },
        data: { name, shortName, stream: stream ?? null },
      });

      // Replace aliases: delete old, create new
      await tx.combinationAlias.deleteMany({ where: { combinationId } });
      for (const alias of aliases) {
        const normalized = alias
          .normalize("NFKC")
          .toLocaleLowerCase("en")
          .replace(/&/g, " and ")
          .replace(/[^\p{L}\p{N}]+/gu, " ")
          .trim();
        if (!normalized) continue;
        await tx.combinationAlias.upsert({
          where: { schoolId_normalizedAlias: { schoolId, normalizedAlias: normalized } },
          create: {
            schoolId,
            combinationId,
            alias,
            normalizedAlias: normalized,
          },
          update: { combinationId },
        });
      }

      await tx.auditEvent.create({
        data: {
          schoolId,
          actorId: actor.user.id,
          action: "COMBINATION_UPDATED",
          targetType: "Combination",
          targetId: combinationId,
          metadata: { name, shortName, stream, aliasCount: aliases.length },
        },
      });
    });

    revalidatePath(`/admin?school=${schoolId}`);
    revalidatePath(`/admin/cohort/${formData.get("cohortId") as string}`);
  });
}

export async function deleteCombinationAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return runAction(async () => {
    const actor = await requireSchoolAdmin(formData.get("schoolId") as string);
    const combinationId = formData.get("combinationId") as string;
    if (!combinationId) return { error: "Missing combinationId" };

    await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      const combination = await tx.combination.findUnique({
        where: { id: combinationId },
        select: { schoolId: true, name: true, cohorts: { select: { id: true }, take: 1 } },
      });
      if (!combination || combination.schoolId !== (formData.get("schoolId") as string)) {
        throw new Error("Combination not found");
      }
      if (combination.cohorts.length > 0) {
        throw new Error("Cannot delete combination with existing cohorts");
      }

      await tx.combinationAlias.deleteMany({ where: { combinationId } });
      await tx.combination.delete({ where: { id: combinationId } });

      await tx.auditEvent.create({
        data: {
          schoolId: actor.school.id,
          actorId: actor.user.id,
          action: "COMBINATION_DELETED",
          targetType: "Combination",
          targetId: combinationId,
          metadata: { name: combination.name },
        },
      });
    });

    revalidatePath(`/admin?school=${formData.get("schoolId")}`);
  });
}

const rotateCodeSchema = z.object({
  cohortId: z.string().min(1),
  kind: z.enum(["COHORT", "COURSE"]),
  courseId: z.string().optional(),
});

export async function rotateJoinCodeAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return runAction(async () => {
    const actor = await requireCohortManager(formData.get("cohortId") as string);
    const parsed = rotateCodeSchema.safeParse({
      cohortId: formData.get("cohortId"),
      kind: formData.get("kind"),
      courseId: formData.get("courseId") ?? undefined,
    });
    if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid request" };

    const { cohortId, kind, courseId } = parsed.data;

    await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      if (kind === "COHORT") {
        const oldCode = await tx.joinCode.findFirst({
          where: { cohortId, kind: "COHORT" },
          select: { code: true },
        });
        const newCode = generateJoinCode("COHORT");
        await tx.joinCode.updateMany({
          where: { cohortId, kind: "COHORT" },
          data: { code: newCode },
        });
        await tx.auditEvent.create({
          data: {
            schoolId: actor.cohort.schoolId,
            actorId: actor.user.id,
            action: "COHORT_JOIN_CODE_ROTATED",
            targetType: "JoinCode",
            targetId: cohortId,
            metadata: { oldCode: oldCode?.code, newCode },
          },
        });
      } else if (kind === "COURSE") {
        if (!courseId) throw new Error("courseId required for course code rotation");
        const course = await tx.course.findUnique({
          where: { id: courseId },
          select: { cohortId: true, code: true, kind: true },
        });
        if (!course || course.cohortId !== cohortId) {
          throw new Error("Course not found in this cohort");
        }
        const newCode = generateCourseCode(course.kind === "HOMEROOM" ? "HOMEROOM" : "SUBJECT");
        await tx.course.update({
          where: { id: courseId },
          data: { code: newCode },
        });
        await tx.joinCode.updateMany({
          where: { courseId, kind: "COURSE" },
          data: { code: newCode },
        });
        await tx.auditEvent.create({
          data: {
            schoolId: actor.cohort.schoolId,
            actorId: actor.user.id,
            action: "COURSE_JOIN_CODE_ROTATED",
            targetType: "JoinCode",
            targetId: courseId,
            metadata: { oldCode: course.code, newCode },
          },
        });
      }
    });

    revalidatePath(`/admin/cohort/${cohortId}`);
  });
}

export async function rotateSchoolCodeAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return runAction(async () => {
    await requireSuperuser();
    const schoolId = formData.get("schoolId") as string;
    if (!schoolId) return { error: "Missing schoolId" };

    await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      const oldCode = await tx.joinCode.findFirst({
        where: { schoolId, kind: "SCHOOL" },
        select: { code: true },
      });
      const newCode = generateJoinCode("SCHOOL");
      await tx.joinCode.updateMany({
        where: { schoolId, kind: "SCHOOL" },
        data: { code: newCode },
      });
      await tx.auditEvent.create({
        data: {
          schoolId,
          actorId: (await requireSuperuser()).id,
          action: "SCHOOL_JOIN_CODE_ROTATED",
          targetType: "JoinCode",
          targetId: schoolId,
          metadata: { oldCode: oldCode?.code, newCode },
        },
      });
    });

    revalidatePath(`/admin?school=${schoolId}`);
    revalidatePath("/platform");
  });
}

/**
 * Wrapper for rotating cohort join code - can be called directly with simple params.
 */
export async function rotateCohortCodeAction(
  cohortId: string,
): Promise<ActionState> {
  return runAction(async () => {
    const actor = await requireCohortManager(cohortId);

    await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      const oldCode = await tx.joinCode.findFirst({
        where: { cohortId, kind: "COHORT" },
        select: { code: true },
      });
      const newCode = generateJoinCode("COHORT");
      await tx.joinCode.updateMany({
        where: { cohortId, kind: "COHORT" },
        data: { code: newCode },
      });
      await tx.auditEvent.create({
        data: {
          schoolId: actor.cohort.schoolId,
          actorId: actor.user.id,
          action: "COHORT_JOIN_CODE_ROTATED",
          targetType: "JoinCode",
          targetId: cohortId,
          metadata: { oldCode: oldCode?.code, newCode },
        },
      });
    });

    revalidatePath(`/admin/cohort/${cohortId}`);
  });
}

/**
 * Wrapper for rotating course join code - can be called directly with simple params.
 */
export async function rotateCourseCodeAction(
  cohortId: string,
  courseId: string,
): Promise<ActionState> {
  return runAction(async () => {
    const actor = await requireCohortManager(cohortId);

    await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      const course = await tx.course.findUnique({
        where: { id: courseId },
        select: { cohortId: true, code: true, kind: true },
      });
      if (!course || course.cohortId !== cohortId) {
        throw new Error("Course not found in this cohort");
      }
      const newCode = generateCourseCode(course.kind === "HOMEROOM" ? "HOMEROOM" : "SUBJECT");
      await tx.course.update({
        where: { id: courseId },
        data: { code: newCode },
      });
      await tx.joinCode.updateMany({
        where: { courseId, kind: "COURSE" },
        data: { code: newCode },
      });
      await tx.auditEvent.create({
        data: {
          schoolId: actor.cohort.schoolId,
          actorId: actor.user.id,
          action: "COURSE_JOIN_CODE_ROTATED",
          targetType: "JoinCode",
          targetId: courseId,
          metadata: { oldCode: course.code, newCode },
        },
      });
    });

    revalidatePath(`/admin/cohort/${cohortId}`);
  });
}

/**
 * Wrapper for rotating school join code - can be called directly with simple params.
 */
export async function rotateSchoolCodeActionSimple(
  schoolId: string,
): Promise<ActionState> {
  return runAction(async () => {
    await requireSuperuser();

    await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      const oldCode = await tx.joinCode.findFirst({
        where: { schoolId, kind: "SCHOOL" },
        select: { code: true },
      });
      const newCode = generateJoinCode("SCHOOL");
      await tx.joinCode.updateMany({
        where: { schoolId, kind: "SCHOOL" },
        data: { code: newCode },
      });
      await tx.auditEvent.create({
        data: {
          schoolId,
          actorId: (await requireSuperuser()).id,
          action: "SCHOOL_JOIN_CODE_ROTATED",
          targetType: "JoinCode",
          targetId: schoolId,
          metadata: { oldCode: oldCode?.code, newCode },
        },
      });
    });

    revalidatePath(`/admin?school=${schoolId}`);
    revalidatePath("/platform");
  });
}

/**
 * Resolves a claim dispute from the school console.
 *
 * `REASSIGN` exchanges the disputed number with the number of the student the
 * admin picks, so the number ends up with the student it really belongs to.
 * `UNASSIGN` releases it from the roster entirely so it can be corrected on
 * the next import.
 */
export async function resolveDisputeActionSimple(
  cohortId: string,
  disputeId: string,
  action: "UNASSIGN" | "REASSIGN",
  targetMemberId?: string,
): Promise<ActionState> {
  return runAction(async () => {
    const actor = await requireSchoolAdmin(
      (await prisma.cohort.findUnique({
        where: { id: cohortId },
        select: { schoolId: true },
      }))?.schoolId ?? "",
    );

    const dispute = await prisma.claimDispute.findUnique({
      where: { id: disputeId },
      select: {
        id: true,
        memberId: true,
        code: true,
        resolvedAt: true,
        member: { select: { cohortId: true, userId: true } },
      },
    });
    if (!dispute || dispute.resolvedAt || dispute.member.cohortId !== cohortId) {
      return { error: "That dispute is no longer waiting" };
    }

    if (action === "REASSIGN") {
      if (!targetMemberId) return { error: "Choose the student the number belongs to" };
      const target = await prisma.cohortMember.findUnique({
        where: { id: targetMemberId },
        select: { cohortId: true, userId: true, status: true },
      });
      if (!target || target.cohortId !== cohortId || target.status !== "ACTIVE") {
        return { error: "That student is not active in this class" };
      }
      if (target.userId === dispute.member.userId) {
        return { error: "That student already holds the number" };
      }

      const swapped = await exchangeStudentCodes({
        cohortId,
        sourceUserId: dispute.member.userId,
        targetUserId: target.userId,
        actorId: actor.user.id,
        schoolId: actor.school.id,
      });
      if (!swapped.ok) return { error: swapped.error };

      await prisma.claimDispute.update({
        where: { id: disputeId },
        data: { resolvedAt: new Date(), resolvedById: actor.user.id },
      });

      revalidatePath(`/admin?school=${actor.school.id}`);
      revalidatePath("/admin");
      return { success: true };
    }

    await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      await tx.claimDispute.update({
        where: { id: disputeId },
        data: { resolvedAt: new Date(), resolvedById: actor.user.id },
      });
      // The number no longer belongs to this student: release it from the
      // roster so the next import can put it back where it belongs.
      await tx.cohortMember.update({
        where: { id: dispute.memberId },
        data: {
          status: "LEFT",
          claimedAt: null,
          claimedIpHash: null,
          mustChangePassword: true,
        },
      });
      await tx.auditEvent.create({
        data: {
          schoolId: actor.school.id,
          actorId: actor.user.id,
          action: "CLAIM_DISPUTE_RESOLVED",
          targetType: "ClaimDispute",
          targetId: disputeId,
          metadata: { resolution: "UNASSIGN", code: dispute.code },
        },
      });
    });

    revalidatePath(`/admin?school=${actor.school.id}`);
    revalidatePath("/admin");
  });
}

