import { normalizeAlias } from "./import-normalization";

/** Year-group and stream names describe roster classes, never subject courses. */
export function isCohortOrStreamLabel(
  subjectName: string,
  grade: string,
  cohortLabel: string,
  streamNames: Iterable<string>,
): boolean {
  const key = normalizeAlias(subjectName);
  return /^s[1-6]$/i.test(subjectName.trim()) ||
    [grade, cohortLabel, ...streamNames].some((label) => normalizeAlias(label) === key);
}

/** Use one concise label when the subject applies to every stream. */
export function subjectStreamSection(
  selectedStreams: Iterable<string>,
  allStreams: Iterable<string>,
): string {
  const selected = new Set(selectedStreams);
  const all = [...new Set(allStreams)];
  return all.length > 0 && all.every((stream) => selected.has(stream))
    ? "All streams"
    : [...selected].join(", ");
}
