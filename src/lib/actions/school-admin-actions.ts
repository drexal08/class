"use server";

import { randomInt } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { Prisma } from "@prisma/client";

import { AuthError, requireUser, runAction } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { requireSchoolAdmin, requireSuperuser } from "@/lib/sdms/access";
import { generateCourseCode, generateJoinCode, normalizeJoinCode } from "@/lib/sdms/codes";
import { normalizeAlias } from "@/lib/sdms/import-normalization";
import { subjectStreamSection } from "@/lib/sdms/subject-groups";
import type { ActionState } from "@/lib/types";
import { emailSchema, firstIssue } from "@/lib/validators";

const schoolNameSchema = z.string().trim().min(2, "Enter the school name").max(120);
const curriculumSubjectSchema = z.object({
  name: z.string().trim().min(1).max(120),
  kind: z.enum(["CORE", "SUBSIDIARY"]),
  credits: z.number().min(0).max(20),
  disabled: z.boolean().optional(),
});
const createSchoolSchema = z.object({
  name: schoolNameSchema,
  adminEmail: z.union([z.literal(""), emailSchema]).optional(),
});

function slugForSchool(name: string): string {
  const base = name
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48) || "school";
  return `${base}-${randomInt(0x100000, 0xffffff).toString(36)}`;
}

export async function createSchoolAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return runAction(async () => {
    const actor = await requireSuperuser();
    const parsed = createSchoolSchema.safeParse({
      name: formData.get("name"),
      adminEmail: formData.get("adminEmail") ?? "",
    });
    if (!parsed.success) return { error: firstIssue(parsed.error) };

    const admin = parsed.data.adminEmail
      ? await prisma.user.findFirst({
          where: { email: { equals: parsed.data.adminEmail, mode: "insensitive" } },
          select: { id: true, role: true },
        })
      : null;
    if (parsed.data.adminEmail && !admin) {
      return { error: "The school admin must have an LMS account first" };
    }
    if (admin?.role === "STUDENT") {
      return { error: "A school admin must have a teacher account" };
    }

    for (let attempt = 0; attempt < 6; attempt += 1) {
      try {
        await prisma.$transaction(async (tx: import("@/generated/prisma/client").Prisma.TransactionClient) => {
          const school = await tx.school.create({
            data: {
              name: parsed.data.name,
              slug: slugForSchool(parsed.data.name),
              createdById: actor.id,
            },
            select: { id: true },
          });
          await tx.joinCode.create({
            data: { code: generateJoinCode("SCHOOL"), kind: "SCHOOL", schoolId: school.id },
          });
          if (admin) {
            await tx.schoolMember.create({
              data: {
                schoolId: school.id,
                userId: admin.id,
                role: "ADMIN",
                status: "ACTIVE",
                decidedById: actor.id,
                decidedAt: new Date(),
              },
            });
          }
          await tx.auditEvent.create({
            data: {
              schoolId: school.id,
              actorId: actor.id,
              action: "SCHOOL_CREATED",
              targetType: "School",
              targetId: school.id,
              metadata: { hasAdmin: Boolean(admin) },
            },
          });
        });
        revalidatePath("/platform");
        return;
      } catch (error) {
        if ((error as { code?: string }).code === "P2002") continue;
        throw error;
      }
    }
    throw new Error("Could not allocate unique school identifiers");
  });
}

export async function appointSchoolAdminAction(
  schoolId: string,
  email: string,
): Promise<ActionState> {
  return runAction(async () => {
    const actor = await requireSuperuser();
    const parsedEmail = emailSchema.safeParse(email);
    if (!parsedEmail.success) return { error: firstIssue(parsedEmail.error) };
    const target = await prisma.user.findFirst({
      where: { email: { equals: parsedEmail.data, mode: "insensitive" } },
      select: { id: true, role: true },
    });
    if (!target) return { error: "That person does not have an LMS account" };
    if (target.role === "STUDENT") return { error: "A school admin must have a teacher account" };

    await prisma.$transaction(async (tx: import("@/generated/prisma/client").Prisma.TransactionClient) => {
      await tx.schoolMember.upsert({
        where: { schoolId_userId: { schoolId, userId: target.id } },
        create: {
          schoolId,
          userId: target.id,
          role: "ADMIN",
          status: "ACTIVE",
          decidedById: actor.id,
          decidedAt: new Date(),
        },
        update: {
          role: "ADMIN",
          status: "ACTIVE",
          decidedById: actor.id,
          decidedAt: new Date(),
        },
      });
      await tx.auditEvent.create({
        data: {
          schoolId,
          actorId: actor.id,
          action: "SCHOOL_ADMIN_APPOINTED",
          targetType: "User",
          targetId: target.id,
        },
      });
    });
    revalidatePath("/platform");
  });
}

