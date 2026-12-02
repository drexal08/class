"use server";

import { revalidatePath } from "next/cache";

import { runAction } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";
import { COHORT_DELETION_PHRASE } from "@/lib/sdms/deletion-phrases";
import { requireCohortOwner } from "@/lib/sdms/access";
import type { ActionState } from "@/lib/types";

/**
 * Deletes a cohort.
 *
 * The owner of a cohort and the school's admins may do this; an ordinary
 * teacher of the school may not. The classes that belong to the cohort go
 * with it — a class whose cohort no longer exists is a class nobody can
 * explain — and so does the work inside them.
 */
export async function deleteCohortAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return runAction(async () => {
    const cohortId = String(formData.get("cohortId") ?? "");
    const { cohort, user } = await requireCohortOwner(cohortId);

    const typed = String(formData.get("confirmation") ?? "")
      .trim()
      .toUpperCase();
    if (typed !== COHORT_DELETION_PHRASE) {
      return { error: `Type ${COHORT_DELETION_PHRASE} to confirm.` };
    }

    const members = await prisma.cohortMember.count({ where: { cohortId } });
    const classes = await prisma.course.count({ where: { cohortId } });

    // The homeroom course points back at the cohort, so that link is cleared
    // before the cohort goes.
    await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      await tx.cohort.update({
        where: { id: cohortId },
        data: { homeroomCourseId: null },
      });
      await tx.course.deleteMany({ where: { cohortId } });
      await tx.cohort.delete({ where: { id: cohortId } });

      await tx.auditEvent.create({
        data: {
          schoolId: cohort.schoolId,
          actorId: user.id,
          action: "COHORT_DELETED",
          targetType: "Cohort",
          targetId: cohortId,
          metadata: { label: cohort.label, members, classes },
        },
      });
    });

    revalidatePath("/admin");
    revalidatePath(`/admin/cohort/${cohortId}`);
    return {
      success: true,
      message: `Deleted ${cohort.label} with ${members} members and ${classes} classes.`,
    };
  });
}
