import Link from "next/link";
import { Users } from "lucide-react";

import { ClassCode } from "@/components/course/class-code";
import { Badge } from "@/components/ui/badge";
import { shortStreamList } from "@/lib/school/report-streams";
import { accentClasses, cn, displayNameOf } from "@/lib/utils";

type CourseRowProps = {
  course: {
    id: string;
    name: string;
    section: string | null;
    subject: string | null;
    code: string;
    accent: string;
    archived?: boolean;
    teacher: { displayName: string | null; email: string | null };
    _count?: { enrollments: number; assignments: number };
  };
  role: "TEACHER" | "STUDENT";
  /** A student's outstanding work in this class; omitted for teachers. */
  work?: { todo: number; missing: number; done: number };
  /**
   * Whether the reader teaches this class.
   *
   * A student wants to know who teaches their class. A teacher already knows,
   * so repeating their own name on every row is noise.
   */
  viewerIsTeacher?: boolean;
  /** Hide the class code — for readers who cannot invite anyone to it. */
  hideCode?: boolean;
};

/**
 * One class, as a row.
 *
 * A class list is a list. It is scanned down a column, not admired as a
 * grid, so the class is written as a row: the identity on the left, what
 * differs about this class in the middle, and what the reader can do with it
 * on the right.
 *
 * The accent is a small leading mark rather than a bar down the side of a
 * rounded box. A rule on the edge of a card reads as decoration and breaks
 * the row's rhythm; a mark reads as the class's colour, which is what it is
 * for.
 */
export function CourseRow({
  course,
  role,
  work,
  viewerIsTeacher = false,
  hideCode = false,
}: CourseRowProps) {
  const accent = accentClasses(course.accent);
  // The subject usually repeats the class name — a class called "Biology"
  // with the subject "Biology" says nothing twice. Only the section adds
  // information, so that is all the subtitle carries.
  const subtitle =
    course.subject && course.subject !== course.name ? course.subject : null;
  // The streams a class is taken by, written short: MS1 and MS2 rather than
  // "Math and Science Stream One, Math and Science Stream Two", which is
  // longer than the class names it sits beside.
  const streams = shortStreamList(course.section);

  // A student's teacher is worth naming; their own name is not.
  const showTeacher = role === "STUDENT" || !viewerIsTeacher;
  const people = course._count?.enrollments;
  // The class code is how a teacher brings people in, so it stays on the
  // row — but on a phone it is the first thing to go, because the name of
  // the class matters more than the way into it.
  const showCode = role !== "STUDENT" && !hideCode;

  return (
    <li className="group relative flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-border py-2.5 last:border-b-0">
      <span
        className={cn("size-2.5 shrink-0 rounded-full", accent.rule)}
        aria-hidden
      />

      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
          <h3 className="truncate text-sm font-semibold leading-tight tracking-tight">
            <Link
              href={`/course/${course.id}`}
              className="outline-none after:absolute after:inset-0 focus-visible:underline"
            >
              {course.name}
            </Link>
          </h3>
          {subtitle ? (
            <span className="truncate text-xs text-muted-foreground">
              {subtitle}
            </span>
          ) : null}
          {course.archived ? (
            <Badge variant="outline" className="shrink-0">
              Archived
            </Badge>
          ) : null}
        </div>

        {showTeacher ? (
          <p className="mt-0.5 truncate text-xs text-muted-foreground">
            {displayNameOf(course.teacher)}
          </p>
        ) : null}
      </div>

      {/*
        The streams sit on the right of the row rather than under the class
        name. A reader who is in the class already knows which streams they
        study, so the streams are a label on the row, not a second line of
        the class's identity.
      */}
      {streams ? (
        <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
          {streams}
        </span>
      ) : null}

      {work && (work.todo > 0 || work.missing > 0) ? (
        <div className="flex shrink-0 items-center gap-1.5">
          {work.missing > 0 ? (
            <Badge variant="danger">{work.missing} missing</Badge>
          ) : null}
          {work.todo > 0 ? (
            <Badge variant="outline">{work.todo} to do</Badge>
          ) : null}
        </div>
      ) : null}

      {role !== "STUDENT" && people !== undefined ? (
        <span className="flex shrink-0 items-center gap-1.5 text-xs text-muted-foreground tabular-nums">
          <Users className="size-3.5" strokeWidth={1.75} aria-hidden />
          {people}
          <span className="sr-only">people</span>
        </span>
      ) : null}

      {showCode ? (
        <div className="relative z-10 hidden shrink-0 sm:block">
          <ClassCode code={course.code} size="sm" />
        </div>
      ) : null}
    </li>
  );
}
