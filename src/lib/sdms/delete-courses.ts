import "server-only";

import type { Prisma } from "@/generated/prisma/client";

/**
 * Deletes classes together with the gradebook rows that block the cascade.
 *
 * `GradeItem.category` is RESTRICT, so the items have to go before their
 * categories, and both before the course they belong to.
 */
export async function deleteCourses(
  tx: Prisma.TransactionClient,
  where: Prisma.CourseWhereInput,
) {
  const courses = await tx.course.findMany({ where, select: { id: true } });
  const courseIds = courses.map((course) => course.id);
  if (courseIds.length > 0) {
    await tx.gradeItem.deleteMany({ where: { courseId: { in: courseIds } } });
    await tx.gradeCategory.deleteMany({ where: { courseId: { in: courseIds } } });
  }
  return tx.course.deleteMany({ where });
}
