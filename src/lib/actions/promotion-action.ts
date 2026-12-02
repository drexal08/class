"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import type { Prisma } from "@/generated/prisma/client";
import { runAction } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { requireCohortManager } from "@/lib/sdms/access";
import { generateJoinCode, generateCourseCode } from "@/lib/sdms/codes";
import { uniquePromotionMemberIds } from "@/lib/sdms/promotion-selection";
import type { ActionState } from "@/lib/types";

const promoteCohortSchema = z.object({
  sourceCohortId: z.string().min(1),
  destinationLabel: z.string().trim().min(1, "Destination cohort label is required").max(120),
  destinationGrade: z.string().trim().min(1, "Grade is required").max(20),
  destinationAcademicYear: z.coerce.number().int().min(2000).max(2100),
  destinationCombinationId: z.string().min(1),
  retainHomeroomTeacher: z.coerce.boolean().default(false),
});

type PromotedMember = {
  id: string;
  userId: string;
  status: string;
  claimedAt: Date | null;
  mustChangePassword: boolean;
  lastSignInAt: Date | null;
};

/**
 * The students the teacher chose to promote.
 *
 * A roster may name the same student twice — a repeated row in the workbook,
 * or a student who already sits in the destination — so the selection is
 * reduced to one row per member before anything is written. Promoting
 * everyone is not the only answer: a class moves on with the students who
 * passed, and the rest stay where they are.
 */
function selectedMemberIds(formData: FormData): string[] {
  return uniquePromotionMemberIds(formData.getAll("memberId").map(String));
}

