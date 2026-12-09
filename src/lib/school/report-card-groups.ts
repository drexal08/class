/**
 * Grouping a print run by class and stream.
 *
 * The print picker must show every stream of the run at once. Grouping after a
 * page-sized slice is what made a 49-card run look like 18 Arts and Humanities
 * cards: the cards are sorted by class, so page one held nothing else. This
 * helper always groups the complete run.
 */

export type ReportCardGroup<T> = [
  className: string,
  cards: Array<{ card: T; index: number }>,
];

/** Group every card by its printed class line, preserving the input order. */
export function groupReportCardsByClass<T extends { student: { className: string } }>(
  cards: T[],
): Array<ReportCardGroup<T>> {
  const groups = new Map<string, Array<{ card: T; index: number }>>();
  cards.forEach((card, index) => {
    const group = groups.get(card.student.className) ?? [];
    group.push({ card, index });
    groups.set(card.student.className, group);
  });
  return [...groups.entries()];
}
