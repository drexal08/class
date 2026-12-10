import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ClipboardList } from "lucide-react";

import { ClassworkBrowser } from "@/components/classwork/classwork-browser";
import { CreateAssignmentDialog } from "@/components/classwork/create-assignment-dialog";
import { CreateTopicForm } from "@/components/classwork/create-topic-form";
import { EmptyState } from "@/components/shared/empty-state";
import { getCourseForUser } from "@/lib/data/courses";
import { listAssignments, listTopics } from "@/lib/data/classwork";
import { prisma } from "@/lib/prisma";

export const metadata: Metadata = { title: "Classwork" };
export const dynamic = "force-dynamic";

export default async function ClassworkPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  const course = await getCourseForUser(id);
  if (!course) notFound();

  const [items, topics, totalStudents] = await Promise.all([
    listAssignments(id),
    listTopics(id),
    prisma.enrollment.count({ where: { courseId: id, role: "STUDENT" } }),
  ]);

  return (
    <div className="container-feed py-6">
      {course.canManage && !course.archived && (
        <div className="mb-6 flex flex-wrap items-center gap-2">
          <CreateAssignmentDialog courseId={course.id} topics={topics} />
          <CreateTopicForm courseId={course.id} />
        </div>
      )}

      {items.length === 0 ? (
        <EmptyState
          icon={ClipboardList}
          title="No classwork yet"
          description={
            course.canManage
              ? "Create an assignment, quiz, question or material. Group related work with topics."
              : "Assignments and material will appear here once your teacher posts them."
          }
        />
      ) : (
        <ClassworkBrowser
          items={items}
          topics={topics}
          courseId={course.id}
          isTeacher={course.isTeacher}
          totalStudents={totalStudents}
        />
      )}
    </div>
  );
}