export async function setSchoolDisabledAction(
  schoolId: string,
  disabled: boolean,
): Promise<ActionState> {
  return runAction(async () => {
    const actor = await requireSuperuser();
    await prisma.$transaction(async (tx: import("@/generated/prisma/client").Prisma.TransactionClient) => {
      await tx.school.update({
        where: { id: schoolId },
        data: { disabledAt: disabled ? new Date() : null },
      });
      await tx.auditEvent.create({
        data: {
          schoolId,
          actorId: actor.id,
          action: disabled ? "SCHOOL_DISABLED" : "SCHOOL_ENABLED",
          targetType: "School",
          targetId: schoolId,
        },
      });
    });
    revalidatePath("/platform");
  });
}

export async function joinSchoolAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return runAction(async () => {
    const user = await requireUser();
    if (user.role === "STUDENT") throw new AuthError("Students join their cohort, not a school staff team");
    const code = normalizeJoinCode(formData.get("code"));
    const joinCode = await prisma.joinCode.findFirst({
      where: {
        code,
        kind: "SCHOOL",
        school: { disabledAt: null, requiresApproval: true },
      },
      select: { schoolId: true },
    });
    if (!joinCode?.schoolId) return { error: "No school found with that code" };

    await prisma.schoolMember.upsert({
      where: { schoolId_userId: { schoolId: joinCode.schoolId, userId: user.id } },
      create: { schoolId: joinCode.schoolId, userId: user.id, status: "PENDING" },
      update: {
        status: "PENDING",
        role: "TEACHER",
        requestedAt: new Date(),
        decidedAt: null,
        decidedById: null,
      },
    });
    revalidatePath(`/admin?school=${joinCode.schoolId}`);
    return { success: true };
  });
}

/** Creates the school's colleague invite code if an older school lacks one. */
export async function ensureSchoolJoinCodeAction(
  schoolId: string,
): Promise<ActionState> {
  return runAction(async () => {
    const actor = await requireSchoolAdmin(schoolId);
    const existing = await prisma.joinCode.findFirst({
      where: { schoolId, kind: "SCHOOL" },
      select: { code: true },
    });
    if (existing) return { success: true };

    for (let attempt = 0; attempt < 5; attempt += 1) {
      try {
        const code = generateJoinCode("SCHOOL");
        await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
          const duplicate = await tx.joinCode.findFirst({ where: { schoolId, kind: "SCHOOL" } });
          if (duplicate) return;
          await tx.joinCode.create({ data: { code, kind: "SCHOOL", schoolId } });
          await tx.auditEvent.create({
            data: {
              schoolId,
              actorId: actor.user.id,
              action: "SCHOOL_JOIN_CODE_CREATED",
              targetType: "JoinCode",
              targetId: schoolId,
            },
          });
        });
        revalidatePath(`/admin?school=${schoolId}`);
        return { success: true };
      } catch (error) {
        const code =
          typeof error === "object" && error !== null && "code" in error
            ? String((error as { code?: unknown }).code)
            : "";
        if (code !== "P2002" || attempt === 4) throw error;
      }
    }
    return { error: "Could not create a school invite code. Try again." };
  });
}

