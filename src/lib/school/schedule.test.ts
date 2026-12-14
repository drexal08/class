import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  describeNextClass,
  findOverlaps,
  formatTime,
  formatTimeRange,
  groupByWeekday,
  hasSlotEnded,
  isValidTime,
  minutesSinceMidnight,
  minutesToTime,
  nextClass,
  slotsForToday,
  slotsOverlap,
  sortSlots,
  timeToMinutes,
  todayKey,
  todayWeekday,
  validateSlot,
  weekdayOf,
} from "./schedule";

describe("time parsing", () => {
  it("converts between wall-clock times and minutes", () => {
    assert.equal(timeToMinutes("08:30"), 510);
    assert.equal(timeToMinutes("00:00"), 0);
    assert.equal(timeToMinutes("23:59"), 1439);
    assert.equal(minutesToTime(510), "08:30");
  });

  it("rejects malformed times", () => {
    assert.equal(isValidTime("8:30"), false);
    assert.equal(isValidTime("24:00"), false);
    assert.equal(isValidTime("12:60"), false);
    assert.equal(timeToMinutes("nope"), null);
  });

  it("formats readable ranges", () => {
    assert.equal(formatTime("08:00"), "8:00 AM");
    assert.equal(formatTime("12:00"), "12:00 PM");
    assert.equal(formatTime("13:05"), "1:05 PM");
    assert.equal(formatTimeRange("08:00", "09:30"), "8:00 AM – 9:30 AM");
  });
});

describe("validateSlot", () => {
  it("accepts a well formed slot", () => {
    assert.equal(validateSlot({ weekday: 0, startsAt: "08:00", endsAt: "09:00" }), null);
  });

  it("rejects an end at or before the start", () => {
    assert.match(
      validateSlot({ weekday: 0, startsAt: "09:00", endsAt: "09:00" }) ?? "",
      /after the start/,
    );
    assert.match(
      validateSlot({ weekday: 0, startsAt: "10:00", endsAt: "09:00" }) ?? "",
      /after the start/,
    );
  });

  it("rejects an invalid weekday", () => {
    assert.ok(validateSlot({ weekday: 7, startsAt: "08:00", endsAt: "09:00" }));
  });
});

describe("overlap detection", () => {
  it("treats back-to-back slots as compatible", () => {
    assert.equal(
      slotsOverlap(
        { weekday: 1, startsAt: "08:00", endsAt: "09:00" },
        { weekday: 1, startsAt: "09:00", endsAt: "10:00" },
      ),
      false,
    );
  });

  it("detects a partial overlap on the same day", () => {
    assert.equal(
      slotsOverlap(
        { weekday: 1, startsAt: "08:00", endsAt: "09:30" },
        { weekday: 1, startsAt: "09:00", endsAt: "10:00" },
      ),
      true,
    );
  });

  it("never compares different weekdays", () => {
    assert.equal(
      slotsOverlap(
        { weekday: 1, startsAt: "08:00", endsAt: "10:00" },
        { weekday: 2, startsAt: "08:00", endsAt: "10:00" },
      ),
      false,
    );
  });

  it("lists every conflicting pair", () => {
    const pairs = findOverlaps([
      { weekday: 0, startsAt: "08:00", endsAt: "09:00" },
      { weekday: 0, startsAt: "08:30", endsAt: "09:30" },
      { weekday: 0, startsAt: "10:00", endsAt: "11:00" },
    ]);

    assert.equal(pairs.length, 1);
  });
});

describe("sorting and grouping", () => {
  it("sorts by weekday then start time", () => {
    const sorted = sortSlots([
      { weekday: 2, startsAt: "09:00" },
      { weekday: 0, startsAt: "11:00" },
      { weekday: 0, startsAt: "08:00" },
    ]);

    assert.deepEqual(
      sorted.map((slot) => `${slot.weekday}:${slot.startsAt}`),
      ["0:08:00", "0:11:00", "2:09:00"],
    );
  });

  it("groups into all seven days, including empty ones", () => {
    const groups = groupByWeekday([
      { weekday: 0, startsAt: "08:00" },
      { weekday: 4, startsAt: "13:00" },
    ]);

    assert.equal(groups.length, 7);
    assert.equal(groups[0].label, "Monday");
    assert.equal(groups[0].slots.length, 1);
    assert.equal(groups[1].slots.length, 0);
    assert.equal(groups[4].slots.length, 1);
  });
});

