/**
 * Choosing the stream a report card is printed for.
 *
 * A class (cohort) is the whole year — S4 — and the streams are the classes
 * inside it: Math and Science Stream One, Math and Science Stream Two, Arts
 * and Humanities. The console lets the admin narrow a print run from the class
 * to one of those streams, so these helpers stay pure and testable.
 */

/** One academic stream a report card can be printed for. */
export type ReportStream = {
  id: string;
  name: string;
  shortName?: string | null;
};

/**
 * The streams of the chosen class, or of every class when none is chosen.
 *
 * A stream can appear in more than one cohort (the same combination taught to
 * two years), so the options are deduplicated by id and sorted by name.
 */
export function reportStreamOptions(
  cohorts: Array<{ id: string; combinations: ReportStream[] }>,
  cohortId: string,
): ReportStream[] {
  const chosen = cohortId
    ? cohorts.filter((cohort) => cohort.id === cohortId)
    : cohorts;
  const seen = new Map<string, ReportStream>();
  for (const cohort of chosen) {
    for (const stream of cohort.combinations) {
      if (!seen.has(stream.id)) seen.set(stream.id, stream);
    }
  }
  return [...seen.values()].sort(
    (left, right) =>
      left.name.localeCompare(right.name) || left.id.localeCompare(right.id),
  );
}

/**
 * The label to show for a stream.
 *
 * A short name is used only when it says something the full name does not.
 * The two long Math and Science combinations have stable, familiar labels
 * (MS1 and MS2). An import that simply truncates a name is not a useful label.
 */
export function reportStreamLabel(stream: ReportStream): string {
  const name = stream.name.trim();
  const short = stream.shortName?.trim() ?? "";
  const canonicalName = name
    .toLocaleLowerCase("en")
    .replace(/&/g, "and")
    .replace(/\s+/g, " ");
  const mathScienceMatch = canonicalName.match(/^math and science stream (one|two)$/);
  if (mathScienceMatch) return mathScienceMatch[1] === "one" ? "MS1" : "MS2";
  if (!short) return name;
  if (short === name) return name;
  if (name.toLocaleLowerCase("en").startsWith(short.toLocaleLowerCase("en"))) {
    return name;
  }
  return short;
}

/** The students who belong to the chosen stream, or everybody without one. */
export function studentsInStream<T extends { combinationId?: string | null }>(
  students: T[],
  combinationId: string,
): T[] {
  if (!combinationId) return students;
  return students.filter((student) => student.combinationId === combinationId);
}

/**
 * The short label for one stream name.
 *
 * The two long Math and Science combinations are known as MS1 and MS2, and a
 * class list that spells them out in full on every row is unreadable:
 * "Math and Science Stream One, Math and Science Stream Two" is longer than
 * the class names beside it. Every other stream keeps its name, because a
 * made-up abbreviation saves nothing.
 */
export function streamShortLabel(name: string): string {
  const canonical = name
    .trim()
    .toLocaleLowerCase("en")
    .replace(/&/g, "and")
    .replace(/\s+/g, " ");
  const mathScience = canonical.match(/^math and science stream (one|two)$/);
  if (mathScience) return mathScience[1] === "one" ? "MS1" : "MS2";
  return name.trim();
}

/**
 * A class's section, with each stream written short.
 *
 * A section holds the streams a class is taught to, separated by commas:
 * "Math and Science Stream One, Math and Science Stream Two" means the class
 * is taken by both streams. "All streams" is not a stream name and is left
 * alone, because it is the one value that carries meaning as it is.
 */
export function shortStreamList(section: string | null): string | null {
  if (!section) return null;
  const trimmed = section.trim();
  if (!trimmed) return null;
  if (trimmed.toLocaleLowerCase("en") === "all streams") return trimmed;
  return trimmed
    .split(",")
    .map((label) => streamShortLabel(label))
    .filter(Boolean)
    .join(", ");
}