export async function saveStreamCurriculumAction(
  schoolId: string,
  combinationId: string,
  subjects: unknown,
): Promise<ActionState> {
  return runAction(async () => {
    const actor = await requireSchoolAdmin(schoolId);
    const parsed = z.array(curriculumSubjectSchema).max(50).safeParse(subjects);
    if (!parsed.success) return { error: "Enter up to 50 valid subjects" };
    const names = parsed.data.map((subject) => subject.name.toLocaleLowerCase("en"));
    if (new Set(names).size !== names.length) {
      return { error: "Each subject may appear only once in a stream" };
    }
    const combination = await prisma.combination.findFirst({
      where: { id: combinationId, schoolId },
      select: { id: true, name: true, shortName: true },
    });
    if (!combination) return { error: "That stream does not belong to this school" };
    const nonSubjectLabels = new Set([combination.name, combination.shortName].map(normalizeAlias));
    if (parsed.data.some((subject) =>
      /^s[1-6]$/i.test(subject.name) || nonSubjectLabels.has(normalizeAlias(subject.name)),
    )) {
      return { error: "A class or stream name cannot be saved as a subject" };
    }
    const school = await prisma.school.findUnique({
      where: { id: schoolId },
      select: { reportCardSettings: true },
    });
    if (!school) return { error: "School not found" };
    const stored = school.reportCardSettings && typeof school.reportCardSettings === "object"
      ? school.reportCardSettings as Record<string, unknown>
      : {};
    const existingCurriculum = stored.curriculum && typeof stored.curriculum === "object"
      ? stored.curriculum as Record<string, unknown>
      : {};
    const curriculum = {
      ...existingCurriculum,
      [combinationId]: parsed.data,
    };
    // Subjects the admin just removed from this stream. Removing a subject
    // takes its class away from the students, but the class is shared across a
    // cohort's streams, so it is only archived once no other stream still
    // studies it.
    const previousEntries = Array.isArray(existingCurriculum[combinationId])
      ? (existingCurriculum[combinationId] as Array<{ name?: unknown }>)
      : [];
    const previousNames = new Set(
      previousEntries
        .map((subject) => normalizeAlias(String(subject?.name ?? "")))
        .filter(Boolean),
    );
    const currentNames = new Set(parsed.data.map((subject) => normalizeAlias(subject.name)));
    const removedNames = new Set([...previousNames].filter((name) => !currentNames.has(name)));
    const otherStreamNames = new Set<string>();
    for (const [streamId, entries] of Object.entries(curriculum)) {
      if (streamId === combinationId || !Array.isArray(entries)) continue;
      for (const subject of entries as Array<{ name?: unknown }>) {
        const name = String(subject?.name ?? "");
        if (name) otherStreamNames.add(normalizeAlias(name));
      }
    }
    await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      await tx.school.update({
        where: { id: schoolId },
        data: { reportCardSettings: { ...stored, curriculum } as Prisma.InputJsonValue },
      });
      const streamCourses = (await tx.course.findMany({
        where: { schoolId, combinationId, kind: "STREAM", archived: false },
        select: { id: true, cohortId: true },
      })) as Array<{ id: string; cohortId: string | null }>;
      for (const streamCourse of streamCourses) {
        if (!streamCourse.cohortId) continue;
        const allStreamCourses = (await tx.course.findMany({
          where: { cohortId: streamCourse.cohortId, kind: "STREAM", archived: false },
          select: { combination: { select: { name: true } } },
        })) as Array<{ combination: { name: string } | null }>;
        const allStreamNames = new Set(
          allStreamCourses.map((stream) => stream.combination?.name).filter((name): name is string => Boolean(name)),
        );
        const students = (await tx.enrollment.findMany({
          where: { courseId: streamCourse.id, role: "STUDENT", active: true },
          select: { userId: true },
        })) as Array<{ userId: string }>;
        for (const subject of parsed.data) {
          const existing = (await tx.course.findFirst({
            where: { cohortId: streamCourse.cohortId, subject: subject.name, kind: "SUBJECT" },
            select: { id: true, code: true, section: true },
          })) as { id: string; code: string; section: string | null } | null;
          const streamNames = new Set(
            existing?.section === "All streams"
              ? [...allStreamNames]
              : (existing?.section ?? "").split(",").map((name) => name.trim()).filter(Boolean),
          );
          streamNames.add(combination.name);
          const section = subjectStreamSection(streamNames, allStreamNames);
          const course = existing
            ? await tx.course.update({
                where: { id: existing.id },
                data: {
                  name: subject.name,
                  section,
                  combinationId: streamNames.size === 1 ? combinationId : null,
                },
                select: { id: true, code: true },
              })
            : await tx.course.create({
                data: {
                  cohortId: streamCourse.cohortId,
                  schoolId,
                  combinationId,
                  kind: "SUBJECT",
                  name: subject.name,
                  subject: subject.name,
                  section,
                  code: generateCourseCode("SUBJECT"),
                  teacherId: actor.user.id,
                },
                select: { id: true, code: true },
              });
          const hasJoinCode = await tx.joinCode.findFirst({
            where: { courseId: course.id, kind: "COURSE" },
            select: { id: true },
          });
          if (!hasJoinCode) {
            await tx.joinCode.create({
              data: { code: course.code, kind: "COURSE", schoolId, courseId: course.id },
            });
          }
          for (const student of students) {
            await tx.enrollment.upsert({
              where: { userId_courseId: { userId: student.userId, courseId: course.id } },
              create: { userId: student.userId, courseId: course.id, role: "STUDENT", active: true },
              update: { active: true, leftAt: null },
            });
          }
          const assignedTeachers = (await tx.schoolMember.findMany({
            where: { schoolId, status: "ACTIVE", role: "TEACHER", assignedSubjects: { has: subject.name } },
            orderBy: [{ decidedAt: "desc" }, { requestedAt: "asc" }],
            select: { userId: true },
          })) as Array<{ userId: string }>;
          const displayOwnerId = assignedTeachers[0]?.userId;
          if (displayOwnerId) {
            await tx.course.update({
              where: { id: course.id },
              data: { teacherId: displayOwnerId },
            });
          }
          for (const teacher of assignedTeachers) {
            await tx.enrollment.upsert({
              where: { userId_courseId: { userId: teacher.userId, courseId: course.id } },
              create: { userId: teacher.userId, courseId: course.id, role: "TEACHER", active: true },
              update: { role: "TEACHER", active: true, leftAt: null },
            });
          }
        }
      }
      if (removedNames.size > 0) {
        const cohortIds = [
          ...new Set(
            streamCourses
              .map((streamCourse) => streamCourse.cohortId)
              .filter((cohortId): cohortId is string => Boolean(cohortId)),
          ),
        ];
        for (const cohortId of cohortIds) {
          const subjectCourses = (await tx.course.findMany({
            where: { cohortId, kind: "SUBJECT", archived: false },
            select: { id: true, name: true, subject: true },
          })) as Array<{ id: string; name: string; subject: string | null }>;
          const toArchive = subjectCourses
            .filter((course) => {
              const name = normalizeAlias(course.subject ?? course.name);
              return removedNames.has(name) && !otherStreamNames.has(name);
            })
            .map((course) => course.id);
          if (toArchive.length > 0) {
            await tx.course.updateMany({
              where: { id: { in: toArchive } },
              data: { archived: true },
            });
          }
        }
      }
      await tx.auditEvent.create({
        data: {
          schoolId,
          actorId: actor.user.id,
          action: "STREAM_CURRICULUM_UPDATED",
          targetType: "Combination",
          targetId: combinationId,
          metadata: { stream: combination.name, subjects: parsed.data },
        },
      });
    });
    revalidatePath(`/admin?school=${schoolId}`);
    revalidatePath("/reports");
  });
}

