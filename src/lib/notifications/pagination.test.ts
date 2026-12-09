import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { notificationPageWindow } from "./pagination";

describe("notification page window", () => {
  it("shows the first page for an empty history", () => {
    assert.deepEqual(notificationPageWindow(0, 1), {
      page: 1,
      pageCount: 1,
      start: 0,
      end: 0,
      pageSize: 25,
    });
  });

  it("counts pages and row numbers for a full history", () => {
    assert.deepEqual(notificationPageWindow(120, 2), {
      page: 2,
      pageCount: 5,
      start: 26,
      end: 50,
      pageSize: 25,
    });
  });

  it("ends the last page on the last row", () => {
    assert.deepEqual(notificationPageWindow(120, 5), {
      page: 5,
      pageCount: 5,
      start: 101,
      end: 120,
      pageSize: 25,
    });
  });

  it("clamps a page past the end to the last real page", () => {
    assert.equal(notificationPageWindow(120, 99).page, 5);
    assert.equal(notificationPageWindow(120, 99).end, 120);
  });

  it("clamps zero and negative pages to the first page", () => {
    assert.equal(notificationPageWindow(120, 0).page, 1);
    assert.equal(notificationPageWindow(120, -3).page, 1);
  });

  it("treats a non-numeric page as the first page", () => {
    assert.equal(notificationPageWindow(12, Number.NaN).page, 1);
  });

  it("uses a whole page size even when a fraction is passed", () => {
    assert.equal(notificationPageWindow(30, 1, 10.9).pageSize, 10);
    assert.equal(notificationPageWindow(30, 1, 10.9).pageCount, 3);
  });
});