describe("school-local today", () => {
  it("resolves the date in the school's timezone, not the viewer's", () => {
    // 2026-11-18 00:30 UTC is already 02:30 in Kigali (UTC+2).
    const instant = new Date(Date.UTC(2026, 10, 18, 0, 30));
    assert.equal(todayKey(instant, "Africa/Kigali"), "2026-11-18");

    // 2026-11-17 23:30 UTC is still 17 November in London but the 18th in Kigali.
    const late = new Date(Date.UTC(2026, 10, 17, 23, 30));
    assert.equal(todayKey(late, "Africa/Kigali"), "2026-11-18");
    assert.equal(todayKey(late, "Europe/London"), "2026-11-17");
  });

  it("maps a date to a Monday-first weekday", () => {
    assert.equal(weekdayOf("2026-11-16"), 0); // Monday
    assert.equal(weekdayOf("2026-11-22"), 6); // Sunday
  });

  it("returns Wednesday's slots for a Wednesday in Kigali", () => {
    const now = new Date(Date.UTC(2026, 10, 18, 7, 0)); // 09:00 Kigali, Wednesday
    assert.equal(todayWeekday(now, "Africa/Kigali"), 2);

    const todays = slotsForToday(
      [
        { weekday: 1, startsAt: "11:00" },
        { weekday: 2, startsAt: "09:00" },
        { weekday: 2, startsAt: "08:00" },
      ],
      now,
      "Africa/Kigali",
    );

    assert.deepEqual(
      todays.map((slot) => slot.startsAt),
      ["08:00", "09:00"],
    );
  });

  it("computes minutes since midnight in the school's timezone", () => {
    const now = new Date(Date.UTC(2026, 10, 18, 7, 45));
    assert.equal(minutesSinceMidnight(now, "Africa/Kigali"), 9 * 60 + 45);
  });
});

describe("hasSlotEnded", () => {
  it("is true only once the end time has passed", () => {
    assert.equal(hasSlotEnded({ endsAt: "09:00" }, 8 * 60 + 59), false);
    assert.equal(hasSlotEnded({ endsAt: "09:00" }, 9 * 60), true);
  });
});

describe("nextClass", () => {
  // 2026-11-18 is a Wednesday; 09:00 in Kigali is 07:00 UTC.
  const wednesdayMorning = new Date(Date.UTC(2026, 10, 18, 7, 0));
  const slots = [
    { weekday: 0, startsAt: "08:00", endsAt: "09:00" },
    { weekday: 2, startsAt: "08:00", endsAt: "09:00" },
    { weekday: 2, startsAt: "14:00", endsAt: "15:00" },
    { weekday: 4, startsAt: "09:00", endsAt: "10:00" },
  ];

  it("has no answer when the week is empty", () => {
    assert.equal(nextClass([], wednesdayMorning, "Africa/Kigali"), null);
  });

  it("picks today's next lesson", () => {
    const next = nextClass(slots, wednesdayMorning, "Africa/Kigali");
    assert.ok(next);
    assert.equal(next.slot.startsAt, "14:00");
    assert.equal(next.inDays, 0);
    assert.equal(next.weekday, 2);
  });

  it("moves to the next day with a lesson once today's are done", () => {
    // 16:00 Kigali on Wednesday: both of today's lessons have started.
    const evening = new Date(Date.UTC(2026, 10, 18, 14, 0));
    const next = nextClass(slots, evening, "Africa/Kigali");
    assert.ok(next);
    assert.equal(next.slot.weekday, 4);
    assert.equal(next.inDays, 2);
    assert.equal(next.weekday, 4);
  });

  it("wraps around to next week when nothing is left today", () => {
    // Saturday morning: the only slots are on Monday, Wednesday and Friday.
    const saturday = new Date(Date.UTC(2026, 10, 21, 6, 0));
    const next = nextClass(slots, saturday, "Africa/Kigali");
    assert.ok(next);
    assert.equal(next.slot.weekday, 0);
    assert.equal(next.inDays, 2);
  });

  it("keeps a lesson that is under way as the next one", () => {
    // 08:30 Kigali: the 08:00 lesson has started but has not ended.
    const during = new Date(Date.UTC(2026, 10, 18, 6, 30));
    const next = nextClass(slots, during, "Africa/Kigali");
    assert.ok(next);
    assert.equal(next.slot.startsAt, "08:00");
    assert.equal(next.inDays, 0);
  });

  it("skips a lesson that has already finished", () => {
    // 09:30 Kigali: the 08:00 lesson ended at 09:00.
    const after = new Date(Date.UTC(2026, 10, 18, 7, 30));
    const next = nextClass(slots, after, "Africa/Kigali");
    assert.ok(next);
    assert.equal(next.slot.startsAt, "14:00");
  });

  it("ignores a slot with an unparseable start time", () => {
    const next = nextClass(
      [
        { weekday: 2, startsAt: "nope", endsAt: "09:00" },
        { weekday: 2, startsAt: "14:00", endsAt: "15:00" },
      ],
      wednesdayMorning,
      "Africa/Kigali",
    );
    assert.ok(next);
    assert.equal(next.slot.startsAt, "14:00");
  });
});

describe("describeNextClass", () => {
  it("counts minutes within the hour", () => {
    assert.equal(describeNextClass(0, 20, 2), "in 20 min");
  });

  it("rounds to hours", () => {
    assert.equal(describeNextClass(0, 60, 2), "in 1 hour");
    assert.equal(describeNextClass(0, 150, 2), "in 3 hours");
  });

  it("names tomorrow", () => {
    assert.equal(describeNextClass(1, 900, 3), "tomorrow");
  });

  it("names the weekday further out", () => {
    assert.equal(describeNextClass(3, 4000, 0), "on Monday");
    assert.equal(describeNextClass(6, 9000, 6), "on Sunday");
  });

  it("counts whole days for a slot a week away", () => {
    assert.equal(describeNextClass(7, 10000, 0), "in 7 days");
  });
});