export async function reviewTeacherJoinAction(
  schoolId: string,
  memberId: string,
  decision: "ACTIVE" | "REJECTED",
  assignedSubjects: string[] = [],
): Promise<ActionState> {
  return runAction(async () => {
    const actor = await requireSchoolAdmin(schoolId);
    const member = (await prisma.schoolMember.findFirst({
      where: { id: memberId, schoolId },
      select: { id: true, userId: true },
    })) as { id: string; userId: string } | null;
    if (!member) return { error: "That join request no longer exists" };

    const subjects = [...new Set(assignedSubjects.map((value) => value.trim()).filter(Boolean))];
    if (decision === "ACTIVE" && subjects.length > 0) {
      const valid = (await prisma.course.findMany({
        where: { schoolId, subject: { in: subjects }, kind: "SUBJECT", archived: false },
        select: { subject: true },
        distinct: ["subject"],
      })) as Array<{ subject: string | null }>;
      const validSubjects = new Set(valid.map((course) => course.subject).filter((value): value is string => Boolean(value)));
      if (subjects.some((subject) => !validSubjects.has(subject))) {
        return { error: "One or more selected subjects are no longer available" };
      }
    }

    await prisma.$transaction(async (tx: import("@/generated/prisma/client").Prisma.TransactionClient) => {
      await tx.schoolMember.update({
        where: { id: member.id },
        data: {
          status: decision,
          assignedSubjects: decision === "ACTIVE" ? subjects : [],
          decidedById: actor.user.id,
          decidedAt: new Date(),
        },
      });
      if (decision === "ACTIVE" && subjects.length > 0) {
        const courses = (await tx.course.findMany({
          where: { schoolId, subject: { in: subjects }, kind: "SUBJECT", archived: false },
          select: { id: true },
        })) as Array<{ id: string }>;
        await tx.course.updateMany({
          where: { id: { in: courses.map((course) => course.id) } },
          data: { teacherId: member.userId },
        });
        for (const course of courses) {
          await tx.enrollment.upsert({
            where: { userId_courseId: { userId: member.userId, courseId: course.id } },
            create: { userId: member.userId, courseId: course.id, role: "TEACHER", active: true },
            update: { role: "TEACHER", active: true, leftAt: null },
          });
        }
      }
      await tx.auditEvent.create({
        data: {
          schoolId,
          actorId: actor.user.id,
          action: decision === "ACTIVE" ? "TEACHER_APPROVED" : "TEACHER_REJECTED",
          targetType: "SchoolMember",
          targetId: member.id,
        },
      });
    });
    revalidatePath(`/admin?school=${schoolId}`);
  });
}

