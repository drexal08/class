import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  DEFAULT_REPORT_CARD_SETTINGS,
  buildReportCard,
  columnForCategory,
  reportTeacherLabel,
  subjectAverage,
} from "./report-card";
import {
  REPORT_NEXT_TERM_BASELINE,
  REPORT_NEXT_TERM_CLEARANCE,
  REPORT_NEXT_TERM_FONT_SIZE,
  REPORT_PAGE_HEIGHT,
  REPORT_SCALE_CLEARANCE,
  REPORT_SCALE_TOP,
  layoutReportCardTable,
  reportCardFooterOffset,
  reportCardScale,
} from "./report-card-layout";

const student = {
  name: "Student",
  registrationNumber: "S4-001",
  className: "Senior 4",
  year: "2026-2027 - TERM: 1",
};
const term = { name: "Term 1", academicYear: "2026-2027", label: "Term 1" };

describe("printed report-card averages", () => {
  it("prints a teacher's first name and second-name initial without account emails", () => {
    assert.equal(reportTeacherLabel("Jane Mary Doe"), "JANE M.");
    assert.equal(reportTeacherLabel("cla@gmail.com"), "");
    assert.equal(reportTeacherLabel(null), "");
  });

  it("maps MID gradebook categories into the MT report-card column", () => {
    assert.equal(columnForCategory("MID"), "MT");
  });

  it("rounds subject averages to whole numbers", () => {
    assert.equal(subjectAverage({ BOT: 88.8 }), 89);
  });

  it("rounds imported overrides and the weighted card average", () => {
    const card = buildReportCard({
      settings: DEFAULT_REPORT_CARD_SETTINGS,
      student,
      term,
      subjects: [
        {
          name: "Mathematics",
          group: "Core subjects",
          columns: { BOT: 80 },
          credits: 3,
          teacher: "Teacher",
          classAverage: null,
          average: 72.6,
        },
      ],
    });

    assert.equal(card.subjects[0].average, 73);
    assert.equal(card.totals.average, 73);
  });

  it("expands a row and carries that height into the table layout", () => {
    const layout = layoutReportCardTable(
      [
        {
          name: "Advanced Interdisciplinary Environmental Studies",
          group: "Core subjects",
          columns: {},
          credits: 1,
          teacher: "MUKAMANA JEAN-CLAUDE UWIMANA",
          classAverage: null,
        },
      ],
      { top: 215.64, inset: 1.08 },
    );

    const row = layout.subjectRows[0];
    assert.ok(row.height > 12.24);
    assert.equal(layout.expandedBy, row.height - 12.24);

    // Row heights are rule-to-rule pitches: the bottom frame centre is one
    // inset below the table top plus every row height, with no extra rule.
    const rowsHeight =
      22.32 + 12.12 + row.height + 12.12 + 12.36 + 12.12;
    assert.ok(Math.abs(layout.bottom - (215.64 + 1.08 + rowsHeight)) < 0.001);
  });

  it("wraps the teacher column at its printed 7pt size", () => {
    const layout = layoutReportCardTable(
      [
        {
          name: "Mathematics",
          group: "Core subjects",
          columns: {},
          credits: 1,
          teacher: "MUKAMANA JEAN-CLAUDE UWIMANA",
          classAverage: null,
        },
      ],
      { top: 215.64, inset: 1.08 },
    );

    // At 8.5pt this name would need more lines; the printed column is 7pt.
    assert.equal(layout.subjectRows[0].teacherLines.length, 3);
    assert.equal(layout.subjectRows[0].height, 3 * 10.2 + 1.5);
  });

  it("keeps the grading scale below the table however the rows wrap", () => {
    const subject = (name: string, teacher: string) => ({
      name,
      group: "Core subjects",
      columns: {},
      credits: 1,
      teacher,
      classAverage: null,
    });
    const short = layoutReportCardTable(
      [subject("Mathematics", "MUKAMANA")],
      { top: 215.64, inset: 1.08 },
    );
    const tall = layoutReportCardTable(
      [
        subject(
          "Advanced Interdisciplinary Environmental Studies",
          "MUKAMANA JEAN-CLAUDE UWIMANA",
        ),
      ],
      { top: 215.64, inset: 1.08 },
    );

    assert.equal(reportCardFooterOffset(short), 0);
    assert.equal(reportCardFooterOffset(tall), tall.expandedBy);
    // The scale never lands on the last rule, wrapped or not.
    assert.ok(
      tall.bottom + REPORT_SCALE_CLEARANCE <=
        REPORT_SCALE_TOP + reportCardFooterOffset(tall),
    );

    const crowded = layoutReportCardTable(
      Array.from({ length: 14 }, (_, index) => subject(`Subject ${index + 1}`, "Teacher")),
      { top: 215.64, inset: 1.08 },
    );
    const offset = reportCardFooterOffset(crowded);
    const noteTop = REPORT_NEXT_TERM_BASELINE + offset - 0.837 * REPORT_NEXT_TERM_FONT_SIZE;
    assert.ok(noteTop >= crowded.bottom + REPORT_NEXT_TERM_CLEARANCE);
  });
});

describe("fitting a tall card to one page", () => {
  it("leaves an ordinary card untouched", () => {
    assert.equal(reportCardScale(REPORT_PAGE_HEIGHT), 1);
    assert.equal(reportCardScale(REPORT_PAGE_HEIGHT - 40), 1);
  });

  it("shrinks a card that would print a second page", () => {
    const scale = reportCardScale(REPORT_PAGE_HEIGHT + 100);
    assert.ok(scale < 1);
    assert.ok(Math.abs((REPORT_PAGE_HEIGHT + 100) * scale - REPORT_PAGE_HEIGHT) < 1e-9);
  });

  it("never divides by zero or a negative height", () => {
    assert.equal(reportCardScale(0), 1);
    assert.equal(reportCardScale(Number.NaN), 1);
  });
});
