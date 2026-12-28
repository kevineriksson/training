import { describe, expect, it } from "vitest";
import {
  consistencyScore,
  datesOfWeek,
  daysLeftInWeek,
  mondayOf,
  recentTrainingWeeks,
  trainingWeek,
  weekStreak,
  type TrainingWeek,
  type WeekStatus,
} from "./consistency";
import type { ProgramWeekShape } from "./training-days";

const MONDAY = "2026-12-28"; // a week that crosses New Year
const SHAPE: ProgramWeekShape = { startDate: "2026-12-28", trainingDaysPerWeek: 4, finishedOn: null };

describe("week helpers", () => {
  it("starts weeks on Monday, including for a Sunday and across a year end", () => {
    expect(mondayOf("2026-12-28")).toBe(MONDAY);
    expect(mondayOf("2027-01-03")).toBe(MONDAY);
    expect(datesOfWeek(MONDAY)[6]).toBe("2027-01-03");
  });
});

describe("trainingWeek", () => {
  it("is open while sessions are left and the week is still running", () => {
    expect(trainingWeek(MONDAY, ["2026-12-28"], SHAPE, "2027-01-03")).toMatchObject({ done: 1, planned: 4, status: "open" });
  });

  it("is hit whichever weekdays the sessions landed on", () => {
    const programDays = ["2026-12-28", "2026-12-29", "2026-12-31", "2027-01-01"];
    const moved = ["2026-12-30", "2027-01-01", "2027-01-02", "2027-01-03"];
    expect(trainingWeek(MONDAY, programDays, SHAPE, "2027-01-03").status).toBe("hit");
    expect(trainingWeek(MONDAY, moved, SHAPE, "2027-01-03").status).toBe("hit");
  });

  it("only turns into a miss once the week is over", () => {
    const three = ["2026-12-28", "2026-12-29", "2026-12-31"];
    expect(trainingWeek(MONDAY, three, SHAPE, "2027-01-03").status).toBe("open");
    expect(trainingWeek(MONDAY, three, SHAPE, "2027-01-04").status).toBe("missed");
  });

  it("counts two sessions on one day as two, and ignores other weeks", () => {
    const dates = ["2026-12-27", "2026-12-28", "2026-12-28", "2027-01-04"];
    expect(trainingWeek(MONDAY, dates, SHAPE, "2026-12-29").done).toBe(2);
  });

  it("plans nothing before the program starts, or with no program", () => {
    expect(trainingWeek("2026-12-21", ["2026-12-22"], SHAPE, MONDAY)).toMatchObject({ done: 1, planned: 0, status: "none" });
    expect(trainingWeek(MONDAY, [], null, MONDAY).status).toBe("none");
  });
});

describe("recentTrainingWeeks", () => {
  it("returns the weeks oldest first, ending on the one asked for", () => {
    const weeks = recentTrainingWeeks("2027-01-11", 3, [], SHAPE, "2027-01-12");
    expect(weeks.map((w) => w.weekStart)).toEqual(["2026-12-28", "2027-01-04", "2027-01-11"]);
    expect(weeks.map((w) => w.status)).toEqual(["missed", "missed", "open"]);
  });
});

describe("weekStreak", () => {
  const weeks = (...statuses: WeekStatus[]): TrainingWeek[] =>
    statuses.map((status) => ({ weekStart: MONDAY, done: 0, planned: 4, status }));

  it("keeps the streak while this week is still open, and adds to it once hit", () => {
    expect(weekStreak(weeks("hit", "hit", "open"))).toEqual({ current: 2, longest: 2 });
    expect(weekStreak(weeks("hit", "hit", "hit"))).toEqual({ current: 3, longest: 3 });
  });

  it("resets on a missed week but remembers the longest", () => {
    expect(weekStreak(weeks("hit", "hit", "missed", "hit"))).toEqual({ current: 1, longest: 2 });
  });

  it("steps over weeks with nothing planned", () => {
    expect(weekStreak(weeks("hit", "none", "hit")).current).toBe(2);
  });

  it("handles no weeks (boundary)", () => {
    expect(weekStreak([])).toEqual({ current: 0, longest: 0 });
  });
});

describe("consistencyScore", () => {
  it("is the share of planned sessions done", () => {
    expect(consistencyScore({ done: 3, planned: 4 })).toBe(75);
    expect(consistencyScore({ done: 0, planned: 4 })).toBe(0);
  });

  it("caps extra sessions at 100", () => {
    expect(consistencyScore({ done: 6, planned: 4 })).toBe(100);
  });

  it("has nothing to score when nothing was planned", () => {
    expect(consistencyScore({ done: 0, planned: 0 })).toBeNull();
  });
});

describe("daysLeftInWeek", () => {
  it("counts today until you've trained today", () => {
    expect(daysLeftInWeek(MONDAY, "2026-12-28", false)).toBe(7);
    expect(daysLeftInWeek(MONDAY, "2026-12-28", true)).toBe(6);
  });

  it("runs down to the end of Sunday (boundary)", () => {
    expect(daysLeftInWeek(MONDAY, "2027-01-03", false)).toBe(1);
    expect(daysLeftInWeek(MONDAY, "2027-01-03", true)).toBe(0);
    expect(daysLeftInWeek(MONDAY, "2027-01-04", false)).toBe(0);
  });
});
