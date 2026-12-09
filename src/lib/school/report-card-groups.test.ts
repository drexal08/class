import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { groupReportCardsByClass } from "./report-card-groups";

type Card = { student: { className: string; name: string } };

function card(className: string, name: string): Card {
  return { student: { className, name } };
}

function cardsFor(className: string, count: number): Card[] {
  return Array.from({ length: count }, (_, index) =>
    card(className, `Student ${index + 1}`),
  );
}

describe("report card print groups", () => {
  it("keeps every stream of a 49-card run, not just the first page", () => {
    const cards = [
      ...cardsFor("S4 · Arts and Humanities", 26),
      ...cardsFor("S4 · Math and Science Stream One", 13),
      ...cardsFor("S4 · Math and Science Stream Two", 10),
    ];

    const groups = groupReportCardsByClass(cards);

    assert.equal(groups.length, 3);
    assert.deepEqual(
      groups.map(([className, members]) => [className, members.length]),
      [
        ["S4 · Arts and Humanities", 26],
        ["S4 · Math and Science Stream One", 13],
        ["S4 · Math and Science Stream Two", 10],
      ],
    );
    assert.equal(
      groups.reduce((total, [, members]) => total + members.length, 0),
      49,
    );
  });

  it("does not cap a group at a thumbnail page", () => {
    const groups = groupReportCardsByClass(
      cardsFor("S4 · Arts and Humanities", 26),
    );

    assert.equal(groups.length, 1);
    assert.equal(groups[0][1].length, 26);
  });

  it("carries the original index of every card", () => {
    const cards = [
      card("S4 · Arts and Humanities", "A"),
      card("S4 · Math and Science Stream One", "B"),
      card("S4 · Arts and Humanities", "C"),
    ];

    const groups = groupReportCardsByClass(cards);

    assert.deepEqual(
      groups[0][1].map(({ card: entry, index }) => [entry.student.name, index]),
      [
        ["A", 0],
        ["C", 2],
      ],
    );
    assert.deepEqual(
      groups[1][1].map(({ card: entry, index }) => [entry.student.name, index]),
      [["B", 1]],
    );
  });

  it("keeps a class line whole when only one class is printed", () => {
    const groups = groupReportCardsByClass(
      cardsFor("S4 · Math and Science Stream Two", 10),
    );

    assert.equal(groups.length, 1);
    assert.equal(groups[0][0], "S4 · Math and Science Stream Two");
  });

  it("returns nothing for an empty run", () => {
    assert.deepEqual(groupReportCardsByClass([]), []);
  });
});
