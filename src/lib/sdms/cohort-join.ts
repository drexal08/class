import { reportStreamLabel } from "@/lib/school/report-streams";
import { normalizeAlias } from "./import-normalization";

export type CohortJoinCourse = {
  id: string;
  kind: "STREAM" | "SUBJECT";
  name: string;
  subject: string | null;
  section: string | null;
  combinationId: string | null;
};

export type CohortJoinCombination = {
  id: string;
  name: string;
  shortName: string | null;
};

/**
 * Every name a stream can be written as.
 *
 * A combination can be saved under its full name, under its short name, or
 * under the label the console shows for it. The two long Math and Science
 * combinations are shown as MS1 and MS2, so an import that saved the short
 * form has to match the same stream as one that saved the full name — the
 * two Math and Science streams also share a short name, so the short name
 * alone can never decide.
 */
function streamAliases(combination: CohortJoinCombination): Set<string> {
  const aliases = new Set<string>();
  for (const label of [
    combination.name,
    combination.shortName,
    reportStreamLabel(combination),
  ]) {
    const normalized = normalizeAlias(label);
    if (normalized) aliases.add(normalized);
  }
  return aliases;
}

/** Whether a subject course is assigned to this combination in the cohort. */
export function subjectCourseMatchesCombination(
  course: CohortJoinCourse,
  combination: CohortJoinCombination,
): boolean {
  if (course.kind !== "SUBJECT") return false;
  if (course.combinationId === combination.id) return true;

  const section = course.section?.trim();
  if (!section) return false;
  if (section.toLocaleLowerCase("en") === "all streams") return true;

  const aliases = streamAliases(combination);
  return section
    .split(",")
    .some((label) => aliases.has(normalizeAlias(label)));
}

/** The active subject courses a student receives when they join a stream. */
export function subjectCoursesForCombination<T extends CohortJoinCourse>(
  courses: T[],
  combination: CohortJoinCombination,
): T[] {
  return courses.filter((course) =>
    subjectCourseMatchesCombination(course, combination),
  );
}