export async function assignTeacherSubjectsAction(
  schoolId: string,
  memberId: string,
  assignedSubjects: string[],
): Promise<ActionState> {
  return runAction(async () => {
    const actor = await requireSchoolAdmin(schoolId);
    const subjects = [...new Set(assignedSubjects.map((value) => value.trim()).filter(Boolean))];
    if (subjects.length > 100 || subjects.some((subject) => subject.length > 120)) {
      return { error: "Choose valid subjects" };
    }
    const member = (await prisma.schoolMember.findFirst({
      where: { id: memberId, schoolId, status: "ACTIVE", role: "TEACHER" },
      select: { id: true, userId: true, assignedSubjects: true },
    })) as { id: string; userId: string; assignedSubjects: string[] } | null;
    if (!member) return { error: "That active teacher could not be found" };

    const courses = (await prisma.course.findMany({
      where: { schoolId, kind: "SUBJECT", archived: false, subject: { in: subjects } },
      select: { id: true, subject: true },
    })) as Array<{ id: string; subject: string | null }>;
    const available = new Set(courses.map((course) => course.subject).filter((value): value is string => Boolean(value)));
    if (subjects.some((subject) => !available.has(subject))) {
      return { error: "One or more selected subjects are no longer available" };
    }

    await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      await tx.schoolMember.update({ where: { id: member.id }, data: { assignedSubjects: subjects } });
      const removed = member.assignedSubjects.filter((subject) => !subjects.includes(subject));
      if (removed.length > 0) {
        const oldCourses = (await tx.course.findMany({
          where: { schoolId, subject: { in: removed }, kind: "SUBJECT", archived: false },
          select: { id: true, subject: true },
        })) as Array<{ id: string; subject: string | null }>;
        await tx.enrollment.updateMany({
          where: { userId: member.userId, role: "TEACHER", courseId: { in: oldCourses.map((course) => course.id) } },
          data: { active: false, leftAt: new Date() },
        });
        for (const course of oldCourses) {
          if (!course.subject) continue;
          const replacement = await tx.schoolMember.findFirst({
            where: {
              schoolId,
              userId: { not: member.userId },
              status: "ACTIVE",
              role: "TEACHER",
              assignedSubjects: { has: course.subject },
            },
            orderBy: [{ decidedAt: "desc" }, { requestedAt: "asc" }],
            select: { userId: true },
          });
          await tx.course.update({
            where: { id: course.id },
            data: { teacherId: replacement?.userId ?? actor.user.id },
          });
        }
      }
      for (const course of courses) {
        await tx.course.update({
          where: { id: course.id },
          data: { teacherId: member.userId },
        });
        await tx.enrollment.upsert({
          where: { userId_courseId: { userId: member.userId, courseId: course.id } },
          create: { userId: member.userId, courseId: course.id, role: "TEACHER", active: true },
          update: { role: "TEACHER", active: true, leftAt: null },
        });
      }
      await tx.auditEvent.create({
        data: {
          schoolId,
          actorId: actor.user.id,
          action: "TEACHER_SUBJECTS_ASSIGNED",
          targetType: "SchoolMember",
          targetId: member.id,
          metadata: { subjects },
        },
      });
    });

    revalidatePath(`/admin?school=${schoolId}`);
    revalidatePath("/dashboard");
  });
}

