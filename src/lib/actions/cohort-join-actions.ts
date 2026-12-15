"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import type { Prisma } from "@/generated/prisma/client";
import { requireUser, runAction } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import {
  subjectCoursesForCombination,
  type CohortJoinCourse,
} from "@/lib/sdms/cohort-join";
import { normalizeJoinCode } from "@/lib/sdms/codes";
import type { ActionState } from "@/lib/types";

const joinCohortSchema = z.object({
  code: z.string().trim().min(6).max(20),
  streamCourseId: z.string().min(1, "Choose a stream"),
});

/** Join one cohort stream and its assigned subjects with a single cohort code. */
export async function joinCohortAction(
  _previous: ActionState,
  formData: FormData,
): Promise<ActionState> {
  let destinationCourseId: string | null = null;

  const result = await runAction(async () => {
    const user = await requireUser();
    if (user.role !== "STUDENT") {
      return { error: "Only student accounts can join a cohort with this code." };
    }

    const parsed = joinCohortSchema.safeParse({
      code: formData.get("code"),
      streamCourseId: formData.get("streamCourseId"),
    });
    if (!parsed.success) {
      return { error: parsed.error.issues[0]?.message ?? "Choose a stream." };
    }

    const code = normalizeJoinCode(parsed.data.code);
    const joinCode = await prisma.joinCode.findUnique({
      where: { code },
      select: {
        kind: true,
        cohortId: true,
        cohort: {
          select: {
            id: true,
            archivedAt: true,
            school: { select: { disabledAt: true } },
            members: {
              where: { userId: user.id },
              select: { status: true },
              take: 1,
            },
            courses: {
              where: { archived: false, kind: { in: ["STREAM", "SUBJECT"] } },
              select: {
                id: true,
                name: true,
                kind: true,
                subject: true,
                section: true,
                combinationId: true,
                combination: { select: { id: true, name: true, shortName: true } },
              },
            },
          },
        },
      },
    });

    if (joinCode?.kind !== "COHORT" || !joinCode.cohortId || !joinCode.cohort) {
      return { error: "No cohort was found with that code." };
    }
    const cohort = joinCode.cohort;
    if (cohort.archivedAt || cohort.school.disabledAt) {
      return { error: "This cohort is no longer accepting students." };
    }

    const courses = cohort.courses as CohortJoinCourse[];
    const streamCourse = courses.find(
      (course) => course.id === parsed.data.streamCourseId && course.kind === "STREAM",
    );
    if (!streamCourse?.combinationId) {
      return { error: "Choose a stream in this cohort." };
    }
    const combination = (cohort.courses as Array<CohortJoinCourse & {
      combination: { id: string; name: string; shortName: string } | null;
    }>).find((course) => course.id === streamCourse.id)?.combination;
    if (!combination || combination.id !== streamCourse.combinationId) {
      return { error: "That stream is no longer available." };
    }

    const membership = cohort.members[0];
    if (membership && membership.status !== "ACTIVE") {
      return { error: "Your membership in this cohort is inactive. Contact the school admin." };
    }

    const streamCourseIds = courses
      .filter((course) => course.kind === "STREAM")
      .map((course) => course.id);
    const subjectCourses = subjectCoursesForCombination(courses, combination);
    const allSubjectCourseIds = courses
      .filter((course) => course.kind === "SUBJECT")
      .map((course) => course.id);

    const outcome = await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      const existingMembership = await tx.cohortMember.findUnique({
        where: {
          cohortId_userId: { cohortId: cohort.id, userId: user.id },
        },
        select: { status: true },
      });
      if (existingMembership && existingMembership.status !== "ACTIVE") {
        return { error: "Your membership in this cohort is inactive. Contact the school admin." };
      }

      /*
       * The membership is written as a create-then-update rather than an
       * upsert.
       *
       * An upsert takes a row lock and then decides; if the row was created
       * between the check above and the write, the create branch collides
       * with it and the whole join fails on a unique constraint. Creating
       * with the duplicates skipped and then updating is the same result
       * without the race.
       */
      await tx.cohortMember.createMany({
        data: [
          {
            cohortId: cohort.id,
            userId: user.id,
            status: "ACTIVE",
            claimedAt: new Date(),
            mustChangePassword: false,
          },
        ],
        skipDuplicates: true,
      });
      await tx.cohortMember.updateMany({
        where: {
          cohortId: cohort.id,
          userId: user.id,
          status: { not: "ACTIVE" },
        },
        data: { status: "ACTIVE" },
      });

      // Leave the cohort's other classes before joining the chosen ones, so
      // switching streams does not leave the student in both.
      const leavingCourseIds = [...streamCourseIds, ...allSubjectCourseIds];
      if (leavingCourseIds.length > 0) {
        await tx.enrollment.updateMany({
          where: {
            userId: user.id,
            role: "STUDENT",
            active: true,
            courseId: { in: leavingCourseIds },
          },
          data: { active: false, leftAt: new Date() },
        });
      }

      /*
       * The enrolments are written in batches rather than one upsert per
       * course.
       *
       * A student joining a stream takes a dozen classes with them, and a
       * dozen round trips to a database in another region add up past the
       * five-second transaction limit: the join failed on a transaction
       * timeout while the student was left half-joined. Two statements do
       * the same work and finish in time.
       */
      const joinedCourseIds = [streamCourse.id, ...subjectCourses.map((course) => course.id)];
      await tx.enrollment.updateMany({
        where: {
          userId: user.id,
          role: "STUDENT",
          courseId: { in: joinedCourseIds },
        },
        data: { active: true, leftAt: null },
      });
      await tx.enrollment.createMany({
        data: joinedCourseIds.map((courseId) => ({
          userId: user.id,
          courseId,
          role: "STUDENT" as const,
          active: true,
        })),
        skipDuplicates: true,
      });

      return { courseId: streamCourse.id };
    }, { timeout: 60000, maxWait: 20000 });

    if ("error" in outcome) return outcome;
    destinationCourseId = outcome.courseId;
  });

  if (result.error) return result;
  revalidatePath("/dashboard");
  if (destinationCourseId) redirect(`/course/${destinationCourseId}`);
  return { success: true };
}
