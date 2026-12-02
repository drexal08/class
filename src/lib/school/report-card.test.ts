import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  DEFAULT_REPORT_CARD_SETTINGS,
  buildReportCard,
  subjectAverage,
} from "./report-card";
import { layoutReportCardTable } from "./report-card-layout";

const student = {
  name: "Student",
  registrationNumber: "S4-001",
  className: "Senior 4",
  year: "2026-2027 - TERM: 1",
};
const term = { name: "Term 1", academicYear: "2026-2027", label: "Term 1" };

describe("printed report-card averages", () => {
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
      { top: 215.64, inset: 1.08, rule: 0.75 },
    );

    assert.ok(layout.subjectRows[0].height > 12.24);
    const expectedBottom =
      215.64 +
        2 * 1.08 +
        22.32 +
        12.12 +
        layout.subjectRows[0].height +
        12.12 +
        12.36 +
        12.12 +
        6 * 0.75;
    assert.ok(Math.abs(layout.bottom - expectedBottom) < 0.001);
  });
});
