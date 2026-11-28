/**
 * One CSV cell, quoted and escaped.
 *
 * Values that start with a spreadsheet formula character are prefixed with a
 * single quote so a student name like `=HYPERLINK(...)` is shown as text when
 * the file is opened in Excel or Sheets instead of being executed.
 */
export function csvCell(value: unknown): string {
  const text = String(value ?? "");
  const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return `"${safe.replace(/"/g, '""')}"`;
}

/** Joins already-escaped cells into one CSV line. */
export function csvRow(cells: unknown[]): string {
  return cells.map(csvCell).join(",");
}