export async function promoteSchoolTeacherAction(
  schoolId: string,
  memberId: string,
): Promise<ActionState> {
  return runAction(async () => {
    const actor = await requireSchoolAdmin(schoolId);
    const updated = await prisma.schoolMember.updateMany({
      where: { id: memberId, schoolId, status: "ACTIVE" },
      data: { role: "ADMIN", decidedById: actor.user.id, decidedAt: new Date() },
    });
    if (updated.count === 0) return { error: "That teacher is not active in this school" };
    await prisma.auditEvent.create({
      data: {
        schoolId,
        actorId: actor.user.id,
        action: "SCHOOL_ADMIN_PROMOTED",
        targetType: "SchoolMember",
        targetId: memberId,
      },
    });
    revalidatePath(`/admin?school=${schoolId}`);
  });
}

const updateSchoolSettingsSchema = z.object({
  name: z.string().trim().min(2, "Enter the school name").max(120),
  requiresApproval: z.boolean(),
});

export async function updateSchoolSettingsAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return runAction(async () => {
    const actor = await requireSchoolAdmin(formData.get("schoolId") as string);
    const schoolId = formData.get("schoolId") as string;

    const parsed = updateSchoolSettingsSchema.safeParse({
      name: formData.get("name"),
      requiresApproval: formData.get("requiresApproval") === "true",
    });
    if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid input" };

    await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      await tx.school.update({
        where: { id: schoolId },
        data: {
          name: parsed.data.name,
          requiresApproval: parsed.data.requiresApproval,
        },
      });
      await tx.auditEvent.create({
        data: {
          schoolId,
          actorId: actor.user.id,
          action: "SCHOOL_SETTINGS_UPDATED",
          targetType: "School",
          targetId: schoolId,
          metadata: { name: parsed.data.name, requiresApproval: parsed.data.requiresApproval },
        },
      });
    });
    revalidatePath(`/admin?school=${schoolId}`);
    revalidatePath("/platform");
  });
}

/**
 * Wrapper for updating school settings - can be called directly with simple params.
 */
export async function updateSchoolSettingsActionSimple(
  schoolId: string,
  name: string,
  requiresApproval: boolean,
): Promise<ActionState> {
  return runAction(async () => {
    const actor = await requireSchoolAdmin(schoolId);

    const parsed = updateSchoolSettingsSchema.safeParse({
      name,
      requiresApproval,
    });
    if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid input" };

    await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      await tx.school.update({
        where: { id: schoolId },
        data: {
          name: parsed.data.name,
          requiresApproval: parsed.data.requiresApproval,
        },
      });
      await tx.auditEvent.create({
        data: {
          schoolId,
          actorId: actor.user.id,
          action: "SCHOOL_SETTINGS_UPDATED",
          targetType: "School",
          targetId: schoolId,
          metadata: { name: parsed.data.name, requiresApproval: parsed.data.requiresApproval },
        },
      });
    });
    revalidatePath(`/admin?school=${schoolId}`);
    revalidatePath("/platform");
  });
}
