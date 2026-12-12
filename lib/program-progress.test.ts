import { describe, expect, it } from "vitest";
import { nextTrainingDay, orderProgramDays, type SequenceDay } from "./program-progress";

// Two weeks of a 5x/week split laid out like the Min-Max spreadsheet:
// Upper, Lower, Rest, Pull, Push, Legs, Rest.
const LAYOUT = [false, false, true, false, false, false, true];
const DAYS: SequenceDay[] = [1, 2].flatMap((weekNumber) =>
  LAYOUT.map((isRestDay, i) => ({ id: `w${weekNumber}d${i + 1}`, weekNumber, dayIndex: i + 1, isRestDay }))
);

const next = (done: string[]) => nextTrainingDay(DAYS, done)?.id ?? null;

describe("nextTrainingDay", () => {
  it("starts at week 1 day 1 when nothing has been done", () => {
    expect(next([])).toBe("w1d1");
  });

  it("moves on only once the current day is done", () => {
    expect(next(["w1d1"])).toBe("w1d2");
  });

  it("steps over rest days", () => {
    expect(next(["w1d1", "w1d2"])).toBe("w1d4");
  });

  it("crosses into the next week, skipping the trailing rest day", () => {
    expect(next(["w1d1", "w1d2", "w1d4", "w1d5", "w1d6"])).toBe("w2d1");
  });

  it("measures from the furthest-along day, so a gap in history doesn't send you back", () => {
    // w1d2 was never logged, but w1d4 was: carry on from w1d4.
    expect(next(["w1d1", "w1d4"])).toBe("w1d5");
  });

  it("returns null once the last training day is done", () => {
    expect(next(["w2d6"])).toBeNull();
  });

  it("ignores ids that aren't in this program (sessions from an older import)", () => {
    expect(next(["some-old-program-day"])).toBe("w1d1");
  });

  it("doesn't depend on the order the days arrive in", () => {
    const shuffled = [...DAYS].reverse();
    expect(nextTrainingDay(shuffled, ["w1d2"])?.id).toBe("w1d4");
  });

  it("returns null for a program with no training days", () => {
    expect(nextTrainingDay([{ id: "r", weekNumber: 1, dayIndex: 1, isRestDay: true }], [])).toBeNull();
  });
});

describe("orderProgramDays", () => {
  it("sorts by week, then by day within the week, without mutating the input", () => {
    const input = [DAYS[8], DAYS[0], DAYS[7], DAYS[1]];
    expect(orderProgramDays(input).map((d) => d.id)).toEqual(["w1d1", "w1d2", "w2d1", "w2d2"]);
    expect(input.map((d) => d.id)).toEqual(["w2d2", "w1d1", "w2d1", "w1d2"]);
  });
});