export async function promoteCohortAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return runAction(async () => {
    const actor = await requireCohortManager(formData.get("sourceCohortId") as string);

    const parsed = promoteCohortSchema.safeParse({
      sourceCohortId: formData.get("sourceCohortId"),
      destinationLabel: formData.get("destinationLabel"),
      destinationGrade: formData.get("destinationGrade"),
      destinationAcademicYear: formData.get("destinationAcademicYear"),
      destinationCombinationId: formData.get("destinationCombinationId"),
      retainHomeroomTeacher: formData.get("retainHomeroomTeacher") === "true",
    });
    if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid request" };

    const {
      sourceCohortId,
      destinationLabel,
      destinationGrade,
      destinationAcademicYear,
      destinationCombinationId,
      retainHomeroomTeacher,
    } = parsed.data;

    const sourceCohort = await prisma.cohort.findUnique({
      where: { id: sourceCohortId },
      select: {
        id: true,
        schoolId: true,
        label: true,
        grade: true,
        academicYear: true,
        combinationId: true,
        ownerId: true,
        passwordPolicy: true,
        passwordSeedYear: true,
        homeroomCourseId: true,
      },
    });
    if (!sourceCohort) return { error: "Source cohort not found" };
    if (sourceCohort.schoolId !== actor.cohort.schoolId) return { error: "Cohort not in your school" };

    // The destination combination has to be one of this school's streams: the
    // cohort points at it, so a name typed into the form would not resolve.
    const combination = await prisma.combination.findFirst({
      where: { id: destinationCombinationId, schoolId: sourceCohort.schoolId },
      select: { id: true },
    });
    if (!combination) {
      return { error: "Choose one of the school's combinations for the new cohort" };
    }

    // The students who move. The selection is matched against the roster, so
    // a repeated or stale row cannot promote a student twice or promote
    // somebody who has already left.
    const wantedIds = selectedMemberIds(formData);
    if (wantedIds.length === 0) {
      return { error: "Choose at least one student to promote" };
    }

    const roster = (await prisma.cohortMember.findMany({
      where: { cohortId: sourceCohortId, status: "ACTIVE", user: { role: "STUDENT" } },
      select: {
        id: true,
        userId: true,
        status: true,
        claimedAt: true,
        mustChangePassword: true,
        lastSignInAt: true,
      },
    })) as PromotedMember[];

    const wanted = new Set(wantedIds);
    const activeMembers = roster.filter((member) => wanted.has(member.id));
    if (activeMembers.length === 0) {
      return { error: "None of the chosen students are still on this cohort" };
    }
    const stayingBehind = roster.length - activeMembers.length;

    // Check if destination cohort already exists (idempotency)
    let destCohort = await prisma.cohort.findUnique({
      where: {
        schoolId_label_academicYear: {
          schoolId: sourceCohort.schoolId,
          label: destinationLabel,
          academicYear: destinationAcademicYear,
        },
      },
      select: {
        id: true,
        label: true,
        homeroomCourseId: true,
      },
    });

    // Promoting a cohort into itself would mark its own members MOVED and
    // deactivate the courses they are meant to keep. The label and year are
    // editable, so this is a reachable state, not just a UI mistake.
    if (destCohort?.id === sourceCohortId) {
      return {
        error:
          "The destination is the same cohort. Choose a different label or academic year.",
      };
    }

    // The homeroom teacher is carried across only when the admin asks for it.
    let homeroomTeacherId: string | null = null;
    if (retainHomeroomTeacher && sourceCohort.homeroomCourseId) {
      const sourceHomeroom = (await prisma.course.findUnique({
        where: { id: sourceCohort.homeroomCourseId },
        select: { teacherId: true },
      })) as { teacherId: string } | null;
      homeroomTeacherId = sourceHomeroom?.teacherId ?? null;
    }

    await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      // Create or reuse destination cohort
      if (!destCohort) {
        // Create cohort join code
        const cohortJoinCode = generateJoinCode("COHORT");
        const courseJoinCode = generateCourseCode("HOMEROOM");

        const newCohort = await tx.cohort.create({
          data: {
            schoolId: sourceCohort.schoolId,
            combinationId: destinationCombinationId,
            label: destinationLabel,
            grade: destinationGrade,
            academicYear: destinationAcademicYear,
            passwordSeedYear: destinationAcademicYear,
            passwordPolicy: "DEFAULT",
            passwordSetAt: new Date(),
            createdById: actor.user.id,
            ownerId: actor.user.id,
          },
          select: { id: true },
        });

        // Create homeroom course for destination cohort
        const homeroom = await tx.course.create({
          data: {
            cohortId: newCohort.id,
            schoolId: sourceCohort.schoolId,
            kind: "HOMEROOM",
            name: destinationLabel,
            code: courseJoinCode,
            teacherId: homeroomTeacherId ?? actor.user.id,
            subject: undefined,
          },
          select: { id: true },
        });

        // Create join codes
        await tx.joinCode.create({
          data: { code: cohortJoinCode, kind: "COHORT", schoolId: sourceCohort.schoolId, cohortId: newCohort.id },
        });
        await tx.joinCode.create({
          data: { code: courseJoinCode, kind: "COURSE", schoolId: sourceCohort.schoolId, courseId: homeroom.id },
        });

        // Link homeroom to cohort
        await tx.cohort.update({
          where: { id: newCohort.id },
          data: { homeroomCourseId: homeroom.id },
        });

        destCohort = { id: newCohort.id, label: destinationLabel, homeroomCourseId: homeroom.id };
      } else {
        // Ensure homeroom exists
        if (!destCohort.homeroomCourseId) {
          const courseJoinCode = generateCourseCode("HOMEROOM");
          const homeroom = await tx.course.create({
            data: {
              cohortId: destCohort.id,
              schoolId: sourceCohort.schoolId,
              kind: "HOMEROOM",
              name: destinationLabel,
              code: courseJoinCode,
              teacherId: homeroomTeacherId ?? actor.user.id,
              subject: undefined,
            },
            select: { id: true },
          });
          await tx.joinCode.create({
            data: { code: courseJoinCode, kind: "COURSE", schoolId: sourceCohort.schoolId, courseId: homeroom.id },
          });
          await tx.cohort.update({
            where: { id: destCohort.id },
            data: { homeroomCourseId: homeroom.id },
          });
          destCohort = { ...destCohort, homeroomCourseId: homeroom.id };
        }
      }

      // Copy the chosen memberships. A student who is already in the
      // destination is taken back rather than duplicated, so a repeated
      // promotion still leaves one row per student.
      for (const member of activeMembers) {
        const existing = await tx.cohortMember.findUnique({
          where: { cohortId_userId: { cohortId: destCohort!.id, userId: member.userId } },
        });

        if (existing) {
          if (existing.status !== "ACTIVE") {
            await tx.cohortMember.update({
              where: { id: existing.id },
              data: { status: "ACTIVE", mustChangePassword: member.mustChangePassword },
            });
          }
        } else {
          await tx.cohortMember.create({
            data: {
              cohortId: destCohort!.id,
              userId: member.userId,
              status: "ACTIVE",
              mustChangePassword: member.mustChangePassword,
              claimedAt: member.claimedAt,
              lastSignInAt: member.lastSignInAt,
            },
          });
        }
      }

      // Only the students who moved are marked as having moved. The ones left
      // behind stay on the source roster.
      const movedUserIds = activeMembers.map((member) => member.userId);
      await tx.cohortMember.updateMany({
        where: { id: { in: activeMembers.map((member) => member.id) } },
        data: { status: "MOVED" },
      });

      // A student who has moved on loses access to the classes of the year
      // group they left, the same way a student who was moved by hand does.
      const sourceCourses = await tx.course.findMany({
        where: { cohortId: sourceCohortId, kind: { in: ["SUBJECT", "STREAM"] } },
        select: {
          id: true,
          name: true,
          subject: true,
          section: true,
          kind: true,
          combinationId: true,
          teacherId: true,
        },
        orderBy: [{ subject: "asc" }, { id: "asc" }],
      });
      const sourceCourseIds = sourceCourses.map((course) => course.id);
      const activeStreamEnrollments =
        sourceCourseIds.length > 0
          ? await tx.enrollment.findMany({
              where: {
                userId: { in: movedUserIds },
                courseId: { in: sourceCourseIds },
                role: "STUDENT",
                active: true,
              },
              select: { userId: true, courseId: true },
            })
          : [];

      // Recreate each combination class in the next cohort, then carry each
      // promoted student into the one stream they were enrolled in.
      const destinationCourseBySourceId = new Map<string, string>();
      for (const sourceCourse of sourceCourses) {
        const isStream = sourceCourse.kind === "STREAM";
        const subject = isStream ? null : sourceCourse.subject;
        let destinationCourse = await tx.course.findFirst({
          where: {
            cohortId: destCohort!.id,
            kind: sourceCourse.kind,
            ...(isStream
              ? { combinationId: sourceCourse.combinationId }
              : { subject }),
          },
          select: { id: true, code: true },
        });
        if (!destinationCourse) {
          const code = generateCourseCode(sourceCourse.kind);
          destinationCourse = await tx.course.create({
            data: {
              cohortId: destCohort!.id,
              schoolId: sourceCohort.schoolId,
              combinationId: sourceCourse.combinationId,
              kind: sourceCourse.kind,
              name: sourceCourse.name,
              subject,
              section: sourceCourse.section,
              code,
              teacherId: sourceCourse.teacherId,
            },
            select: { id: true, code: true },
          });
        }
        destinationCourseBySourceId.set(sourceCourse.id, destinationCourse.id);

        const joinCode = await tx.joinCode.findFirst({
          where: { courseId: destinationCourse.id, kind: "COURSE" },
          select: { id: true },
        });
        if (!joinCode) {
          await tx.joinCode.create({
            data: {
              code: destinationCourse.code,
              kind: "COURSE",
              schoolId: sourceCohort.schoolId,
              courseId: destinationCourse.id,
            },
          });
        }
        await tx.enrollment.upsert({
          where: {
            userId_courseId: {
              userId: sourceCourse.teacherId,
              courseId: destinationCourse.id,
            },
          },
          create: {
            userId: sourceCourse.teacherId,
            courseId: destinationCourse.id,
            role: "TEACHER",
            active: true,
          },
          update: { active: true, role: "TEACHER" },
        });
        if (!isStream && subject) {
          const assignedTeachers = await tx.schoolMember.findMany({
            where: {
              schoolId: sourceCohort.schoolId,
              status: "ACTIVE",
              role: "TEACHER",
              assignedSubjects: { has: subject },
            },
            select: { userId: true },
          });
          for (const teacher of assignedTeachers) {
            await tx.enrollment.upsert({
              where: { userId_courseId: { userId: teacher.userId, courseId: destinationCourse.id } },
              create: { userId: teacher.userId, courseId: destinationCourse.id, role: "TEACHER", active: true },
              update: { role: "TEACHER", active: true, leftAt: null },
            });
          }
        }
      }

      for (const enrollment of activeStreamEnrollments) {
        const destinationCourseId = destinationCourseBySourceId.get(enrollment.courseId);
        if (!destinationCourseId) continue;
        await tx.enrollment.upsert({
          where: {
            userId_courseId: {
              userId: enrollment.userId,
              courseId: destinationCourseId,
            },
          },
          create: {
            userId: enrollment.userId,
            courseId: destinationCourseId,
            role: "STUDENT",
            active: true,
          },
          update: { active: true, leftAt: null, role: "STUDENT" },
        });
      }

      if (sourceCourseIds.length > 0) {
        await tx.enrollment.updateMany({
          where: {
            userId: { in: movedUserIds },
            courseId: { in: sourceCourseIds },
            active: true,
          },
          data: { active: false, leftAt: new Date() },
        });
      }

      // Sync enrollments: create homeroom enrollments in destination
      const destActiveMembers = await tx.cohortMember.findMany({
        where: { cohortId: destCohort!.id, status: "ACTIVE" },
        select: { userId: true },
      });

      if (destCohort!.homeroomCourseId) {
        for (const m of destActiveMembers) {
          await tx.enrollment.upsert({
            where: { userId_courseId: { userId: m.userId, courseId: destCohort!.homeroomCourseId! } },
            create: { userId: m.userId, courseId: destCohort!.homeroomCourseId!, role: "STUDENT", active: true },
            update: { active: true },
          });
        }

        // Teacher enrollment for homeroom
        const teacherId = homeroomTeacherId ?? actor.user.id;
        await tx.enrollment.upsert({
          where: { userId_courseId: { userId: teacherId, courseId: destCohort!.homeroomCourseId! } },
          create: { userId: teacherId, courseId: destCohort!.homeroomCourseId!, role: "TEACHER", active: true },
          update: { active: true, role: "TEACHER" },
        });
      }

      // Audit
      await tx.auditEvent.create({
        data: {
          schoolId: sourceCohort.schoolId,
          actorId: actor.user.id,
          action: "COHORT_PROMOTED",
          targetType: "Cohort",
          targetId: sourceCohortId,
          metadata: {
            sourceCohortId,
            sourceLabel: sourceCohort.label,
            destinationCohortId: destCohort!.id,
            destinationLabel,
            destinationAcademicYear,
            membersMoved: activeMembers.length,
            membersLeftBehind: stayingBehind,
            retainHomeroomTeacher,
          },
        },
      });
    });

    revalidatePath(`/admin/cohort/${sourceCohortId}`);
    revalidatePath(`/admin?school=${actor.cohort.schoolId}`);
    return {
      success: true,
      message:
        stayingBehind > 0
          ? `${activeMembers.length} student${activeMembers.length === 1 ? "" : "s"} promoted to ${destinationLabel}. ${stayingBehind} stayed on ${sourceCohort.label}.`
          : `${activeMembers.length} student${activeMembers.length === 1 ? "" : "s"} promoted to ${destinationLabel}.`,
    };
  });
}
